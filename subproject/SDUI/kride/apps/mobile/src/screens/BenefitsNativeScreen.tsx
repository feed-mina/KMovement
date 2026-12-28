import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSessionStore } from '@kride/core';
import { Button, Choice } from '../course/ui';
import {
  BenefitRefused,
  CLAIM_LABEL,
  benefitsOf,
  claimBenefit,
  fetchClaims,
  fetchPromotions,
  markCouponUsed,
  remainingLabel,
  type BenefitTab,
  type Claim,
  type Promotion,
} from '../travel/benefits';
import { todayInSeoul } from '../travel/trips';

const TABS: Array<[BenefitTab, string]> = [['available', '사용 가능'], ['used', '사용 완료'], ['samples', '샘플 신청']];

type Props = { apiBase: string; onNavigate: (path: string) => void };
type Lists = {
  /** null: still being read · 'error': could not be read */
  promotions: Promotion[] | null | 'error';
  /** null: not logged in, still being read, or could not be read. Nothing is claimed or marked then. */
  claims: Claim[] | null;
  claimsFailed: boolean;
};
const LOADING: Lists = { promotions: null, claims: null, claimsFailed: false };

/** BENEFITS (혜택함), the app's version of the web's BenefitsScreen: coupons and travel samples, kept in the account. */
export default function BenefitsNativeScreen({ apiBase, onNavigate }: Props) {
  const isHydrated = useSessionStore((state) => state.isHydrated);
  const account = useSessionStore((state) => (state.isLoggedIn && state.user?.userSqno ? String(state.user.userSqno) : null));
  const [{ promotions, claims, claimsFailed }, setLists] = useState<Lists>(LOADING);
  const [tab, setTab] = useState<BenefitTab>('available');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  /** The coupon whose "used" press waits for a second one; it cannot be taken back. */
  const [confirming, setConfirming] = useState<number | null>(null);
  const round = useRef(0);

  const load = useCallback(async () => {
    const mine = (round.current += 1);
    const [open, own] = await Promise.all([
      fetchPromotions(apiBase).catch(() => 'error' as const),
      account ? fetchClaims(apiBase, account).catch(() => 'error' as const) : null,
    ]);
    // Another account, or a newer reading, has taken over.
    if (mine === round.current) setLists({ promotions: open, claims: own === 'error' ? null : own, claimsFailed: own === 'error' });
  }, [apiBase, account]);

  useEffect(() => {
    if (!isHydrated) return undefined;
    setLists(LOADING);
    setNotice('');
    setConfirming(null);
    void load();
    return () => {
      round.current += 1;
    };
  }, [isHydrated, load]);

  const act = async (id: number, call: () => Promise<unknown>, done: string, failed: string) => {
    if (busy !== null) return;
    setBusy(id);
    setNotice('');
    setConfirming(null);
    try {
      await call();
      setNotice(done);
    } catch (error) {
      // 409 says why in the server's own words: already taken, or none left.
      setNotice(error instanceof BenefitRefused && error.status === 409 ? error.message || '이미 받았거나 수량이 모두 나갔어요.' : failed);
    }
    await load();
    setBusy(null);
  };

  const all = Array.isArray(promotions) ? promotions : [];
  const mine = claims ?? [];
  const shown = benefitsOf(tab, all, mine, todayInSeoul());
  const count = (kind: Promotion['kind'], ok: (c: Claim) => boolean) =>
    all.filter((p) => p.kind === kind && mine.some((c) => c.promotionId === p.id && ok(c))).length;

  const card = (p: Promotion) => {
    const claim = mine.find((c) => c.promotionId === p.id);
    const soldOut = p.remainingQty <= 0;
    const coupon = p.kind === 'COUPON';
    return (
      <View key={p.id} className="gap-3 rounded-2xl border border-gray-200 bg-white p-4">
        <View className="flex-row items-start justify-between gap-3">
          <Text className="flex-1 text-xl font-extrabold text-[#8b0610]">{p.benefit}</Text>
          {claim ? <Text className="overflow-hidden rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-800">{CLAIM_LABEL[claim.status]}</Text> : null}
        </View>
        <View className="gap-1">
          <Text className="text-base font-bold leading-6 text-gray-900">{p.title}</Text>
          <Text className="text-sm leading-5 text-gray-600">{`${p.partnerName} · ${p.endsAt}까지 · ${remainingLabel(p)}`}</Text>
          {p.howToUse ? <Text className="text-sm leading-5 text-gray-700">{p.howToUse}</Text> : null}
        </View>
        {!claim && !account ? (
          <Button label="로그인하고 받기" onPress={() => onNavigate(`/LOGIN_PAGE?returnTo=${encodeURIComponent('/BENEFITS')}`)} />
        ) : null}
        {!claim && account && claims ? (
          <Button
            label={soldOut ? '마감' : coupon ? '쿠폰 받기' : '샘플 신청'}
            accessibilityLabel={`${p.title} ${soldOut ? '마감' : coupon ? '쿠폰 받기' : '샘플 신청'}`}
            disabled={soldOut || busy !== null}
            onPress={() =>
              void act(
                p.id,
                () => claimBenefit(apiBase, account, p.id),
                coupon ? '쿠폰을 받았어요. 매장에서 이 화면을 보여 주세요.' : '샘플을 신청했어요. 확인되면 상태가 바뀌어요.',
                '지금은 받을 수 없어요. 잠시 뒤 다시 시도해 주세요.',
              )
            }
          />
        ) : null}
        {claim?.status === 'ISSUED' && account ? (
          confirming === p.id ? (
            <View className="gap-2">
              <Text accessibilityLiveRegion="polite" className="text-sm leading-5 text-gray-800">사용한 것으로 바꾸면 되돌릴 수 없어요. 매장에서 쓰셨나요?</Text>
              <Button
                label="네, 사용했어요"
                disabled={busy !== null}
                onPress={() => void act(p.id, () => markCouponUsed(apiBase, account, p.id), '사용 완료로 바꿨어요.', '사용 표시를 못 했어요. 잠시 뒤 다시 시도해 주세요.')}
              />
              <Button quiet label="아직이에요" onPress={() => setConfirming(null)} />
            </View>
          ) : (
            <Button quiet label="매장에서 사용했어요" disabled={busy !== null} onPress={() => setConfirming(p.id)} />
          )
        ) : null}
      </View>
    );
  };

  return (
    <ScrollView className="flex-1 bg-[#fdfbf7]" contentContainerClassName="px-5 pb-32 pt-16">
      <Text className="mb-4 text-2xl font-bold text-kride">KRIDE</Text>
      <Text accessibilityRole="header" className="text-3xl font-extrabold leading-10 text-gray-900">혜택함</Text>
      <Text className="mt-1 text-sm leading-5 text-gray-600">
        {!account
          ? '로그인하면 받은 혜택이 여기에 모여요.'
          : claims
            ? `쿠폰 ${count('COUPON', (c) => c.status === 'ISSUED')} · 샘플 ${count('SAMPLE', () => true)}`
            : claimsFailed ? '내가 받은 혜택을 불러오지 못했어요.' : '내가 받은 혜택을 불러오는 중…'}
      </Text>

      <View className="mt-4 flex-row flex-wrap gap-2">
        {TABS.map(([id, label]) => <Choice key={id} label={label} on={tab === id} onPress={() => setTab(id)} />)}
      </View>
      {notice ? <Text accessibilityLiveRegion="polite" className="mt-4 rounded-xl bg-[#fff0f1] px-4 py-3 text-sm leading-5 text-[#8b0610]">{notice}</Text> : null}

      <View className="mt-5 gap-3">
        {promotions === null ? <Text accessibilityLiveRegion="polite" className="text-gray-700">혜택을 불러오는 중…</Text> : shown.map(card)}
        {promotions !== null && shown.length === 0 ? (
          <View testID="benefits-empty" className="gap-2 rounded-2xl border border-gray-200 bg-white px-5 py-8">
            <Text accessibilityRole="header" className="text-center text-lg font-bold text-gray-900">
              {promotions === 'error' ? '혜택 목록을 불러오지 못했어요' : all.length === 0 ? '아직 진행 중인 혜택이 없어요' : '이 칸에 표시할 혜택이 없어요'}
            </Text>
            <Text className="text-center text-base leading-6 text-gray-600">
              {promotions === 'error' ? '인터넷 연결을 확인한 뒤 다시 시도해 주세요.' : '제휴 매장의 쿠폰과 여행 샘플이 열리면 여기에 모여요.'}
            </Text>
          </View>
        ) : null}
        {promotions === 'error' || claimsFailed ? <Button label="다시 시도" onPress={() => void load()} /> : null}
      </View>
      <Text className="mt-5 text-xs leading-5 text-gray-600">받은 쿠폰과 신청 내역은 내 계정에 저장돼요. 혜택마다 한 번 받을 수 있어요.</Text>
    </ScrollView>
  );
}
