import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { LANG_NAME, LANGS, type Lang } from './showLang';
import { TEXT } from './showText';

/** 공연 목록과 상세의 말을 고르는 단추 (웹 components/concerts/LangMenu.tsx 와 같다). 지금 언어를 다시 누르거나 바깥을 누르면 그대로 닫힌다. */
export default function LangMenu({ lang, onChange }: { lang: Lang; onChange: (lang: Lang) => void }) {
  const [open, setOpen] = useState(false);
  const title = TEXT[lang].language;
  const pick = (next: Lang) => {
    setOpen(false);
    if (next !== lang) onChange(next);
  };
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${title}: ${LANG_NAME[lang]}`} className="min-h-11 justify-center rounded-full border border-gray-300 bg-white px-4" onPress={() => setOpen(true)}>
        <Text className="text-sm font-semibold text-gray-900">{`🌐 ${LANG_NAME[lang]}`}</Text>
      </Pressable>
      {open ? (
        <Modal transparent visible animationType="fade" onRequestClose={() => setOpen(false)}>
          <Pressable accessible={false} className="flex-1 items-center justify-center bg-black/50 px-6" onPress={() => setOpen(false)}>
            <View accessibilityViewIsModal accessibilityRole="radiogroup" className="w-full max-w-sm rounded-2xl bg-white p-5">
              <Text accessibilityRole="header" className="mb-1 text-lg font-bold text-gray-900">{title}</Text>
              {LANGS.map((each) => (
                <Pressable key={each} accessibilityRole="radio" accessibilityLabel={LANG_NAME[each]} accessibilityState={{ checked: each === lang }} className="min-h-[52px] flex-row items-center justify-between border-t border-gray-200" onPress={() => pick(each)}>
                  <Text className={`text-base ${each === lang ? 'font-bold text-gray-900' : 'font-semibold text-gray-700'}`}>{LANG_NAME[each]}</Text>
                  {each === lang ? <Text className="text-base font-bold text-[#166534]">✓</Text> : null}
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Modal>
      ) : null}
    </>
  );
}
