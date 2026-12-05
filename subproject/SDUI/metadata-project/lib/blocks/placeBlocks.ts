import type { BlockModel } from './blockModel';
import { SAMPLE_GATE } from './sampleBlocks';

type Voxel = [number, number, number, number];

/** 같은 칸에 두 번 놓으면 나중 색이 남는 작은 쌓기 도구. */
function stack() {
    const cells = new Map<string, Voxel>();
    const add = (x: number, y: number, z: number, c: number) => { cells.set(`${x},${y},${z}`, [x, y, z, c]); };
    /** 양 끝을 포함한 상자. 색은 번호이거나 칸마다 정하는 함수. */
    const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: number | ((x: number, y: number, z: number) => number)) => {
        for (let x = x0; x <= x1; x++)
            for (let y = y0; y <= y1; y++)
                for (let z = z0; z <= z1; z++) add(x, y, z, typeof color === 'number' ? color : color(x, y, z));
    };
    /** 한 층짜리 둥근 판. */
    const disc = (cx: number, cz: number, r: number, y: number, color: number | ((x: number, z: number) => number)) => {
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
            for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++)
                if ((x - cx) ** 2 + (z - cz) ** 2 <= r * r) add(x, y, z, typeof color === 'number' ? color : color(x, z));
    };
    return { add, box, disc, voxels: (): Voxel[] => [...cells.values()] };
}

/** 팔각정: 둥근 돌 받침, 붉은 기둥 여덟 개, 위로 좁아지는 기와지붕. */
function buildPavilion(): BlockModel {
    const s = stack();
    const c = 6.5;
    s.disc(c, c, 6.4, 0, 1);
    s.disc(c, c, 5.6, 1, (x, z) => ((x + z) % 2 === 0 ? 0 : 1));
    for (let i = 0; i < 8; i++) {
        const angle = (Math.PI / 4) * i + Math.PI / 8;
        const x = Math.round(c + 4.4 * Math.cos(angle));
        const z = Math.round(c + 4.4 * Math.sin(angle));
        for (let y = 2; y <= 6; y++) s.add(x, y, z, 2);
    }
    s.disc(c, c, 4.6, 6, 3);
    s.disc(c, c, 6.4, 7, (x, z) => ((x + z) % 2 === 0 ? 4 : 5));
    s.disc(c, c, 5, 8, (x, z) => ((x + z) % 2 === 0 ? 5 : 4));
    s.disc(c, c, 3.4, 9, 4);
    s.disc(c, c, 1.6, 10, 5);
    s.add(6, 11, 6, 6); s.add(7, 11, 6, 6); s.add(6, 11, 7, 6); s.add(7, 11, 7, 6);
    return { id: 'pavilion', name: '팔각정', size: [14, 12, 14], palette: ['#b9b3a7', '#8f897e', '#b23a2e', '#2f7a5b', '#4a5560', '#343c45', '#e2b84a'], voxels: s.voxels() };
}

/** 나무: 풀 언덕 위에 홀로 선 둥근 나무. */
function buildTree(): BlockModel {
    const s = stack();
    const c = 5.5;
    s.disc(c, c, 5.4, 0, (x, z) => ((x * 3 + z) % 4 === 0 ? 1 : 0));
    s.box(5, 6, 1, 5, 5, 6, 2);
    for (let x = 0; x < 12; x++)
        for (let y = 5; y < 13; y++)
            for (let z = 0; z < 12; z++)
                if ((x - c) ** 2 + ((y - 8.5) * 1.15) ** 2 + (z - c) ** 2 <= 4.3 ** 2) s.add(x, y, z, (x + y * 2 + z) % 3 === 0 ? 4 : 3);
    return { id: 'tree', name: '나무', size: [12, 13, 12], palette: ['#7fae5a', '#6a9a4b', '#7a5536', '#3f8f4f', '#2f7540'], voxels: s.voxels() };
}

/** 다리: 물 위의 교각 둘, 상판, 양옆의 아치 구조물. */
function buildBridge(): BlockModel {
    const s = stack();
    s.box(0, 15, 0, 0, 0, 5, (x, _y, z) => ((x + z) % 3 === 0 ? 1 : 0));
    for (const x of [3, 4, 11, 12]) s.box(x, x, 1, 3, 1, 4, 2);
    s.box(0, 15, 4, 4, 1, 4, 3);
    s.box(0, 15, 4, 4, 2, 3, (x) => (x % 4 === 1 ? 6 : 3));
    for (let x = 0; x <= 15; x++) {
        const rise = Math.round(3 * Math.sin((Math.PI * x) / 15));
        for (const z of [1, 4]) {
            s.add(x, 5 + rise, z, 4);
            if (x % 3 === 0) for (let y = 5; y < 5 + rise; y++) s.add(x, y, z, 5);
        }
    }
    return { id: 'bridge', name: '다리', size: [16, 9, 6], palette: ['#4f8fc0', '#6aa5d1', '#9aa0a6', '#3b4149', '#3f9a8c', '#7fc2b6', '#f2d24b'], voxels: s.voxels() };
}

/** 산: 아래는 숲, 위로 갈수록 드러나는 바위 봉우리. */
function buildMountain(): BlockModel {
    const s = stack();
    for (let y = 0; y <= 8; y++) {
        const r = 6.6 - y * 0.72;
        const cx = 6.5 + (y > 4 ? 0.6 : 0);
        const cz = 6.5 - (y > 5 ? 0.5 : 0);
        s.disc(cx, cz, r, y, (x, z) => {
            if (y <= 2) return (x + z * 2) % 3 === 0 ? 1 : 0;
            if (y <= 4) return (x * 2 + z) % 4 === 0 ? 0 : 2;
            return (x + z) % 2 === 0 ? 3 : 4;
        });
    }
    s.add(7, 9, 6, 4);
    return { id: 'mountain', name: '산', size: [14, 10, 14], palette: ['#4f8f4a', '#3e7a3d', '#8d8a80', '#c9c5b8', '#e3dfd3'], voxels: s.voxels() };
}

/** 기차: 침목과 선로 위에 선 옛 객차. */
function buildTrain(): BlockModel {
    const s = stack();
    for (let x = 0; x <= 15; x += 2) s.box(x, x, 0, 0, 0, 5, 0);
    s.box(0, 15, 0, 0, 1, 1, 1);
    s.box(0, 15, 0, 0, 4, 4, 1);
    for (const x of [3, 4, 7, 8, 11, 12]) for (const z of [1, 4]) s.add(x, 1, z, 2);
    s.box(2, 13, 2, 5, 1, 4, 3);
    s.box(2, 13, 3, 3, 1, 4, 4);
    for (let x = 3; x <= 12; x += 2) for (const z of [1, 4]) s.add(x, 4, z, 5);
    s.box(1, 14, 6, 6, 1, 4, 6);
    s.box(2, 13, 7, 7, 2, 3, 6);
    s.add(13, 4, 2, 5); s.add(13, 4, 3, 5);
    return { id: 'train', name: '기차', size: [16, 8, 6], palette: ['#7a5a3c', '#9aa0a6', '#2b2f36', '#2f6f8f', '#e9e2cf', '#f2d24b', '#3b4a57'], voxels: s.voxels() };
}

/** 미술관: 넓은 마당, 흰 상자 건물과 유리 띠, 넓은 평지붕. */
function buildMuseum(): BlockModel {
    const s = stack();
    s.box(0, 15, 0, 0, 0, 9, (x, _y, z) => ((x + z) % 2 === 0 ? 0 : 1));
    s.box(1, 14, 1, 5, 2, 8, 2);
    s.box(3, 12, 2, 3, 8, 8, 3);
    s.box(1, 1, 2, 3, 3, 7, 3);
    s.box(7, 8, 1, 2, 8, 8, 4);
    s.box(0, 15, 6, 6, 1, 9, 5);
    s.box(4, 11, 7, 7, 3, 7, 2);
    s.box(13, 14, 1, 2, 9, 9, 6);
    return { id: 'museum', name: '미술관', size: [16, 8, 10], palette: ['#d9d4c7', '#cbc6b8', '#f3f1ec', '#7fb4d6', '#2b2f36', '#8d9399', '#c94f3d'], voxels: s.voxels() };
}

/** 공원: 잔디밭, 연못, 흙길, 나무 두 그루와 벤치. */
function buildPark(): BlockModel {
    const s = stack();
    s.box(0, 13, 0, 0, 0, 13, (x, _y, z) => ((x * 2 + z) % 5 === 0 ? 1 : 0));
    for (let i = 0; i <= 13; i++) { s.add(i, 0, 13 - i, 2); if (i < 13) s.add(i + 1, 0, 13 - i, 2); }
    s.disc(9.5, 9.5, 2.6, 0, (x, z) => ((x + z) % 2 === 0 ? 3 : 4));
    const tree = (x: number, z: number) => {
        s.box(x, x, 1, 2, z, z, 5);
        s.box(x - 1, x + 1, 3, 4, z - 1, z + 1, (tx, ty, tz) => ((tx + ty + tz) % 2 === 0 ? 6 : 7));
        s.add(x, 5, z, 6);
    };
    tree(3, 3);
    tree(4, 10);
    s.box(9, 11, 1, 1, 3, 3, 5);
    s.add(9, 2, 2, 5); s.add(10, 2, 2, 5); s.add(11, 2, 2, 5);
    return { id: 'park', name: '공원', size: [14, 6, 14], palette: ['#7fae5a', '#6a9a4b', '#cbb58a', '#4f8fc0', '#6aa5d1', '#7a5536', '#3f8f4f', '#2f7540'], voxels: s.voxels() };
}

/** 옛 골목집: 돌 받침, 나무 틀이 보이는 벽, 맞배지붕. */
function buildHouse(): BlockModel {
    const s = stack();
    s.box(0, 11, 0, 0, 0, 9, (x, _y, z) => ((x + z) % 2 === 0 ? 0 : 1));
    s.box(1, 10, 1, 5, 1, 8, 2);
    for (const x of [1, 10]) for (const z of [1, 8]) s.box(x, x, 1, 5, z, z, 3);
    s.box(1, 10, 5, 5, 8, 8, 3);
    s.box(1, 10, 5, 5, 1, 1, 3);
    s.box(5, 6, 1, 3, 8, 8, 4);
    s.box(2, 3, 3, 3, 8, 8, 5);
    s.box(8, 9, 3, 3, 8, 8, 5);
    for (let step = 0; step <= 4; step++) {
        const z0 = step;
        const z1 = 9 - step;
        s.box(0, 11, 6 + step, 6 + step, z0, z1, (x, _y, z) => ((x + z) % 2 === 0 ? 6 : 7));
    }
    return { id: 'house', name: '옛 골목집', size: [12, 11, 10], palette: ['#9a958a', '#847f75', '#efe6d2', '#6b4a2f', '#3a2a1c', '#7fb4d6', '#4a5560', '#343c45'], voxels: s.voxels() };
}

const GATE: BlockModel = { ...SAMPLE_GATE, id: 'gate' };

/** 장소 종류를 본뜬 블록 모양. 번호(id)는 받은 기록에 저장되므로 바꾸지 않는다. */
export const PLACE_BLOCKS: Record<string, BlockModel> = Object.fromEntries(
    [GATE, buildPavilion(), buildTree(), buildBridge(), buildMountain(), buildTrain(), buildMuseum(), buildPark(), buildHouse()].map((block) => [block.id, block]),
);
