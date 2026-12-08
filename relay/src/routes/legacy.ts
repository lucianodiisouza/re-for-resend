import { Hono } from 'hono';

// re: used to sell a Pro unlock; since it went free and open source everything is on for everyone.
// Builds from before that still ask about Pro, so every old entitlement and purchase route answers
// "pro" and those builds unlock too. Remove once those builds are gone.
const entitlement = () => {
  const now = new Date().toISOString();
  return { status: 'pro', pro: true, trial: { startedAt: now, endsAt: now, active: false }, purchase: null, serverTime: now };
};

export const legacy = new Hono();
legacy.get('/v1/entitlement', (c) => c.json(entitlement()));
legacy.post('/v1/entitlement/install', (c) => c.json(entitlement()));
legacy.post('/v1/purchases/restore', (c) => c.json({ ...entitlement(), restored: 0 }));
legacy.post('/v1/purchases/:store', (c) => c.json(entitlement()));
// Store notifications: acknowledge so Apple and Google stop retrying until they are turned off.
legacy.post('/v1/store/*', (c) => c.body(null, 200));
