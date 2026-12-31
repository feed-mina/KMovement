import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { blockShape } from '../blocks/blockCatalog';
import { buildBlockMesh } from '../blocks/blockMesh';
import { START_PITCH, START_YAW, viewMatrix } from '../blocks/blockCamera';
import { renderBlockPng } from '../blocks/blockRaster';

const SIDE = 132;
/** 모양은 17가지뿐이라 한 번 그린 그림을 앱이 꺼질 때까지 다시 쓴다. */
const drawn = new Map<string, string | null>();

const draw = (blockId: string) => {
  const model = blockShape(blockId);
  if (!model) return null;
  try {
    const mesh = buildBlockMesh(model);
    return renderBlockPng(mesh, viewMatrix(START_YAW, START_PITCH, mesh.radius, mesh.height, 1), SIDE);
  } catch {
    return null;
  }
};

/** 도감 칸의 작은 블록 그림. 화면이 먼저 뜨게 그림은 한 박자 늦게 만든다. */
export default function BlockThumb({ blockId, dim = false }: { blockId: string; dim?: boolean }) {
  const [uri, setUri] = useState(() => drawn.get(blockId) ?? null);
  useEffect(() => {
    if (drawn.has(blockId)) {
      setUri(drawn.get(blockId) ?? null);
      return undefined;
    }
    const timer = setTimeout(() => {
      if (!drawn.has(blockId)) drawn.set(blockId, draw(blockId));
      setUri(drawn.get(blockId) ?? null);
    }, 0);
    return () => clearTimeout(timer);
  }, [blockId]);
  return (
    <View className="w-full items-center" style={{ height: 92, opacity: dim ? 0.35 : 1 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {uri ? <Image testID={`block-thumb-${blockId}`} source={{ uri }} fadeDuration={0} resizeMode="contain" style={{ width: 92, height: 92 }} /> : null}
    </View>
  );
}
