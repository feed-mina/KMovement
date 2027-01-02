import { Linking, Pressable, Text, View } from 'react-native';
import type { Lang } from './concerts';
import { PARTNER_TEXT, partnerRows, type PartnerRow } from './partners';

/** 누른 기록. 웹 lib/travel/booking.ts 와 같은 표에 남고, 실패해도 화면은 그대로다. */
const record = (apiBase: string, row: PartnerRow) => {
  fetch(`${apiBase}/api/v1/travel/booking-clicks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ placeKey: row.id, category: row.kind === 'stay' ? 'STAY' : 'TOUR', source: 'app_concert_detail' }),
  }).catch(() => undefined);
};

/** 숙소와 체험의 제휴 링크 (웹 components/concerts/PartnerRows.tsx 와 같다). 줄마다 '광고'라고 적고, 보여 줄 링크가 없으면 아무것도 그리지 않는다. */
export default function PartnerRows({ apiBase, areaCode, lang }: { apiBase: string; areaCode?: string; lang: Lang }) {
  const rows = partnerRows(lang, areaCode);
  const text = PARTNER_TEXT[lang];
  if (rows.length === 0) return null;
  return (
    <View>
      <Text accessibilityRole="header" className="mb-1 mt-5 text-base font-extrabold text-gray-900">{text.title}</Text>
      <Text className="text-[13px] leading-5 text-gray-600">{text.note}</Text>
      {rows.map((row) => (
        <Pressable
          key={row.id}
          accessibilityRole="link"
          accessibilityLabel={`${text.ad}, ${row.name}, ${text[row.kind]}, ${row.seller}`}
          className="min-h-[66px] flex-row items-center gap-3 border-b border-gray-200 py-2"
          onPress={() => { record(apiBase, row); void Linking.openURL(row.url); }}
        >
          <View className="min-w-[46px] items-center rounded-lg border border-[#92400e] px-2 py-1"><Text className="text-xs font-bold text-[#92400e]">{text.ad}</Text></View>
          <View className="flex-1">
            <Text className="text-[15px] font-bold text-gray-900">{row.name}</Text>
            <Text className="text-[13px] leading-5 text-gray-600">{`${text[row.kind]} · ${row.seller}`}</Text>
          </View>
          <Text className="text-base text-gray-500">↗</Text>
        </Pressable>
      ))}
    </View>
  );
}
