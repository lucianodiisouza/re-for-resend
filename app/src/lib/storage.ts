// Small synchronous key-value store for preferences (theme, language).
// Backed by expo-sqlite's kv-store so it runs in Expo Go; swap for MMKV once we move to a dev build.
import Storage from 'expo-sqlite/kv-store';

export const prefs = {
  get(key: string): string | null {
    try {
      return Storage.getItemSync(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      Storage.setItemSync(key, value);
    } catch {
      // preferences are a convenience; failing to persist must not break the app
    }
  },
  remove(key: string) {
    try {
      Storage.removeItemSync(key);
    } catch {
      // same as set
    }
  },
  removeWhere(match: (key: string) => boolean) {
    try {
      for (const k of Storage.getAllKeysSync()) if (match(k)) Storage.removeItemSync(k);
    } catch {
      // same as set
    }
  },
};
