import { env } from './env.ts';
import { HookCache } from './limits.ts';

// One cache for the process: the hook handler fills it, the routes and the cleanup job that change a
// signing secret or remove subscriptions drop what they touched.
export const hookCache = new HookCache(env.HOOK_CACHE_SECONDS * 1000);
