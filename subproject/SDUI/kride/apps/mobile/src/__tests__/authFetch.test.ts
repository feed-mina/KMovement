import {
  authFetch,
  fetchUiScreen,
  hydrateSession,
  refreshSession,
  sessionCacheKey,
  setSessionStorage,
  useSessionStore,
} from '@kride/core';

/** 0.3.12 (2026-12-28): logins used to stop working after one hour, and Kakao logins had no user number. */
const API = 'https://api.example';

const reply = (status: number, body: unknown = {}) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

const token = (claims: Record<string, unknown>) =>
  ['h', Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url'), 's'].join('.');

type Call = { url: string; auth?: string; init: RequestInit };

describe('authFetch', () => {
  const realFetch = global.fetch;
  let calls: Call[];

  /** Accepts only `valid` as the access token; the refresh address answers with `refresh`. */
  const serve = (valid: string, refresh: () => Promise<Response>, guest = 401) => {
    global.fetch = jest.fn(async (url: string, init: RequestInit = {}) => {
      const auth = (init.headers as Record<string, string> | undefined)?.Authorization;
      calls.push({ url, auth, init });
      if (url.endsWith('/api/auth/refresh')) return refresh();
      if (!auth) return reply(guest);
      return reply(auth === `Bearer ${valid}` ? 200 : 401);
    }) as unknown as typeof fetch;
  };
  const refreshCalls = () => calls.filter((c) => c.url.endsWith('/api/auth/refresh'));

  beforeEach(async () => {
    calls = [];
    await useSessionStore.getState().setSession({
      accessToken: 'old', refreshToken: 'r1', userId: 'mina', userSqno: 7, email: 'a@b.c', role: 'ROLE_USER',
    });
  });

  afterEach(async () => {
    global.fetch = realFetch;
    setSessionStorage(null);
    await useSessionStore.getState().clearSession();
  });

  it('renews an expired login, repeats the request and keeps who is logged in', async () => {
    serve('new', async () => reply(200, { accessToken: 'new', refreshToken: 'r2' }));

    const res = await authFetch(`${API}/api/v1/kpop/x`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });

    expect(res.status).toBe(200);
    expect(calls.map((c) => c.auth)).toEqual(['Bearer old', undefined, 'Bearer new']);
    expect(calls[1].url).toBe(`${API}/api/auth/refresh`);
    expect(calls[1].init).toMatchObject({ method: 'POST', credentials: 'omit', headers: { 'X-Platform': 'app', 'Authorization-Refresh': 'r1' } });
    expect(calls[2].init).toMatchObject({ method: 'POST', body: '{}' });
    expect(useSessionStore.getState()).toMatchObject({
      accessToken: 'new', refreshToken: 'r2', isLoggedIn: true, user: { userId: 'mina', userSqno: 7, email: 'a@b.c', role: 'ROLE_USER' },
    });
  });

  it('asks for a new login only once when several requests expire together', async () => {
    serve('new', async () => reply(200, { accessToken: 'new', refreshToken: 'r2' }));
    const all = await Promise.all([1, 2, 3, 4].map((n) => authFetch(`${API}/api/v1/kpop/${n}`)));
    expect(all.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(refreshCalls()).toHaveLength(1);
  });

  it('does not renew again when another request already did it', async () => {
    let answerSlow: (value: Response) => void = () => undefined;
    serve('new', async () => reply(200, { accessToken: 'new', refreshToken: 'r2' }));
    const served = global.fetch;
    let first = true;
    global.fetch = jest.fn((url: string, init: RequestInit = {}) => {
      if (url.endsWith('/slow') && first) {
        first = false;
        return new Promise<Response>((resolve) => { answerSlow = resolve; });
      }
      return served(url, init);
    }) as unknown as typeof fetch;

    const slow = authFetch(`${API}/api/slow`);
    await authFetch(`${API}/api/quick`);
    answerSlow(reply(401));

    expect((await slow).status).toBe(200);
    expect(refreshCalls()).toHaveLength(1);
  });

  it('ends the login when the server refuses the refresh token, and still opens public pages', async () => {
    serve('new', async () => reply(401), 200);
    const res = await authFetch(`${API}/api/ui/MAIN_PAGE`);
    expect(res.status).toBe(200);
    expect(calls.map((c) => c.auth)).toEqual(['Bearer old', undefined, undefined]);
    expect(useSessionStore.getState()).toMatchObject({ isLoggedIn: false, accessToken: null, user: null });
  });

  it.each([
    ['the server is down', async () => reply(503)],
    ['the phone is offline', async () => { throw new TypeError('Network request failed'); }],
  ])('keeps the login when %s', async (_name, refresh) => {
    serve('new', refresh as () => Promise<Response>);
    const res = await authFetch(`${API}/api/v1/kpop/x`);
    expect(res.status).toBe(401);
    expect(calls).toHaveLength(2);
    expect(useSessionStore.getState()).toMatchObject({ isLoggedIn: true, refreshToken: 'r1' });
  });

  it('drops a renewal that arrives after someone else logged in', async () => {
    serve('new', async () => {
      await useSessionStore.getState().setSession({ accessToken: 'other', refreshToken: 'other-r', userSqno: 9 });
      return reply(200, { accessToken: 'new', refreshToken: 'r2' });
    });
    await refreshSession(API);
    expect(useSessionStore.getState()).toMatchObject({ accessToken: 'other', refreshToken: 'other-r', user: { userSqno: 9 } });
  });

  it('leaves guests and other answers alone', async () => {
    serve('old', async () => reply(200));
    expect((await authFetch(`${API}/api/v1/kpop/x`)).status).toBe(200);
    await useSessionStore.getState().clearSession();
    expect((await authFetch(`${API}/api/v1/kpop/x`)).status).toBe(401);
    expect(refreshCalls()).toHaveLength(0);
  });

  it('loads a screen again after the login was renewed', async () => {
    global.fetch = jest.fn(async (url: string, init: RequestInit = {}) => {
      if (url.endsWith('/api/auth/refresh')) return reply(200, { accessToken: 'new', refreshToken: 'r2' });
      const auth = (init.headers as Record<string, string>).Authorization;
      return auth === 'Bearer new' ? reply(200, { data: [{ component_id: 'TITLE' }] }) : reply(401);
    }) as unknown as typeof fetch;
    await expect(fetchUiScreen('MY_PAGE', API)).resolves.toEqual([{ component_id: 'TITLE' }]);
  });

  it('keeps the screen cache key when only the token changes', () => {
    const user = { userId: 'mina', userSqno: 7, email: null, role: 'ROLE_USER' };
    expect(sessionCacheKey({ accessToken: 'a', user })).toBe(sessionCacheKey({ accessToken: 'b', user }));
    expect(sessionCacheKey({ accessToken: 'a', user })).not.toBe(sessionCacheKey({ accessToken: 'a', user: { ...user, userSqno: 8 } }));
    expect(sessionCacheKey({ accessToken: null, user: null })).toBe('guest');
  });
});

describe('who is logged in after a Kakao login', () => {
  const kakao = token({ sub: 'mina@example.com', email: 'mina@example.com', userSqno: 42, userId: '민아', role: 'ROLE_USER' });
  const expected = { userId: '민아', userSqno: 42, email: 'mina@example.com', role: 'ROLE_USER' };

  afterEach(async () => {
    setSessionStorage(null);
    await useSessionStore.getState().clearSession();
  });

  it('reads the user number from the token the Kakao link brings', async () => {
    await useSessionStore.getState().setSession({ accessToken: kakao, refreshToken: 'r', role: null });
    expect(useSessionStore.getState().user).toEqual(expected);
  });

  it('fills it in for a login an older app version kept', async () => {
    const kept: Record<string, string> = {
      'kride.accessToken': kakao,
      'kride.refreshToken': 'r',
      'kride.user': JSON.stringify({ userId: null, userSqno: null, email: null, role: 'ROLE_USER' }),
    };
    setSessionStorage({
      getItem: async (key) => kept[key] ?? null,
      setItem: async () => undefined,
      removeItem: async () => undefined,
    });
    await hydrateSession();
    expect(useSessionStore.getState()).toMatchObject({ isLoggedIn: true, user: expected });
  });

  it('does not fail on a token it cannot read', async () => {
    await useSessionStore.getState().setSession({ accessToken: 'plain', userId: 'a' });
    expect(useSessionStore.getState().user).toEqual({ userId: 'a', userSqno: null, email: null, role: null });
  });
});
