import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import type { Lang } from './concerts';

/** 공연 목록과 상세에 쓰는 말. 고른 말은 이 휴대폰에 남는다. 아직 옮기지 않은 다른 화면은 한국어 그대로다. */
const KEY = 'kride.show-lang';
export const useShowLang = create<{ lang: Lang }>()(() => ({ lang: 'ko' }));
let asked = false;
export const readShowLang = () => {
  if (asked) return;
  asked = true;
  AsyncStorage.getItem(KEY).then((saved) => { if (saved === 'en') useShowLang.setState({ lang: 'en' }); }).catch(() => undefined);
};
export const setShowLang = (lang: Lang) => {
  useShowLang.setState({ lang });
  AsyncStorage.setItem(KEY, lang).catch(() => undefined);
};
