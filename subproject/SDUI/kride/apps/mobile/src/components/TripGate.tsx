import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { Button } from '../course/ui';
import { useTrips } from '../travel/useTrips';

/** Pages that only show trips a person has saved. */
const TRIP_PAGES: Record<string, string> = { '/TRIP_LIVE': '여행 중 모드를', '/TRIP_LOG': '내 여행 목록을' };

type Props = { apiBase: string; onNavigate: (path: string) => void };

/**
 * Without a saved trip, 여행 중 모드 and 내 여행 목록 had nothing to show but a way to the travel bot.
 * Every button that leads there asks `closed(path)` for its look and opens through `open(path)`,
 * which says "save a trip first" instead. `notice` is that window; draw it once on the screen.
 */
export function useTripGate({ apiBase, onNavigate }: Props) {
  const { ready, trips, save } = useTrips(apiBase);
  const [asked, setAsked] = useState<string | null>(null);
  // Closed only when it is certain there is none. While the account is being read, or cannot be, the page itself says so.
  const empty = ready && trips.length === 0 && (save === 'guest' || save === 'saved');
  const closed = (path: string) => empty && path in TRIP_PAGES;
  const leave = (path: string) => {
    setAsked(null);
    onNavigate(path);
  };
  return {
    closed,
    open: (path: string) => (closed(path) ? setAsked(path) : onNavigate(path)),
    notice: asked ? (
      <Modal transparent visible animationType="fade" onRequestClose={() => setAsked(null)}>
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View testID="trip-needed" accessibilityViewIsModal className="w-full gap-3 rounded-2xl bg-white p-6">
            <Text accessibilityRole="header" className="text-xl font-bold text-gray-900">먼저 여행을 저장해 주세요</Text>
            <Text className="text-base leading-6 text-gray-700">
              {`저장한 여행이 있어야 ${TRIP_PAGES[asked]} 쓸 수 있어요.\n코스를 만들고 「여행 시작하기」를 누르면 저장돼요.`}
            </Text>
            <Button label="코스 만들러 가기" onPress={() => leave('/ROUTE_PLANNER')} />
            {save === 'guest' ? (
              <Button quiet label="로그인하고 내 여행 불러오기" onPress={() => leave(`/LOGIN_PAGE?returnTo=${encodeURIComponent(asked)}`)} />
            ) : null}
            <Pressable accessibilityRole="button" className="min-h-11 items-center justify-center" onPress={() => setAsked(null)}>
              <Text className="font-semibold text-gray-600">닫기</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    ) : null,
  };
}
