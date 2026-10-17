import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { sign } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { APPLE_ROOT_G3, JwsError, verifyAppleJws } from './jws.ts';

// A fake Apple chain made with openssl: root, intermediate and leaf carrying Apple's marker OIDs.
const dir = mkdtempSync(join(tmpdir(), 'jws-'));
const ossl = (...args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' });
writeFileSync(
  join(dir, 'ext.cnf'),
  `[ca]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n
[inter]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n1.2.840.113635.100.6.2.1=ASN1:NULL\n
[leaf]\nbasicConstraints=critical,CA:FALSE\n1.2.840.113635.100.6.11.1=ASN1:NULL\n
[plain]\nbasicConstraints=critical,CA:FALSE\n`,
);
function cert(name: string, ext: string, issuer?: string) {
  ossl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', `${name}.key`);
  ossl('req', '-new', '-key', `${name}.key`, '-subj', `/CN=${name}`, '-out', `${name}.csr`);
  const signer = issuer ? ['-CA', `${issuer}.pem`, '-CAkey', `${issuer}.key`, '-CAcreateserial'] : ['-signkey', `${name}.key`];
  ossl('x509', '-req', '-in', `${name}.csr`, ...signer, '-days', '30', '-sha256', '-extfile', 'ext.cnf', '-extensions', ext, '-out', `${name}.pem`);
  return readFileSync(join(dir, `${name}.pem`), 'utf8');
}
const der = (pem: string) => pem.replace(/-----[^-]+-----|\s/g, '');

const root = cert('root', 'ca');
const inter = cert('inter', 'inter', 'root');
const leaf = cert('leaf', 'leaf', 'inter');
const plainLeaf = cert('plain', 'plain', 'inter');
const otherRoot = cert('other', 'ca');

function jws(payload: object, chain = [leaf, inter, root], key = 'leaf') {
  const h = Buffer.from(JSON.stringify({ alg: 'ES256', x5c: chain.map(der) })).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const pk = readFileSync(join(dir, `${key}.key`), 'utf8');
  const s = sign('sha256', Buffer.from(`${h}.${p}`), { key: pk, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${h}.${p}.${s}`;
}

const tx = { transactionId: '1', productId: 'dev.oprimo.re.pro', bundleId: 'dev.oprimo.re' };

test('accepts a JWS signed by a leaf chained to the pinned root', () => {
  assert.deepEqual(verifyAppleJws(jws(tx), root), tx);
});

test('rejects a tampered payload', () => {
  const [h, , s] = jws(tx).split('.');
  const p = Buffer.from(JSON.stringify({ ...tx, productId: 'x' })).toString('base64url');
  assert.throws(() => verifyAppleJws(`${h}.${p}.${s}`, root), JwsError);
});

test('rejects a chain under another root, or a leaf without the Apple marker', () => {
  assert.throws(() => verifyAppleJws(jws(tx), otherRoot), /untrusted root/);
  assert.throws(() => verifyAppleJws(jws(tx), APPLE_ROOT_G3), /untrusted root/);
  assert.throws(() => verifyAppleJws(jws(tx, [plainLeaf, inter, root], 'plain'), root), /leaf/);
  assert.throws(() => verifyAppleJws(jws(tx, [leaf, inter, root], 'plain'), root), /signature/);
});

test('rejects expired certificates and garbage', () => {
  assert.throws(() => verifyAppleJws(jws(tx), root, new Date(Date.now() + 90 * 86_400_000)), /expired/);
  assert.throws(() => verifyAppleJws('a.b', root), JwsError);
  assert.throws(() => verifyAppleJws('e30.e30.AA', root), /x5c|alg/);
});

test('the pinned Apple root parses', () => {
  assert.match(APPLE_ROOT_G3, /BEGIN CERTIFICATE/);
});

import { generateKeyPairSync } from 'node:crypto';
import { verifyGoogleIdToken } from './jws.ts';

const g = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...(g.publicKey.export({ format: 'jwk' }) as { kty: string; n: string; e: string }), kid: 'k1' };
const want = { audience: 'https://relay.tryre.dev/v1/store/google/rtdn', email: 're-pro@re-for-resend.iam.gserviceaccount.com' };
const t0 = Math.floor(Date.now() / 1000);
const good = { iss: 'https://accounts.google.com', aud: want.audience, email: want.email, email_verified: true, iat: t0, exp: t0 + 3600 };
function idToken(claims: object, kid = 'k1', key = g.privateKey) {
  const h = Buffer.from(JSON.stringify({ alg: 'RS256', kid })).toString('base64url');
  const p = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${h}.${p}.${sign('sha256', Buffer.from(`${h}.${p}`), key).toString('base64url')}`;
}

test('google id token: accepts Pub/Sub push tokens for our audience and service account', () => {
  assert.equal(verifyGoogleIdToken(idToken(good), [jwk], want).email, want.email);
});

test('google id token: rejects other keys, audiences, accounts and expired tokens', () => {
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  assert.throws(() => verifyGoogleIdToken(idToken(good, 'k1', other), [jwk], want), /signature/);
  assert.throws(() => verifyGoogleIdToken(idToken(good, 'k2'), [jwk], want), /unknown key/);
  assert.throws(() => verifyGoogleIdToken(idToken({ ...good, aud: 'https://evil' }), [jwk], want), /audience/);
  assert.throws(() => verifyGoogleIdToken(idToken({ ...good, email: 'x@y.iam.gserviceaccount.com' }), [jwk], want), /email/);
  assert.throws(() => verifyGoogleIdToken(idToken({ ...good, email_verified: false }), [jwk], want), /email/);
  assert.throws(() => verifyGoogleIdToken(idToken({ ...good, exp: t0 - 600 }), [jwk], want), /expired/);
  assert.throws(() => verifyGoogleIdToken(idToken({ ...good, iss: 'https://evil' }), [jwk], want), /issuer/);
});
