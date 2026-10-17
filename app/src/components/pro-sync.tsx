import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/auth/auth';
import { refreshPro } from '@/features/pro';

// Keeps the plan current: the relay's answer on sign-in, team added or switched, and when the app comes
// back to the foreground (throttled). When the trial ends the relay pauses the advanced alert rules on
// its own and keeps them stored, so they come back as they were after a purchase.
export function ProSync() {
  const { teams } = useAuth();
  const key = teams.join(',');

  useEffect(() => {
    void refreshPro(true);
  }, [key]);

  useEffect(() => {
    const s = AppState.addEventListener('change', (st) => st === 'active' && void refreshPro());
    return () => s.remove();
  }, []);

  return null;
}
