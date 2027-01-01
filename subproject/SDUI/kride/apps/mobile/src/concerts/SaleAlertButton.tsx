import { useEffect, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import type { Lang, Show } from './concerts';
import { comingSales } from './saleAlert';
import { readShowAlert, turnOffShowAlert, turnOnShowAlert, type AlertState } from './showAlert';
import { BigButton } from './ShowParts';

const SAY: Record<Lang, { on: string; off: string; told: string; denied: string; settings: string; failed: string }> = {
  ko: { off: '예매 시작 알림 받기', on: '예매 시작 알림 끄기', told: '열리기 하루 전과 10분 전에 알려 드려요. 휴대폰 사정에 따라 몇 분 늦을 수 있어요.', denied: '알림이 막혀 있어요. 휴대폰 설정에서 KRIDE 알림을 허용해 주세요.', settings: '설정 열기', failed: '알림을 맡기지 못했어요. 다시 눌러 주세요.' },
  en: { off: 'Remind me when tickets open', on: 'Turn off the reminder', told: 'We will tell you a day before and 10 minutes before. Your phone may be a few minutes late.', denied: 'Notifications are blocked. Please allow them for KRIDE in your phone settings.', settings: 'Open settings', failed: 'We could not set the reminder. Please try again.' },
};

/** 앞으로 열릴 예매가 있는 공연에만 나온다. */
export default function SaleAlertButton({ show, lang = 'ko' }: { show: Show; lang?: Lang }) {
  const [state, setState] = useState<AlertState>('off');
  const [busy, setBusy] = useState(false);
  const coming = comingSales(show.opens, Date.now()).length > 0;
  useEffect(() => {
    let active = true;
    if (coming) void readShowAlert(show).then((known) => { if (active) setState(known); });
    return () => { active = false; };
  }, [show, coming]);
  if (!coming) return null;
  const text = SAY[lang];
  const press = async () => {
    setBusy(true);
    setState(await (state === 'on' ? turnOffShowAlert(show) : turnOnShowAlert(show, lang)));
    setBusy(false);
  };
  return (
    <View className="mt-3 gap-2">
      <BigButton line disabled={busy} label={state === 'on' ? text.on : text.off} onPress={() => void press()} />
      {state !== 'off' ? <Text accessibilityLiveRegion="polite" className="text-[13px] leading-5 text-gray-700">{state === 'on' ? text.told : state === 'denied' ? text.denied : text.failed}</Text> : null}
      {state === 'denied' ? <BigButton line label={text.settings} onPress={() => void Linking.openSettings()} /> : null}
    </View>
  );
}
