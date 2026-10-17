import { Hono, type Context } from 'hono';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

import { requireDevice, type Env } from '../auth.ts';
import { entitlement, installOf, registerInstall, savePurchase, setRevoked } from '../entitlement.ts';
import { env } from '../env.ts';
import { JwsError, verifyAppleJws } from '../jws.ts';
import { appleNotificationAction, hashId, PurchaseError, rtdnAction, type Rtdn, type StorePurchase } from '../pro.ts';
import { appleTransaction, verifyApple, verifyGoogle, verifyPubSubPush } from '../stores.ts';

// re: Pro for the app: register the install (starts or resumes the trial), verify and restore
// purchases. And the stores' server notifications, which is how refunds reach us.

const installId = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);
const teamHash = z.string().regex(/^[0-9a-f]{64}$/);
const google = z.object({ purchaseToken: z.string().min(10).max(4096), productId: z.string().max(200) });

export const pro = new Hono<Env>();
pro.use('/v1/entitlement', requireDevice);
pro.use('/v1/entitlement/*', requireDevice);
pro.use('/v1/purchases/*', requireDevice);

async function answer(c: Context<Env>, installHash: string, extra: Record<string, unknown> = {}) {
  const e = await entitlement(installHash);
  return e ? c.json({ ...e, ...extra }) : c.json({ error: 'install_unknown' }, 409);
}

const installFor = async (c: Context<Env>) => installOf(c.get('device').id);

pro.post('/v1/entitlement/install', async (c) => {
  const body = z.object({ installId, teamHashes: z.array(teamHash).max(20).default([]) }).parse(await c.req.json());
  const h = hashId(body.installId);
  await registerInstall(c.get('device').id, h, body.teamHashes);
  return answer(c, h);
});

pro.get('/v1/entitlement', async (c) => {
  const h = await installFor(c);
  return h ? answer(c, h) : c.json({ error: 'install_unknown' }, 409);
});

// One purchase from the app: verify with the store, save, link to this install.
async function claim(c: Context<Env>, verify: () => Promise<StorePurchase>) {
  const h = await installFor(c);
  if (!h) return c.json({ error: 'install_unknown' }, 409);
  try {
    const p = await verify();
    const row = await savePurchase(p, h);
    if (row.revoked_at) return c.json({ error: 'revoked' }, 422);
  } catch (e) {
    if (e instanceof PurchaseError) return c.json({ error: e.code }, e.status);
    throw e;
  }
  return answer(c, h);
}

pro.post('/v1/purchases/apple', async (c) => {
  const body = z.object({ signedTransaction: z.string().min(20).max(20_000) }).parse(await c.req.json());
  return claim(c, () => verifyApple(body.signedTransaction));
});

pro.post('/v1/purchases/google', async (c) => {
  const body = google.parse(await c.req.json());
  return claim(c, () => verifyGoogle(body.purchaseToken, body.productId));
});

// "Restaurar compra": everything the store lists for this Apple ID / Google account. Items that fail
// are skipped; the answer is the resulting entitlement plus how many were linked.
pro.post('/v1/purchases/restore', async (c) => {
  const body = z
    .object({ apple: z.array(z.string().min(20).max(20_000)).max(50).default([]), google: z.array(google).max(50).default([]) })
    .parse(await c.req.json());
  const h = await installFor(c);
  if (!h) return c.json({ error: 'install_unknown' }, 409);
  let restored = 0;
  const jobs = [
    ...body.apple.map((s) => () => verifyApple(s)),
    ...body.google.map((g) => () => verifyGoogle(g.purchaseToken, g.productId)),
  ];
  for (const job of jobs) {
    try {
      const row = await savePurchase(await job(), h);
      if (!row.revoked_at) restored++;
    } catch (e) {
      if (!(e instanceof PurchaseError)) throw e;
      if (e.status === 503) return c.json({ error: e.code }, 503);
    }
  }
  return answer(c, h, { restored });
});

// App Store Server Notifications v2. Same URL for Production and Sandbox. The body is a JWS signed by
// Apple, so no shared secret is needed; anything that does not verify gets 400.
pro.post('/v1/store/apple/notifications', async (c) => {
  const body = z.object({ signedPayload: z.string() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: 'invalid' }, 400);
  type N = { notificationType?: string; subtype?: string; data?: { bundleId?: string; signedTransactionInfo?: string } };
  let n: N;
  let p: StorePurchase | null = null;
  try {
    n = verifyAppleJws<N>(body.data.signedPayload);
    if (n.data?.bundleId !== env.APPLE_BUNDLE_ID) return c.json({ ok: true, ignored: 'bundle' });
    if (n.data.signedTransactionInfo) p = appleTransaction(n.data.signedTransactionInfo);
  } catch (e) {
    if (e instanceof JwsError) return c.json({ error: 'bad_signature' }, 400);
    if (e instanceof PurchaseError) return c.json({ ok: true, ignored: e.code }); // Another product.
    throw e;
  }
  const action = appleNotificationAction(n.notificationType);
  console.log('apple notification', n.notificationType, n.subtype ?? '', action);
  if (!p || action === 'ignore') return c.json({ ok: true });
  if (action === 'upsert') await savePurchase(p, null);
  else await setRevoked('apple', p.storeId, action === 'revoke');
  return c.json({ ok: true });
});

// Play real-time developer notifications, pushed by Pub/Sub with an ID token (subscription
// authentication) or to ?token=<GOOGLE_RTDN_TOKEN>. Voided purchases (refunds, chargebacks) are
// revoked; other one-time product events re-read the purchase.
const tokenMatches = (given: string | undefined) => {
  const a = Buffer.from(given ?? '');
  const b = Buffer.from(env.GOOGLE_RTDN_TOKEN ?? '');
  return b.length > 0 && a.length === b.length && timingSafeEqual(a, b);
};

pro.post('/v1/store/google/rtdn', async (c) => {
  if (!tokenMatches(c.req.query('token')) && !(await verifyPubSubPush(c.req.header('authorization')))) {
    return c.json({ error: 'unauthorized' }, 401);
  }
  const msg = z.object({ message: z.object({ data: z.string() }) }).safeParse(await c.req.json().catch(() => null));
  if (!msg.success) return c.json({ ok: true, ignored: 'shape' }); // 2xx so Pub/Sub does not retry junk.
  let n: Rtdn;
  try {
    n = JSON.parse(Buffer.from(msg.data.message.data, 'base64').toString('utf8'));
  } catch {
    return c.json({ ok: true, ignored: 'json' });
  }
  const a = rtdnAction(n, env.GOOGLE_PACKAGE_NAME);
  console.log('play rtdn', a.kind);
  if (a.kind === 'revoke') await setRevoked('google', a.token, true);
  if (a.kind === 'refresh') {
    try {
      await savePurchase(await verifyGoogle(a.token, a.productId), null);
    } catch (e) {
      if (!(e instanceof PurchaseError)) throw e;
      if (e.status === 503) return c.json({ error: e.code }, 503); // Let Pub/Sub retry later.
    }
  }
  return c.json({ ok: true });
});
