import { useSegments } from 'expo-router';
import { useEffect } from 'react';

import { useAuth } from '@/auth/auth';
import { useLang, useLangPref } from '@/i18n';
import { screen, setContext, teamHash } from '@/lib/analytics';
import { useTheme } from '@/theme/theme';

// Screen views by route template, plus the context every event carries (team, language, theme).
export function AnalyticsBridge() {
  const segments = useSegments();
  const { status, limited, teams, team } = useAuth();
  const lang = useLang();
  const langPref = useLangPref();
  const { scheme, pref } = useTheme();

  // "(tabs)/email/[id]" → "/email/[id]": groups dropped, dynamic segments kept as placeholders.
  const route = '/' + segments.filter((s) => !s.startsWith('(')).join('/');
  useEffect(() => {
    screen(route);
  }, [route]);

  useEffect(() => {
    setContext({
      signed_in: status === 'signedIn',
      scope: status !== 'signedIn' ? null : limited ? 'emails_send' : 'full_access',
      team_count: teams.length,
      lang,
      lang_pref: langPref,
      theme: scheme,
      theme_pref: pref,
    });
  }, [status, limited, teams.length, lang, langPref, scheme, pref]);

  useEffect(() => {
    if (!team) return setContext({ team_hash: null });
    let live = true;
    teamHash(team).then((h) => live && setContext({ team_hash: h }));
    return () => {
      live = false;
    };
  }, [team]);

  return null;
}
