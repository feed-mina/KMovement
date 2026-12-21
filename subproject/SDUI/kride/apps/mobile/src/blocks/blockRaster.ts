import type { BlockMesh } from './blockMesh';
import type { Mat4 } from './blockCamera';

/**
 * 블록을 휴대폰의 3D 그리기 기능 없이, 숫자 계산만으로 그림 한 장(PNG)으로 만든다.
 *
 * 왜: 기기의 3D 그리기 기능(OpenGL)에 직접 그리던 방식이 일부 휴대폰에서 화면을 통째로 멈추게 했다.
 * 이 방식은 기기 부품을 전혀 쓰지 않으니 어느 휴대폰에서나 같은 그림이 나온다.
 * 돌릴 때마다 그림을 새로 한 장 만든다 (전통 대문 기준 한 장에 수십 밀리초).
 */

/** 빛: 웹·예전 앱과 같은 식 (위에서 오는 은은한 빛 + 비스듬한 해) */
const SUN: [number, number, number] = (() => {
  const l = Math.hypot(0.5, 0.8, 0.6);
  return [0.5 / l, 0.8 / l, 0.6 / l];
})();

/** 면이 향하는 쪽과 원래 색(0~1)으로 화면에 보일 색(0~255)을 정한다. */
export function shade(color: [number, number, number], normal: [number, number, number]): [number, number, number] {
  const direct = Math.max(normal[0] * SUN[0] + normal[1] * SUN[1] + normal[2] * SUN[2], 0);
  const sky = 0.5 + 0.5 * normal[1];
  const k = 0.42 + 0.23 * sky + 0.45 * direct;
  return [0, 1, 2].map((i) => Math.round(Math.min(color[i] * k, 1) * 255)) as [number, number, number];
}

export interface RasterImage {
  width: number;
  height: number;
  /** 칸마다 색 번호 (0 = 바탕) */
  pixels: Uint8Array;
  /** 색 번호마다 [빨강, 초록, 파랑] (0~255). 0번이 바탕색. */
  palette: Array<[number, number, number]>;
}

/**
 * 세모들을 화면 크기 그림으로 칠한다. 가까운 것이 먼 것을 가리고(깊이 비교), 뒤를 향한 면은 칠하지 않는다.
 * mvp 는 viewMatrix() 가 주는 행렬 (WebGL 과 같은 순서).
 */
export function rasterize(
  mesh: BlockMesh,
  mvp: Mat4,
  width: number,
  height: number,
  background: [number, number, number] = [255, 255, 255],
): RasterImage {
  const pixels = new Uint8Array(width * height);
  const depth = new Float32Array(width * height).fill(Infinity);
  const palette: Array<[number, number, number]> = [background];
  const lookup = new Map<string, number>();
  const colorIndex = (rgb: [number, number, number]) => {
    const key = `${rgb[0]},${rgb[1]},${rgb[2]}`;
    let idx = lookup.get(key);
    if (idx !== undefined) return idx;
    if (palette.length < 256) {
      idx = palette.length;
      palette.push(rgb);
    } else {
      // 색이 너무 많으면 가장 비슷한 색을 쓴다 (블록 색은 보통 수십 가지라 거의 일어나지 않는다).
      let best = 1, bestD = Infinity;
      for (let i = 1; i < palette.length; i++) {
        const p = palette[i];
        const d = (p[0] - rgb[0]) ** 2 + (p[1] - rgb[1]) ** 2 + (p[2] - rgb[2]) ** 2;
        if (d < bestD) { bestD = d; best = i; }
      }
      idx = best;
    }
    lookup.set(key, idx);
    return idx;
  };

  const { positions, normals, colors, vertexCount } = mesh;
  const m = mvp;
  // 꼭짓점마다 화면 자리 (x, y 는 칸, z 는 깊이)
  const sx = new Float32Array(vertexCount);
  const sy = new Float32Array(vertexCount);
  const sz = new Float32Array(vertexCount);
  const ok = new Uint8Array(vertexCount);
  for (let v = 0; v < vertexCount; v++) {
    const px = positions[v * 3], py = positions[v * 3 + 1], pz = positions[v * 3 + 2];
    const cx = m[0] * px + m[4] * py + m[8] * pz + m[12];
    const cy = m[1] * px + m[5] * py + m[9] * pz + m[13];
    const cz = m[2] * px + m[6] * py + m[10] * pz + m[14];
    const cw = m[3] * px + m[7] * py + m[11] * pz + m[15];
    if (cw <= 1e-6) continue;   // 카메라 뒤 (블록 둘레를 도는 카메라에서는 생기지 않는다)
    ok[v] = 1;
    sx[v] = (cx / cw * 0.5 + 0.5) * width;
    sy[v] = (0.5 - cy / cw * 0.5) * height;
    sz[v] = cz / cw;
  }

  for (let t = 0; t + 2 < vertexCount; t += 3) {
    const a = t, b = t + 1, c = t + 2;
    if (!ok[a] || !ok[b] || !ok[c]) continue;
    const ax = sx[a], ay = sy[a], bx = sx[b], by = sy[b], cx = sx[c], cy = sy[c];
    // 화면에서 시계 방향 = 앞면 (세로가 뒤집혀 있어서 WebGL 의 시계 반대 방향과 같다)
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (area >= 0) continue;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy)));
    if (minX > maxX || minY > maxY) continue;
    const idx = colorIndex(shade(
      [colors[a * 3], colors[a * 3 + 1], colors[a * 3 + 2]],
      [normals[a * 3], normals[a * 3 + 1], normals[a * 3 + 2]],
    ));
    const az = sz[a], bz = sz[b], cz = sz[c];
    const inv = 1 / area;
    for (let y = minY; y <= maxY; y++) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        // 무게 중심 비율. 세 값이 모두 0 이상이면 세모 안 (area 가 음수라 부호를 맞춘다)
        const w0 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) * inv;
        const w1 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) * inv;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
        const z = w0 * az + w1 * bz + w2 * cz;
        const i = y * width + x;
        if (z < depth[i]) {
          depth[i] = z;
          pixels[i] = idx;
        }
      }
    }
  }
  return { width, height, pixels, palette };
}

// ---- PNG 만들기 (압축 없이 저장. 색 번호 그림이라 크기가 작다) ----

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array, start: number, end: number): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** 색 번호 그림을 PNG 파일 바이트로 */
export function encodePng(image: RasterImage): Uint8Array {
  const { width, height, pixels, palette } = image;
  const rowLen = width + 1;   // 줄마다 맨 앞 1바이트(거르기 없음)
  const raw = new Uint8Array(rowLen * height);
  for (let y = 0; y < height; y++) raw.set(pixels.subarray(y * width, (y + 1) * width), y * rowLen + 1);

  // zlib: 머리 2바이트 + 압축 안 한 덩어리들(최대 65535바이트씩) + adler32
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const zlib = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  let p = 0;
  zlib[p++] = 0x78; zlib[p++] = 0x01;
  for (let off = 0, i = 0; i < blocks; i++) {
    const len = Math.min(65535, raw.length - off);
    zlib[p++] = i === blocks - 1 ? 1 : 0;
    zlib[p++] = len & 0xff; zlib[p++] = len >>> 8;
    zlib[p++] = ~len & 0xff; zlib[p++] = (~len >>> 8) & 0xff;
    zlib.set(raw.subarray(off, off + len), p);
    p += len; off += len;
  }
  let s1 = 1, s2 = 0;
  for (let i = 0; i < raw.length; i++) {
    s1 = (s1 + raw[i]) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  const adler = ((s2 << 16) | s1) >>> 0;
  zlib[p++] = adler >>> 24; zlib[p++] = (adler >>> 16) & 0xff; zlib[p++] = (adler >>> 8) & 0xff; zlib[p++] = adler & 0xff;

  const plte = new Uint8Array(palette.length * 3);
  palette.forEach((rgb, i) => plte.set(rgb, i * 3));
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width); dv.setUint32(4, height);
  ihdr[8] = 8;   // 색 번호 하나에 8비트
  ihdr[9] = 3;   // 색 번호(팔레트) 그림

  const chunks: Array<[string, Uint8Array]> = [['IHDR', ihdr], ['PLTE', plte], ['IDAT', zlib], ['IEND', new Uint8Array(0)]];
  const total = 8 + chunks.reduce((sum, [, data]) => sum + 12 + data.length, 0);
  const out = new Uint8Array(total);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const ov = new DataView(out.buffer);
  let q = 8;
  for (const [type, data] of chunks) {
    ov.setUint32(q, data.length);
    for (let i = 0; i < 4; i++) out[q + 4 + i] = type.charCodeAt(i);
    out.set(data, q + 8);
    ov.setUint32(q + 8 + data.length, crc32(out, q + 4, q + 8 + data.length));
    q += 12 + data.length;
  }
  return out;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** 바이트를 base64 글자로 (기기마다 btoa 가 있는지 달라서 직접 한다) */
export function toBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  let chunk = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i], b1 = bytes[i + 1], b2 = bytes[i + 2];
    const n = (b0 << 16) | ((b1 ?? 0) << 8) | (b2 ?? 0);
    chunk += B64[(n >>> 18) & 63] + B64[(n >>> 12) & 63]
      + (i + 1 < bytes.length ? B64[(n >>> 6) & 63] : '=')
      + (i + 2 < bytes.length ? B64[n & 63] : '=');
    if (chunk.length >= 8192) { parts.push(chunk); chunk = ''; }
  }
  parts.push(chunk);
  return parts.join('');
}

/** 그림 한 장을 Image 에 바로 넣을 수 있는 주소로 */
export function renderBlockPng(mesh: BlockMesh, mvp: Mat4, size: number, background?: [number, number, number]): string {
  return `data:image/png;base64,${toBase64(encodePng(rasterize(mesh, mvp, size, size, background)))}`;
}
