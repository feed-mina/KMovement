// 웹 metadata-project/lib/blocks/placeBlocks.ts 와 같은 내용이다. 한쪽을 고치면 다른 쪽도 같이 고친다(blocks.test.tsx 가 확인한다).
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

/** 가게: 줄무늬 차양과 진열창이 있는 작은 가게. 간판에는 글자나 상표를 넣지 않는다. */
function buildShop(): BlockModel {
    const s = stack();
    s.box(0, 11, 0, 0, 0, 9, (x, _y, z) => ((x + z) % 2 === 0 ? 0 : 1));
    s.box(1, 10, 1, 8, 1, 6, 2);
    s.box(2, 5, 2, 4, 6, 6, 3);
    s.box(7, 8, 1, 4, 6, 6, 4);
    s.box(0, 11, 6, 6, 7, 7, (x) => (x % 2 === 0 ? 5 : 6));
    s.box(0, 11, 5, 5, 8, 8, (x) => (x % 2 === 0 ? 5 : 6));
    s.box(3, 8, 8, 8, 7, 7, 7);
    s.box(0, 11, 9, 9, 0, 7, 4);
    s.box(10, 10, 1, 1, 8, 8, 4);
    s.box(10, 10, 2, 2, 8, 8, 8);
    return { id: 'shop', name: '가게', size: [12, 10, 10], palette: ['#b9b3a7', '#a59f93', '#efe6d2', '#7fb4d6', '#6b4a2f', '#c94f3d', '#f3f1ec', '#e2b84a', '#3f8f4f'], voxels: s.voxels() };
}

/** 찻잔: 받침 위의 커피 한 잔과 손잡이. */
function buildCup(): BlockModel {
    const s = stack();
    const c = 5.5;
    s.disc(c, c, 5.6, 0, (x, z) => ((x - c) ** 2 + (z - c) ** 2 > 20 ? 1 : 0));
    s.disc(c, c, 2.4, 1, 0);
    for (let y = 2; y <= 6; y++) s.disc(c, c, y === 2 ? 3 : 3.7, y, y === 4 ? 1 : 0);
    s.disc(c, c, 2.7, 6, 2);
    s.box(10, 11, 5, 5, 5, 6, 0);
    s.box(11, 11, 4, 4, 5, 6, 0);
    s.box(10, 11, 3, 3, 5, 6, 0);
    s.add(4, 8, 5, 3); s.add(5, 9, 5, 3); s.add(4, 10, 5, 3);
    s.add(7, 8, 6, 3); s.add(8, 9, 6, 3); s.add(7, 10, 6, 3);
    return { id: 'cup', name: '찻잔', size: [12, 11, 12], palette: ['#e8d9b0', '#c94f3d', '#6b4a2f', '#cbc6b8'], voxels: s.voxels() };
}

/** 밥상: 소반 위의 뜨거운 국밥 한 그릇과 수저. */
function buildBowl(): BlockModel {
    const s = stack();
    for (const x of [1, 12]) for (const z of [1, 10]) s.box(x, x, 0, 1, z, z, 1);
    s.box(0, 13, 2, 2, 0, 11, (x, _y, z) => (x === 0 || x === 13 || z === 0 || z === 11 ? 1 : 0));
    s.disc(5.5, 5.5, 2.6, 3, 2);
    s.disc(5.5, 5.5, 3.8, 4, 2);
    s.disc(5.5, 5.5, 4.4, 5, 2);
    s.disc(5.5, 5.5, 3.4, 5, (x, z) => ((x * 2 + z) % 5 === 0 ? 5 : (x + z) % 4 === 0 ? 4 : 3));
    s.add(4, 7, 5, 6); s.add(5, 8, 5, 6); s.add(4, 9, 5, 6);
    s.add(7, 7, 6, 6); s.add(8, 8, 6, 6); s.add(7, 9, 6, 6);
    s.box(12, 12, 3, 3, 3, 9, 7);
    return { id: 'bowl', name: '밥상', size: [14, 10, 12], palette: ['#8a5a34', '#6b4a2f', '#2b2f36', '#e8d9b0', '#c94f3d', '#3f8f4f', '#cbc6b8', '#9aa0a6'], voxels: s.voxels() };
}

/** 바다: 밀려오는 파도, 모래밭, 파라솔과 돗자리. */
function buildBeach(): BlockModel {
    const s = stack();
    s.box(0, 13, 0, 0, 0, 11, (x, _y, z) => (z <= 5 ? ((x + z) % 3 === 0 ? 1 : 0) : (x * 2 + z) % 5 === 0 ? 4 : 3));
    s.box(0, 13, 1, 1, 0, 4, (x, _y, z) => ((x + z) % 3 === 0 ? 1 : 0));
    s.box(0, 13, 2, 2, 0, 2, (x, _y, z) => ((x * 2 + z) % 5 === 0 ? 1 : 0));
    for (let x = 0; x <= 13; x++) if (x % 5 < 3) s.add(x, 3, 1, x % 5 === 1 ? 2 : 1);
    for (let x = 0; x <= 13; x++) if (x % 4 < 2) s.add(x, 1, 5, 2);
    s.box(9, 9, 1, 7, 8, 8, 7);
    s.disc(9, 8, 4.2, 6, (x) => (x % 2 === 0 ? 6 : 5));
    s.disc(9, 8, 3.1, 7, (x) => (x % 2 === 0 ? 6 : 5));
    s.disc(9, 8, 1.4, 8, 5);
    s.box(2, 5, 1, 1, 9, 10, 5);
    return { id: 'beach', name: '바다', size: [14, 9, 13], palette: ['#4f8fc0', '#6aa5d1', '#cfe4f0', '#e8d9b0', '#cbb58a', '#c94f3d', '#f2d24b', '#9aa0a6'], voxels: s.voxels() };
}

/** 목장: 풀밭, 나무 울타리, 양 두 마리. */
function buildRanch(): BlockModel {
    const s = stack();
    s.box(0, 13, 0, 0, 0, 11, (x, _y, z) => ((x * 3 + z) % 4 === 0 ? 1 : 0));
    s.box(0, 13, 1, 1, 0, 3, (x, _y, z) => ((x + z) % 3 === 0 ? 1 : 0));
    s.box(3, 10, 2, 2, 0, 2, (x, _y, z) => ((x + z) % 3 === 0 ? 0 : 1));
    for (const x of [0, 4, 9, 13]) s.box(x, x, 1, 3, 11, 11, 2);
    s.box(0, 13, 2, 2, 11, 11, 2);
    const sheep = (x: number, y: number, z: number) => {
        for (const dx of [0, 3]) for (const dz of [0, 1]) s.add(x + dx, y, z + dz, 4);
        s.box(x, x + 3, y + 1, y + 2, z, z + 1, 3);
        s.box(x + 4, x + 4, y + 2, y + 3, z, z + 1, 4);
        s.box(x + 3, x + 3, y + 3, y + 3, z, z + 1, 3);
    };
    sheep(7, 1, 7);
    sheep(1, 3, 1);
    s.box(1, 5, 2, 2, 0, 3, 0);
    return { id: 'ranch', name: '목장', size: [14, 7, 12], palette: ['#7fae5a', '#6a9a4b', '#8a5a34', '#efe6d2', '#3a2a1c'], voxels: s.voxels() };
}

/** 마을: 주황 지붕 집 두 채와 나무 한 그루. */
function buildVillage(): BlockModel {
    const s = stack();
    s.box(0, 15, 0, 0, 0, 9, (x, _y, z) => ((x + z * 2) % 5 === 0 ? 1 : 0));
    const home = (x0: number, x1: number, wall: number) => {
        s.box(x0, x1, 1, wall, 2, 7, 2);
        const mid = (x0 + x1) / 2;
        for (let step = 0; x0 - 1 + step <= mid; step++) s.box(x0 - 1 + step, x1 + 1 - step, wall + 1 + step, wall + 1 + step, 1, 8, (_x, _y, z) => (z % 2 === 0 ? 3 : 4));
        s.box(x0 + 1, x0 + 1, 1, 2, 7, 7, 5);
        s.box(x1 - 1, x1 - 1, 2, 2, 7, 7, 6);
    };
    home(1, 6, 4);
    home(10, 14, 3);
    s.box(8, 8, 1, 2, 6, 6, 5);
    s.box(7, 9, 3, 4, 5, 7, 7);
    s.add(8, 5, 6, 7);
    return { id: 'village', name: '마을', size: [16, 9, 10], palette: ['#7fae5a', '#6a9a4b', '#f3f1ec', '#d9733a', '#e8803a', '#6b4a2f', '#7fb4d6', '#2f7540'], voxels: s.voxels() };
}

/** 얼음낚시: 언 강 위의 낚시 구멍과 튀어 오른 물고기 한 마리. */
function buildIceFishing(): BlockModel {
    const s = stack();
    s.box(0, 13, 0, 1, 0, 11, (x, y, z) => (y === 0 || (x * 2 + z) % 5 === 0 ? 0 : 1));
    s.box(4, 9, 1, 1, 5, 8, 2);
    s.add(5, 2, 7, 2); s.add(8, 2, 6, 2); s.add(9, 3, 7, 2); s.add(3, 3, 7, 2);
    // 물고기는 앞에서 옆모습이 보이게 놓는다. 왼쪽이 꼬리, 오른쪽이 머리.
    const rows: Array<[number, number, number, number]> = [[5, 9, 4, 5], [4, 11, 5, 4], [4, 11, 6, 3], [5, 9, 7, 3], [6, 8, 8, 4]];
    for (const [x0, x1, y, color] of rows) s.box(x0, x1, y, y, 6, 7, color);
    s.box(2, 2, 4, 4, 6, 7, 4); s.box(2, 3, 5, 5, 6, 7, 4); s.box(2, 3, 6, 6, 6, 7, 4); s.box(2, 2, 7, 7, 6, 7, 4);
    s.add(10, 6, 7, 6);
    return { id: 'icefishing', name: '얼음낚시', size: [14, 9, 12], palette: ['#a9cfe3', '#cfe4f0', '#4f8fc0', '#5f7480', '#d9733a', '#e8d9b0', '#2b2f36'], voxels: s.voxels() };
}

/** 길: 가운데 줄이 그어진 길과 가로등 둘. */
function buildStreet(): BlockModel {
    const s = stack();
    s.box(0, 13, 0, 0, 0, 9, (x, _y, z) => (z <= 1 || z >= 8 ? ((x + z) % 2 === 0 ? 0 : 1) : z === 5 && x % 4 < 2 ? 3 : 2));
    for (const x of [2, 11]) {
        s.box(x, x, 1, 7, 1, 1, 4);
        s.box(x === 2 ? 2 : 9, x === 2 ? 4 : 11, 8, 8, 1, 1, 4);
        s.add(x === 2 ? 4 : 9, 7, 1, 5);
    }
    s.box(6, 7, 1, 1, 1, 1, 6);
    s.box(5, 8, 2, 3, 1, 1, 7);
    s.box(6, 7, 4, 4, 1, 1, 7);
    return { id: 'street', name: '길', size: [14, 9, 10], palette: ['#cbc6b8', '#b9b3a7', '#4a5560', '#f3f1ec', '#2b2f36', '#f2d24b', '#7a5536', '#3f8f4f'], voxels: s.voxels() };
}

const GATE: BlockModel = { ...SAMPLE_GATE, id: 'gate' };

/** 장소 종류를 본뜬 블록 모양. 번호(id)는 받은 기록에 저장되므로 바꾸지 않는다. */
export const PLACE_BLOCKS: Record<string, BlockModel> = Object.fromEntries(
    [GATE, buildPavilion(), buildTree(), buildBridge(), buildMountain(), buildTrain(), buildMuseum(), buildPark(), buildHouse(),
        // 아티스트별 묶음에서 더한 모양 (2026-12-30)
        buildShop(), buildCup(), buildBowl(), buildBeach(), buildRanch(), buildVillage(), buildIceFishing(), buildStreet()].map((block) => [block.id, block]),
);
