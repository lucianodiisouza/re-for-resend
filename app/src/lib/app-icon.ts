import { requireOptionalNativeModule } from 'expo';
import { useSyncExternalStore } from 'react';

// Home screen icon (reference: lt-AppIcon). A · Wordmark is the default and always available; B · Lima and
// C · Sinal are re: Pro. The native names match the expo-alternate-app-icons entries in app.json.
// The module is optional so Expo Go, which does not ship it, keeps working with the default icon only.

type Native = {
  supportsAlternateIcons: boolean;
  setAlternateAppIcon(name: string | null): Promise<string | null>;
  getAppIconName(): string | null;
};

const native = requireOptionalNativeModule<Native>('ExpoAlternateAppIcons');

export type AppIcon = 'A' | 'B' | 'C';

const NATIVE: Record<AppIcon, string | null> = { A: null, B: 'Lima', C: 'Sinal' };

export const APP_ICONS: { key: AppIcon; name: string; art: number }[] = [
  { key: 'A', name: 'Wordmark', art: require('../../assets/images/icon.png') },
  { key: 'B', name: 'Lima', art: require('../../assets/images/icon-b.png') },
  { key: 'C', name: 'Sinal', art: require('../../assets/images/icon-c.png') },
];

export const canChangeIcon = !!native?.supportsAlternateIcons;

export function currentIcon(): AppIcon {
  const name = native?.getAppIconName() ?? null;
  return (Object.keys(NATIVE) as AppIcon[]).find((k) => NATIVE[k] === name) ?? 'A';
}

const listeners = new Set<() => void>();

export async function setAppIcon(icon: AppIcon) {
  if (!native || currentIcon() === icon) return;
  await native.setAlternateAppIcon(NATIVE[icon]);
  listeners.forEach((fn) => fn());
}

export function useAppIcon() {
  return useSyncExternalStore((fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, currentIcon);
}
