// react-native-firebase can't resolve Firebase through SPM when pods link as static frameworks (which
// RNFB itself requires on Expo), so the Podfile opts out of SPM and uses the CocoaPods Firebase pods.
const { withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const LINE = '$RNFirebaseDisableSPM = true';

module.exports = (config) =>
  withDangerousMod(config, [
    'ios',
    (cfg) => {
      const file = path.join(cfg.modRequest.platformProjectRoot, 'Podfile');
      const podfile = fs.readFileSync(file, 'utf8');
      if (!podfile.includes(LINE)) fs.writeFileSync(file, `${LINE}\n${podfile}`);
      return cfg;
    },
  ]);
