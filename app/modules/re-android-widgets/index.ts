import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

// Android home-screen widgets (Glance). The module only exists in Android dev/release builds; elsewhere
// (iOS, Expo Go, web) these calls do nothing.
type ReWidgetsModule = {
  setSummary(json: string): Promise<void>;
  clear(): Promise<void>;
};

const native = Platform.OS === 'android' ? requireOptionalNativeModule<ReWidgetsModule>('ReWidgets') : null;

export const androidWidgetsAvailable = !!native;

export async function setAndroidWidgetSummary(json: string) {
  await native?.setSummary(json);
}

export async function clearAndroidWidgets() {
  await native?.clear();
}
