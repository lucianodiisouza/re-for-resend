// Notification actions must be listening before anything else, including in a background launch
// (src/features/push-actions.ts); then the normal expo-router entry.
import './src/features/push-actions';
import 'expo-router/entry';
