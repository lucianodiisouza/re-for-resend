import { z } from 'zod';

// Secrets that hold a PEM or a JSON file may come raw or base64 encoded (easier in env var UIs).
const blob = z
  .string()
  .optional()
  .transform((v) => {
    const t = v?.trim();
    if (!t) return undefined;
    return t.startsWith('-----') || t.startsWith('{') ? t : Buffer.from(t, 'base64').toString('utf8');
  });

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PUBLIC_URL: z.url(),
  PORT: z.coerce.number().default(8787),
  EXPO_ACCESS_TOKEN: z.string().optional(),
  EXPO_PUSH_URL: z.url().default('https://exp.host/--/api/v2/push'),
  PRO_PRODUCT_ID: z.string().default('dev.oprimo.re.pro'),
  APPLE_BUNDLE_ID: z.string().default('dev.oprimo.re'),
  // Sandbox covers TestFlight and Xcode builds; only our bundle can produce those transactions.
  APPLE_ALLOW_SANDBOX: z.stringbool().default(true),
  // App Store Server API (optional: without it, Apple purchases are checked from the signed JWS only).
  APPLE_KEY_ID: z.string().optional(),
  APPLE_ISSUER_ID: z.string().optional(),
  APPLE_PRIVATE_KEY: blob,
  GOOGLE_PACKAGE_NAME: z.string().default('dev.oprimo.re'),
  // Play Developer API service account JSON. Without it Google purchases answer 503.
  GOOGLE_SERVICE_ACCOUNT: blob,
  // Play real-time developer notifications come by Pub/Sub push, authenticated either by an ID token
  // for this service account (default: the one in GOOGLE_SERVICE_ACCOUNT) or by this secret in the URL.
  GOOGLE_RTDN_SERVICE_ACCOUNT: z.string().optional(),
  GOOGLE_RTDN_TOKEN: z.string().optional(),
});

export const env = schema.parse(process.env);
