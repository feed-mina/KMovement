// 웹 metadata-project/lib/blocks/blockModel.ts 와 같은 규칙이다. 한쪽을 고치면 다른 쪽도 같이 고친다.
// (웹과 앱은 서로 다른 작업 공간이라 파일을 함께 쓰지 못한다. 같은지 확인하는 시험: src/__tests__/blocks.test.ts)
/**
 * 블록 기념품 한 개의 모양. "몇 번째 칸에 무슨 색"의 목록이다.
 * 사람이 손으로 만든 것과 나중에 AI가 답한 것 모두 이 한 가지 모양으로 받는다.
 */
export interface BlockModel {
    id: string;
    name: string;
    /** 가로(x) · 높이(y) · 깊이(z) 칸 수. y가 위쪽이다. */
    size: [number, number, number];
    /** '#rrggbb' 색 목록. voxels의 네 번째 값이 이 목록의 번호다. */
    palette: string[];
    /** [x, y, z, 색 번호] */
    voxels: Array<[number, number, number, number]>;
}

/** 한 변 최대 칸 수. 이보다 크면 화면이 느려지고 AI 답도 길어진다. */
export const MAX_BLOCK_SIDE = 32;
export const MAX_BLOCK_VOXELS = 8000;
const HEX = /^#[0-9a-fA-F]{6}$/;

function isInt(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value);
}

/**
 * 바깥에서 온 값을 블록으로 읽는다. 조금이라도 어긋나면 null.
 * 같은 칸이 두 번 나오면 나중 것이 이긴다.
 */
export function parseBlockModel(input: unknown): BlockModel | null {
    if (typeof input !== 'object' || input === null) return null;
    const raw = input as Record<string, unknown>;
    if (typeof raw.id !== 'string' || !raw.id || typeof raw.name !== 'string' || !raw.name) return null;
    const size = raw.size;
    if (!Array.isArray(size) || size.length !== 3 || !size.every((n) => isInt(n) && n >= 1 && n <= MAX_BLOCK_SIDE)) return null;
    const palette = raw.palette;
    if (!Array.isArray(palette) || palette.length === 0 || !palette.every((c) => typeof c === 'string' && HEX.test(c))) return null;
    const voxels = raw.voxels;
    if (!Array.isArray(voxels) || voxels.length === 0 || voxels.length > MAX_BLOCK_VOXELS) return null;
    const [sx, sy, sz] = size as [number, number, number];
    const seen = new Map<string, [number, number, number, number]>();
    for (const v of voxels) {
        if (!Array.isArray(v) || v.length !== 4 || !v.every(isInt)) return null;
        const [x, y, z, c] = v as [number, number, number, number];
        if (x < 0 || x >= sx || y < 0 || y >= sy || z < 0 || z >= sz) return null;
        if (c < 0 || c >= palette.length) return null;
        seen.set(`${x},${y},${z}`, [x, y, z, c]);
    }
    return { id: raw.id, name: raw.name, size: [sx, sy, sz], palette: palette as string[], voxels: [...seen.values()] };
}

/** '#rrggbb' → 0~1 사이 빨강 · 초록 · 파랑 */
export function hexToRgb(hex: string): [number, number, number] {
    const n = Number.parseInt(hex.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export interface BlockInstances {
    count: number;
    /** 칸마다 x, y, z. 모형의 바닥 가운데가 원점이 되도록 옮긴 값이다. */
    positions: Float32Array;
    /** 칸마다 빨강, 초록, 파랑 (0~1) */
    colors: Float32Array;
    /** 모형을 다 담는 공의 반지름. 카메라 거리를 정할 때 쓴다. */
    radius: number;
}

/**
 * 그리기 도구에 넘길 숫자 묶음을 만든다.
 * 사방이 다른 칸으로 막혀 보이지 않는 칸은 뺀다(그릴 것이 줄어 빨라진다).
 */
export function buildBlockInstances(model: BlockModel): BlockInstances {
    const filled = new Set(model.voxels.map(([x, y, z]) => `${x},${y},${z}`));
    const hidden = (x: number, y: number, z: number) =>
        filled.has(`${x + 1},${y},${z}`) && filled.has(`${x - 1},${y},${z}`) &&
        filled.has(`${x},${y + 1},${z}`) && filled.has(`${x},${y - 1},${z}`) &&
        filled.has(`${x},${y},${z + 1}`) && filled.has(`${x},${y},${z - 1}`);
    const visible = model.voxels.filter(([x, y, z]) => !hidden(x, y, z));
    const [sx, sy, sz] = model.size;
    const positions = new Float32Array(visible.length * 3);
    const colors = new Float32Array(visible.length * 3);
    const rgb = model.palette.map(hexToRgb);
    visible.forEach(([x, y, z, c], i) => {
        positions.set([x - (sx - 1) / 2, y + 0.5, z - (sz - 1) / 2], i * 3);
        colors.set(rgb[c], i * 3);
    });
    return { count: visible.length, positions, colors, radius: Math.hypot(sx, sy, sz) / 2 };
}

/**
 * 앞에서 본 납작한 그림. 3D를 못 그리는 기기와 목록의 작은 그림에 쓴다.
 * rows[0]이 맨 윗줄이고, 빈 칸은 null이다. 앞(z가 큰 쪽)에 있는 칸이 보인다.
 */
export function frontProjection(model: BlockModel): Array<Array<string | null>> {
    const [sx, sy] = model.size;
    const depth: number[][] = Array.from({ length: sy }, () => Array<number>(sx).fill(-1));
    const rows: Array<Array<string | null>> = Array.from({ length: sy }, () => Array<string | null>(sx).fill(null));
    for (const [x, y, z, c] of model.voxels) {
        const row = sy - 1 - y;
        if (z > depth[row][x]) {
            depth[row][x] = z;
            rows[row][x] = model.palette[c];
        }
    }
    return rows;
}
