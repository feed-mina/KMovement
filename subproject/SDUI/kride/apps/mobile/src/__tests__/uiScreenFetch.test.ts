import { fetchUiScreen } from '@kride/core';
import { summarizeMobileFailure } from '../mobileDiagnostics';

// The phone in the field sat on "불러오는 중…" because a request to an
// unanswering API host never ended. These tests pin that a hung request now
// ends and reads as a timeout on the device's error screen.
describe('fetchUiScreen', () => {
  const realFetch = global.fetch;

  afterEach(() => {
    global.fetch = realFetch;
    jest.useRealTimers();
  });

  it('ends a request the server never answers and reports it as a timeout', async () => {
    jest.useFakeTimers();
    global.fetch = jest.fn(
      (_url: unknown, init?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
        }),
    ) as unknown as typeof fetch;

    const pending = fetchUiScreen('MAIN_PAGE', 'https://api.example.com', { timeoutMs: 1_000, headers: {} });
    const settled = pending.catch((error: unknown) => error);
    jest.advanceTimersByTime(1_000);
    const error = await settled;

    expect(error).toBeInstanceOf(Error);
    expect(summarizeMobileFailure(error).code).toBe('KRIDE-MOBILE-TIMEOUT');
  });

  it('returns the screen rows when the server answers', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: [{ component_id: 'TITLE' }] }),
    })) as unknown as typeof fetch;

    await expect(fetchUiScreen('MAIN_PAGE', 'https://api.example.com', { headers: {} })).resolves.toEqual([
      { component_id: 'TITLE' },
    ]);
  });

  it('keeps the HTTP status in the error so the device can show it', async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })) as unknown as typeof fetch;

    const error = await fetchUiScreen('MAIN_PAGE', 'https://api.example.com', { headers: {} }).catch((e: unknown) => e);
    expect(summarizeMobileFailure(error).code).toBe('KRIDE-MOBILE-SCREEN-404');
  });
});
