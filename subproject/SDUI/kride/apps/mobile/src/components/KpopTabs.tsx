import { Pressable, Text, View } from 'react-native';

export type KpopTabKey = 'artists' | 'events' | 'products';

const TABS: Array<{ key: KpopTabKey; label: string; path: string }> = [
  { key: 'artists', label: '아티스트', path: '/KPOP_EXPLORE' },
  { key: 'events', label: '공연·일정', path: '/KPOP_EVENTS' },
  { key: 'products', label: '상품', path: '/KPOP_PRODUCTS' },
];

type Props = {
  selected: KpopTabKey;
  /** Only a number the screen already knows; the web leaves the spot empty otherwise. */
  count?: number;
  /** On a detail page the selected tab still leads back to its list. */
  selectedOpensList?: boolean;
  onNavigate: (path: string) => void;
};

/** The web's KpopNav (H6): 아티스트 · 공연·일정 · 상품, on every K-POP screen. */
export default function KpopTabs({ selected, count, selectedOpensList = false, onNavigate }: Props) {
  return (
    <View testID="kpop-tabs" className="mb-5 flex-row border-b border-gray-200" accessibilityRole="tablist">
      {TABS.map((tab) => {
        const on = tab.key === selected;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            className={`min-h-12 flex-row items-center gap-2 px-3 py-3 ${on ? '-mb-px border-b-2 border-kride' : ''}`}
            onPress={() => {
              if (!on || selectedOpensList) onNavigate(tab.path);
            }}
          >
            <Text className={on ? 'font-bold text-[#8b0610]' : 'font-semibold text-gray-500'}>{tab.label}</Text>
            {on && count != null ? (
              <Text className="rounded-full bg-[#fff0f1] px-2 text-xs font-bold text-[#8b0610]">{String(count)}</Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}
