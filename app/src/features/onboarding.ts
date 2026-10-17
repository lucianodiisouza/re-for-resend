import { prefs } from '@/lib/storage';

// Onboarding runs once per install, right after the first sign-in.
export const ONBOARDING_KEY = 'onboarding.done';
export const onboardingDone = () => prefs.get(ONBOARDING_KEY) === '1';
