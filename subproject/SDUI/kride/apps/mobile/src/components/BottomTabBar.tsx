import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TABS, showsTabBar } from '../screenPolicy';

type Props = {
  screenId: string;
  onOpen: (screenId: string) => void;
};

/**
 * The web's mobile bottom bar (KrideNav, H0): 홈 · 탐색 · 코스 만들기 · K-POP · 마이.
 * Drawn under the screen stack (not floating), so it never covers a screen's
 * own bottom controls. The onboarding steps hide it for their "다음" button.
 */
export default function BottomTabBar({ screenId, onOpen }: Props) {
  const insets = useSafeAreaInsets();
  if (!showsTabBar(screenId)) return null;
  return (
    <View
      testID="bottom-tab-bar"
      accessibilityRole="tablist"
      className="flex-row border-t border-gray-200 bg-white px-1 pt-1"
      style={{ paddingBottom: Math.max(insets.bottom, 4) }}
    >
      {TABS.map((tab) => {
        const active = tab.matches(screenId);
        return (
          <Pressable
            key={tab.key}
            testID={`tab-${tab.key}`}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: active }}
            className="min-h-14 flex-1 items-center justify-center gap-1"
            onPress={() => {
              if (!active || tab.screen !== screenId) onOpen(tab.screen);
            }}
          >
            <Text className={`text-lg ${active ? 'text-kride' : 'text-gray-500'}`} accessibilityElementsHidden importantForAccessibility="no">
              {tab.icon}
            </Text>
            <Text className={`text-[11px] ${active ? 'font-bold text-kride' : 'text-gray-500'}`} numberOfLines={1}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
