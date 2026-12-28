import { authHeader, useSessionStore } from "../store/session-store";

/**
 * Signed-in requests for the app.
 *
 * The access token lasts one hour. The web renews it through axios
 * (metadata-project services/axios.tsx); the app kept its refresh token but
 * never used it, so every login quietly stopped working after an hour. Every
 * request that sends `authHeader()` goes through `authFetch`, which renews the
 * login on a 401 and sends the request once more.
 */

const REFRESH_TIMEOUT_MS = 15_000;

/** renewed: new tokens stored · ended: login is over, now a guest · unavailable: could not ask, login kept */
export type RefreshOutcome = "renewed" | "ended" | "unavailable";

let running: Promise<RefreshOutcome> | null = null;

const renew = async (apiBase: string): Promise<RefreshOutcome> => {
  const { refreshToken, user } = useSessionStore.getState();
  // The person may log out or in again while the server answers; then this answer is no longer about them.
  const isCurrent = () => useSessionStore.getState().refreshToken === refreshToken;
  const end = async (): Promise<RefreshOutcome> => {
    if (isCurrent()) await useSessionStore.getState().clearSession();
    return "ended";
  };
  if (!refreshToken) return end();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REFRESH_TIMEOUT_MS);
  try {
    const response = await fetch(`${apiBase}/api/auth/refresh`, {
      method: "POST",
      // Leftover cookies could belong to an earlier account; the header alone says who this is.
      credentials: "omit",
      headers: { "X-Platform": "app", "Authorization-Refresh": refreshToken },
      signal: controller.signal,
    });
    if (response.status === 401) return await end();
    if (!response.ok) return "unavailable";
    const body = await response.json();
    if (!body?.accessToken) return "unavailable";
    if (isCurrent()) {
      await useSessionStore.getState().setSession({
        ...user,
        ...(body.userSqno ? { userId: body.userId, userSqno: body.userSqno, email: body.email, role: body.role } : {}),
        accessToken: body.accessToken,
        refreshToken: body.refreshToken || refreshToken,
      });
    }
    return "renewed";
  } catch {
    return "unavailable";
  } finally {
    clearTimeout(timer);
  }
};

/** One renewal at a time: the server swaps the refresh token on each use, so a second call would be refused. */
export const refreshSession = (apiBase: string): Promise<RefreshOutcome> => {
  if (!running) {
    running = renew(apiBase).finally(() => {
      running = null;
    });
  }
  return running;
};

/**
 * `fetch` with the login attached. When the login has truly ended, the second
 * try goes out as a guest: public pages keep working and member-only ones
 * answer 401 as before.
 */
export const authFetch = async (url: string, init: RequestInit = {}): Promise<Response> => {
  const send = () =>
    fetch(url, { ...init, headers: { ...authHeader(), ...(init.headers as Record<string, string> | undefined) } });

  const sentWith = useSessionStore.getState().accessToken;
  const response = await send();
  if (response.status !== 401 || !sentWith) return response;

  // Skip the renewal when another request already did it while this one was on its way.
  if (useSessionStore.getState().accessToken === sentWith) {
    const at = url.indexOf("/api/");
    if (at < 0 || (await refreshSession(url.slice(0, at))) === "unavailable") return response;
  }
  if (init.signal?.aborted) return response;
  return send();
};
