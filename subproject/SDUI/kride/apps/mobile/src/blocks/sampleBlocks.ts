// 웹 metadata-project/lib/blocks/sampleBlocks.ts 와 같은 블록이다.
import type { BlockModel } from './blockModel';

type Voxel = [number, number, number, number];

/**
 * 손으로 만든 첫 블록: 전통 대문. 특정 장소가 아닌 일반적인 모양이다.
 * 색 번호 — 0 돌, 1 어두운 돌, 2 붉은 기둥, 3 초록 들보, 4 기와, 5 어두운 기와, 6 금색 현판
 */
function buildTraditionalGate(): BlockModel {
    const voxels: Voxel[] = [];
    const add = (x: number, y: number, z: number, c: number) => voxels.push([x, y, z, c]);
    const W = 16;
    const D = 10;
    // 돌 받침(2층). 가운데 4칸은 문길로 비운다.
    for (let y = 0; y < 2; y++)
        for (let x = 0; x < W; x++)
            for (let z = 1; z < D - 1; z++) {
                const passage = x >= 6 && x <= 9;
                if (!passage) add(x, y, z, (x + z + y) % 3 === 0 ? 1 : 0);
            }
    // 문길 바닥
    for (let x = 6; x <= 9; x++) for (let z = 1; z < D - 1; z++) add(x, 0, z, 1);
    // 붉은 기둥 8개 (앞줄 4, 뒷줄 4)
    for (const x of [1, 5, 10, 14])
        for (const z of [2, D - 3])
            for (let y = 2; y < 6; y++) add(x, y, z, 2);
    // 초록 들보
    for (let x = 1; x <= 14; x++) for (const z of [2, D - 3]) add(x, 6, z, 3);
    for (const x of [1, 5, 10, 14]) for (let z = 3; z < D - 3; z++) add(x, 6, z, 3);
    // 금색 현판 (앞면 가운데)
    add(7, 5, D - 3, 6);
    add(8, 5, D - 3, 6);
    // 기와지붕: 위로 갈수록 좁아지는 3층, 처마 끝은 한 칸 들린다.
    const tiers: Array<{ y: number; x0: number; x1: number; z0: number; z1: number }> = [
        { y: 7, x0: 0, x1: 15, z0: 0, z1: D - 1 },
        { y: 8, x0: 1, x1: 14, z0: 1, z1: D - 2 },
        { y: 9, x0: 3, x1: 12, z0: 3, z1: D - 4 },
    ];
    for (const t of tiers)
        for (let x = t.x0; x <= t.x1; x++)
            for (let z = t.z0; z <= t.z1; z++) add(x, t.y, z, (x + z) % 2 === 0 ? 4 : 5);
    for (const x of [0, 15]) for (const z of [0, D - 1]) add(x, 8, z, 5);
    // 용마루
    for (let x = 4; x <= 11; x++) add(x, 10, 4, 5);
    for (let x = 4; x <= 11; x++) add(x, 10, 5, 5);
    return {
        id: 'sample-traditional-gate',
        name: '전통 대문',
        size: [W, 11, D],
        palette: ['#b9b3a7', '#8f897e', '#b23a2e', '#2f7a5b', '#4a5560', '#343c45', '#e2b84a'],
        voxels,
    };
}

export const SAMPLE_GATE: BlockModel = buildTraditionalGate();
export const SAMPLE_BLOCKS: BlockModel[] = [SAMPLE_GATE];
