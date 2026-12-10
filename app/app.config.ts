import type { ExpoConfig } from 'expo/config';

// Every identifier that ties a build to an account comes from env, with the official re: values as
// defaults. A fork sets these (in .env.local or as EAS environment variables) to build and ship its own
// app; see CONTRIBUTING.md at the repository root.
const env = process.env;
const BUNDLE_ID = env.APP_BUNDLE_ID ?? 'dev.oprimo.re';
const APP_GROUP = `group.${BUNDLE_ID}`;
const APPLE_TEAM_ID = env.APPLE_TEAM_ID ?? 'TJ7XUV6VQ9';
const EAS_PROJECT_ID = env.EAS_PROJECT_ID ?? '47483604-b6a8-49e8-8b66-2570abb6a91d';
const EAS_OWNER = env.EAS_OWNER ?? 'lucianodiisouza';
// Required by expo-notifications on Android. Not in git: EAS writes it from the file variable
// GOOGLE_SERVICES_JSON; locally, put your own at app/google-services.json.
const GOOGLE_SERVICES_JSON = env.GOOGLE_SERVICES_JSON ?? './google-services.json';

const config: ExpoConfig = {
  name: env.APP_NAME ?? 're:',
  slug: 're-app',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: env.APP_SCHEME ?? 're',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: BUNDLE_ID,
    supportsTablet: true,
    infoPlist: {
      NSSupportsLiveActivities: true,
    },
    appleTeamId: APPLE_TEAM_ID,
    config: {
      usesNonExemptEncryption: false,
    },
    entitlements: {
      'com.apple.developer.usernotifications.time-sensitive': true,
      // The widget extension, Siri/Shortcuts and src/features/widgets.tsx derive the group from here.
      'com.apple.security.application-groups': [APP_GROUP],
    },
  },
  android: {
    package: BUNDLE_ID,
    allowBackup: false,
    adaptiveIcon: {
      backgroundColor: '#111113',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    permissions: ['android.permission.USE_BIOMETRIC', 'android.permission.USE_FINGERPRINT'],
    googleServicesFile: GOOGLE_SERVICES_JSON,
  },
  web: {
    output: 'static',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    [
      'expo-build-properties',
      {
        android: {
          // Glance pulls WorkManager 2.7.1 (Room 2.2.5), whose keep rules
          // don't cover R8 full mode: the generated WorkDatabase_Impl loses
          // its constructor and the release build crashes on launch.
          extraProguardRules:
            '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
        },
      },
    ],
    [
      'expo-splash-screen',
      {
        backgroundColor: '#0B0B0C',
        image: './assets/images/splash-blank.png',
        imageWidth: 8,
      },
    ],
    'expo-sqlite',
    'expo-localization',
    [
      'expo-notifications',
      {
        icon: './assets/images/notification-icon.png',
        color: '#111113',
      },
    ],
    'expo-font',
    'expo-secure-store',
    // Photos are picked to attach to an email (the system picker, no library access needed). No camera.
    [
      'expo-image-picker',
      {
        photosPermission: 'O re: abre suas fotos só quando você escolhe uma para anexar a um email.',
        cameraPermission: false,
        microphonePermission: false,
      },
    ],
    [
      'expo-local-authentication',
      {
        faceIDPermission:
          'O re: usa o Face ID para abrir o app e confirmar ações destrutivas, se você ligar isso em Ajustes.',
      },
    ],
    [
      'expo-alternate-app-icons',
      [
        {
          name: 'Lima',
          ios: './assets/images/icon-b.png',
          android: {
            foregroundImage: './assets/images/android-icon-b-foreground.png',
            backgroundColor: '#E8FF59',
          },
        },
        {
          name: 'Sinal',
          ios: './assets/images/icon-c.png',
          android: {
            foregroundImage: './assets/images/android-icon-c-foreground.png',
            backgroundColor: '#111113',
          },
        },
      ],
    ],
    '@bacons/apple-targets',
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
    inlineModules: {
      watchedDirectories: ['native'],
    },
  },
  extra: {
    router: {
      asyncRoutes: {
        web: true,
      },
    },
    eas: {
      projectId: EAS_PROJECT_ID,
    },
  },
  owner: EAS_OWNER,
};

export default config;
