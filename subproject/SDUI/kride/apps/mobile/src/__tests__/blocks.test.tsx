import { readFileSync } from 'fs';
import { join } from 'path';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { parseBlockModel, type BlockModel } from '../blocks/blockModel';
import { SAMPLE_GATE } from '../blocks/sampleBlocks';
import { buildBlockMesh } from '../blocks/blockMesh';
import {
  AUTO_SPIN, FOV_DEG, MAX_PITCH, MIN_PITCH, START_PITCH, START_YAW,
  cameraDistance, clampPitch, lookAt, multiply, orbitEye, perspective, project, viewMatrix,
} from '../blocks/blockCamera';
import BlockViewerNative from '../components/BlockViewerNative';
import BlockPreviewNativeScreen from '../screens/BlockPreviewNativeScreen';
import { WebOnlyScreen } from '../screens/NoticeScreens';
import { BLOCK_PREVIEW_SCREEN, WEB_ONLY_SCREENS } from '../screenPolicy';

// 시험에서는 진짜 그리기 화면이 없다. 가짜 GLView 가 onContextCreate 를 불러 주고, 부른 그리기 명령을 적어 둔다.
const mockGl = { calls: [] as Array<[string, ...unknown[]]>, fail: false, frames: [] as Array<(t: number) => void> };
jest.mock('expo-gl', () => {
  const React = require('react');
  return {
    GLView: ({ onContextCreate }: { onContextCreate: (gl: unknown) => void }) => {
      React.useEffect(() => {
        const names = ['attachShader', 'linkProgram', 'useProgram', 'shaderSource', 'compileShader', 'bindBuffer', 'bufferData',
          'enableVertexAttribArray', 'vertexAttribPointer', 'viewport', 'enable', 'clearColor', 'clear', 'uniformMatrix4fv',
          'drawArrays', 'endFrameEXP'];
        const gl: Record<string, unknown> = {
          VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4, ARRAY_BUFFER: 5, STATIC_DRAW: 6, FLOAT: 7,
          DEPTH_TEST: 8, CULL_FACE: 9, COLOR_BUFFER_BIT: 16, DEPTH_BUFFER_BIT: 32, TRIANGLES: 10,
          drawingBufferWidth: 600, drawingBufferHeight: 600,
          createShader: () => (mockGl.fail ? null : {}),
          createProgram: () => ({}), createBuffer: () => ({}),
          getShaderParameter: () => true, getProgramParameter: () => true,
          getAttribLocation: () => 0, getUniformLocation: () => ({}),
        };
        for (const name of names) gl[name] = (...args: unknown[]) => { mockGl.calls.push([name, ...args]); };
        onContextCreate(gl);
      }, []);
      return null;   // 그림 자체는 시험하지 않는다. 불린 그리기 명령만 본다.
    },
  };
});

const one: BlockModel = { id: 'one', name: '한 칸', size: [1, 1, 1], palette: ['#ff0000'], voxels: [[0, 0, 0, 0]] };
const two: BlockModel = { id: 'two', name: '두 칸', size: [2, 1, 1], palette: ['#ff0000', '#0000ff'], voxels: [[0, 0, 0, 0], [1, 0, 0, 1]] };

beforeEach(() => {
  mockGl.calls = []; mockGl.fail = false; mockGl.frames = [];
  jest.spyOn(global, 'requestAnimationFrame').mockImplementation((cb) => { mockGl.frames.push(cb as (t: number) => void); return mockGl.frames.length; });
  jest.spyOn(global, 'cancelAnimationFrame').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());
const runFrame = (time: number) => { const cb = mockGl.frames.shift(); if (cb) cb(time); };
const draws = () => mockGl.calls.filter(([name]) => name === 'drawArrays');
const lastMatrix = () => Array.from(mockGl.calls.filter(([name]) => name === 'uniformMatrix4fv').pop()![3] as Float32Array);

describe('블록 자료 (웹과 같은 규칙)', () => {
  const web = join(__dirname, '../../../../../metadata-project/lib/blocks');
  const body = (file: string, skip: number) => readFileSync(file, 'utf8').split('\n').slice(skip).join('\n');
  it('웹의 블록 규칙 파일과 글자 하나까지 같다', () => {
    expect(body(join(__dirname, '../blocks/blockModel.ts'), 2)).toBe(readFileSync(join(web, 'blockModel.ts'), 'utf8'));
    expect(body(join(__dirname, '../blocks/sampleBlocks.ts'), 1)).toBe(readFileSync(join(web, 'sampleBlocks.ts'), 'utf8'));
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

describe('3D 보기 부품', () => {
  it('그리기가 준비되면 "끌어서 돌려 보세요"가 뜨고 꼭짓점 수만큼 그린다', () => {
    render(<BlockViewerNative model={SAMPLE_GATE} />);
    expect(screen.getByTestId('block-hint').props.children).toBe('끌어서 돌려 보세요');
    runFrame(16);
    expect(draws()).toHaveLength(1);
    expect(draws()[0][3]).toBe(buildBlockMesh(SAMPLE_GATE).vertexCount);
    expect(mockGl.calls.some(([name]) => name === 'endFrameEXP')).toBe(true);
    expect(lastMatrix().every(Number.isFinite)).toBe(true);
  });
  it('저절로 돌 때는 매번 다시 그리고, 멈춰 있으면 다시 그리지 않는다', () => {
    render(<BlockViewerNative model={one} autoRotate={false} />);
    runFrame(16); runFrame(32); runFrame(48);
    expect(draws()).toHaveLength(1);                       // 가만히 있으면 한 번만
    mockGl.calls = []; mockGl.frames = [];
    render(<BlockViewerNative model={one} />);
    runFrame(16); const first = lastMatrix();
    runFrame(1016); runFrame(2016);
    expect(draws()).toHaveLength(3);
    expect(lastMatrix()).not.toEqual(first);
  });
  it('▶ 를 누르면 방향이 바뀌어 다시 그리고, 저절로 도는 것은 멈춘다', () => {
    render(<BlockViewerNative model={one} />);
    runFrame(16); const before = lastMatrix();
    fireEvent.press(screen.getByTestId('block-rotate-right'));
    runFrame(32);
    expect(draws()).toHaveLength(2);
    expect(lastMatrix()).not.toEqual(before);
    runFrame(1032); runFrame(2032);
    expect(draws()).toHaveLength(2);
    fireEvent.press(screen.getByTestId('block-rotate-left'));
    runFrame(3032);
    lastMatrix().forEach((value, i) => expect(value).toBeCloseTo(before[i], 5));   // 왼쪽으로 한 번이면 제자리
  });
  it('3D를 못 쓰는 기기에서는 앞모습 그림으로 바꾸고 단추를 끈다', () => {
    mockGl.fail = true;
    render(<BlockViewerNative model={SAMPLE_GATE} />);
    expect(screen.getByTestId('block-hint').props.children).toBe('이 기기에서는 3D로 볼 수 없어 앞모습만 보여 드려요');
    expect(screen.getByTestId('block-flat')).toBeTruthy();
    expect(draws()).toHaveLength(0);
    expect(screen.getByTestId('block-rotate-left').props.accessibilityState?.disabled).toBe(true);
  });
  it('화면을 나가면 그리기를 멈춘다', () => {
    const view = render(<BlockViewerNative model={one} />);
    runFrame(16);
    view.unmount();
    runFrame(32);
    expect(draws()).toHaveLength(1);
    expect(global.cancelAnimationFrame).toHaveBeenCalled();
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
  it('미리보기는 "웹에서만" 목록에 없고, 성지 탐색 안내에만 들어가는 단추가 생긴다', () => {
    expect(BLOCK_PREVIEW_SCREEN).toBe('BLOCK_PREVIEW');
    expect(WEB_ONLY_SCREENS[BLOCK_PREVIEW_SCREEN]).toBeUndefined();
    const go = jest.fn();
    const view = render(<WebOnlyScreen title="성지 탐색" webUrl="" onHome={jest.fn()} onBlockPreview={go} />);
    fireEvent.press(screen.getByTestId('web-only-block-preview'));
    expect(go).toHaveBeenCalled();
    view.unmount();
    render(<WebOnlyScreen title="혜택함" webUrl="" onHome={jest.fn()} />);
    expect(screen.queryByTestId('web-only-block-preview')).toBeNull();
  });
});
