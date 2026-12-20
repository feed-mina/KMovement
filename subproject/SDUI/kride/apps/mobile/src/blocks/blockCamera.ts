/**
 * 블록 둘레를 도는 카메라 계산. 그리기 도구 없이 숫자만 다룬다.
 * 행렬은 WebGL 이 쓰는 순서(세로줄 먼저, 16칸)다.
 */
export type Mat4 = Float32Array;
type Vec3 = [number, number, number];

/** 보는 각도 (웹 BlockViewer 와 같은 35도) */
export const FOV_DEG = 35;
/** 위아래로 기울일 수 있는 범위 (라디안). 바닥 아래로는 내려가지 않는다. */
export const MIN_PITCH = 0.08;
export const MAX_PITCH = Math.PI * 0.49;
/** 처음 보는 방향: 웹과 같은 비스듬한 앞쪽 위 */
export const START_YAW = Math.atan2(0.62, 0.68);
export const START_PITCH = Math.asin(0.42 / Math.hypot(0.62, 0.42, 0.68));
/** 저절로 도는 빠르기 (라디안/초). 한 바퀴에 50초 — 웹의 autoRotateSpeed 1.2 와 같다. */
export const AUTO_SPIN = (2 * Math.PI) / 50;

export const clampPitch = (pitch: number) => Math.min(MAX_PITCH, Math.max(MIN_PITCH, pitch));

/** 모형이 화면에 다 들어오는 카메라 거리 (웹과 같은 식) */
export function cameraDistance(radius: number, fovDeg = FOV_DEG): number {
  return (radius / Math.sin((fovDeg / 2) * (Math.PI / 180))) * 1.1;
}

/** 옆으로 yaw, 위로 pitch 만큼 돌아간 자리의 카메라 위치 */
export function orbitEye(yaw: number, pitch: number, distance: number, target: Vec3): Vec3 {
  const flat = Math.cos(pitch) * distance;
  return [target[0] + Math.sin(yaw) * flat, target[1] + Math.sin(pitch) * distance, target[2] + Math.cos(yaw) * flat];
}

export function perspective(fovDeg: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan((fovDeg * Math.PI) / 360);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

export function lookAt(eye: Vec3, target: Vec3): Mat4 {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  const zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl; zy /= zl; zz /= zl;
  // 위쪽은 늘 y. 옆쪽 = 위 × 뒤
  let xx = zz, xy = 0, xz = -zx;
  const xl = Math.hypot(xx, xy, xz) || 1;
  xx /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  const out = new Float32Array(16);
  out[0] = xx; out[1] = yx; out[2] = zx;
  out[4] = xy; out[5] = yy; out[6] = zy;
  out[8] = xz; out[9] = yz; out[10] = zz;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++)
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  return out;
}

/** 한 점이 화면의 어디에 찍히는지 (−1 ~ 1). 시험에서 모형이 화면 안에 들어오는지 볼 때 쓴다. */
export function project(m: Mat4, p: Vec3): Vec3 {
  const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
  const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
  const z = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14];
  const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  return [x / w, y / w, z / w];
}

/** 화면에 그릴 때 쓰는 행렬 하나: 보는 각도 × 카메라 자리 */
export function viewMatrix(yaw: number, pitch: number, radius: number, height: number, aspect: number): Mat4 {
  const distance = cameraDistance(radius);
  const target: Vec3 = [0, height / 2, 0];
  const eye = orbitEye(yaw, clampPitch(pitch), distance, target);
  return multiply(perspective(FOV_DEG, aspect, 0.1, distance * 4 + 50), lookAt(eye, target));
}
