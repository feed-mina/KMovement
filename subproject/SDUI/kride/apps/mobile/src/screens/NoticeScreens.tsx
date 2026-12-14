import { Linking, Pressable, ScrollView, Text, View } from 'react-native';

/**
 * Two notices that replace pages the app used to show blank (2026-12-14
 * screen test): login-only pages opened without a session, and pages the web
 * draws with its own code that the app has no native version of yet.
 */

/** "목록은" / "정보는": picks the topic particle from the last syllable's final consonant. */
export const withTopic = (word: string) => {
  const last = word.charCodeAt(word.length - 1);
  const hangul = last >= 0xac00 && last <= 0xd7a3;
  return `${word}${hangul && (last - 0xac00) % 28 !== 0 ? '은' : '는'}`;
};

type LoginRequiredProps = {
  title: string;
  onLogin: () => void;
  onHome: () => void;
};

export function LoginRequiredScreen({ title, onLogin, onHome }: LoginRequiredProps) {
  return (
    <ScrollView className="flex-1 bg-[#fdfbf7]" contentContainerClassName="px-5 pb-32 pt-16">
      <Text className="mb-6 text-2xl font-bold text-kride">KRIDE</Text>
      <View testID="login-required" className="items-center gap-3 rounded-2xl border border-gray-200 bg-white px-6 py-10">
        <Text className="text-4xl" accessibilityElementsHidden importantForAccessibility="no">🔒</Text>
        <Text accessibilityRole="header" className="text-center text-xl font-bold text-gray-900">로그인이 필요해요</Text>
        <Text className="text-center text-base leading-6 text-gray-600">
          {`${withTopic(title)} 로그인한 뒤에 볼 수 있어요. 로그인하면 이 화면으로 돌아와요.`}
        </Text>
        <Pressable
          accessibilityRole="button"
          className="mt-3 min-h-12 w-full items-center justify-center rounded-xl bg-kride px-4 py-3"
          onPress={onLogin}
        >
          <Text className="text-center font-bold text-white">로그인하기</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          className="min-h-12 w-full items-center justify-center rounded-xl border border-gray-300 bg-white px-4 py-3"
          onPress={onHome}
        >
          <Text className="text-center font-bold text-gray-800">홈으로</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

type WebOnlyProps = {
  title: string;
  webUrl: string;
  onHome: () => void;
};

export function WebOnlyScreen({ title, webUrl, onHome }: WebOnlyProps) {
  return (
    <ScrollView className="flex-1 bg-[#fdfbf7]" contentContainerClassName="px-5 pb-32 pt-16">
      <Text className="mb-6 text-2xl font-bold text-kride">KRIDE</Text>
      <View testID="web-only" className="items-center gap-3 rounded-2xl border border-gray-200 bg-white px-6 py-10">
        <Text className="text-4xl" accessibilityElementsHidden importantForAccessibility="no">↗</Text>
        <Text accessibilityRole="header" className="text-center text-xl font-bold text-gray-900">
          {`${withTopic(title)} 앱에서 준비 중이에요`}
        </Text>
        <Text className="text-center text-base leading-6 text-gray-600">지금은 웹에서 같은 화면을 쓸 수 있어요.</Text>
        {webUrl ? (
          <Pressable
            accessibilityRole="link"
            className="mt-3 min-h-12 w-full items-center justify-center rounded-xl bg-kride px-4 py-3"
            onPress={() => void Linking.openURL(webUrl)}
          >
            <Text className="text-center font-bold text-white">웹에서 열기</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          className="min-h-12 w-full items-center justify-center rounded-xl border border-gray-300 bg-white px-4 py-3"
          onPress={onHome}
        >
          <Text className="text-center font-bold text-gray-800">홈으로</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
