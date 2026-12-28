import type React from 'react';
import { Alert, Linking, Pressable, ScrollView, Text, View } from 'react-native';

/** Small parts the course screen's sections share. */

export const openMap = (url: string) =>
  void Linking.openURL(url).catch(() => Alert.alert('카카오맵을 열지 못했어요', '인터넷 연결을 확인한 뒤 다시 눌러 주세요.'));

type ChoiceProps = { label: string; on: boolean; disabled?: boolean; accessibilityLabel?: string; onPress: () => void };

export const Choice = ({ label, on, disabled, accessibilityLabel, onPress }: ChoiceProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel ?? label}
    accessibilityState={{ selected: on, disabled: Boolean(disabled) }}
    disabled={disabled}
    className={`min-h-11 justify-center rounded-full border px-4 ${on ? 'border-kride bg-[#fff0f1]' : 'border-gray-300 bg-white'}`}
    onPress={onPress}
  >
    <Text className={on ? 'font-bold text-[#8b0610]' : 'text-gray-700'}>{label}</Text>
  </Pressable>
);

/** A label with a row of choices that scrolls sideways. */
export const ChoiceRow = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <View className="mt-4">
    <Text className="text-sm font-semibold text-gray-600">{label}</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" className="-mx-5 mt-2" contentContainerClassName="gap-2 px-5">
      {children}
    </ScrollView>
  </View>
);

type ButtonProps = { label: string; quiet?: boolean; disabled?: boolean; role?: 'button' | 'link'; accessibilityLabel?: string; onPress: () => void };

export const Button = ({ label, quiet, disabled, role = 'button', accessibilityLabel, onPress }: ButtonProps) => (
  <Pressable
    accessibilityRole={role}
    accessibilityLabel={accessibilityLabel ?? label}
    accessibilityState={{ disabled: Boolean(disabled) }}
    disabled={disabled}
    className={`min-h-12 items-center justify-center rounded-xl px-4 py-3 ${
      disabled ? 'bg-gray-200' : quiet ? 'border border-gray-300 bg-white' : 'bg-kride'
    }`}
    onPress={onPress}
  >
    <Text className={`text-center font-bold ${disabled ? 'text-gray-600' : quiet ? 'text-gray-800' : 'text-white'}`}>{label}</Text>
  </Pressable>
);

export const Panel = ({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) => (
  <View className="mt-6 gap-3 rounded-2xl border border-gray-200 bg-white px-5 py-6">
    <Text accessibilityRole="header" accessibilityLiveRegion="polite" className="text-lg font-bold leading-6 text-gray-900">{title}</Text>
    {text ? <Text className="text-base leading-6 text-gray-700">{text}</Text> : null}
    {children}
  </View>
);
