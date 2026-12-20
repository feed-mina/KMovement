import { hexToRgb, type BlockModel } from './blockModel';

/**
 * 블록을 그리기 좋은 세모 묶음으로 바꾼다.
 * 옆 칸에 가려 보이지 않는 면은 빼고, 보이는 면만 세모 두 개(꼭짓점 6개)로 만든다.
 * 모형의 바닥 가운데가 원점이다 (웹 buildBlockInstances 와 같은 자리).
 */
export interface BlockMesh {
  /** 꼭짓점 수 (세모 수 × 3) */
  vertexCount: number;
  /** 꼭짓점마다 x, y, z */
  positions: Float32Array;
  /** 꼭짓점마다 면이 향하는 쪽 */
  normals: Float32Array;
  /** 꼭짓점마다 빨강, 초록, 파랑 (0~1) */
  colors: Float32Array;
  /** 모형을 다 담는 공의 반지름. 카메라 거리를 정할 때 쓴다. */
  radius: number;
  /** 모형 높이 (칸). 카메라가 바라볼 높이를 정할 때 쓴다. */
  height: number;
}

type Vec3 = [number, number, number];

/** 면 6개: 향하는 쪽과, 그 면의 네 귀퉁이 (칸 가운데에서 ±0.5). 바깥에서 볼 때 시계 반대 방향. */
const FACES: Array<{ normal: Vec3; corners: [Vec3, Vec3, Vec3, Vec3] }> = [
  { normal: [1, 0, 0], corners: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
  { normal: [-1, 0, 0], corners: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
  { normal: [0, 1, 0], corners: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
  { normal: [0, -1, 0], corners: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
  { normal: [0, 0, 1], corners: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
  { normal: [0, 0, -1], corners: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
];
/** 네 귀퉁이를 세모 두 개로 */
const QUAD = [0, 1, 2, 0, 2, 3];

export function buildBlockMesh(model: BlockModel): BlockMesh {
  const filled = new Set(model.voxels.map(([x, y, z]) => `${x},${y},${z}`));
  const [sx, sy, sz] = model.size;
  const rgb = model.palette.map(hexToRgb);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  for (const [x, y, z, c] of model.voxels) {
    const cx = x - (sx - 1) / 2;
    const cy = y + 0.5;
    const cz = z - (sz - 1) / 2;
    for (const face of FACES) {
      const [nx, ny, nz] = face.normal;
      if (filled.has(`${x + nx},${y + ny},${z + nz}`)) continue;   // 옆 칸이 막고 있는 면
      for (const i of QUAD) {
        const corner = face.corners[i];
        positions.push(cx + corner[0], cy + corner[1], cz + corner[2]);
        normals.push(nx, ny, nz);
        colors.push(rgb[c][0], rgb[c][1], rgb[c][2]);
      }
    }
  }
  return {
    vertexCount: positions.length / 3,
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    radius: Math.hypot(sx, sy, sz) / 2,
    height: sy,
  };
}
