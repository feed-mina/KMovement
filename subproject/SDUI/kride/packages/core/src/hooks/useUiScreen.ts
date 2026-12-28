'use client';
import { useQuery } from "@tanstack/react-query";
import { Metadata } from "../engine/type";
import { authFetch } from "../lib/authFetch";
import { sessionCacheKey, useSessionStore } from "../store/session-store";

/**
 * How long one screen-metadata request may wait for the server.
 *
 * `fetch` has no timeout of its own. When the API host accepts nothing (a
 * stopped server, a stale DNS record), a phone used to sit on "불러오는 중…"
 * for minutes with no way to tell why. Ending the request turns that into the
 * error screen, which shows the target server and a diagnostic code.
 */
export const UI_SCREEN_TIMEOUT_MS = 15_000;

export async function fetchUiScreen(
  screenId: string,
  apiBase = "",
  options: { signal?: AbortSignal; timeoutMs?: number; headers?: Record<string, string> } = {},
): Promise<Metadata[]> {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? UI_SCREEN_TIMEOUT_MS;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  // Also stop when react-query cancels the query (screen left, refetch).
  const onCallerAbort = () => controller.abort();
  if (options.signal?.aborted) controller.abort();
  options.signal?.addEventListener("abort", onCallerAbort);

  try {
    const url = `${apiBase}/api/ui/${screenId}`;
    const res = options.headers
      ? await fetch(url, { headers: options.headers, signal: controller.signal })
      : await authFetch(url, { signal: controller.signal });
    // Status is part of the message so release builds, which have no logs,
    // can tell a server rejection apart from an unreachable host on screen.
    if (!res.ok) throw new Error(`Failed to load screen: ${screenId} (HTTP ${res.status})`);
    const json = await res.json();
    return json.data ?? [];
  } catch (error) {
    if (timedOut) {
      throw new Error(`Failed to load screen: ${screenId} (timeout after ${timeoutMs}ms)`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onCallerAbort);
  }
}

export function useUiScreen(screenId: string, apiBase = "") {
  // Role-gated screens (ADMIN_DASHBOARD 등) are filtered server-side by the
  // caller's role: send the bearer token when we have one, and key the cache
  // on who is logged in so login/logout swaps the metadata instead of reusing GUEST rows.
  const session = useSessionStore(sessionCacheKey);

  return useQuery<Metadata[]>({
    queryKey: ["ui-screen", screenId, session],
    queryFn: ({ signal }) => fetchUiScreen(screenId, apiBase, { signal }),
    staleTime: 1000 * 60 * 5,
    // One retry is enough to ride out a blip; more only keeps the phone on the
    // loading screen longer before it can show why the server did not answer.
    retry: 1,
    enabled: !!screenId,
  });
}
