import { hexToRgb, type BlockModel } from './blockModel';

/**
 * 블록의 색을 마인크래프트 블록으로 바꾸는 색 대응표 (마인크래프트 연결 M2).
 * 무늬가 없어 색이 고른 콘크리트 16색과 테라코타 16색만 쓴다.
 * color 는 게임 속 블록의 평균 색을 눈대중으로 옮긴 값이다. M3에서 게임 화면을 보며 다듬는다.
 */
export interface MinecraftColor { block: string; color: string }

const DYES = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
const CONCRETE = ['#cfd5d6', '#e06101', '#a9309f', '#2489c7', '#f1af15', '#5ea918', '#d6658f', '#373a3e', '#7d7d73', '#157788', '#64209c', '#2d2f8f', '#603c20', '#495b24', '#8e2121', '#080a0f'];
const TERRACOTTA = ['#d2b2a1', '#a25426', '#96586d', '#716d8a', '#ba8523', '#687635', '#a24e4f', '#3a2a24', '#876b62', '#575b5b', '#764656', '#4a3c5b', '#4d3324', '#4c532a', '#8f3d2f', '#251710'];

export const MINECRAFT_PALETTE: MinecraftColor[] = [
    ...DYES.map((dye, i) => ({ block: `minecraft:${dye}_concrete`, color: CONCRETE[i] })),
    ...DYES.map((dye, i) => ({ block: `minecraft:${dye}_terracotta`, color: TERRACOTTA[i] })),
];

const RGB = MINECRAFT_PALETTE.map((entry) => hexToRgb(entry.color));

/** '#rrggbb' 에 가장 가까운 마인크래프트 블록 이름. 사람 눈이 초록에 민감한 것을 조금 반영한 거리로 고른다. */
export function nearestMinecraftBlock(hex: string): string {
    const [r, g, b] = hexToRgb(hex);
    let best = 0;
    let bestDistance = Infinity;
    RGB.forEach(([pr, pg, pb], i) => {
        const mean = (r + pr) / 2;
        const distance = (2 + mean) * (r - pr) ** 2 + 4 * (g - pg) ** 2 + (3 - mean) * (b - pb) ** 2;
        if (distance < bestDistance) { bestDistance = distance; best = i; }
    });
    return MINECRAFT_PALETTE[best].block;
}

/** 블록 모양의 색 목록(palette)과 같은 순서의 마인크래프트 블록 이름 목록. */
export function minecraftMaterials(model: Pick<BlockModel, 'palette'>): string[] {
    return model.palette.map(nearestMinecraftBlock);
}
