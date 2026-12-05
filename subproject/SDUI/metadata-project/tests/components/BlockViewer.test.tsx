import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import BlockViewer from '@/components/blocks/BlockViewer';
import BlockFlatPreview from '@/components/blocks/BlockFlatPreview';
import BlockPreviewScreen from '@/components/plugins/travel/BlockPreviewScreen';
import { SAMPLE_GATE } from '@/lib/blocks/sampleBlocks';

const mockThree = { rendererDisposed: 0, meshes: [] as Array<{ rotation: { y: number }; count: number }>, controls: [] as Array<{ autoRotate: boolean }> };

jest.mock('three', () => {
    class Vector3 {
        constructor(public x = 0, public y = 0, public z = 0) {}
        set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this; }
        copy(v: Vector3) { return this.set(v.x, v.y, v.z); }
        add(v: Vector3) { return this.set(this.x + v.x, this.y + v.y, this.z + v.z); }
        normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; return this.set(this.x / l, this.y / l, this.z / l); }
        multiplyScalar(s: number) { return this.set(this.x * s, this.y * s, this.z * s); }
    }
    class Disposable { dispose = jest.fn(); }
    return {
        __esModule: true,
        SRGBColorSpace: 'srgb',
        Vector3,
        Matrix4: class { makeTranslation() { return this; } makeScale() { return this; } },
        Color: class { setRGB() { return this; } },
        Scene: class { add = jest.fn(); },
        BoxGeometry: Disposable,
        MeshLambertMaterial: Disposable,
        HemisphereLight: class {},
        DirectionalLight: class { position = new Vector3(); },
        PerspectiveCamera: class { position = new Vector3(); aspect = 1; updateProjectionMatrix = jest.fn(); },
        InstancedMesh: class {
            rotation = { y: 0 };
            instanceMatrix = { needsUpdate: false };
            instanceColor = { needsUpdate: false };
            setMatrixAt = jest.fn();
            setColorAt = jest.fn();
            dispose = jest.fn();
            constructor(_g: unknown, _m: unknown, public count: number) { mockThree.meshes.push(this); }
        },
        WebGLRenderer: class {
            domElement = document.createElement('canvas');
            setPixelRatio = jest.fn();
            setSize = jest.fn();
            render = jest.fn();
            dispose = () => { mockThree.rendererDisposed += 1; };
        },
    };
});

jest.mock('three/examples/jsm/controls/OrbitControls.js', () => ({
    __esModule: true,
    OrbitControls: class {
        target = { copy: jest.fn() };
        autoRotate = false;
        update = jest.fn();
        dispose = jest.fn();
        addEventListener = jest.fn();
        removeEventListener = jest.fn();
        constructor() { mockThree.controls.push(this); }
    },
}));

const realGetContext = HTMLCanvasElement.prototype.getContext;
function setWebGL(available: boolean) {
    HTMLCanvasElement.prototype.getContext = jest.fn(() => (available ? {} : null)) as unknown as typeof realGetContext;
}

beforeEach(() => {
    mockThree.rendererDisposed = 0;
    mockThree.meshes.length = 0;
    mockThree.controls.length = 0;
});
afterAll(() => { HTMLCanvasElement.prototype.getContext = realGetContext; });

describe('블록 뷰어', () => {
    it('3D를 못 쓰는 기기에서는 앞모습 그림과 안내를 보여 준다', async () => {
        setWebGL(false);
        const { container } = render(<BlockViewer model={SAMPLE_GATE} />);
        expect(await screen.findByText('이 기기에서는 3D로 볼 수 없어 앞모습만 보여 드려요')).toBeInTheDocument();
        expect(container.querySelector('.block-flat')).toBeInTheDocument();
        expect(container.querySelector('canvas')).not.toBeInTheDocument();
        expect(screen.getByRole('img', { name: '전통 대문 블록 모형' })).toHaveAttribute('tabindex', '-1');
    });

    it('3D가 되면 블록을 그리고 방향키로 돌릴 수 있다', async () => {
        setWebGL(true);
        const { container } = render(<BlockViewer model={SAMPLE_GATE} />);
        expect(await screen.findByText('끌어서 돌려 보세요 · 방향키 ← →')).toBeInTheDocument();
        expect(container.querySelector('canvas.block-viewer__canvas')).toBeInTheDocument();
        expect(container.querySelector('.block-flat')).not.toBeInTheDocument();
        expect(mockThree.meshes[0].count).toBeGreaterThan(100);
        expect(mockThree.controls[0].autoRotate).toBe(true);

        const stage = screen.getByRole('img', { name: '전통 대문 블록 모형' });
        expect(stage).toHaveAttribute('tabindex', '0');
        fireEvent.keyDown(stage, { key: 'ArrowRight' });
        expect(mockThree.meshes[0].rotation.y).toBeCloseTo(0.3);
        expect(mockThree.controls[0].autoRotate).toBe(false);
        fireEvent.keyDown(stage, { key: 'ArrowLeft' });
        expect(mockThree.meshes[0].rotation.y).toBeCloseTo(0);
    });

    it('화면에서 사라지면 그리기 도구를 정리한다', async () => {
        setWebGL(true);
        const { container, unmount } = render(<BlockViewer model={SAMPLE_GATE} />);
        await screen.findByText('끌어서 돌려 보세요 · 방향키 ← →');
        const stage = container.querySelector('.block-viewer__stage');
        unmount();
        expect(mockThree.rendererDisposed).toBe(1);
        expect(stage?.querySelector('canvas')).toBeNull();
    });

    it('"움직임 줄이기"를 켠 기기에서는 저절로 돌지 않는다', async () => {
        setWebGL(true);
        const original = window.matchMedia;
        window.matchMedia = jest.fn((query: string) => ({ matches: query.includes('reduce'), media: query })) as unknown as typeof window.matchMedia;
        render(<BlockViewer model={SAMPLE_GATE} />);
        await screen.findByText('끌어서 돌려 보세요 · 방향키 ← →');
        expect(mockThree.controls[0].autoRotate).toBe(false);
        window.matchMedia = original;
    });
});

describe('받는 순간 연출', () => {
    it('칸을 숨겼다가 차례로 제자리에 놓고, 끝나면 더 움직이지 않는다', async () => {
        setWebGL(true);
        let clock = 1000;
        const nowSpy = jest.spyOn(performance, 'now').mockImplementation(() => clock);
        const frames: FrameRequestCallback[] = [];
        const rafSpy = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { frames.push(cb); return frames.length; });
        const step = () => frames.splice(0).forEach((cb) => cb(clock));

        render(<BlockViewer model={SAMPLE_GATE} assemble />);
        await screen.findByText('끌어서 돌려 보세요 · 방향키 ← →');
        const mesh = mockThree.meshes[0] as unknown as { count: number; setMatrixAt: jest.Mock };
        const afterSetup = mesh.setMatrixAt.mock.calls.length;
        expect(afterSetup).toBe(mesh.count);

        step();
        expect(mesh.setMatrixAt.mock.calls.length).toBe(afterSetup + mesh.count);
        clock += 5000;
        step();
        const finished = mesh.setMatrixAt.mock.calls.length;
        expect(finished).toBe(afterSetup + mesh.count * 2);
        step();
        expect(mesh.setMatrixAt.mock.calls.length).toBe(finished);

        nowSpy.mockRestore();
        rafSpy.mockRestore();
    });

    it('"움직임 줄이기"를 켠 기기에서는 연출 없이 바로 완성된 모습이다', async () => {
        setWebGL(true);
        const original = window.matchMedia;
        window.matchMedia = jest.fn((query: string) => ({ matches: query.includes('reduce'), media: query })) as unknown as typeof window.matchMedia;
        render(<BlockViewer model={SAMPLE_GATE} assemble />);
        await screen.findByText('끌어서 돌려 보세요 · 방향키 ← →');
        const mesh = mockThree.meshes[0] as unknown as { count: number; setMatrixAt: jest.Mock };
        await new Promise((resolve) => setTimeout(resolve, 60));
        expect(mesh.setMatrixAt.mock.calls.length).toBe(mesh.count);
        window.matchMedia = original;
    });
});

describe('앞모습 그림', () => {
    it('가로 칸 수만큼 줄을 나누고 이름을 읽어 준다', () => {
        render(<BlockFlatPreview model={SAMPLE_GATE} />);
        const picture = screen.getByRole('img', { name: '전통 대문 블록 앞모습' });
        expect(picture.children).toHaveLength(SAMPLE_GATE.size[0] * SAMPLE_GATE.size[1]);
        expect(picture).toHaveStyle({ gridTemplateColumns: 'repeat(16, 1fr)' });
    });
});

describe('블록 미리보기 화면', () => {
    it('블록 이름과 크기 정보를 보여 준다', async () => {
        setWebGL(false);
        render(<BlockPreviewScreen screenId="BLOCK_PREVIEW" refId={null} />);
        expect(screen.getByRole('heading', { name: '전통 대문' })).toBeInTheDocument();
        expect(screen.getByText('가로 16 · 높이 11 · 깊이 10칸')).toBeInTheDocument();
        expect(screen.getByText(`${SAMPLE_GATE.voxels.length.toLocaleString('ko-KR')}칸`)).toBeInTheDocument();
        await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('앞모습만'));
    });
});
