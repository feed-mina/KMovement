import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import type { Lang, Show } from './concerts';
import { saleReminders } from './saleAlert';
import { nameText, saleText, sellerText } from './showText';

/**
 * 예매 시작 알림 (2027-01-01 가이드 6단계): 열리기 하루 전과 10분 전.
 * 휴대폰 안에서만 맡기므로 서버로 아무것도 보내지 않는다. 안드로이드가 몇 분 늦게 울릴 수 있다.
 */
export const SHOW_ALERT_CHANNEL = 'ticket-open';
export const SHOW_ALERT_SCREEN = 'KPOP_EVENT_DETAIL';
/** 상세 주소는 회마다 다르지만 예매는 공연마다 열리므로, 회 번호 대신 아티스트와 공연 이름으로 적는다. */
const key = (show: Show) => `kride.show-alert:${show.artistId}:${show.title}`;

export type AlertState = 'off' | 'on' | 'denied' | 'failed';
const readIds = async (show: Show): Promise<string[]> => {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(key(show))) ?? '[]');
    return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
};
export const readShowAlert = async (show: Show): Promise<AlertState> => ((await readIds(show)).length > 0 ? 'on' : 'off');

export const turnOffShowAlert = async (show: Show): Promise<AlertState> => {
  for (const id of await readIds(show)) await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
  await AsyncStorage.removeItem(key(show));
  return 'off';
};

export const turnOnShowAlert = async (show: Show, lang: Lang = 'ko', now = Date.now()): Promise<AlertState> => {
  const ids: string[] = [];
  try {
    await Notifications.setNotificationChannelAsync(SHOW_ALERT_CHANNEL, { name: '예매 시작 알림', description: '고른 공연의 예매가 열리기 하루 전과 10분 전에 알려 드려요.', importance: Notifications.AndroidImportance.HIGH });
    if (!(await Notifications.requestPermissionsAsync()).granted) return 'denied';
    await turnOffShowAlert(show);
    for (const { at, kind, open } of saleReminders(show.opens, now)) {
      const sale = saleText(open, lang);
      const title = lang === 'en'
        ? `${nameText(show, lang)}: ${sale.label} ${kind === 'day' ? 'opens tomorrow' : 'opens in 10 minutes'}`
        : `${show.name} ${sale.label}, ${kind === 'day' ? '내일 열려요' : '10분 뒤에 열려요'}`;
      ids.push(await Notifications.scheduleNotificationAsync({
        content: { title, body: `${sale.when}, ${sellerText(show.seller, lang)}`, data: { screen: SHOW_ALERT_SCREEN, eventId: show.id } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: SHOW_ALERT_CHANNEL },
      }));
    }
    await AsyncStorage.setItem(key(show), JSON.stringify(ids));
    return ids.length > 0 ? 'on' : 'off';
  } catch {
    // 반만 맡긴 알림을 남기지 않는다.
    for (const id of ids) await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
    return 'failed';
  }
};
