/**
 * 코스 만들기 2단계에서 고른 아티스트를 로그인 사용자의 '저장한 아티스트'(마이페이지)에 담는다.
 * 서버 저장은 이미 저장된 경우에도 그대로 성공한다(ON CONFLICT). 실패해도 코스 만들기는 계속된다.
 */
export async function saveSelectedArtist(artistId: unknown): Promise<boolean> {
  const id = typeof artistId === 'number' ? artistId : Number(artistId);
  if (!Number.isInteger(id) || id <= 0 || typeof fetch !== 'function') return false;
  try {
    const response = await fetch(`/api/v1/kpop/me/saved/artists/${id}`, {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
    });
    return response.ok;
  } catch {
    return false;
  }
}
