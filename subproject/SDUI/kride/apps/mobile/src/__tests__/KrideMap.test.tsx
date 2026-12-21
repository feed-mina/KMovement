import React from 'react';
import { render } from '@testing-library/react-native';

// KrideTileMap uses hooks; these tests reset the module registry, which would give it a
// second copy of React. Its own behaviour is covered in KrideTileMap.test.tsx.
jest.mock('../components/KrideTileMap', () => ({
  __esModule: true,
  default: () => {
    const { View } = require('react-native');
    return <View testID="kride-tile-map" />;
  },
}));

describe('KrideMap', () => {
  afterEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    jest.unmock('react-native-maps');
    jest.unmock('expo-constants');
  });

  it('draws the key-free tile map instead of crashing when the native map module is unavailable', () => {
    jest.doMock('react-native-maps', () => {
      throw new Error('native module missing');
    });

    const KrideMap = require('../components/KrideMap').default;

    expect(render(<KrideMap />).getByTestId('kride-tile-map')).toBeTruthy();
  });

  it('renders the real map (not the fallback) inside Expo Go now that SDK 58 bundles react-native-maps', () => {
    // Expo Go (StoreClient) used to be short-circuited to the fallback text.
    // Since Expo Go 58 ships react-native-maps, the component must no longer
    // consult expo-constants and must render MapView whenever the module loads.
    jest.doMock('expo-constants', () => ({
      __esModule: true,
      default: { executionEnvironment: 'storeClient' },
      ExecutionEnvironment: { StoreClient: 'storeClient' },
    }));
    jest.doMock('react-native-maps', () => {
      const { View } = require('react-native');
      const MapView = (props: { children?: React.ReactNode }) => <View testID="mock-map-view">{props.children}</View>;
      return {
        __esModule: true,
        default: MapView,
        Marker: () => null,
        Polyline: () => null,
        PROVIDER_GOOGLE: 'google',
      };
    });

    const KrideMap = require('../components/KrideMap').default;
    const screen = render(<KrideMap />);

    expect(screen.getByTestId('mock-map-view')).toBeTruthy();
    expect(screen.queryByText(/지도/)).toBeNull();
  });

  it('does not crash at import time or render when expo-constants is unavailable', () => {
    jest.doMock('expo-constants', () => {
      throw new Error('expo-constants not linked');
    });
    jest.doMock('react-native-maps', () => {
      throw new Error('native module missing');
    });

    // componentMap imports KrideMap during app startup, so the module itself
    // must load even when expo-constants cannot be required.
    const KrideMap = require('../components/KrideMap').default;

    expect(render(<KrideMap />).getByTestId('kride-tile-map')).toBeTruthy();
  });

  describe('on Android', () => {
    // Fresh module registry per test (outer afterEach resets it), so read
    // Platform from the same registry KrideMap will load.
    let Platform: { OS: string };
    let originalOS: string;
    const mapsMock = () => {
      const { View } = require('react-native');
      const MapView = (props: { children?: React.ReactNode }) => <View testID="mock-map-view">{props.children}</View>;
      return { __esModule: true, default: MapView, Marker: () => null, Polyline: () => null, PROVIDER_GOOGLE: 'google' };
    };

    beforeEach(() => {
      Platform = require('react-native').Platform;
      originalOS = Platform.OS;
      Platform.OS = 'android';
    });
    afterEach(() => {
      Platform.OS = originalOS;
      delete process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
    });

    it('draws the tile map instead of mounting Google Maps when the build has no Maps key', () => {
      delete process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
      jest.doMock('react-native-maps', mapsMock);
      const KrideMap = require('../components/KrideMap').default;
      const screen = render(<KrideMap />);
      expect(screen.getByTestId('kride-tile-map')).toBeTruthy();
      expect(screen.queryByText('지도를 불러오지 못했어요')).toBeNull();
      expect(screen.queryByTestId('mock-map-view')).toBeNull();
    });

    it('draws the map when the build carries a Maps key', () => {
      process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY = 'test-key';
      jest.doMock('react-native-maps', mapsMock);
      const KrideMap = require('../components/KrideMap').default;
      expect(render(<KrideMap />).getByTestId('mock-map-view')).toBeTruthy();
    });
  });
});
