/** @jest-environment node */
import { GET, POST } from '@/app/api/kride/block-from-photo/route';

const saved = { ...process.env };
const originalFetch = global.fetch;
const post = (body: unknown, cookie = 'session=fixture') => new Request('http://web/api/kride/block-from-photo', { method: 'POST', headers: { cookie }, body: typeof body === 'string' ? body : JSON.stringify(body) }) as any;
const get = () => new Request('http://web/api/kride/block-from-photo', { headers: { cookie: 'session=fixture' } }) as any;

beforeEach(() => {
    process.env.FASTAPI_URL = 'http://cpu'; process.env.AUTH_BACKEND_URL = 'http://auth'; process.env.KRIDE_INTERNAL_TOKEN = 'fixture';
    global.fetch = jest.fn().mockResolvedValueOnce(Response.json({ isLoggedIn: true, userSqno: 7 }));
});
afterEach(() => { process.env = { ...saved }; global.fetch = originalFetch; });

test('로그인한 사용자의 사진만 서버 열쇠와 함께 넘긴다', async () => {
    (fetch as jest.Mock).mockResolvedValueOnce(Response.json({ block: { id: 'photo' }, remainingToday: 2, dailyLimit: 3 }));
    const result = await POST(post({ image: 'abc', userSqno: 99, extra: 'dropped' }));
    expect(result.status).toBe(200);
    expect((fetch as jest.Mock).mock.calls[0][0]).toBe('http://auth/api/auth/me');
    expect((fetch as jest.Mock).mock.calls[0][1].headers.cookie).toBe('session=fixture');
    const [url, init] = (fetch as jest.Mock).mock.calls[1];
    expect(url).toBe('http://cpu/api/public/block-from-photo');
    expect(JSON.parse(init.body)).toEqual({ image: 'abc' });
    expect(init.headers['X-Kride-User']).toBe('7');
    expect(init.headers['X-Kride-Token']).toBe('fixture');
    expect(result.headers.get('Cache-Control')).toBe('private, no-store');
    expect(JSON.stringify(await result.json())).not.toContain('fixture');
});

test('로그인하지 않았으면 서버를 부르지 않는다', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce(Response.json({ isLoggedIn: false }));
    expect((await POST(post({ image: 'abc' }))).status).toBe(401);
    expect(fetch).toHaveBeenCalledTimes(1);
    global.fetch = jest.fn().mockResolvedValueOnce(new Response('', { status: 401 }));
    expect((await GET(get())).status).toBe(401);
    expect(fetch).toHaveBeenCalledTimes(1);
});

test('설정이 없으면 준비 중으로 닫혀 있다', async () => {
    delete process.env.KRIDE_INTERNAL_TOKEN;
    expect((await POST(post({ image: 'abc' }))).status).toBe(503);
    expect((await GET(get())).status).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
});

test('너무 큰 사진과 잘못된 입력은 넘기지 않는다', async () => {
    expect((await POST(post({ image: 'a'.repeat(820_001) }))).status).toBe(413);
    for (const bad of ['{not json', { image: 5 }, {}]) {
        global.fetch = jest.fn().mockResolvedValueOnce(Response.json({ isLoggedIn: true, userSqno: 7 }));
        expect((await POST(post(bad))).status).toBe(400);
        expect(fetch).toHaveBeenCalledTimes(1);
    }
});

test.each([403, 422, 429, 502, 503, 504])('서버의 상태 %i 와 내용을 그대로 돌려준다', async (status) => {
    const problem = { detail: { code: 'daily_limit', message: '다 썼어요.' } };
    (fetch as jest.Mock).mockResolvedValueOnce(Response.json(problem, { status }));
    const result = await POST(post({ image: 'abc' }));
    expect(result.status).toBe(status);
    expect(await result.json()).toEqual(problem);
});

test('연결 실패는 502, 시간 초과는 504', async () => {
    (fetch as jest.Mock).mockRejectedValueOnce(new TypeError('fetch failed'));
    expect((await POST(post({ image: 'abc' }))).status).toBe(502);
    global.fetch = jest.fn().mockResolvedValueOnce(Response.json({ isLoggedIn: true, userSqno: 7 })).mockRejectedValueOnce(Object.assign(new Error('slow'), { name: 'TimeoutError' }));
    expect((await POST(post({ image: 'abc' }))).status).toBe(504);
});

test('남은 횟수를 사용자 번호와 함께 묻는다', async () => {
    (fetch as jest.Mock).mockResolvedValueOnce(Response.json({ remainingToday: 3, dailyLimit: 3 }));
    const result = await GET(get());
    expect(await result.json()).toEqual({ remainingToday: 3, dailyLimit: 3 });
    const [url, init] = (fetch as jest.Mock).mock.calls[1];
    expect(url).toBe('http://cpu/api/public/block-from-photo/quota');
    expect(init.headers['X-Kride-User']).toBe('7');
});
