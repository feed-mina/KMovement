const mobilePackage = require('../../package.json');
const workspacePackage = require('../../../../package.json');

const REQUIRED_COMMUNITY_NATIVE_DEPENDENCIES = [
  '@react-native-async-storage/async-storage',
  '@react-native-community/slider',
  'expo-location',
  'expo-notifications',
  'expo-task-manager',
  'react-native-maps',
  'react-native-reanimated',
  'react-native-safe-area-context',
  'react-native-screens',
] as const;

describe('mobile native dependency manifest', () => {
  it.each(REQUIRED_COMMUNITY_NATIVE_DEPENDENCIES)(
    'declares %s in the app dependencies used by React Native autolinking',
    (packageName) => {
      expect(mobilePackage.dependencies).toHaveProperty(packageName);
    },
  );

  // These native packages are declared in both package.json files (see the
  // //mobileHoist note in the workspace root). Two different versions give pnpm
  // two copies of react-native and the app dies on startup, so the pairs must
  // stay identical instead of being pinned to one hard-coded number here.
  const HOISTED_NATIVE_DEPENDENCIES = [
    'react',
    'react-native',
    'react-native-reanimated',
    'react-native-safe-area-context',
    'react-native-screens',
    'react-native-worklets',
    'expo-router',
  ] as const;

  it.each(HOISTED_NATIVE_DEPENDENCIES)(
    'keeps the app and workspace %s versions aligned for hoisting',
    (packageName) => {
      expect(mobilePackage.dependencies[packageName]).toBeDefined();
      expect(mobilePackage.dependencies[packageName]).toBe(
        workspacePackage.dependencies[packageName],
      );
    },
  );

  it('pins the workspace react-native override to the app react-native version', () => {
    expect(workspacePackage.pnpm.overrides['react-native']).toBe(
      mobilePackage.dependencies['react-native'],
    );
    expect(workspacePackage.overrides['react-native']).toBe(
      mobilePackage.dependencies['react-native'],
    );
  });
});
