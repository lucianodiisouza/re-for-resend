import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PUBLIC_URL: z.url(),
  PORT: z.coerce.number().default(8787),
  EXPO_ACCESS_TOKEN: z.string().optional(),
  EXPO_PUSH_URL: z.url().default('https://exp.host/--/api/v2/push'),
});

export const env = schema.parse(process.env);
