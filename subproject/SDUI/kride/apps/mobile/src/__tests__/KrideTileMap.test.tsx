import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import KrideTileMap, { fitZoom, layoutTiles, project, tileUrl, TILE_SIZE } from '../components/KrideTileMap';

const course = [
  { id: 'a', name: '경복궁', lat: 37.5796, lng: 126.977 },
  { id: 'b', name: '북촌', lat: 37.5826, lng: 126.9836 },
  { id: 'c', name: '명동', lat: 37.5637, lng: 126.9827 },
];

const layoutEvent = { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 300 } } };

describe('KrideTileMap maths', () => {
  it('projects Seoul City Hall onto the right zoom-12 tile', () => {
    const { x, y } = project(37.5665, 126.978, 12);
    // Known OSM tile for central Seoul at z12 is x=3492, y=1586.
    expect(Math.floor(x / TILE_SIZE)).toBe(3492);
    expect(Math.floor(y / TILE_SIZE)).toBe(1586);
  });

  it('zooms out until every pin fits, and stays close for one pin', () => {
    expect(fitZoom([course[0]], 360, 300)).toBe(15);
    const z = fitZoom(course, 360, 300);
    expect(z).toBeGreaterThanOrEqual(13);
    expect(z).toBeLessThanOrEqual(15);
    expect(fitZoom([{ lat: 37.56, lng: 126.97 }, { lat: 35.1, lng: 129.04 }], 360, 300)).toBe(10);
  });

  it('covers the whole box with tiles and keeps every pin inside it', () => {
    const { tiles, points } = layoutTiles(course, [37.5665, 126.978], 360, 300);
    expect(tiles.length).toBeGreaterThanOrEqual(4);
    expect(tiles.every((t) => t.uri.startsWith('https://tile.openstreetmap.org/'))).toBe(true);
    for (const p of points) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(360);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(300);
    }
    expect(tileUrl(12, 3492, 1586)).toBe('https://tile.openstreetmap.org/12/3492/1586.png');
  });
});

describe('KrideTileMap', () => {
  it('draws numbered pins and the route between them once it knows its size', () => {
    const screen = render(<KrideTileMap markers={course} />);
    act(() => { fireEvent(screen.getByTestId('kride-tile-map'), 'layout', layoutEvent); });
    expect(screen.getAllByTestId('kride-tile-pin')).toHaveLength(3);
    expect(screen.getAllByTestId('kride-tile-route')).toHaveLength(2);
    expect(screen.getByLabelText('1번 경복궁')).toBeTruthy();
    expect(screen.getByText('© OpenStreetMap')).toBeTruthy();
    expect(screen.queryByText('지도를 불러오지 못했어요')).toBeNull();
  });

  it('shows the notice only when every tile fails to load', () => {
    const screen = render(<KrideTileMap markers={course} />);
    act(() => { fireEvent(screen.getByTestId('kride-tile-map'), 'layout', layoutEvent); });
    const images = screen.UNSAFE_getAllByType(require('react-native').Image);
    act(() => { images.forEach((image: any) => image.props.onError()); });
    expect(screen.getByText('지도를 불러오지 못했어요')).toBeTruthy();
  });
});
