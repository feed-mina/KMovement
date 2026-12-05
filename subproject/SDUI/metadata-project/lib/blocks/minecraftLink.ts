import { travelRequest } from '@/lib/travel/travelApi';

/**
 * 마인크래프트 연결 상태 (서버 V136). open 이 false 면 게임 서버를 아직 열지 않은 것이라 화면에 연결 칸을 보이지 않는다.
 * code 는 아직 쓸 수 있는 연결 코드가 있을 때만 있다. 시각은 1970년부터의 밀리초.
 */
export interface MinecraftLinkStatus {
    open: boolean;
    serverAddress: string | null;
    linked: boolean;
    playerName: string | null;
    linkedAtMs: number | null;
    code: string | null;
    codeExpiresAtMs: number | null;
}

const PATH = '/api/v1/travel/me/minecraft-link';

function read(value: unknown): MinecraftLinkStatus {
    const v = (value ?? {}) as Partial<MinecraftLinkStatus>;
    const text = (x: unknown) => (typeof x === 'string' && x ? x : null);
    const time = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
    return { open: v.open === true, serverAddress: text(v.serverAddress), linked: v.linked === true, playerName: text(v.playerName),
        linkedAtMs: time(v.linkedAtMs), code: text(v.code), codeExpiresAtMs: time(v.codeExpiresAtMs) };
}

export async function fetchMinecraftLink(): Promise<MinecraftLinkStatus> { return read(await travelRequest(PATH)); }
/** 새 연결 코드를 받는다. 앞서 받은 코드는 못 쓰게 된다. */
export async function issueMinecraftCode(): Promise<MinecraftLinkStatus> { return read(await travelRequest(`${PATH}/code`, { method: 'POST' })); }
export async function unlinkMinecraft(): Promise<MinecraftLinkStatus> { return read(await travelRequest(PATH, { method: 'DELETE' })); }
