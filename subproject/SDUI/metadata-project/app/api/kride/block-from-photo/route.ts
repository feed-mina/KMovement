import { NextRequest, NextResponse } from 'next/server';

/**
 * 블록 기념품 4단계: 사진 → 블록. AI 코스(/api/kride/recommend/itinerary)와 같은 길이다.
 * 로그인 쿠키로 사용자를 확인하고, 서버만 아는 열쇠로 FastAPI 를 부른다. 사진은 여기에 저장하지 않는다.
 */
const MAX_BODY_CHARS = 820_000; // base64 사진 600KB + 여유

const reply = (body: unknown, status: number) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

function settings() {
    const base = process.env.FASTAPI_URL ?? process.env.KRIDE_FASTAPI_URL ?? process.env.GCP_FASTAPI_URL;
    const auth = process.env.AUTH_BACKEND_URL ?? process.env.BACKEND_URL;
    const token = process.env.KRIDE_INTERNAL_TOKEN;
    return base && auth && token ? { base, auth, token } : null;
}

async function userOf(request: NextRequest, auth: string): Promise<number | NextResponse> {
    const identity = await fetch(`${auth}/api/auth/me`, { headers: { cookie: request.headers.get('cookie') ?? '' }, signal: AbortSignal.timeout(8000), cache: 'no-store' });
    if (!identity.ok) return reply({ error: '로그인이 필요합니다.' }, identity.status >= 500 ? 503 : 401);
    const user = await identity.json();
    if (!user.isLoggedIn || !Number.isSafeInteger(user.userSqno)) return reply({ error: '로그인이 필요합니다.' }, 401);
    return user.userSqno;
}

async function relay(result: Response) {
    try { return reply(await result.json(), result.status); }
    catch { return reply({ error: '서버 응답을 확인하지 못했습니다.' }, result.ok ? 502 : result.status); }
}

const failure = (e: unknown) => {
    const timeout = e instanceof Error && (e.name === 'AbortError' || e.name === 'TimeoutError');
    return reply({ error: timeout ? '시간이 초과됐습니다.' : '서버에 연결하지 못했습니다.' }, timeout ? 504 : 502);
};

export async function POST(request: NextRequest) {
    const env = settings();
    if (!env) return reply({ error: '사진 블록 기능을 준비 중입니다.' }, 503);
    try {
        const user = await userOf(request, env.auth);
        if (typeof user !== 'number') return user;
        const text = await request.text();
        if (text.length > MAX_BODY_CHARS) return reply({ error: '사진이 너무 큽니다.' }, 413);
        let image: unknown;
        try { image = (JSON.parse(text) as { image?: unknown }).image; } catch { return reply({ error: '입력을 확인해 주세요.' }, 400); }
        if (typeof image !== 'string') return reply({ error: '입력을 확인해 주세요.' }, 400);
        const result = await fetch(`${env.base}/api/public/block-from-photo`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Kride-Token': env.token, 'X-Kride-User': String(user) },
            body: JSON.stringify({ image }), signal: AbortSignal.timeout(80_000), cache: 'no-store',
        });
        return await relay(result);
    } catch (e) { return failure(e); }
}

/** 오늘 남은 횟수 */
export async function GET(request: NextRequest) {
    const env = settings();
    if (!env) return reply({ error: '사진 블록 기능을 준비 중입니다.' }, 503);
    try {
        const user = await userOf(request, env.auth);
        if (typeof user !== 'number') return user;
        const result = await fetch(`${env.base}/api/public/block-from-photo/quota`, {
            headers: { 'X-Kride-Token': env.token, 'X-Kride-User': String(user) }, signal: AbortSignal.timeout(8000), cache: 'no-store',
        });
        return await relay(result);
    } catch (e) { return failure(e); }
}
