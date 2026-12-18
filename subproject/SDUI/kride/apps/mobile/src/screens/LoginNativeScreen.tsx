import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSessionStore } from '@kride/core';
import { appKakaoLoginUrl } from '../kakaoLogin';

const WRONG_LOGIN_MESSAGE = '이메일 또는 비밀번호를 다시 확인해 주세요.';

type Props = {
  apiBase: string;
  /** Kakao authorize URL from the LOGIN_PAGE metadata, when the server sent one. */
  kakaoUrl?: string;
  /** App route to open after a successful login, e.g. "/MY_PAGE". */
  returnTo?: string;
  /** Web address of the account recovery page (FIND_ACCOUNT_PAGE is web-only for now). */
  findAccountUrl?: string;
  onNavigate: (path: string, replace?: boolean) => void;
};

/** Keeps returnTo inside the app: only "/SCREEN_ID" style paths are followed. */
export const safeReturnTo = (value?: string) =>
  value && /^\/[A-Z][A-Z0-9_]*(\?.*)?$/.test(value) && !value.startsWith('/LOGIN_PAGE') ? value : '/MAIN_PAGE';

/**
 * Kakao sign-in address for the app: always the server's authorize endpoint.
 * The metadata URL is ignored on purpose (old app key → KOE101, see kakaoLogin.ts).
 */
export const kakaoAuthorizeUrl = (apiBase: string, _kakaoUrl?: string) => appKakaoLoginUrl(apiBase);

/**
 * LOGIN_PAGE, drawn like the web's LoginScreen (AuthFlowScreen.tsx, H8):
 * Kakao first and largest, the email form folded under "또는", Korean labels.
 * The old metadata form split the address into an ID box and domain chips and
 * used English labels (Login with Kakao / Password / Show).
 */
export default function LoginNativeScreen({ apiBase, kakaoUrl, returnTo, findAccountUrl, onNavigate }: Props) {
  const target = safeReturnTo(returnTo);
  const isLoggedIn = useSessionStore((s) => s.isLoggedIn);
  const isHydrated = useSessionStore((s) => s.isHydrated);
  const [emailOpen, setEmailOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isHydrated && isLoggedIn) onNavigate(target, true);
  }, [isHydrated, isLoggedIn, onNavigate, target]);

  const submit = async () => {
    if (submitting) return;
    const address = email.trim();
    if (!address || !password) {
      setError('이메일과 비밀번호를 모두 입력해 주세요.');
      return;
    }
    if (!address.includes('@')) {
      setError('이메일 주소 전체를 입력해 주세요. 예: kride@naver.com');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`${apiBase}/api/auth/login`, {
        method: 'POST',
        // X-Platform: app makes the server put the tokens in the body. Without it the
        // server answers like a browser (tokens only in cookies), and the app had
        // no accessToken to keep, so every email login failed (0.3.2–0.3.4).
        headers: { 'Content-Type': 'application/json', 'X-Platform': 'app' },
        body: JSON.stringify({ user_email: address, user_pw: password }),
      });
      if (!res.ok) {
        setError([400, 401].includes(res.status) ? WRONG_LOGIN_MESSAGE : '로그인하지 못했어요. 잠시 후 다시 시도해 주세요.');
        return;
      }
      const token = await res.json();
      if (!token?.accessToken) {
        setError('로그인하지 못했어요. 잠시 후 다시 시도해 주세요.');
        return;
      }
      await useSessionStore.getState().setSession(token);
      onNavigate(token.role === 'ROLE_GUEST' ? '/ADDITIONAL_INFO_PAGE' : target, true);
    } catch {
      setError('인터넷 연결을 확인한 뒤 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView className="flex-1 bg-[#fdfbf7]" contentContainerClassName="px-5 pb-32 pt-16" keyboardShouldPersistTaps="handled">
      <Text className="mb-6 text-2xl font-bold text-kride">KRIDE</Text>
      <View testID="login-card" className="gap-4 rounded-2xl border border-gray-200 bg-white px-6 py-8">
        <Text className="text-sm font-bold tracking-widest text-gray-500">KRIDE 로그인</Text>
        <Text accessibilityRole="header" className="text-3xl font-extrabold text-gray-900">3초 만에 시작하기</Text>
        <Text className="text-base leading-6 text-gray-600">
          로그인하면 보던 화면으로 돌아가고, 저장한 아티스트·코스가 유지돼요.
        </Text>

        <Pressable
          accessibilityRole="button"
          className="mt-2 min-h-14 flex-row items-center justify-center gap-2 rounded-xl bg-[#FEE500] px-4 py-3"
          onPress={() => void Linking.openURL(kakaoAuthorizeUrl(apiBase, kakaoUrl))}
        >
          <Text className="text-lg" accessibilityElementsHidden importantForAccessibility="no">💬</Text>
          <Text className="text-center text-base font-bold text-gray-950">카카오로 시작하기</Text>
        </Pressable>

        <View className="flex-row items-center gap-3" accessibilityElementsHidden importantForAccessibility="no">
          <View className="h-px flex-1 bg-gray-200" />
          <Text className="text-sm text-gray-400">또는</Text>
          <View className="h-px flex-1 bg-gray-200" />
        </View>

        {emailOpen ? (
          <View className="gap-3" testID="email-login-form">
            <Text className="text-sm font-semibold text-gray-700">이메일</Text>
            <TextInput
              className="min-h-12 rounded-xl border border-gray-300 bg-white px-4 py-3 text-base text-gray-950"
              value={email}
              onChangeText={setEmail}
              placeholder="예: kride@naver.com"
              placeholderTextColor="#9ca3af"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="username"
              accessibilityLabel="이메일"
            />
            <Text className="text-sm font-semibold text-gray-700">비밀번호</Text>
            <View className="flex-row items-center rounded-xl border border-gray-300 bg-white">
              <TextInput
                className="min-h-12 flex-1 px-4 py-3 text-base text-gray-950"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                placeholder="비밀번호"
                placeholderTextColor="#9ca3af"
                autoCapitalize="none"
                textContentType="password"
                accessibilityLabel="비밀번호"
                onSubmitEditing={() => void submit()}
              />
              <Pressable
                className="px-4 py-3"
                accessibilityRole="button"
                accessibilityLabel={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                onPress={() => setShowPassword((v) => !v)}
              >
                <Text className="text-sm font-semibold text-kride">{showPassword ? '숨기기' : '보기'}</Text>
              </Pressable>
            </View>
            {error ? (
              <Text accessibilityRole="alert" className="text-sm leading-5 text-red-700">{error}</Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              className={`min-h-12 items-center justify-center rounded-xl bg-kride px-4 py-3 ${submitting ? 'opacity-60' : ''}`}
              onPress={() => void submit()}
            >
              {submitting ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text className="text-center font-bold text-white">로그인</Text>
              )}
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            className="min-h-12 items-center justify-center rounded-xl border border-gray-400 bg-white px-4 py-3"
            onPress={() => setEmailOpen(true)}
          >
            <Text className="text-center font-bold text-gray-800">이메일로 로그인</Text>
          </Pressable>
        )}

        {findAccountUrl ? (
          <Pressable
            accessibilityRole="link"
            accessibilityHint="웹에서 계정 찾기 화면을 엽니다."
            className="min-h-11 items-center justify-center"
            onPress={() => void Linking.openURL(findAccountUrl)}
          >
            <Text className="font-semibold text-gray-700 underline">비밀번호를 잊으셨나요?</Text>
          </Pressable>
        ) : null}
        <View className="flex-row items-center justify-center gap-2">
          <Text className="text-gray-500">아직 계정이 없나요?</Text>
          <Pressable accessibilityRole="link" className="min-h-11 justify-center" onPress={() => onNavigate('/REGISTER_PAGE')}>
            <Text className="font-bold text-gray-900 underline">회원가입</Text>
          </Pressable>
        </View>
        <Text className="text-center text-sm text-gray-500">로그인 정보는 안전하게 보호돼요.</Text>
      </View>
    </ScrollView>
  );
}
