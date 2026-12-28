import { normalizeKpopProductCandidate, type KpopProductCandidate } from '@kride/core';

const PUBLIC_POLICY = 'public-evidence-v1';

export type ProductFilters = { q?: string; artistId?: string; eventId?: string };

/**
 * Reads the public product list the way the web's PublicProductCatalogScreen
 * does: `view=public`, no sign-in, and only trusts answers that carry the
 * public-evidence header. The older call without `view=public` is what
 * showed "서버 오류가 발생했습니다" in the app.
 */
export const fetchPublicProductCandidates = async (
  apiBase: string,
  filters: ProductFilters,
  signal?: AbortSignal,
): Promise<KpopProductCandidate[]> => {
  const params = new URLSearchParams({ view: 'public', limit: '20' });
  if (filters.q) params.set('q', filters.q);
  if (filters.artistId) params.set('artistId', filters.artistId);
  if (filters.eventId) params.set('eventId', filters.eventId);
  const response = await fetch(`${apiBase}/api/v1/kpop/product-candidates?${params.toString()}`, {
    signal,
    credentials: 'omit',
  });
  if (response.status === 400) throw new Error('invalid');
  if (!response.ok) throw new Error(String(response.status));
  const body = await response.json();
  if (!Array.isArray(body?.data) || response.headers.get('X-Candidate-Policy') !== PUBLIC_POLICY) {
    throw new Error('invalid public contract');
  }
  return body.data.map(normalizeKpopProductCandidate);
};
