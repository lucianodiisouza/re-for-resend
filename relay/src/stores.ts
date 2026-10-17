import { createPrivateKey, sign } from 'node:crypto';

import { env } from './env.ts';
import { verifyAppleJws, verifyGoogleIdToken, type Jwk } from './jws.ts';
import {
  fromAppleTransaction,
  fromGooglePurchase,
  PurchaseError,
  type AppleTransaction,
  type GoogleProductPurchase,
  type StorePurchase,
} from './pro.ts';

// Store clients: App Store Server API (ES256 JWT from the .p8 key) and Play Developer API (OAuth
// service account, RS256). Both keys come from env vars and never leave this process.

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');

function jwt(header: object, claims: object, key: string, alg: 'ES256' | 'RS256') {
  const input = `${b64(header)}.${b64(claims)}`;
  const k = createPrivateKey(key);
  const sig = alg === 'ES256' ? sign('sha256', Buffer.from(input), { key: k, dsaEncoding: 'ieee-p1363' }) : sign('sha256', Buffer.from(input), k);
  return `${input}.${sig.toString('base64url')}`;
}

const appleCfg = () => ({ bundleId: env.APPLE_BUNDLE_ID, productId: env.PRO_PRODUCT_ID, allowSandbox: env.APPLE_ALLOW_SANDBOX });

export const appleApiConfigured = () => !!(env.APPLE_KEY_ID && env.APPLE_ISSUER_ID && env.APPLE_PRIVATE_KEY);

function appleToken() {
  const iat = Math.floor(Date.now() / 1000);
  return jwt(
    { alg: 'ES256', kid: env.APPLE_KEY_ID, typ: 'JWT' },
    { iss: env.APPLE_ISSUER_ID, iat, exp: iat + 600, aud: 'appstoreconnect-v1', bid: env.APPLE_BUNDLE_ID },
    env.APPLE_PRIVATE_KEY!,
    'ES256',
  );
}

const APPLE_API = {
  Production: 'https://api.storekit.itunes.apple.com',
  Sandbox: 'https://api.storekit-sandbox.itunes.apple.com',
} as const;

// The current state of a transaction straight from Apple (catches a refund the app's copy predates).
async function appleLookup(transactionId: string, environment: string): Promise<AppleTransaction | null> {
  if (!appleApiConfigured()) return null;
  const base = APPLE_API[environment as keyof typeof APPLE_API];
  if (!base) return null;
  const res = await fetch(`${base}/inApps/v1/transactions/${encodeURIComponent(transactionId)}`, {
    headers: { Authorization: `Bearer ${appleToken()}` },
  });
  if (res.status === 404) throw new PurchaseError('invalid_transaction');
  if (!res.ok) {
    console.error('app store server api', res.status);
    return null; // The signed copy from the app was already verified; do not block on Apple being down.
  }
  const { signedTransactionInfo } = (await res.json()) as { signedTransactionInfo?: string };
  return signedTransactionInfo ? verifyAppleJws<AppleTransaction>(signedTransactionInfo) : null;
}

export async function verifyApple(signedTransaction: string): Promise<StorePurchase> {
  let tx: AppleTransaction;
  try {
    tx = verifyAppleJws<AppleTransaction>(signedTransaction);
  } catch {
    throw new PurchaseError('invalid_transaction');
  }
  const first = fromAppleTransaction(tx, appleCfg());
  const fresh = tx.transactionId ? await appleLookup(tx.transactionId, first.environment) : null;
  return fresh ? fromAppleTransaction(fresh, appleCfg()) : first;
}

export const appleTransaction = (jws: string) => fromAppleTransaction(verifyAppleJws<AppleTransaction>(jws), appleCfg());

// Google: access token cached until shortly before it expires.
let gToken: { value: string; until: number } | null = null;

async function googleToken() {
  if (gToken && gToken.until > Date.now()) return gToken.value;
  if (!env.GOOGLE_SERVICE_ACCOUNT) throw new PurchaseError('store_unavailable', 503);
  const sa = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT) as { client_email: string; private_key: string; token_uri?: string };
  const iat = Math.floor(Date.now() / 1000);
  const aud = sa.token_uri ?? 'https://oauth2.googleapis.com/token';
  const assertion = jwt(
    { alg: 'RS256', typ: 'JWT' },
    { iss: sa.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud, iat, exp: iat + 3600 },
    sa.private_key,
    'RS256',
  );
  const res = await fetch(aud, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!res.ok) {
    console.error('google oauth', res.status);
    throw new PurchaseError('store_unavailable', 503);
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  gToken = { value: json.access_token, until: Date.now() + (json.expires_in - 300) * 1000 };
  return gToken.value;
}

const playUrl = (productId: string, token: string) =>
  `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${env.GOOGLE_PACKAGE_NAME}` +
  `/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}`;

export async function verifyGoogle(purchaseToken: string, productId: string): Promise<StorePurchase> {
  if (productId !== env.PRO_PRODUCT_ID) throw new PurchaseError('wrong_product');
  const auth = { Authorization: `Bearer ${await googleToken()}` };
  const res = await fetch(playUrl(productId, purchaseToken), { headers: auth });
  if (res.status === 400 || res.status === 404 || res.status === 410) throw new PurchaseError('invalid_transaction');
  if (!res.ok) {
    console.error('play developer api', res.status);
    throw new PurchaseError('store_unavailable', 503);
  }
  const p = (await res.json()) as GoogleProductPurchase;
  const purchase = fromGooglePurchase(purchaseToken, productId, p, { productId: env.PRO_PRODUCT_ID });
  // Unacknowledged purchases are refunded by Google after 3 days; acknowledging twice is harmless.
  if (p.purchaseState === 0 && p.acknowledgementState === 0) {
    const ack = await fetch(`${playUrl(productId, purchaseToken)}:acknowledge`, { method: 'POST', headers: auth });
    if (!ack.ok) console.error('play acknowledge', ack.status);
  }
  return purchase;
}

// Pub/Sub push authentication: the subscription signs each push with an ID token for a service account
// (by default the one in GOOGLE_SERVICE_ACCOUNT) and the endpoint URL as audience.
let jwks: { keys: Jwk[]; until: number } | null = null;

async function googleKeys(force = false) {
  if (!force && jwks && jwks.until > Date.now()) return jwks.keys;
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!res.ok) throw new PurchaseError('store_unavailable', 503);
  const { keys } = (await res.json()) as { keys: Jwk[] };
  jwks = { keys, until: Date.now() + 3_600_000 };
  return keys;
}

export function rtdnServiceAccount() {
  if (env.GOOGLE_RTDN_SERVICE_ACCOUNT) return env.GOOGLE_RTDN_SERVICE_ACCOUNT;
  if (!env.GOOGLE_SERVICE_ACCOUNT) return null;
  return (JSON.parse(env.GOOGLE_SERVICE_ACCOUNT) as { client_email?: string }).client_email ?? null;
}

export async function verifyPubSubPush(authorization: string | undefined) {
  const token = authorization?.replace(/^Bearer\s+/i, '');
  const email = rtdnServiceAccount();
  if (!token || !email) return false;
  const want = { audience: `${env.PUBLIC_URL}/v1/store/google/rtdn`, email };
  for (const force of [false, true]) {
    try {
      verifyGoogleIdToken(token, await googleKeys(force), want);
      return true;
    } catch (e) {
      // A key rotation shows up as an unknown kid: refresh the key set once.
      if (!(e instanceof Error) || e.message !== 'unknown key' || force) return false;
    }
  }
  return false;
}
