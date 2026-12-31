import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';

/**
 * 성지 도착 알림 가운데 앱 화면 없이 도는 부분.
 *
 * 안드로이드가 "성지 구역에 들어왔다"고 알려 주면 이 코드가 알림을 띄운다. 앱이 화면에 없을 때도 불리므로
 * index.js 가 맨 먼저 읽는다. 무거운 도감 자료는 읽지 않고, 켤 때 적어 둔 장소 이름만 쓴다.
 * 위치 값은 받지도 남기지도 않는다. 어느 구역에 들어왔는지만 안다.
 */
export const BLOCK_ALERT_TASK = 'kride-block-nearby';
export const BLOCK_ALERT_CHANNEL = 'block-nearby';
export const BLOCK_ALERT_SCREEN = 'BLOCK_BOOK';
/** 같은 곳은 이 시간 안에 다시 알리지 않는다. 앱을 열 때마다 구역을 다시 맡기므로 이것이 없으면 거듭 울린다. */
export const TELL_AGAIN_MS = 12 * 60 * 60 * 1000;
const BOX_KEY = 'kride:block-alert.v1';

/** places: 지켜보는 장소 번호와 알림에 쓸 이름 · told: 장소마다 마지막으로 알린 때 */
export type AlertBox = { on: boolean; places: Record<string, string>; told: Record<string, number> };

export const readAlertBox = async (): Promise<AlertBox> => {
  try {
    const value = JSON.parse((await AsyncStorage.getItem(BOX_KEY)) ?? 'null') as Partial<AlertBox> | null;
    return { on: value?.on === true, places: value?.places ?? {}, told: value?.told ?? {} };
  } catch {
    return { on: false, places: {}, told: {} };
  }
};

// 여러 구역의 소식이 한꺼번에 와도 앞의 일이 끝난 뒤에 다음 일을 한다.
let turn: Promise<unknown> = Promise.resolve();
const inTurn = <T,>(work: () => Promise<T>): Promise<T> => {
  const next = turn.then(work);
  turn = next.catch(() => undefined);
  return next;
};

export const changeAlertBox = (change: (box: AlertBox) => AlertBox) =>
  inTurn(async () => AsyncStorage.setItem(BOX_KEY, JSON.stringify(change(await readAlertBox()))));

/** 안드로이드는 알림 종류(채널)가 있어야 알림을 띄우고, 알림을 허락할지도 묻는다. */
export const openAlertChannel = () =>
  Notifications.setNotificationChannelAsync(BLOCK_ALERT_CHANNEL, {
    name: '성지 도착 알림',
    description: '블록을 받을 수 있는 성지 근처에 가면 알려 드려요.',
    importance: Notifications.AndroidImportance.HIGH,
  });

type AreaEvent = { eventType?: Location.GeofencingEventType; region?: { identifier?: string } };

export const onBlockArea = async ({ data, error }: { data?: AreaEvent; error?: unknown }, now = Date.now()): Promise<void> => {
  const placeKey = data?.region?.identifier;
  if (error || !placeKey || data?.eventType !== Location.GeofencingEventType.Enter) return;
  await inTurn(async () => {
    const box = await readAlertBox();
    const name = box.places[placeKey];
    if (!box.on || !name || now - (box.told[placeKey] ?? 0) < TELL_AGAIN_MS) return;
    await openAlertChannel();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: '근처에 성지가 있어요',
        body: `${name}에서 블록을 받을 수 있어요. 눌러서 받아 보세요.`,
        data: { screen: BLOCK_ALERT_SCREEN, placeKey },
      },
      trigger: { channelId: BLOCK_ALERT_CHANNEL },
    });
    await AsyncStorage.setItem(BOX_KEY, JSON.stringify({ ...box, told: { ...box.told, [placeKey]: now } }));
  }).catch(() => undefined);
};

TaskManager.defineTask<AreaEvent>(BLOCK_ALERT_TASK, (event) => onBlockArea(event));

// 앱을 보고 있을 때 도착해도 알림을 보여 준다.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});
