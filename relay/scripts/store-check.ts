// Checks that the store credentials in env authenticate, with lookups that must come back "not found".
import { env } from '../src/env.ts';
import { PurchaseError } from '../src/pro.ts';
import { appleApiConfigured, verifyGoogle } from '../src/stores.ts';
import { createPrivateKey, sign } from 'node:crypto';

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
if (appleApiConfigured()) {
  const iat = Math.floor(Date.now() / 1000);
  const input = `${b64({ alg: 'ES256', kid: env.APPLE_KEY_ID, typ: 'JWT' })}.${b64({ iss: env.APPLE_ISSUER_ID, iat, exp: iat + 600, aud: 'appstoreconnect-v1', bid: env.APPLE_BUNDLE_ID })}`;
  const sig = sign('sha256', Buffer.from(input), { key: createPrivateKey(env.APPLE_PRIVATE_KEY!), dsaEncoding: 'ieee-p1363' }).toString('base64url');
  for (const host of ['api.storekit.itunes.apple.com', 'api.storekit-sandbox.itunes.apple.com']) {
    const res = await fetch(`https://${host}/inApps/v1/transactions/1000000000000000`, { headers: { Authorization: `Bearer ${input}.${sig}` } });
    console.log('apple', host, res.status, res.status === 401 ? 'KEY REJECTED' : 'key accepted');
  }
} else console.log('apple: not configured');
if (env.GOOGLE_SERVICE_ACCOUNT) {
  try {
    await verifyGoogle('not-a-real-token-0000000000', env.PRO_PRODUCT_ID);
  } catch (e) {
    console.log('google', e instanceof PurchaseError ? e.code : e);
  }
} else console.log('google: not configured');
process.exit(0);
