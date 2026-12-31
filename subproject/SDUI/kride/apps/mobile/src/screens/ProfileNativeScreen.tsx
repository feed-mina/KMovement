import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useTripGate } from '../components/TripGate';
import { authFetch, useSessionStore } from '@kride/core';

/** Same three tiles as the web profile (AuthFlowScreen.tsx SAVED_KINDS). */
export const SAVED_KINDS = [
  ['artists', '아티스트'],
  ['events', '이벤트'],
  ['products', '상품'],
] as const;

type SavedKind = (typeof SAVED_KINDS)[number][0];
type SavedCounts = Record<SavedKind, number | null>;

export type ProfileInfo = {
  userId: string | null;
  email: string | null;
  socialType: string | null;
  role: string | null;
};

const EMPTY_COUNTS: SavedCounts = { artists: null, events: null, products: null };

/** First two letters of the name for the round avatar, like the web's initialsOf. */
export const initialsOf = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return '?';
  const local = trimmed.includes('@') ? trimmed.split('@')[0] : trimmed;
  return Array.from(local).slice(0, 2).join('').toUpperCase();
};

/** Who is logged in, from /api/auth/me. Falls back to what the login kept on the device. */
export const fetchProfile = async (apiBase: string, signal?: AbortSignal): Promise<ProfileInfo | null> => {
  try {
    const res = await authFetch(`${apiBase}/api/auth/me`, { signal });
    if (!res.ok) return null;
    const body = await res.json();
    if (!body || body.isLoggedIn === false) return null;
    return {
      userId: body.userId ?? null,
      email: body.email ?? null,
      socialType: body.socialType ?? null,
      role: body.role ?? null,
    };
  } catch {
    return null;
  }
};

/** Saved count for one kind (same address the web uses). null when it can't be read. */
export const fetchSavedCount = async (apiBase: string, kind: SavedKind, signal?: AbortSignal) => {
  try {
    const res = await authFetch(`${apiBase}/api/v1/kpop/me/saved/${kind}?page=1`, { signal });
    if (!res.ok) return null;
    const total = (await res.json())?.data?.totalCount;
    return typeof total === 'number' ? total : null;
  } catch {
    return null;
  }
};

type Props = {
  apiBase: string;
  onNavigate: (path: string, replace?: boolean) => void;
};

/**
 * MY_PAGE, drawn like the web's ProfileScreen (AuthFlowScreen.tsx, G5):
 * avatar + name + email, three saved-count tiles, account rows, menu, logout.
 * The old MY_PAGE metadata (V72) is English and its TEXT rows keep
 * {display_name}-style blanks the app never filled; the web stopped using it.
 */
export default function ProfileNativeScreen({ apiBase, onNavigate }: Props) {
  const sessionUser = useSessionStore((s) => s.user);
  const trips = useTripGate({ apiBase, onNavigate });
  const [profile, setProfile] = useState<ProfileInfo | null>(null);
  const [counts, setCounts] = useState<SavedCounts>(EMPTY_COUNTS);
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    void fetchProfile(apiBase, abort.signal).then((info) => {
      if (!abort.signal.aborted && info) setProfile(info);
    });
    setCounts(EMPTY_COUNTS);
    SAVED_KINDS.forEach(([kind]) => {
      void fetchSavedCount(apiBase, kind, abort.signal).then((total) => {
        if (!abort.signal.aborted) setCounts((c) => ({ ...c, [kind]: total }));
      });
    });
    return () => abort.abort();
  }, [apiBase, sessionUser?.userSqno]);

  const userId = profile?.userId ?? sessionUser?.userId ?? null;
  const email = profile?.email ?? sessionUser?.email ?? null;
  const role = profile?.role ?? sessionUser?.role ?? null;
  const displayName = userId || email || '회원';
  const socialLabel = profile?.socialType === 'K' ? '카카오' : profile ? '이메일' : null;

  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      // Tell the server first (drops the refresh token); clear the device either way.
      await authFetch(`${apiBase}/api/auth/logout`, { method: 'POST', headers: { 'X-Platform': 'app' } }).catch(() => undefined);
    } finally {
      await useSessionStore.getState().clearSession();
      setLoggingOut(false);
      onNavigate('/MAIN_PAGE', true);
    }
  };

  return (
    <ScrollView className="flex-1 bg-[#fdfbf7]" contentContainerClassName="px-5 pb-32 pt-16">
      <Text className="mb-6 text-2xl font-bold text-kride">KRIDE</Text>
      <View testID="profile-card" className="gap-5 rounded-2xl border border-gray-200 bg-white px-6 py-8">
        <View className="flex-row items-center gap-4">
          <View className="h-14 w-14 items-center justify-center rounded-full bg-kride" accessibilityElementsHidden importantForAccessibility="no">
            <Text className="text-lg font-bold text-white">{initialsOf(displayName)}</Text>
          </View>
          <View className="flex-1 gap-1">
            <Text accessibilityRole="header" className="text-2xl font-extrabold text-gray-900">{displayName}</Text>
            <View className="flex-row flex-wrap items-center gap-2">
              <Text className="text-sm text-gray-600">{email || '이메일 없음'}</Text>
              {socialLabel ? (
                <Text className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700">{socialLabel} 로그인</Text>
              ) : null}
            </View>
          </View>
        </View>

        <View className="flex-row gap-2" accessibilityLabel="저장 목록">
          {SAVED_KINDS.map(([kind, label]) => (
            <Pressable
              key={kind}
              accessibilityRole="button"
              accessibilityLabel={`저장한 ${label} ${counts[kind] ?? '–'}개 보기`}
              className="flex-1 items-center gap-1 rounded-xl border border-gray-200 px-2 py-3"
              onPress={() => onNavigate(`/KPOP_SAVED_ITEMS?kind=${kind}&page=1`)}
            >
              <Text className="text-xl font-bold text-gray-900">{counts[kind] ?? '–'}</Text>
              <Text className="text-xs text-gray-600">저장한 {label}</Text>
            </Pressable>
          ))}
        </View>

        <View className="gap-3">
          <ProfileRow label="사용자 ID" value={userId || '등록 정보 없음'} />
          <ProfileRow label="로그인 방식" value={socialLabel ?? '확인 중'} />
          <ProfileRow label="계정 상태" value={role === 'ROLE_ADMIN' ? '관리자' : '일반 회원'} />
        </View>

        <View className="border-t border-gray-100">
          <MenuRow label="내 여행" onPress={() => trips.open('/TRIP_LOG')} />
          <MenuRow label="내 성지 도감" onPress={() => onNavigate('/BLOCK_BOOK')} />
          <MenuRow label="내 목록 보기" onPress={() => onNavigate('/KPOP_SAVED_ITEMS')} />
          <MenuRow label="홈으로" onPress={() => onNavigate('/MAIN_PAGE')} />
        </View>

        <View className="items-center">
          {confirmingLogout ? (
            <View className="items-center gap-3" accessibilityLabel="로그아웃 확인">
              <Text className="text-gray-700">정말 로그아웃할까요?</Text>
              <View className="flex-row gap-2">
                <Pressable
                  accessibilityRole="button"
                  disabled={loggingOut}
                  className="min-h-11 justify-center rounded-xl border border-gray-300 px-4"
                  onPress={() => setConfirmingLogout(false)}
                >
                  <Text className="font-semibold text-gray-800">취소</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={loggingOut}
                  className="min-h-11 justify-center rounded-xl bg-red-600 px-4"
                  onPress={() => void logout()}
                >
                  {loggingOut ? <ActivityIndicator color="#ffffff" /> : <Text className="font-bold text-white">네, 로그아웃</Text>}
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable accessibilityRole="button" className="min-h-11 justify-center" onPress={() => setConfirmingLogout(true)}>
              <Text className="font-semibold text-gray-600 underline">로그아웃</Text>
            </Pressable>
          )}
        </View>
      </View>
      {trips.notice}
    </ScrollView>
  );
}

function ProfileRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row justify-between gap-4">
      <Text className="text-gray-500">{label}</Text>
      <Text className="flex-1 text-right font-semibold text-gray-900">{value}</Text>
    </View>
  );
}

function MenuRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" className="min-h-12 flex-row items-center justify-between border-b border-gray-100" onPress={onPress}>
      <Text className="text-base text-gray-900">{label}</Text>
      <Text className="text-gray-400" accessibilityElementsHidden importantForAccessibility="no">›</Text>
    </Pressable>
  );
}
