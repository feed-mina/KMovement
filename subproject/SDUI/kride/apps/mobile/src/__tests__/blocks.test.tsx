import { readFileSync } from 'fs';
import { join } from 'path';
import { inflateSync } from 'zlib';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { parseBlockModel, type BlockModel } from '../blocks/blockModel';
import { SAMPLE_GATE } from '../blocks/sampleBlocks';
import { buildBlockMesh } from '../blocks/blockMesh';
import {
  AUTO_SPIN, FOV_DEG, MAX_PITCH, MIN_PITCH, START_PITCH, START_YAW,
  cameraDistance, clampPitch, lookAt, multiply, orbitEye, perspective, project, viewMatrix,
} from '../blocks/blockCamera';
import { encodePng, rasterize, renderBlockPng, shade, toBase64 } from '../blocks/blockRaster';
import BlockViewerNative from '../components/BlockViewerNative';
import BlockPreviewNativeScreen from '../screens/BlockPreviewNativeScreen';
import TourExploreNativeScreen from '../screens/TourExploreNativeScreen';
import { BLOCK_BOOK_SCREEN, BLOCK_PREVIEW_SCREEN, WEB_ONLY_SCREENS } from '../screenPolicy';

const one: BlockModel = { id: 'one', name: '한 칸', size: [1, 1, 1], palette: ['#ff0000'], voxels: [[0, 0, 0, 0]] };
const two: BlockModel = { id: 'two', name: '두 칸', size: [2, 1, 1], palette: ['#ff0000', '#0000ff'], voxels: [[0, 0, 0, 0], [1, 0, 0, 1]] };

// 그림 만들기 함수는 진짜를 쓰되, 몇 번 불렸는지 세고 실패도 흉내 낼 수 있게 감싼다.
jest.mock('../blocks/blockRaster', () => {
  const actual = jest.requireActual('../blocks/blockRaster');
  return { ...actual, renderBlockPng: jest.fn(actual.renderBlockPng) };
});
const realRender = jest.requireActual('../blocks/blockRaster').renderBlockPng as typeof renderBlockPng;
const renderMock = renderBlockPng as unknown as jest.Mock;

beforeEach(() => { renderMock.mockReset(); renderMock.mockImplementation(realRender); });
afterEach(() => jest.restoreAllMocks());

describe('블록 자료 (웹과 같은 규칙)', () => {
  const web = join(__dirname, '../../../../../metadata-project/lib/blocks');
  const body = (file: string, skip: number) => readFileSync(file, 'utf8').split('\n').slice(skip).join('\n');
  it('웹의 블록 규칙 파일과 글자 하나까지 같다', () => {
    expect(body(join(__dirname, '../blocks/blockModel.ts'), 2)).toBe(readFileSync(join(web, 'blockModel.ts'), 'utf8'));
    expect(body(join(__dirname, '../blocks/sampleBlocks.ts'), 1)).toBe(readFileSync(join(web, 'sampleBlocks.ts'), 'utf8'));
    for (const file of ['blockCatalog.ts', 'artistBlockSets.ts', 'placeBlocks.ts']) {
      expect(body(join(__dirname, '../blocks', file), 1)).toBe(readFileSync(join(web, file), 'utf8'));
    }
  });
  it('전통 대문은 규칙 검사를 통과하고 16×11×10칸이다', () => {
    expect(parseBlockModel(JSON.parse(JSON.stringify(SAMPLE_GATE)))).toEqual(SAMPLE_GATE);
    expect(SAMPLE_GATE.size).toEqual([16, 11, 10]);
  });
});

describe('세모 만들기', () => {
  it('한 칸은 면 6개 = 꼭짓점 36개', () => {
    const mesh = buildBlockMesh(one);
    expect(mesh.vertexCount).toBe(36);
    expect(mesh.positions.length).toBe(108);
    expect(Math.min(...mesh.positions)).toBe(-0.5);
    expect(Math.max(...mesh.positions)).toBe(1);          // 바닥이 0, 꼭대기가 1
    expect(Array.from(mesh.colors.slice(0, 3))).toEqual([1, 0, 0]);
  });
  it('붙어 있는 두 칸은 맞닿은 면 2개를 빼서 꼭짓점 60개', () => {
    const mesh = buildBlockMesh(two);
    expect(mesh.vertexCount).toBe(60);
    // 맞닿은 자리(x = 0)에 서서 옆을 보는 면은 없다
    for (let i = 0; i < mesh.vertexCount; i += 6) {
      const xs = [0, 1, 2, 3, 4, 5].map((k) => mesh.positions[(i + k) * 3]);
      const inner = xs.every((x) => x === 0) && Math.abs(mesh.normals[i * 3]) === 1;
      expect(inner).toBe(false);
    }
  });
  it('모든 세모가 바깥을 향한다 (감긴 방향 = 면이 향하는 쪽)', () => {
    const mesh = buildBlockMesh(SAMPLE_GATE);
    const p = mesh.positions, n = mesh.normals;
    for (let i = 0; i < mesh.vertexCount; i += 3) {
      const a = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], b = [p[i * 3 + 3], p[i * 3 + 4], p[i * 3 + 5]], c = [p[i * 3 + 6], p[i * 3 + 7], p[i * 3 + 8]];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      expect(cross[0] * n[i * 3] + cross[1] * n[i * 3 + 1] + cross[2] * n[i * 3 + 2]).toBeCloseTo(1, 5);
    }
  });
  it('전통 대문: 숨은 면을 빼서 칸 수 × 36 보다 적고, 좌우 가운데가 0이다', () => {
    const mesh = buildBlockMesh(SAMPLE_GATE);
    expect(mesh.vertexCount % 6).toBe(0);
    expect(mesh.vertexCount).toBeGreaterThan(0);
    expect(mesh.vertexCount).toBeLessThan(SAMPLE_GATE.voxels.length * 36);
    const xs = Array.from(mesh.positions).filter((_v, i) => i % 3 === 0);
    expect(Math.min(...xs)).toBe(-8);
    expect(Math.max(...xs)).toBe(8);
    expect(mesh.height).toBe(11);
    expect(mesh.radius).toBeCloseTo(Math.hypot(16, 11, 10) / 2, 6);
  });
});

describe('카메라 계산', () => {
  it('처음 방향은 웹과 같은 (0.62, 0.42, 0.68) 쪽이다', () => {
    const eye = orbitEye(START_YAW, START_PITCH, 1, [0, 0, 0]);
    const len = Math.hypot(0.62, 0.42, 0.68);
    expect(eye[0]).toBeCloseTo(0.62 / len, 6);
    expect(eye[1]).toBeCloseTo(0.42 / len, 6);
    expect(eye[2]).toBeCloseTo(0.68 / len, 6);
  });
  it('거리는 웹과 같은 식, 기울기는 범위 안으로 자른다', () => {
    expect(cameraDistance(10)).toBeCloseTo((10 / Math.sin((17.5 * Math.PI) / 180)) * 1.1, 6);
    expect(FOV_DEG).toBe(35);
    expect(clampPitch(-1)).toBe(MIN_PITCH);
    expect(clampPitch(5)).toBe(MAX_PITCH);
    expect((2 * Math.PI) / AUTO_SPIN).toBeCloseTo(50, 6);   // 한 바퀴 50초
  });
  it('바라보는 곳은 화면 한가운데에 찍힌다', () => {
    const eye = orbitEye(0.7, 0.4, 30, [0, 5, 0]);
    const m = multiply(perspective(35, 1, 0.1, 200), lookAt(eye, [0, 5, 0]));
    const [x, y, z] = project(m, [0, 5, 0]);
    expect(x).toBeCloseTo(0, 5);
    expect(y).toBeCloseTo(0, 5);
    expect(z).toBeGreaterThan(-1);
    expect(z).toBeLessThan(1);
    // 위에 있는 점은 화면에서도 위, 카메라 오른쪽 점은 화면에서도 오른쪽
    expect(project(m, [0, 8, 0])[1]).toBeGreaterThan(0);
    const right = [Math.cos(0.7), 5, -Math.sin(0.7)] as [number, number, number];
    expect(project(m, right)[0]).toBeGreaterThan(0);
  });
  it('전통 대문의 모든 꼭짓점이 어느 쪽에서 봐도 화면 안에 들어온다', () => {
    const mesh = buildBlockMesh(SAMPLE_GATE);
    for (const yaw of [0, 1, 2, 3, 4, 5, START_YAW])
      for (const pitch of [MIN_PITCH, START_PITCH, 1, MAX_PITCH]) {
        const m = viewMatrix(yaw, pitch, mesh.radius, mesh.height, 1);
        for (let i = 0; i < mesh.vertexCount; i += 7) {
          const [x, y, z] = project(m, [mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]]);
          expect(Math.abs(x)).toBeLessThanOrEqual(1);
          expect(Math.abs(y)).toBeLessThanOrEqual(1);
          expect(Math.abs(z)).toBeLessThan(1);
        }
      }
  });
});

describe('그림으로 그리기 (기기 3D 기능 없이)', () => {
  const startView = (mesh: ReturnType<typeof buildBlockMesh>, yaw = START_YAW) =>
    viewMatrix(yaw, START_PITCH, mesh.radius, mesh.height, 1);
  it('한 칸은 처음 각도에서 면 3개(위·앞·옆)가 서로 다른 밝기로 보인다', () => {
    const mesh = buildBlockMesh(one);
    const image = rasterize(mesh, startView(mesh), 64, 64);
    const used = new Set(image.pixels);
    expect(used.has(0)).toBe(true);           // 바탕
    expect(used.size).toBe(4);                // 바탕 + 보이는 면 3개 (뒤쪽 면은 안 칠함)
    expect(image.palette[0]).toEqual([255, 255, 255]);
    expect(image.pixels[32 * 64 + 32]).not.toBe(0);   // 한가운데는 블록
  });
  it('위를 향한 면이 옆면보다 밝다 (웹과 같은 빛)', () => {
    const top = shade([1, 0, 0], [0, 1, 0]);
    const side = shade([1, 0, 0], [0, 0, -1]);
    expect(top[0]).toBeGreaterThan(side[0]);
    expect(shade([1, 1, 1], [0, 1, 0]).every((v) => v <= 255)).toBe(true);
  });
  it('가까운 칸이 먼 칸을 가린다 (깊이 비교)', () => {
    // 같은 색 번호의 두 칸이 앞뒤로 있을 때, 앞에서 보면 앞 칸 색만 보인다
    const front: BlockModel = { id: 'f', name: 'f', size: [1, 1, 3], palette: ['#ff0000', '#0000ff'], voxels: [[0, 0, 0, 1], [0, 0, 2, 0]] };
    const mesh = buildBlockMesh(front);
    const image = rasterize(mesh, viewMatrix(0, 0.08, mesh.radius, mesh.height, 1), 64, 64);
    const center = image.palette[image.pixels[32 * 64 + 32]];
    expect(center[0]).toBeGreaterThan(center[2]);   // 카메라 쪽(z 큰 쪽) 빨간 칸
  });
  it('전통 대문은 어느 쪽에서 봐도 그림 안에 다 들어온다 (가장자리는 바탕)', () => {
    const mesh = buildBlockMesh(SAMPLE_GATE);
    for (let k = 0; k < 8; k++) {
      const size = 96;
      const image = rasterize(mesh, startView(mesh, START_YAW + k * (Math.PI / 4)), size, size);
      for (let i = 0; i < size; i++) {
        expect(image.pixels[i]).toBe(0);
        expect(image.pixels[(size - 1) * size + i]).toBe(0);
        expect(image.pixels[i * size]).toBe(0);
        expect(image.pixels[i * size + size - 1]).toBe(0);
      }
      expect(Array.from(image.pixels).filter((p) => p !== 0).length).toBeGreaterThan(size * size * 0.15);
    }
  });
  it('PNG 파일 모양이 맞고, 풀면 칠한 칸이 그대로 나온다', () => {
    const mesh = buildBlockMesh(two);
    const image = rasterize(mesh, startView(mesh), 40, 30);
    const png = encodePng(image);
    expect(Array.from(png.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const view = new DataView(png.buffer);
    expect(view.getUint32(16)).toBe(40);
    expect(view.getUint32(20)).toBe(30);
    // 덩어리를 차례로 읽어 IDAT 를 푼다
    let p = 8; const idat: number[] = []; const types: string[] = [];
    while (p < png.length) {
      const len = view.getUint32(p);
      const type = String.fromCharCode(...png.slice(p + 4, p + 8));
      types.push(type);
      if (type === 'IDAT') idat.push(...png.slice(p + 8, p + 8 + len));
      p += 12 + len;
    }
    expect(types).toEqual(['IHDR', 'PLTE', 'IDAT', 'IEND']);
    const raw = inflateSync(Buffer.from(idat));
    expect(raw.length).toBe(41 * 30);
    for (let y = 0; y < 30; y++) {
      expect(raw[y * 41]).toBe(0);
      expect(Array.from(raw.subarray(y * 41 + 1, (y + 1) * 41))).toEqual(Array.from(image.pixels.subarray(y * 40, (y + 1) * 40)));
    }
  });
  it('64KB 가 넘는 그림도 여러 덩어리로 나눠 담는다', () => {
    const mesh = buildBlockMesh(SAMPLE_GATE);
    const image = rasterize(mesh, startView(mesh), 360, 360);
    const png = encodePng(image);
    const view = new DataView(png.buffer);
    let p = 8;
    while (p < png.length) {
      const len = view.getUint32(p);
      if (String.fromCharCode(...png.slice(p + 4, p + 8)) === 'IDAT') {
        expect(inflateSync(Buffer.from(png.slice(p + 8, p + 8 + len))).length).toBe(361 * 360);
      }
      p += 12 + len;
    }
  });
  it('base64 글자는 표준과 같다', () => {
    for (const bytes of [[], [1], [1, 2], [1, 2, 3], [255, 0, 128, 7], Array.from({ length: 20000 }, (_, i) => (i * 37) & 255)]) {
      expect(toBase64(Uint8Array.from(bytes))).toBe(Buffer.from(bytes).toString('base64'));
    }
  });
  it('그림 주소는 data:image/png 이다', () => {
    const mesh = buildBlockMesh(one);
    expect(renderBlockPng(mesh, startView(mesh), 16)).toMatch(/^data:image\/png;base64,iVBORw0KGgo/);
  });
});

describe('3D 보기 부품', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const tick = () => act(() => { jest.runOnlyPendingTimers(); });
  const uriOf = (slot: 0 | 1) => screen.getByTestId(`block-image-${slot}`).props.source.uri as string;
  const opacityOf = (slot: 0 | 1) => screen.getByTestId(`block-image-${slot}`).props.style.opacity;
  const load = (slot: 0 | 1) => fireEvent(screen.getByTestId(`block-image-${slot}`), 'load');

  it('기기 3D 부품(expo-gl)을 쓰지 않는다', () => {
    const source = readFileSync(join(__dirname, '../components/BlockViewerNative.tsx'), 'utf8');
    expect(source).not.toMatch(/from 'expo-gl'/);
  });
  it('처음에는 "그리는 중", 그림이 뜨면 "끌어서 돌려 보세요"가 된다', () => {
    render(<BlockViewerNative model={SAMPLE_GATE} />);
    expect(screen.getByTestId('block-hint').props.children).toBe('블록을 그리는 중…');
    expect(screen.getByTestId('block-rotate-left').props.accessibilityState?.disabled).toBe(true);
    tick();
    expect(uriOf(0)).toMatch(/^data:image\/png;base64,/);
    load(0);
    expect(screen.getByTestId('block-hint').props.children).toBe('끌어서 돌려 보세요');
    expect(screen.getByTestId('block-rotate-left').props.accessibilityState?.disabled).toBe(false);
  });
  it('▶ 를 누르면 새 그림을 뒤에 띄우고, 다 뜬 뒤에 앞으로 바꾼다 (깜빡임 없음)', () => {
    render(<BlockViewerNative model={one} />);
    tick(); load(0);
    const first = uriOf(0);
    fireEvent.press(screen.getByTestId('block-rotate-right'));
    tick();
    expect(uriOf(1)).not.toBe(first);
    expect(opacityOf(0)).toBe(1);        // 새 그림이 뜨기 전에는 앞 그림 그대로
    expect(opacityOf(1)).toBe(0);
    load(1);
    expect(opacityOf(1)).toBe(1);
    expect(opacityOf(0)).toBe(0);
    fireEvent.press(screen.getByTestId('block-rotate-left'));
    tick();
    expect(uriOf(0)).toBe(first);        // 왼쪽으로 한 번이면 제자리 그림
  });
  it('그림이 뜨는 중에 여러 번 눌러도 한 번만 더 그린다 (밀리지 않음)', () => {
    const spy = renderMock;
    render(<BlockViewerNative model={one} />);
    tick(); load(0);
    fireEvent.press(screen.getByTestId('block-rotate-right'));
    tick();
    expect(spy).toHaveBeenCalledTimes(2);
    fireEvent.press(screen.getByTestId('block-rotate-right'));
    fireEvent.press(screen.getByTestId('block-rotate-right'));
    tick();
    expect(spy).toHaveBeenCalledTimes(2);   // 아직 뜨는 중
    load(1);
    tick();
    expect(spy).toHaveBeenCalledTimes(3);   // 모아서 한 번
  });
  it('그림을 못 만들면 앞모습 그림으로 바꾸고 단추를 끈다', () => {
    renderMock.mockImplementation(() => { throw new Error('no memory'); });
    render(<BlockViewerNative model={SAMPLE_GATE} />);
    tick();
    expect(screen.getByTestId('block-hint').props.children).toBe('이 기기에서는 3D로 볼 수 없어 앞모습만 보여 드려요');
    expect(screen.getByTestId('block-flat')).toBeTruthy();
    expect(screen.getByTestId('block-rotate-left').props.accessibilityState?.disabled).toBe(true);
  });
  it('그림을 못 띄우면(이미지 오류) 앞모습 그림으로 바꾼다', () => {
    render(<BlockViewerNative model={one} />);
    tick();
    fireEvent(screen.getByTestId('block-image-0'), 'error');
    expect(screen.getByTestId('block-flat')).toBeTruthy();
  });
  it('화면을 나가면 더 그리지 않는다', () => {
    const spy = renderMock;
    const view = render(<BlockViewerNative model={one} />);
    view.unmount();
    tick();
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('미리보기 화면과 들어가는 길', () => {
  it('이름과 칸 수·크기·색 수를 보여 주고 홈으로 간다', () => {
    const onHome = jest.fn();
    render(<BlockPreviewNativeScreen onHome={onHome} />);
    expect(screen.getByText('전통 대문')).toBeTruthy();
    expect(screen.getByText(`${SAMPLE_GATE.voxels.length.toLocaleString('ko-KR')}칸`)).toBeTruthy();
    expect(screen.getByText('가로 16 · 높이 11 · 깊이 10칸')).toBeTruthy();
    expect(screen.getByText(`${SAMPLE_GATE.palette.length}가지`)).toBeTruthy();
    fireEvent.press(screen.getByText('홈으로'));
    expect(onHome).toHaveBeenCalled();
  });
  it('미리보기와 도감은 "웹에서만" 목록에 없고, 탐색 화면 아래 단추로 도감에 들어간다', async () => {
    expect(BLOCK_PREVIEW_SCREEN).toBe('BLOCK_PREVIEW');
    expect(WEB_ONLY_SCREENS[BLOCK_PREVIEW_SCREEN]).toBeUndefined();
    expect(WEB_ONLY_SCREENS[BLOCK_BOOK_SCREEN]).toBeUndefined();
    const originalFetch = global.fetch;
    global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: [] }) })) as unknown as typeof fetch;
    const go = jest.fn();
    render(<TourExploreNativeScreen apiBase="https://api.example" onNavigate={go} />);
    fireEvent.press(await screen.findByText('성지에서 블록 받기 · 내 성지 도감'));
    expect(go).toHaveBeenCalledWith('/BLOCK_BOOK');
    global.fetch = originalFetch;
  });
});
