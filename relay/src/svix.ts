import { createHmac, timingSafeEqual } from 'node:crypto';

// Resend signs webhooks the Svix way: HMAC-SHA256 over "id.timestamp.body" with the base64 part of
// the "whsec_..." secret. The header can carry several "v1,<sig>" entries (during secret rotation).

const TOLERANCE_S = 5 * 60;

export type SvixHeaders = { id: string | undefined; timestamp: string | undefined; signature: string | undefined };

export function sign(secret: string, id: string, timestamp: string, body: string) {
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  return createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64');
}

export function verify(secret: string, h: SvixHeaders, body: string, now = Date.now()) {
  if (!h.id || !h.timestamp || !h.signature) return false;
  const ts = Number(h.timestamp);
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > TOLERANCE_S) return false;
  const expected = Buffer.from(sign(secret, h.id, h.timestamp, body));
  return h.signature.split(' ').some((part) => {
    const [version, sig] = part.split(',');
    if (version !== 'v1' || !sig) return false;
    const given = Buffer.from(sig);
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
