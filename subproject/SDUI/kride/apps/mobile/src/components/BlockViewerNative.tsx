import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, PanResponder, Pressable, Text, View } from 'react-native';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { frontProjection, type BlockModel } from '../blocks/blockModel';
import { buildBlockMesh } from '../blocks/blockMesh';
import { AUTO_SPIN, START_PITCH, START_YAW, clampPitch, viewMatrix } from '../blocks/blockCamera';

type Phase = 'loading' | 'ready' | 'unsupported';

type Props = {
  model: BlockModel;
  /** 처음에 천천히 돌릴지. 기기의 '움직임 줄이기'가 켜져 있으면 돌리지 않는다. */
  autoRotate?: boolean;
};

const HINT: Record<Phase, string> = {
  loading: '블록을 불러오는 중…',
  ready: '끌어서 돌려 보세요',
  unsupported: '이 기기에서는 3D로 볼 수 없어 앞모습만 보여 드려요',
};

/** 바탕색 (흰 카드). 투명 바탕은 기기마다 달라서 쓰지 않는다. */
const BG: [number, number, number] = [1, 1, 1];

// 빛: 위에서 오는 은은한 빛 + 비스듬한 해. 웹(반구 빛 + 해)과 비슷한 밝기 차이가 나게 맞춘 값.
const VERTEX_SHADER = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec3 aColor;
uniform mat4 uMvp;
varying vec3 vColor;
void main() {
  vec3 sun = normalize(vec3(0.5, 0.8, 0.6));
  float direct = max(dot(aNormal, sun), 0.0);
  float sky = 0.5 + 0.5 * aNormal.y;
  vColor = aColor * (0.42 + 0.23 * sky + 0.45 * direct);
  gl_Position = uMvp * vec4(aPos, 1.0);
}`;
const FRAGMENT_SHADER = `
precision mediump float;
varying vec3 vColor;
void main() {
  gl_FragColor = vec4(min(vColor, vec3(1.0)), 1.0);
}`;

function compile(gl: ExpoWebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('shader compile');
  return shader;
}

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
 * 웹은 three.js 로 그리지만 앱은 기기의 그리기 기능(OpenGL)에 직접 그린다 — 넣는 부품을 expo-gl 하나로 줄이려고.
 * 끌면 돌아가고, ◀ ▶ 로도 돌린다. 3D를 못 쓰는 기기에서는 앞모습 그림으로 대신한다.
 */
export default function BlockViewerNative({ model, autoRotate = true }: Props) {
  const [phase, setPhase] = useState<Phase>('loading');
  const mesh = useMemo(() => buildBlockMesh(model), [model]);
  // 그리는 쪽(매 프레임)이 읽는 값. 화면을 다시 그리게 하지 않으려고 state 가 아니라 ref 에 둔다.
  const view = useRef({ yaw: START_YAW, pitch: START_PITCH, spin: autoRotate, dirty: true, alive: true, frame: 0 });
  const drag = useRef({ yaw: 0, pitch: 0 });

  useEffect(() => {
    const state = view.current;
    state.alive = true;
    let cancelled = false;
    // '움직임 줄이기'를 켠 기기에서는 저절로 돌리지 않는다
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((calm) => { if (!cancelled && calm) state.spin = false; })
      .catch(() => {});
    return () => {
      cancelled = true;
      state.alive = false;
      if (state.frame) cancelAnimationFrame(state.frame);
    };
  }, []);

  const rotate = useCallback((delta: number) => {
    const state = view.current;
    state.spin = false;
    state.yaw += delta;
    state.dirty = true;
  }, []);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, g) => Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          const state = view.current;
          state.spin = false;
          drag.current = { yaw: state.yaw, pitch: state.pitch };
        },
        onPanResponderMove: (_event, g) => {
          const state = view.current;
          state.yaw = drag.current.yaw - g.dx * 0.01;
          state.pitch = clampPitch(drag.current.pitch + g.dy * 0.008);
          state.dirty = true;
        },
      }),
    [],
  );

  const onContextCreate = useCallback(
    (gl: ExpoWebGLRenderingContext) => {
      const state = view.current;
      try {
        const program = gl.createProgram();
        if (!program) throw new Error('program');
        gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER));
        gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('link');
        gl.useProgram(program);

        const bind = (name: string, data: Float32Array) => {
          const buffer = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
          const at = gl.getAttribLocation(program, name);
          gl.enableVertexAttribArray(at);
          gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 0, 0);
        };
        bind('aPos', mesh.positions);
        bind('aNormal', mesh.normals);
        bind('aColor', mesh.colors);
        const uMvp = gl.getUniformLocation(program, 'uMvp');

        const width = gl.drawingBufferWidth;
        const height = gl.drawingBufferHeight;
        gl.viewport(0, 0, width, height);
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.CULL_FACE);
        gl.clearColor(BG[0], BG[1], BG[2], 1);
        const aspect = height > 0 ? width / height : 1;

        let last = 0;
        const tick = (time: number) => {
          state.frame = 0;
          if (!state.alive) return;
          const dt = last ? Math.min(0.1, (time - last) / 1000) : 0;
          last = time;
          if (state.spin) { state.yaw += AUTO_SPIN * dt; state.dirty = true; }
          // 바뀐 것이 있을 때만 다시 그린다 (가만히 있을 때 배터리를 쓰지 않는다)
          if (state.dirty) {
            state.dirty = false;
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.uniformMatrix4fv(uMvp, false, viewMatrix(state.yaw, state.pitch, mesh.radius, mesh.height, aspect));
            gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
            gl.endFrameEXP();
          }
          state.frame = requestAnimationFrame(tick);
        };
        state.dirty = true;
        state.frame = requestAnimationFrame(tick);
        setPhase('ready');
      } catch {
        setPhase('unsupported');
      }
    },
    [mesh],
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
          <GLView testID="block-gl" style={{ width: '100%', height: '100%' }} onContextCreate={onContextCreate} />
        )}
      </View>
      <View className="mt-3 flex-row items-center justify-between gap-3">
        <Pressable
          testID="block-rotate-left"
          accessibilityRole="button"
          accessibilityLabel="왼쪽으로 돌리기"
          disabled={phase !== 'ready'}
          className="min-h-12 min-w-12 items-center justify-center rounded-xl border border-gray-300 bg-white"
          onPress={() => rotate(-0.3)}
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
          onPress={() => rotate(0.3)}
        >
          <Text className="text-lg text-gray-800">▶</Text>
        </Pressable>
      </View>
    </View>
  );
}
