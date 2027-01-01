import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Lang } from './concerts';
import { PACK } from './showCourse';

const storageKey = (eventId: number) => `kride.show-pack:${eventId}`;

/** 공연 날 챙길 것. 누른 것은 이 휴대폰에만 남는다. */
export default function PackList({ eventId, lang = 'ko', dark = false }: { eventId: number; lang?: Lang; dark?: boolean }) {
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKey(eventId))
      .then((raw) => { const saved = JSON.parse(raw ?? '[]'); if (active && Array.isArray(saved)) setDone(saved); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [eventId]);
  const toggle = (key: string) => {
    const next = done.includes(key) ? done.filter((item) => item !== key) : [...done, key];
    setDone(next);
    AsyncStorage.setItem(storageKey(eventId), JSON.stringify(next)).catch(() => undefined);
  };
  return (
    <View>
      {PACK.map((item) => {
        const on = done.includes(item.key);
        return (
          <Pressable key={item.key} accessibilityRole="checkbox" accessibilityLabel={item[lang]} accessibilityState={{ checked: on }} className={`min-h-[60px] flex-row items-center gap-3 border-b py-2 ${dark ? 'border-neutral-700' : 'border-gray-200'}`} onPress={() => toggle(item.key)}>
            <View className={`h-6 w-6 items-center justify-center rounded-lg ${on ? 'bg-[#5fe0b0]' : 'border-2 border-gray-400'}`}>{on ? <Text className="text-sm font-extrabold text-gray-900">✓</Text> : null}</View>
            <View className="flex-1">
              <Text className={`text-[15px] font-bold ${dark ? 'text-white' : 'text-gray-900'}`}>{item[lang]}</Text>
              <Text className={`text-[13px] leading-5 ${dark ? 'text-neutral-300' : 'text-gray-600'}`}>{lang === 'en' ? item.enNote : item.koNote}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
