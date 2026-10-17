import { createPublicKey, verify as verifySig, X509Certificate } from 'node:crypto';

// Apple signs StoreKit transactions and App Store Server Notifications as JWS (ES256) with the
// certificate chain in the "x5c" header: leaf, Apple's WWDR intermediate, Apple Root CA - G3. We pin
// the root, check each link of the chain, the Apple marker extensions, validity at `now`, and the
// signature. No network: this works with or without the App Store Server API key.

// https://www.apple.com/certificateauthority/AppleRootCA-G3.cer
// SHA-256 63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79
export const APPLE_ROOT_G3 = `-----BEGIN CERTIFICATE-----
MIICQzCCAcmgAwIBAgIILcX8iNLFS5UwCgYIKoZIzj0EAwMwZzEbMBkGA1UEAwwS
QXBwbGUgUm9vdCBDQSAtIEczMSYwJAYDVQQLDB1BcHBsZSBDZXJ0aWZpY2F0aW9u
IEF1dGhvcml0eTETMBEGA1UECgwKQXBwbGUgSW5jLjELMAkGA1UEBhMCVVMwHhcN
MTQwNDMwMTgxOTA2WhcNMzkwNDMwMTgxOTA2WjBnMRswGQYDVQQDDBJBcHBsZSBS
b290IENBIC0gRzMxJjAkBgNVBAsMHUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9y
aXR5MRMwEQYDVQQKDApBcHBsZSBJbmMuMQswCQYDVQQGEwJVUzB2MBAGByqGSM49
AgEGBSuBBAAiA2IABJjpLz1AcqTtkyJygRMc3RCV8cWjTnHcFBbZDuWmBSp3ZHtf
TjjTuxxEtX/1H7YyYl3J6YRbTzBPEVoA/VhYDKX1DyxNB0cTddqXl5dvMVztK517
IDvYuVTZXpmkOlEKMaNCMEAwHQYDVR0OBBYEFLuw3qFYM4iapIqZ3r6966/ayySr
MA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMAoGCCqGSM49BAMDA2gA
MGUCMQCD6cHEFl4aXTQY2e3v9GwOAEZLuN+yRhHFD/3meoyhpmvOwgPUnPWTxnS4
at+qIxUCMG1mihDK1A3UT82NQz60imOlM27jbdoXt2QfyFMm+YhidDkLF1vLUagM
6BgD56KyKA==
-----END CERTIFICATE-----`;

// DER of the extension OIDs Apple puts in the chain: 1.2.840.113635.100.6.11.1 marks the App Store
// receipt signing leaf, 1.2.840.113635.100.6.2.1 the WWDR intermediate.
const LEAF_OID = Buffer.from('060a2a864886f76364060b01', 'hex');
const INTERMEDIATE_OID = Buffer.from('060a2a864886f76364060201', 'hex');

export class JwsError extends Error {}

const b64url = (s: string) => Buffer.from(s, 'base64url');

export function verifyAppleJws<T = Record<string, unknown>>(jws: string, root = APPLE_ROOT_G3, now = new Date()): T {
  const parts = jws.split('.');
  if (parts.length !== 3) throw new JwsError('malformed');
  const [h, p, s] = parts as [string, string, string];
  let header: { alg?: string; x5c?: string[] };
  try {
    header = JSON.parse(b64url(h).toString('utf8'));
  } catch {
    throw new JwsError('malformed header');
  }
  if (header.alg !== 'ES256') throw new JwsError('alg');
  if (!Array.isArray(header.x5c) || header.x5c.length < 3) throw new JwsError('x5c');

  const pinned = new X509Certificate(root);
  const [leaf, inter, top] = header.x5c.slice(0, 3).map((c) => {
    try {
      return new X509Certificate(Buffer.from(c, 'base64'));
    } catch {
      throw new JwsError('bad certificate');
    }
  }) as [X509Certificate, X509Certificate, X509Certificate];

  if (!top.raw.equals(pinned.raw)) throw new JwsError('untrusted root');
  if (!inter.ca || !inter.verify(pinned.publicKey) || !inter.raw.includes(INTERMEDIATE_OID)) throw new JwsError('intermediate');
  if (!leaf.verify(inter.publicKey) || !leaf.raw.includes(LEAF_OID)) throw new JwsError('leaf');
  for (const c of [leaf, inter, pinned]) {
    if (now < new Date(c.validFrom) || now > new Date(c.validTo)) throw new JwsError('expired certificate');
  }
  const ok = verifySig('sha256', Buffer.from(`${h}.${p}`), { key: leaf.publicKey, dsaEncoding: 'ieee-p1363' }, b64url(s));
  if (!ok) throw new JwsError('signature');
  try {
    return JSON.parse(b64url(p).toString('utf8')) as T;
  } catch {
    throw new JwsError('malformed payload');
  }
}

// Google-signed ID tokens (RS256), as Pub/Sub push sends them when the subscription has authentication
// on. Keys come from Google's JWKS (fetched by the caller); we check signature, issuer, audience,
// expiry and the service account the token was minted for.
export type Jwk = { kid: string; kty: string; n: string; e: string; alg?: string };

export function verifyGoogleIdToken(
  token: string,
  keys: Jwk[],
  want: { audience: string; email: string },
  now = new Date(),
) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new JwsError('malformed');
  const [h, p, s] = parts as [string, string, string];
  let header: { alg?: string; kid?: string };
  let claims: { iss?: string; aud?: string; exp?: number; iat?: number; email?: string; email_verified?: boolean };
  try {
    header = JSON.parse(b64url(h).toString('utf8'));
    claims = JSON.parse(b64url(p).toString('utf8'));
  } catch {
    throw new JwsError('malformed');
  }
  if (header.alg !== 'RS256') throw new JwsError('alg');
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new JwsError('unknown key');
  const key = createPublicKey({ key: { kty: jwk.kty, n: jwk.n, e: jwk.e }, format: 'jwk' });
  if (!verifySig('sha256', Buffer.from(`${h}.${p}`), key, b64url(s))) throw new JwsError('signature');
  if (claims.iss !== 'https://accounts.google.com' && claims.iss !== 'accounts.google.com') throw new JwsError('issuer');
  if (claims.aud !== want.audience) throw new JwsError('audience');
  const t = now.getTime() / 1000;
  if (!claims.exp || claims.exp < t - 60 || (claims.iat ?? 0) > t + 60) throw new JwsError('expired');
  if (claims.email !== want.email || claims.email_verified !== true) throw new JwsError('email');
  return claims;
}
