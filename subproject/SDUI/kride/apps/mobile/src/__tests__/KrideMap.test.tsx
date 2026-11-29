import React from 'react';
import { render } from '@testing-library/react-native';

describe('KrideMap', () => {
  afterEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    jest.unmock('react-native-maps');
    jest.unmock('expo-constants');
  });

  it('renders a fallback instead of crashing when the native map module is unavailable', () => {
    jest.doMock('react-native-maps', () => {
      throw new Error('native module missing');
    });

    const KrideMap = require('../components/KrideMap').default;

    expect(render(<KrideMap />).getByText('지도를 불러오지 못했습니다.')).toBeTruthy();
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

    expect(render(<KrideMap />).getByText('지도를 불러오지 못했습니다.')).toBeTruthy();
  });
});
