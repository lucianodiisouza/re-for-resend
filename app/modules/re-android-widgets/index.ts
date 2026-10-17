import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

// Android home-screen widgets (Glance). The module only exists in Android builds; elsewhere (iOS, Expo
// Go, web) the storage is null and src/features/widgets.ts uses the iOS App Group instead.
type ReWidgetsModule = {
  getSummary(): string | null;
  setSummary(json: string): Promise<void>;
  clear(): Promise<void>;
};

const native = Platform.OS === 'android' ? requireOptionalNativeModule<ReWidgetsModule>('ReWidgets') : null;

// Same interface as the App Group storage; writes also redraw every placed widget.
export const androidWidgetStorage = native && {
  get: () => native.getSummary(),
  set: (json: string) => void native.setSummary(json),
  remove: () => void native.clear(),
};
