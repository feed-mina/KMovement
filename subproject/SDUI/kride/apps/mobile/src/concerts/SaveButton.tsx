import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { authFetch, useSessionStore } from '@kride/core';
import type { Lang } from './concerts';

type Props = { apiBase: string; kind: 'artists' | 'events'; id: number; color?: string; lang?: Lang; onLogin: () => void };

/** 내 목록에 저장 (웹 PersonalSaved 의 SavedToggle 과 같은 주소를 쓴다). */
export default function SaveButton({ apiBase, kind, id, color = '#111111', lang = 'ko', onLogin }: Props) {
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
      setMessage(lang === 'en' ? 'We could not save it. Please try again.' : '저장하지 못했어요. 잠시 뒤에 다시 눌러 주세요.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View className="items-end">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={lang === 'en' ? (saved ? 'Remove from saved' : 'Save this show') : saved ? '저장 취소' : kind === 'artists' ? '내 아티스트에 저장' : '공연 저장'}
        accessibilityState={{ selected: saved, disabled: busy }}
        className="min-h-11 justify-center rounded-full bg-white px-4"
        onPress={() => void press()}
      >
        <Text className="text-sm font-bold" style={{ color }}>{lang === 'en' ? (saved ? '♥ Saved' : '♡ Save') : saved ? '♥ 저장됨' : '♡ 저장'}</Text>
      </Pressable>
      {message ? <Text accessibilityLiveRegion="polite" className="mt-1 rounded-lg bg-white px-2 py-1 text-xs text-gray-900">{message}</Text> : null}
    </View>
  );
}
