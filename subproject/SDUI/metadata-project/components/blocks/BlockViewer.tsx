'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import BlockFlatPreview from './BlockFlatPreview';
import { buildBlockInstances, type BlockModel } from '@/lib/blocks/blockModel';

type Phase = 'loading' | 'ready' | 'unsupported';

interface Props {
    model: BlockModel;
    /** 처음에 천천히 돌릴지. '움직임 줄이기'를 켠 기기에서는 돌리지 않는다. */
    autoRotate?: boolean;
    /** 받는 순간 연출: 칸이 아래층부터 위에서 내려와 쌓인다. '움직임 줄이기'를 켠 기기에서는 바로 완성된 모습을 보여 준다. */
    assemble?: boolean;
}

/** 쌓이는 연출 전체 길이와 칸 하나가 내려앉는 시간(밀리초). */
const ASSEMBLE_MS = 1500;
const PIECE_MS = 450;

const HINT: Record<Phase, string> = {
    loading: '블록을 불러오는 중…',
    ready: '끌어서 돌려 보세요 · 방향키 ← →',
    unsupported: '이 기기에서는 3D로 볼 수 없어 앞모습만 보여 드려요',
};

function canUseWebGL(): boolean {
    try {
        const canvas = document.createElement('canvas');
        return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
    } catch {
        return false;
    }
}

/**
 * 블록 한 개를 3D로 돌려 보는 화면 조각.
 * 3D 그리기 도구는 이 조각이 실제로 뜰 때만 내려받는다(다른 화면의 무게를 늘리지 않는다).
 * 3D를 못 쓰는 기기에서는 앞모습 그림으로 대신한다.
 */
export default function BlockViewer({ model, autoRotate = true, assemble = false }: Props) {
    const stageRef = useRef<HTMLDivElement>(null);
    const rotateRef = useRef<(delta: number) => void>(() => {});
    const [phase, setPhase] = useState<Phase>('loading');

    useEffect(() => {
        const stage = stageRef.current;
        if (!stage) return;
        let disposed = false;
        let cleanup = () => {};
        const fail = () => { if (!disposed) setPhase('unsupported'); };

        queueMicrotask(async () => {
            if (disposed) return;
            setPhase('loading');
            if (!canUseWebGL()) { fail(); return; }
            try {
                const [THREE, { OrbitControls }] = await Promise.all([
                    import('three'),
                    import('three/examples/jsm/controls/OrbitControls.js'),
                ]);
                if (disposed) return;

                const instances = buildBlockInstances(model);
                const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
                renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
                const canvas = renderer.domElement;
                canvas.className = 'block-viewer__canvas';
                stage.appendChild(canvas);

                const scene = new THREE.Scene();
                const geometry = new THREE.BoxGeometry(1, 1, 1);
                const material = new THREE.MeshLambertMaterial();
                const mesh = new THREE.InstancedMesh(geometry, material, instances.count);
                const matrix = new THREE.Matrix4();
                const color = new THREE.Color();
                for (let i = 0; i < instances.count; i++) {
                    matrix.makeTranslation(instances.positions[i * 3], instances.positions[i * 3 + 1], instances.positions[i * 3 + 2]);
                    mesh.setMatrixAt(i, matrix);
                    color.setRGB(instances.colors[i * 3], instances.colors[i * 3 + 1], instances.colors[i * 3 + 2], THREE.SRGBColorSpace);
                    mesh.setColorAt(i, color);
                }
                mesh.instanceMatrix.needsUpdate = true;
                if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
                scene.add(mesh);
                scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.7));
                const sun = new THREE.DirectionalLight(0xffffff, 1.9);
                sun.position.set(instances.radius, instances.radius * 1.6, instances.radius * 1.2);
                scene.add(sun);

                const fov = 35;
                const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 500);
                const target = new THREE.Vector3(0, model.size[1] / 2, 0);
                const distance = (instances.radius / Math.sin((fov / 2) * (Math.PI / 180))) * 1.1;
                camera.position.copy(new THREE.Vector3(0.62, 0.42, 0.68).normalize().multiplyScalar(distance).add(target));

                const controls = new OrbitControls(camera, canvas);
                controls.target.copy(target);
                controls.enableDamping = true;
                controls.enablePan = false;
                controls.minDistance = distance * 0.6;
                controls.maxDistance = distance * 1.8;
                controls.maxPolarAngle = Math.PI * 0.49;
                const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
                controls.autoRotate = autoRotate && !calm;
                controls.autoRotateSpeed = 1.2;
                const stopSpin = () => { controls.autoRotate = false; };
                controls.addEventListener('start', stopSpin);
                controls.update();
                rotateRef.current = (delta) => { stopSpin(); mesh.rotation.y += delta; };

                // 받는 순간 연출. 낮은 칸부터 차례로, 위에서 떨어져 제자리에 앉는다.
                let assembleFrom = assemble && !calm ? performance.now() : 0;
                const drop = model.size[1] * 0.8 + 3;
                const stepAssemble = () => {
                    const elapsed = performance.now() - assembleFrom;
                    const done = elapsed >= ASSEMBLE_MS;
                    for (let i = 0; i < instances.count; i++) {
                        const x = instances.positions[i * 3], y = instances.positions[i * 3 + 1], z = instances.positions[i * 3 + 2];
                        const delay = (y / model.size[1]) * (ASSEMBLE_MS - PIECE_MS);
                        const t = done ? 1 : Math.min(1, (elapsed - delay) / PIECE_MS);
                        if (t <= 0) matrix.makeScale(0, 0, 0);
                        else matrix.makeTranslation(x, y + (1 - t) ** 3 * drop, z);
                        mesh.setMatrixAt(i, matrix);
                    }
                    mesh.instanceMatrix.needsUpdate = true;
                    if (done) assembleFrom = 0;
                };

                const resize = () => {
                    const width = stage.clientWidth;
                    const height = stage.clientHeight;
                    if (!width || !height) return;
                    renderer.setSize(width, height, false);
                    camera.aspect = width / height;
                    camera.updateProjectionMatrix();
                };
                resize();
                const resizeWatch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
                resizeWatch?.observe(stage);

                // 화면에 보일 때만 그린다(안 보이는 동안 배터리를 쓰지 않는다).
                let frame = 0;
                let onScreen = true;
                const tick = () => {
                    frame = 0;
                    if (disposed || !onScreen || document.hidden) return;
                    if (assembleFrom) stepAssemble();
                    controls.update();
                    renderer.render(scene, camera);
                    frame = requestAnimationFrame(tick);
                };
                const wake = () => { if (!frame) frame = requestAnimationFrame(tick); };
                const viewWatch = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
                    onScreen = entry.isIntersecting;
                    if (onScreen) wake();
                });
                viewWatch?.observe(stage);
                document.addEventListener('visibilitychange', wake);
                wake();

                cleanup = () => {
                    if (frame) cancelAnimationFrame(frame);
                    document.removeEventListener('visibilitychange', wake);
                    resizeWatch?.disconnect();
                    viewWatch?.disconnect();
                    controls.removeEventListener('start', stopSpin);
                    controls.dispose();
                    mesh.dispose();
                    geometry.dispose();
                    material.dispose();
                    renderer.dispose();
                    canvas.remove();
                    rotateRef.current = () => {};
                };
                setPhase('ready');
            } catch {
                cleanup();
                cleanup = () => {};
                fail();
            }
        });

        return () => {
            disposed = true;
            cleanup();
        };
    }, [model, autoRotate, assemble]);

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        rotateRef.current(event.key === 'ArrowLeft' ? -0.3 : 0.3);
    };

    return (
        <div className="block-viewer" data-phase={phase}>
            <div
                ref={stageRef}
                className="block-viewer__stage"
                role="img"
                aria-label={`${model.name} 블록 모형`}
                tabIndex={phase === 'ready' ? 0 : -1}
                onKeyDown={onKeyDown}
            >
                {phase !== 'ready' && (
                    <div className={`block-viewer__fallback${assemble ? ' block-viewer__fallback--assemble' : ''}`}>
                        <BlockFlatPreview model={model} decorative />
                    </div>
                )}
            </div>
            <p className="block-viewer__hint" role="status">{HINT[phase]}</p>
        </div>
    );
}
