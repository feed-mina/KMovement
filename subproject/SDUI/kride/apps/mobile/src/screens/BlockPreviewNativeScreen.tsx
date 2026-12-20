import { Pressable, ScrollView, Text, View } from 'react-native';
import BlockViewerNative from '../components/BlockViewerNative';
import { SAMPLE_GATE } from '../blocks/sampleBlocks';

type Props = { onHome: () => void };

/**
 * 블록 기념품 미리보기 (앱용, 웹의 /view/BLOCK_PREVIEW 와 같은 화면).
 * 손으로 만든 첫 블록 한 개를 3D로 돌려 본다. 받기·도감은 다음 단계에서 붙는다.
 */
export default function BlockPreviewNativeScreen({ onHome }: Props) {
  const model = SAMPLE_GATE;
  const [width, height, depth] = model.size;
  const facts: Array<[string, string]> = [
    ['칸 수', `${model.voxels.length.toLocaleString('ko-KR')}칸`],
    ['크기', `가로 ${width} · 높이 ${height} · 깊이 ${depth}칸`],
    ['색', `${model.palette.length}가지`],
  ];
  return (
    <ScrollView className="flex-1 bg-[#fdfbf7]" contentContainerClassName="px-5 pb-32 pt-16">
      <Text className="text-sm font-semibold text-kride">블록 기념품 · 미리보기</Text>
      <Text accessibilityRole="header" className="mt-1 text-2xl font-bold text-gray-900">{model.name}</Text>
      <Text className="mb-4 mt-1 text-base leading-6 text-gray-600">성지에 가면 받게 될 블록 기념품의 첫 모습이에요.</Text>
      <BlockViewerNative model={model} />
      <View testID="block-facts" className="mt-4 rounded-2xl border border-gray-200 bg-white px-4 py-2">
        {facts.map(([label, value]) => (
          <View key={label} className="flex-row justify-between border-b border-gray-100 py-2">
            <Text className="text-sm text-gray-500">{label}</Text>
            <Text className="text-sm font-semibold text-gray-900">{value}</Text>
          </View>
        ))}
      </View>
      <Text className="mt-3 text-sm leading-5 text-gray-500">아직 받기 · 모으기 기능은 없어요. 도감은 다음 단계에서 붙습니다.</Text>
      <Pressable
        accessibilityRole="button"
        className="mt-4 min-h-12 items-center justify-center rounded-xl border border-gray-300 bg-white px-4 py-3"
        onPress={onHome}
      >
        <Text className="text-center font-bold text-gray-800">홈으로</Text>
      </Pressable>
    </ScrollView>
  );
}
