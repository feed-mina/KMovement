import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { BLOCK_ALERT_TASK, changeAlertBox, openAlertChannel, readAlertBox } from './blockAlertTask';
import { BLOCK_SETS } from './blockCatalog';
import { COLLECT_RADIUS_M } from './blockLocation';

/** 안드로이드가 앱 하나에 허락하는 구역 수. 도감은 80곳이라 지금은 모두 들어간다. */
export const MAX_AREAS = 100;

/**
 * notification: 알림을 허락하지 않음 · location: 위치를 허락하지 않음 · precise: 대략적인 위치만 허락함
 * always: 앱을 보고 있을 때만 위치를 허락함 · failed: 구역을 맡기지 못함(위치 기능이 꺼져 있는 경우 등)
 */
export type AlertProblem = 'notification' | 'location' | 'precise' | 'always' | 'failed';
export type AlertStatus = 'off' | 'on' | AlertProblem;

/** 아직 못 받은 장소만 지켜본다. 이름에는 아티스트를 붙인다. */
export const placesToWatch = (collected: string[]) =>
  BLOCK_SETS.flatMap((set) => set.places.map((place) => ({ ...place, name: set.artist ? `${place.title}(${set.artist})` : place.title })))
    .filter((place) => !collected.includes(place.placeKey))
    .slice(0, MAX_AREAS);

type Permission = { granted: boolean };

const locationProblem = (permission: Location.LocationPermissionResponse): AlertProblem | null => {
  if (!permission.granted) return 'location';
  return permission.android?.accuracy === 'coarse' ? 'precise' : null;
};

const stopWatching = async () => {
  if (await Location.hasStartedGeofencingAsync(BLOCK_ALERT_TASK)) await Location.stopGeofencingAsync(BLOCK_ALERT_TASK);
};

/**
 * 구역을 안드로이드에 맡긴다. 전에 맡긴 구역은 새 구역으로 바뀐다.
 * start 가 false 면 켜져 있을 때만 맡긴다. 확인하는 사이에 사람이 끈 알림을 되살리지 않는다.
 */
const watch = async (collected: string[], start: boolean): Promise<boolean> => {
  const places = placesToWatch(collected);
  // 소식이 먼저 올 수 있어서, 이름을 적어 둔 다음에 맡긴다.
  await changeAlertBox((box) => (start || box.on ? { ...box, on: true, places: Object.fromEntries(places.map((p) => [p.placeKey, p.name])) } : box));
  if (!(await readAlertBox()).on) return false;
  if (places.length === 0) {
    await stopWatching();
    return true;
  }
  await Location.startGeofencingAsync(
    BLOCK_ALERT_TASK,
    places.map((p) => ({ identifier: p.placeKey, latitude: p.lat, longitude: p.lng, radius: COLLECT_RADIUS_M, notifyOnEnter: true, notifyOnExit: false })),
  );
  return true;
};

export const turnOffBlockAlert = async (): Promise<AlertStatus> => {
  await changeAlertBox((box) => ({ ...box, on: false, places: {} }));
  await stopWatching().catch(() => undefined);
  return 'off';
};

/** 필요한 허락을 차례로 묻고 켠다. 하나라도 없으면 켜지 않고 무엇이 없는지 돌려준다. */
export const turnOnBlockAlert = async (collected: string[]): Promise<AlertStatus> => {
  try {
    await openAlertChannel();
    const notice: Permission = await Notifications.requestPermissionsAsync();
    if (!notice.granted) return 'notification';
    const problem = locationProblem(await Location.requestForegroundPermissionsAsync());
    if (problem) return problem;
    // 안드로이드 11부터는 묻는 창 대신 설정 화면이 열리고, "항상 허용"을 직접 골라야 한다.
    const always: Permission = await Location.requestBackgroundPermissionsAsync();
    if (!always.granted) return 'always';
    await watch(collected, true);
    return 'on';
  } catch {
    await turnOffBlockAlert().catch(() => undefined);
    return 'failed';
  }
};

/**
 * 켜 둔 알림이 아직 살아 있는지 보고, 지금 도감에 맞춰 구역을 다시 맡긴다(블록을 받았거나 휴대폰을 껐다 켰을 때).
 * 아무것도 묻지 않는다. 꺼 두었으면 아무 일도 하지 않는다.
 */
export const refreshBlockAlert = async (collected: string[]): Promise<AlertStatus> => {
  if (!(await readAlertBox()).on) return 'off';
  try {
    const notice: Permission = await Notifications.getPermissionsAsync();
    if (!notice.granted) return 'notification';
    const problem = locationProblem(await Location.getForegroundPermissionsAsync());
    if (problem) return problem;
    const always: Permission = await Location.getBackgroundPermissionsAsync();
    if (!always.granted) return 'always';
    return (await watch(collected, false)) ? 'on' : 'off';
  } catch {
    return 'failed';
  }
};
