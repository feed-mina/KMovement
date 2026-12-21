import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, PanResponder, Pressable, Text, View } from 'react-native';
import { frontProjection, type BlockModel } from '../blocks/blockModel';
import { buildBlockMesh } from '../blocks/blockMesh';
import { START_PITCH, START_YAW, clampPitch, viewMatrix } from '../blocks/blockCamera';
import { renderBlockPng } from '../blocks/blockRaster';

type Phase = 'loading' | 'ready' | 'unsupported';

type Props = {
  model: BlockModel;
  /** 그림 한 장의 가로·세로 칸 수. 클수록 또렷하지만 돌릴 때 느려진다. */
  resolution?: number;
};

const HINT: Record<Phase, string> = {
  loading: '블록을 그리는 중…',
  ready: '끌어서 돌려 보세요',
  unsupported: '이 기기에서는 3D로 볼 수 없어 앞모습만 보여 드려요',
};

/** ◀ ▶ 한 번에 도는 양 (라디안) */
export const ROTATE_STEP = 0.3;

/** 3D를 못 그릴 때의 앞모습 그림 (웹 BlockFlatPreview 와 같은 그림) */
export function BlockFlatPreviewNative({ model }: { model: BlockModel }) {
  const rows = useMemo(() => frontProjection(model), [model]);
  return (
    <View testID="block-flat" accessibilityRole="image" accessibilityLabel={`${model.name} 블록 앞모습`} style={{ width: '70%', aspectRatio: model.size[0] / model.size[1] }}>
      {rows.map((row, y) => (
        <View key={y} style={{ flex: 1, flexDirection: 'row' }}>
          {row.map((color, x) => (
            <View key={x} style={{ flex: 1, backgroundColor: color ?? 'transparent' }} />
          ))}
        </View>
      ))}
    </View>
  );
}

/**
 * 블록 한 개를 3D로 돌려 보는 화면 조각 (앱용).
 *
 * 예전에는 기기의 3D 그리기 기능(OpenGL, expo-gl)에 직접 그렸는데, 휴대폰에서 이 화면을 열면
 * 화면이 회색이 되며 앱 전체가 멈췄다. 그래서 이제는 숫자 계산만으로 그림(PNG)을 만들어 보여 준다.
 * 기기 부품을 쓰지 않으니 어느 휴대폰에서나 같은 그림이 나오고, 앱이 멈출 일이 없다.
 *
 * 끌면 돌아가고, ◀ ▶ 로도 돌린다. 그림은 두 장을 겹쳐 두고, 새 그림이 다 뜬 뒤에 앞으로 바꿔서 깜빡이지 않게 한다.
 * 그림을 만들다 실패하면 앞모습 그림으로 대신한다.
 */
export default function BlockViewerNative({ model, resolution = 300 }: Props) {
  const [phase, setPhase] = useState<Phase>('loading');
  const mesh = useMemo(() => buildBlockMesh(model), [model]);
  // 두 겹 그림: front 가 보이는 쪽, 다른 쪽에 다음 그림을 미리 띄운다.
  const [layers, setLayers] = useState<[string | null, string | null]>([null, null]);
  const [front, setFront] = useState<0 | 1>(0);
  // 그리는 쪽이 읽는 값. 끌 때마다 화면을 다시 그리지 않으려고 ref 에 둔다.
  const view = useRef({ yaw: START_YAW, pitch: START_PITCH, alive: true, busy: false, dirty: false, front: 0 as 0 | 1, first: true });
  const drag = useRef({ yaw: 0, pitch: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const draw = useCallback(() => {
    const state = view.current;
    if (!state.alive) return;
    let uri: string;
    try {
      uri = renderBlockPng(mesh, viewMatrix(state.yaw, state.pitch, mesh.radius, mesh.height, 1), resolution);
    } catch {
      setPhase('unsupported');
      return;
    }
    state.busy = true;
    state.dirty = false;
    // 처음 한 장은 앞쪽에, 그 뒤로는 뒤쪽에 띄웠다가 다 뜨면 바꾼다.
    const slot: 0 | 1 = state.first ? state.front : state.front === 0 ? 1 : 0;
    setLayers((prev) => {
      const next: [string | null, string | null] = [prev[0], prev[1]];
      next[slot] = uri;
      return next;
    });
  }, [mesh, resolution]);

  /** 다시 그려 달라고 한다. 앞 그림이 아직 뜨는 중이면 다 뜬 뒤에 한 번만 다시 그린다 (끌 때 밀리지 않게). */
  const request = useCallback(() => {
    const state = view.current;
    if (state.busy) { state.dirty = true; return; }
    if (timer.current) return;
    timer.current = setTimeout(() => { timer.current = null; draw(); }, 0);
  }, [draw]);

  useEffect(() => {
    const state = view.current;
    state.alive = true;
    // 화면이 먼저 뜨게 한 박자 늦게 첫 그림을 만든다.
    request();
    return () => {
      state.alive = false;
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    };
  }, [request]);

  const onLayerLoad = useCallback((slot: 0 | 1) => {
    const state = view.current;
    if (!state.alive) return;
    state.busy = false;
    state.first = false;
    state.front = slot;
    setFront(slot);
    setPhase((p) => (p === 'unsupported' ? p : 'ready'));
    if (state.dirty) request();
  }, [request]);

  const onLayerError = useCallback(() => {
    view.current.busy = false;
    setPhase('unsupported');
  }, []);

  const rotate = useCallback((delta: number) => {
    view.current.yaw += delta;
    request();
  }, [request]);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, g) => Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          drag.current = { yaw: view.current.yaw, pitch: view.current.pitch };
        },
        onPanResponderMove: (_event, g) => {
          view.current.yaw = drag.current.yaw - g.dx * 0.01;
          view.current.pitch = clampPitch(drag.current.pitch + g.dy * 0.008);
          request();
        },
      }),
    [request],
  );

  return (
    <View testID="block-viewer">
      <View
        className="items-center justify-center overflow-hidden rounded-2xl border border-gray-200 bg-white"
        style={{ aspectRatio: 1 }}
        accessibilityRole="image"
        accessibilityLabel={`${model.name} 블록 모형`}
        {...(phase === 'unsupported' ? {} : responder.panHandlers)}
      >
        {phase === 'unsupported' ? (
          <BlockFlatPreviewNative model={model} />
        ) : (
          ([0, 1] as const).map((slot) =>
            layers[slot] ? (
              <Image
                key={slot}
                testID={`block-image-${slot}`}
                source={{ uri: layers[slot] as string }}
                fadeDuration={0}
                resizeMode="contain"
                onLoad={() => onLayerLoad(slot)}
                onError={onLayerError}
                style={{ position: 'absolute', width: '100%', height: '100%', opacity: slot === front ? 1 : 0, zIndex: slot === front ? 1 : 0 }}
              />
            ) : null,
          )
        )}
      </View>
      <View className="mt-3 flex-row items-center justify-between gap-3">
        <Pressable
          testID="block-rotate-left"
          accessibilityRole="button"
          accessibilityLabel="왼쪽으로 돌리기"
          disabled={phase !== 'ready'}
          className="min-h-12 min-w-12 items-center justify-center rounded-xl border border-gray-300 bg-white"
          onPress={() => rotate(-ROTATE_STEP)}
        >
          <Text className="text-lg text-gray-800">◀</Text>
        </Pressable>
        <Text testID="block-hint" accessibilityLiveRegion="polite" className="flex-1 text-center text-sm text-gray-600">
          {HINT[phase]}
        </Text>
        <Pressable
          testID="block-rotate-right"
          accessibilityRole="button"
          accessibilityLabel="오른쪽으로 돌리기"
          disabled={phase !== 'ready'}
          className="min-h-12 min-w-12 items-center justify-center rounded-xl border border-gray-300 bg-white"
          onPress={() => rotate(ROTATE_STEP)}
        >
          <Text className="text-lg text-gray-800">▶</Text>
        </Pressable>
      </View>
    </View>
  );
}
