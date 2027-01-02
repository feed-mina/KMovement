import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { authFetch, useSessionStore } from '@kride/core';
import type { Lang } from './concerts';

const SAY: Record<Lang, { save: string; saved: string; saveShow: string; saveArtist: string; undo: string; failed: string }> = {
  ko: { save: '♡ 저장', saved: '♥ 저장됨', saveShow: '공연 저장', saveArtist: '내 아티스트에 저장', undo: '저장 취소', failed: '저장하지 못했어요. 잠시 뒤에 다시 눌러 주세요.' },
  en: { save: '♡ Save', saved: '♥ Saved', saveShow: 'Save this show', saveArtist: 'Save this artist', undo: 'Remove from saved', failed: 'We could not save it. Please try again.' },
  ja: { save: '♡ 保存', saved: '♥ 保存済み', saveShow: 'この公演を保存', saveArtist: 'このアーティストを保存', undo: '保存を取り消す', failed: '保存できませんでした。もう一度お試しください。' },
  'zh-Hant': { save: '♡ 收藏', saved: '♥ 已收藏', saveShow: '收藏這場演出', saveArtist: '收藏這位藝人', undo: '取消收藏', failed: '無法收藏，請再試一次。' },
};
type Props = { apiBase: string; kind: 'artists' | 'events'; id: number; color?: string; lang?: Lang; onLogin: () => void };

/** 내 목록에 저장 (웹 PersonalSaved 의 SavedToggle 과 같은 주소를 쓴다). */
export default function SaveButton({ apiBase, kind, id, color = '#111111', lang = 'ko', onLogin }: Props) {
  const text = SAY[lang];
  const isLoggedIn = useSessionStore((state) => state.isLoggedIn);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const url = `${apiBase}/api/v1/kpop/me/saved/${kind}/${id}`;

  useEffect(() => {
    setSaved(false);
    setMessage('');
    if (!isLoggedIn) return undefined;
    let active = true;
    authFetch(url)
      .then(async (response) => (response.ok ? (await response.json())?.data : null))
      .then((data) => { if (active) setSaved(data?.saved === true); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [url, isLoggedIn]);

  const press = async () => {
    if (!isLoggedIn) { onLogin(); return; }
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await authFetch(url, { method: saved ? 'DELETE' : 'POST' });
      if (!response.ok) throw new Error(String(response.status));
      setSaved((await response.json())?.data?.saved === true);
    } catch {
      setMessage(text.failed);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View className="items-end">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={saved ? text.undo : kind === 'artists' ? text.saveArtist : text.saveShow}
        accessibilityState={{ selected: saved, disabled: busy }}
        className="min-h-11 justify-center rounded-full bg-white px-4"
        onPress={() => void press()}
      >
        <Text className="text-sm font-bold" style={{ color }}>{saved ? text.saved : text.save}</Text>
      </Pressable>
      {message ? <Text accessibilityLiveRegion="polite" className="mt-1 rounded-lg bg-white px-2 py-1 text-xs text-gray-900">{message}</Text> : null}
    </View>
  );
}
