import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Text, View } from 'react-native';
import { refreshBlockAlert, turnOffBlockAlert, turnOnBlockAlert, type AlertProblem, type AlertStatus } from '../blocks/blockAlert';
import { COLLECT_RADIUS_M } from '../blocks/blockLocation';
import { TripButton } from './TripParts';

const PROBLEM: Record<AlertProblem, string> = {
  notification: '알림이 허용되지 않아서 켤 수 없어요. 휴대폰 설정에서 이 앱의 알림을 허용해 주세요.',
  location: '위치가 허용되지 않아서 켤 수 없어요. 휴대폰 설정에서 이 앱의 위치를 「항상 허용」으로 바꿔 주세요.',
  precise: '대략적인 위치만 허용돼 있어요. 휴대폰 설정에서 이 앱의 「정확한 위치 사용」을 켜 주세요.',
  always: '위치가 「항상 허용」이 아니어서 켤 수 없어요. 휴대폰 설정에서 이 앱의 위치를 「항상 허용」으로 바꿔 주세요.',
  failed: '알림을 켜지 못했어요. 휴대폰의 위치 기능이 켜져 있는지 보고 다시 눌러 주세요.',
};

/** 도감 화면의 "도착 알림" 칸. 켜기 전에 휴대폰이 무엇을 물을지 먼저 알려 준다. */
export default function BlockAlertPanel({ collected }: { collected: string[] }) {
  const [status, setStatus] = useState<AlertStatus | 'loading'>('loading');
  const [explaining, setExplaining] = useState(false);
  const [busy, setBusy] = useState(false);
  const keys = useRef(collected);
  keys.current = collected;
  const alive = useRef(true);
  const asking = useRef(false);

  const look = useCallback(async () => {
    // 허락을 묻는 동안에도 앱이 뒤로 갔다 온다. 그때는 묻는 쪽이 결과를 정한다.
    if (asking.current) return;
    const next = await refreshBlockAlert(keys.current);
    if (alive.current && !asking.current) setStatus((old) => (next === 'off' && old !== 'loading' && old !== 'on' ? old : next));
  }, []);

  useEffect(() => {
    alive.current = true;
    void look();
    // 휴대폰 설정에서 허락을 바꾸고 돌아왔을 때 다시 본다.
    const listener = AppState.addEventListener('change', (next) => {
      if (next === 'active') void look();
    });
    return () => {
      alive.current = false;
      listener.remove();
    };
  }, [look]);

  const change = async (work: () => Promise<AlertStatus>) => {
    if (asking.current) return;
    asking.current = true;
    setBusy(true);
    const next = await work().catch((): AlertStatus => 'failed');
    asking.current = false;
    if (!alive.current) return;
    setBusy(false);
    setExplaining(false);
    setStatus(next);
  };
  const turnOn = () => void change(() => turnOnBlockAlert(keys.current));
  const turnOff = () => void change(turnOffBlockAlert);

  if (status === 'loading') return null;
  const problem = status !== 'on' && status !== 'off' ? status : null;
  return (
    <View testID="block-alert" className="mt-3 gap-2 rounded-2xl border border-gray-200 bg-white px-4 py-4">
      <Text accessibilityRole="header" className="text-base font-bold text-gray-900">도착 알림</Text>
      {explaining ? (
        <>
          <Text className="text-sm leading-6 text-gray-700">
            {'켜려면 휴대폰이 묻는 두 가지를 허용해 주세요.\n1. 알림: 「허용」\n2. 위치: 「항상 허용」'}
          </Text>
          <Text className="text-sm leading-6 text-gray-600">
            앱을 보고 있지 않을 때도 도착을 알려면 「항상 허용」이 필요해요. 위치는 휴대폰 안에서 도착을 알아낼 때만 쓰고, KRIDE 서버로 보내지 않아요.
          </Text>
          <View className="flex-row flex-wrap gap-2">
            <TripButton label={busy ? '켜는 중…' : '이어서 켜기'} primary onPress={turnOn} />
            <TripButton label="취소" onPress={() => setExplaining(false)} />
          </View>
        </>
      ) : (
        <>
          <Text accessibilityLiveRegion="polite" className={`text-sm leading-6 ${problem ? 'text-red-700' : 'text-gray-700'}`}>
            {problem
              ? PROBLEM[problem]
              : status === 'on'
                ? '켜져 있어요. 아직 못 받은 성지 근처에 가면 알려 드려요. 보통 2~3분 늦게 오고, 앱을 강제로 끄면 안 올 수 있어요.'
                : `블록을 받을 수 있는 곳 ${COLLECT_RADIUS_M}m 안에 들어가면 알려 드려요. 앱을 보고 있지 않아도 와요.`}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {status === 'on' ? (
              <TripButton label="도착 알림 끄기" onPress={turnOff} />
            ) : (
              <TripButton label={problem ? '다시 켜기' : '도착 알림 켜기'} primary onPress={() => setExplaining(true)} />
            )}
            {problem && problem !== 'failed' ? <TripButton label="휴대폰 설정 열기" onPress={() => void Linking.openSettings()} /> : null}
          </View>
        </>
      )}
    </View>
  );
}
