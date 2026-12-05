import { notifyTravelState, travelStorageKey } from '@/lib/travel/travelStorage';
import { parseBlockModel, type BlockModel } from './blockModel';

/** 사진으로 만든 블록 한 개. 이 기기(브라우저)에만 보관한다. */
export interface PhotoBlock {
    id: string;
    model: BlockModel;
    /** 만든 순간 (1970년부터의 밀리초) */
    madeAt: number;
}

export interface PhotoQuota { remainingToday: number; dailyLimit: number }

export type PhotoBlockErrorKind =
    | 'file' | 'login' | 'forbidden' | 'daily-limit' | 'busy' | 'refused' | 'not-ready' | 'timeout' | 'failed' | 'network';

export class PhotoBlockError extends Error {
    constructor(public kind: PhotoBlockErrorKind, message: string) { super(message); this.name = 'PhotoBlockError'; }
}

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_PHOTO_FILE_BYTES = 15 * 1024 * 1024;
/** 서버로 보내기 전에 줄이는 긴 변의 길이(칸). 서버도 같은 크기로 다시 그린다. */
export const SEND_SIDE = 512;
export const MAX_KEPT = 12;
const KEY = 'kride:photo-blocks.v1';
const API = '/api/kride/block-from-photo';

const FALLBACK: Record<PhotoBlockErrorKind, string> = {
    file: 'JPEG · PNG · WEBP 사진만 쓸 수 있어요.',
    login: '로그인한 뒤에 사진으로 블록을 만들 수 있어요.',
    forbidden: '지금은 허용된 시험 계정만 쓸 수 있는 기능이에요.',
    'daily-limit': '오늘 만들 수 있는 횟수를 모두 썼어요. 내일 다시 만들 수 있어요.',
    busy: '지금 요청이 많아요. 잠시 후 다시 시도해 주세요.',
    refused: '이 사진은 블록으로 만들 수 없어요. 건물 · 풍경 · 사물 사진을 올려 주세요.',
    'not-ready': '사진 블록 기능을 준비 중이에요.',
    timeout: '시간이 초과됐어요. 다시 시도해 주세요.',
    failed: '블록을 만들지 못했어요. 다시 시도해 주세요.',
    network: '서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.',
};

/** 서버의 답(상태 번호와 내용)을 화면에 보여 줄 오류로 바꾼다. 서버가 준 문장이 있으면 그 문장을 쓴다. */
export function photoBlockHttpError(status: number, payload: unknown): PhotoBlockError {
    const detail = (payload as { detail?: unknown } | null)?.detail;
    const code = typeof detail === 'object' && detail ? (detail as { code?: unknown }).code : undefined;
    const said = typeof detail === 'object' && detail ? (detail as { message?: unknown }).message : undefined;
    const kind: PhotoBlockErrorKind = status === 401 ? 'login' : status === 403 ? 'forbidden'
        : status === 429 ? (code === 'daily_limit' || code === 'budget' ? 'daily-limit' : 'busy')
        : status === 422 ? (typeof code === 'string' && code.startsWith('refused_') ? 'refused' : 'file')
        : status === 413 || status === 400 ? 'file' : status === 503 ? 'not-ready' : status === 504 ? 'timeout' : 'failed';
    // 로그인 · 권한 문장은 서버마다 달라 우리 문장으로 통일한다.
    const text = typeof said === 'string' && said && kind !== 'login' && kind !== 'forbidden' ? said : FALLBACK[kind];
    return new PhotoBlockError(kind, text);
}

export function checkPhotoFile(file: { type: string; size: number }): void {
    if (!PHOTO_TYPES.includes(file.type) || file.size <= 0 || file.size > MAX_PHOTO_FILE_BYTES) throw new PhotoBlockError('file', FALLBACK.file);
}

/** 사진을 긴 변 512칸 JPEG 로 줄여 base64 로 만든다(브라우저 전용). 줄이면서 위치 등 부가 정보도 사라진다. */
export async function shrinkPhoto(file: Blob): Promise<string> {
    try {
        const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        const scale = Math.min(1, SEND_SIDE / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no canvas');
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close?.();
        const url = canvas.toDataURL('image/jpeg', 0.85);
        const data = url.slice(url.indexOf(',') + 1);
        if (!url.startsWith('data:image/jpeg') || data.length < 100) throw new Error('encode failed');
        return data;
    } catch {
        throw new PhotoBlockError('file', '이 사진을 읽지 못했어요. 다른 사진으로 시도해 주세요.');
    }
}

async function call(init?: RequestInit): Promise<unknown> {
    let response: Response;
    try {
        response = await fetch(API, { ...init, credentials: 'include', cache: 'no-store' });
    } catch {
        throw new PhotoBlockError('network', FALLBACK.network);
    }
    let payload: unknown = null;
    try { payload = await response.json(); } catch { /* 내용 없는 답 */ }
    if (!response.ok) throw photoBlockHttpError(response.status, payload);
    return payload;
}

function quotaOf(payload: unknown): PhotoQuota | null {
    const p = payload as Partial<PhotoQuota> | null;
    return p && Number.isInteger(p.remainingToday) && Number.isInteger(p.dailyLimit) ? { remainingToday: p.remainingToday as number, dailyLimit: p.dailyLimit as number } : null;
}

/** 오늘 남은 횟수. 로그인 전이거나 준비 중이면 PhotoBlockError 를 던진다. */
export async function fetchPhotoQuota(): Promise<PhotoQuota> {
    const quota = quotaOf(await call());
    if (!quota) throw new PhotoBlockError('failed', FALLBACK.failed);
    return quota;
}

/** 줄인 사진(base64)을 보내 블록을 받는다. 받은 블록은 웹의 규칙(parseBlockModel)으로 한 번 더 검사한다. */
export async function requestPhotoBlock(image: string): Promise<{ model: BlockModel; quota: PhotoQuota | null }> {
    const payload = await call({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image }) });
    const model = parseBlockModel((payload as { block?: unknown } | null)?.block);
    if (!model) throw new PhotoBlockError('failed', FALLBACK.failed);
    return { model, quota: quotaOf(payload) };
}

/** 이 기기에 보관한 사진 블록. 새것이 앞에 온다. 망가진 값은 건너뛴다. */
export function listPhotoBlocks(): PhotoBlock[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = JSON.parse(window.localStorage.getItem(travelStorageKey(KEY)) ?? '[]');
        if (!Array.isArray(raw)) return [];
        const blocks: PhotoBlock[] = [];
        for (const item of raw) {
            const model = parseBlockModel((item as { model?: unknown } | null)?.model);
            const { id, madeAt } = (item ?? {}) as { id?: unknown; madeAt?: unknown };
            if (model && typeof id === 'string' && id && typeof madeAt === 'number' && Number.isFinite(madeAt)) blocks.push({ id, model, madeAt });
        }
        return blocks.slice(0, MAX_KEPT);
    } catch {
        return [];
    }
}

function write(blocks: PhotoBlock[]): void {
    try { window.localStorage.setItem(travelStorageKey(KEY), JSON.stringify(blocks)); } catch { /* 저장이 막힌 브라우저: 화면 값만 유지 */ }
    notifyTravelState();
}

/** 만든 블록을 보관한다. MAX_KEPT 개를 넘으면 가장 오래된 것부터 밀려난다. */
export function keepPhotoBlock(model: BlockModel, now: number = Date.now()): PhotoBlock {
    const block: PhotoBlock = { id: `photo-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`, model: { ...model, id: 'photo' }, madeAt: now };
    write([block, ...listPhotoBlocks()].slice(0, MAX_KEPT));
    return block;
}

export function removePhotoBlock(id: string): void {
    write(listPhotoBlocks().filter((block) => block.id !== id));
}
