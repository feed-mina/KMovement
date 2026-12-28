import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { saveNote, type TripSaveState } from '../travel/useTrips';
import type { TripReason, TripStop } from '../travel/trips';

/** 여행 중 모드와 내 여행 기록이 함께 쓰는 조각. */
export function TripButton({ label, onPress, primary = false, link = false, hint }: { label: string; onPress: () => void; primary?: boolean; link?: boolean; hint?: string }) {
  return (
    <Pressable
      accessibilityRole={link ? 'link' : 'button'}
      accessibilityLabel={hint}
      className={`min-h-12 justify-center rounded-full border px-4 py-2 ${primary ? 'border-kride bg-kride' : 'border-gray-300 bg-white'}`}
      onPress={onPress}
    >
      <Text className={`text-center font-bold ${primary ? 'text-white' : 'text-gray-800'}`}>{label}</Text>
    </Pressable>
  );
}

export const Actions = ({ children }: { children: ReactNode }) => <View className="mt-3 flex-row flex-wrap gap-2">{children}</View>;

const MARK = { VISITED: '✓', SKIPPED: '—', REPLACED: '↺', PLANNED: '○' } as const;
const REASON: Record<TripReason, string> = { rain: '비', waiting: '웨이팅', closed: '임시 휴무', other: '' };

/** "웨이팅 때문에 다른 식당으로 바꿈" */
export const stopNote = (stop: TripStop) => {
  const why = REASON[stop.reason ?? 'other'];
  if (stop.status === 'REPLACED') return `${why ? `${why} 때문에 ` : ''}${stop.replacedBy ? `「${stop.replacedBy}」 장소로 ` : ''}바꿈`;
  if (stop.status === 'SKIPPED') return `${why ? `${why} 때문에 ` : ''}건너뜀`;
  return stop.status === 'VISITED' ? '다녀옴' : '아직 안 감';
};

export function StopLine({ stop, children }: { stop: TripStop; children?: ReactNode }) {
  const past = stop.status === 'SKIPPED' || stop.status === 'REPLACED';
  return (
    <View className="flex-row gap-3 rounded-xl border border-gray-200 bg-white px-3 py-3">
      <Text className={`w-5 text-center text-base font-bold ${stop.status === 'VISITED' ? 'text-green-700' : 'text-gray-500'}`} accessibilityElementsHidden importantForAccessibility="no">
        {MARK[stop.status]}
      </Text>
      <View className="flex-1 gap-1">
        <Text className={`text-base font-semibold ${past ? 'text-gray-500' : 'text-gray-900'}`}>{`${stop.plannedTime ? `${stop.plannedTime} ` : ''}${stop.title}`}</Text>
        <Text className="text-xs text-gray-600">{stopNote(stop)}</Text>
        {children}
      </View>
    </View>
  );
}

export function SaveNote({ save, guestCanMove, onRetry }: { save: TripSaveState; guestCanMove: boolean; onRetry: () => void }) {
  return (
    <View className="mt-5 items-start gap-2">
      <Text accessibilityLiveRegion="polite" className="text-xs leading-5 text-gray-600">{saveNote(save, guestCanMove)}</Text>
      {save === 'waiting' ? <TripButton label="계정에 다시 올리기" onPress={onRetry} /> : null}
    </View>
  );
}

/** Reading the phone, or the phone's storage would not open. */
export function TripsLoading({ unreadable, onRetry }: { unreadable: boolean; onRetry: () => void }) {
  return (
    <View className="mt-6 items-start gap-3">
      <Text accessibilityLiveRegion="polite" className="text-base text-gray-700">
        {unreadable ? '이 휴대폰에 저장된 여행을 읽지 못했어요.' : '여행 기록을 여는 중…'}
      </Text>
      {unreadable ? <TripButton label="다시 시도" primary onPress={onRetry} /> : null}
    </View>
  );
}

export function TripsEmpty({ title, text, first = [], guest, onNavigate, children }: { title: string; text: string; first?: ReactNode[]; guest: string | null; onNavigate: (path: string) => void; children?: ReactNode }) {
  return (
    <View className="mt-6 gap-3 rounded-2xl border border-gray-200 bg-white px-5 py-8">
      <Text accessibilityRole="header" className="text-center text-xl font-bold text-gray-900">{title}</Text>
      <Text className="text-center text-base leading-6 text-gray-600">{text}</Text>
      {first}
      <TripButton label="코스 만들러 가기" primary={first.length === 0} onPress={() => onNavigate('/ROUTE_PLANNER')} />
      {children}
      {guest ? <TripButton label="로그인하고 내 계정의 여행 보기" onPress={() => onNavigate(`/LOGIN_PAGE?returnTo=${encodeURIComponent(guest)}`)} /> : null}
    </View>
  );
}
