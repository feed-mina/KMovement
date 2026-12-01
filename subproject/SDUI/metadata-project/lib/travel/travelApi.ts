/**
 * 여행 운영 서버 주소(V131, /api/v1/travel/**) 호출. 로그인 쿠키를 함께 보낸다.
 * 응답은 ApiResponse { data } 모양이라 data 만 돌려준다. 실패하면 상태 번호를 담은 Error.
 */
export class TravelApiError extends Error {
    constructor(public readonly status: number, message?: string) { super(message ?? String(status)); }
}

export async function travelRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(path, {
        credentials: 'include',
        cache: 'no-store',
        ...init,
        headers: init.body ? { 'Content-Type': 'application/json', ...(init.headers ?? {}) } : init.headers,
    });
    let body: { data?: T; message?: string } | null = null;
    try { body = await response.json(); } catch { body = null; }
    if (!response.ok) throw new TravelApiError(response.status, body?.message);
    return (body?.data ?? null) as T;
}

export const json = (value: unknown): string => JSON.stringify(value);
