import React, { useEffect, useMemo, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { artistImageCandidates, artistInitials } from '../artistImage';

type Props = {
  value: unknown;
  name: string;
  apiBase: string;
  /** Spoken name when a photo shows; the initials use `emptyLabel`. */
  label?: string;
  emptyLabel?: string;
};

/** Circle photo with the web's fallbacks: resized photo → original → initials. */
export default function ArtistPhoto({ value, name, apiBase, label, emptyLabel }: Props) {
  const candidates = useMemo(() => artistImageCandidates(value, name, apiBase), [value, name, apiBase]);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => setAttempt(0), [candidates]);
  const src = candidates[attempt];
  return (
    <View className="aspect-square w-full overflow-hidden rounded-full bg-[#fff0f1]">
      {src ? (
        <Image
          testID="artist-photo"
          source={{ uri: src }}
          accessible={Boolean(label)}
          accessibilityLabel={label || name}
          className="h-full w-full"
          resizeMode="cover"
          onError={() => setAttempt((n) => n + 1)}
        />
      ) : (
        <View
          testID="artist-initials"
          accessible={Boolean(emptyLabel)}
          accessibilityRole="image"
          accessibilityLabel={emptyLabel || name || '이미지 준비 중'}
          className="h-full w-full items-center justify-center rounded-full border border-gray-200"
        >
          <Text className="text-[22px] font-extrabold text-kride">{artistInitials(name)}</Text>
        </View>
      )}
    </View>
  );
}
