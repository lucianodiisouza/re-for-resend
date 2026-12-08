import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { Appearance, useColorScheme } from 'react-native';

import { track } from '@/lib/analytics';
import { prefs } from '@/lib/storage';
import { palettes, type Palette, type Scheme } from './tokens';

// Dark is the default; light and "system" are options in Settings.
export type ThemePref = 'dark' | 'light' | 'system';

const KEY = 'theme';

type ThemeValue = { t: Palette; scheme: Scheme; pref: ThemePref; setPref: (p: ThemePref) => void };

const ThemeContext = createContext<ThemeValue | null>(null);

function readPref(): ThemePref {
  const v = prefs.get(KEY);
  return v === 'light' || v === 'system' ? v : 'dark';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>(readPref);
  const scheme: Scheme = pref === 'system' ? (system === 'light' ? 'light' : 'dark') : pref;

  // Native UI the app does not draw (Android alert dialogs, iOS action sheets, pickers, the keyboard)
  // follows the app's theme instead of the system's.
  useLayoutEffect(() => {
    Appearance.setColorScheme(pref === 'system' ? 'auto' : pref);
  }, [pref]);

  const value = useMemo<ThemeValue>(
    () => ({
      t: palettes[scheme],
      scheme,
      pref,
      setPref: (p) => {
        track('theme_changed', { value: p });
        prefs.set(KEY, p);
        setPrefState(p);
      },
    }),
    [scheme, pref],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const v = useContext(ThemeContext);
  if (!v) throw new Error('useTheme outside ThemeProvider');
  return v;
}
