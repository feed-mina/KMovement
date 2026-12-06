import { hexToRgb, type BlockModel } from './blockModel';

/**
 * 블록의 색을 마인크래프트 블록으로 바꾸는 색 대응표 (마인크래프트 연결 M2, M3에서 넓힘).
 * 색이 고르고, 여섯 면이 같고, 떨어지거나 변하거나 빛나지 않는 꽉 찬 블록만 쓴다:
 * 콘크리트 16색 · 테라코타 16색 · 양털 16색 + 그 사이의 빈 색(연한 파랑 · 청록 · 초록 · 나무색 · 크림색 · 선명한 빨강 등)을 메우는 35개.
 * color 는 게임(자바 에디션 1.21.8)의 블록 그림을 평균 낸 값이다.
 * 마인크래프트 플러그인(subproject/minecraft-plugin 의 MinecraftPalette.java)에 같은 표와 같은 계산이 있다. 한쪽을 고치면 다른 쪽도 고친다.
 */
export interface MinecraftColor { block: string; color: string }

const DYES = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
const CONCRETE = ['#cfd5d6', '#e06101', '#a9309f', '#2489c7', '#f1af15', '#5ea918', '#d6658f', '#373a3e', '#7d7d73', '#157788', '#64209c', '#2d2f8f', '#603c20', '#495b24', '#8e2121', '#080a0f'];
const TERRACOTTA = ['#d2b2a1', '#a25426', '#96586d', '#716d8a', '#ba8523', '#687635', '#a24e4f', '#3a2a24', '#876b62', '#575b5b', '#764656', '#4a3c5b', '#4d3324', '#4c532a', '#8f3d2f', '#251710'];
const WOOL = ['#eaeced', '#f17614', '#be45b4', '#3aafd9', '#f9c628', '#70b91a', '#ee8dac', '#3f4448', '#8e8e87', '#158a91', '#7a2aad', '#35399d', '#724829', '#556e1c', '#a12723', '#15151a'];
const OTHERS: Array<[string, string]> = [
    // 흰색 · 회색 · 검정
    ['snow_block', '#f9fefe'], ['smooth_quartz', '#ede6e0'], ['mushroom_stem', '#cbc5ba'], ['smooth_sandstone', '#e0d6aa'],
    ['clay', '#a1a6b3'], ['stone', '#7e7e7e'], ['coal_block', '#101010'],
    // 나무색 · 갈색 · 붉은색
    ['stripped_birch_wood', '#c5b076'], ['stripped_oak_wood', '#b19056'], ['stripped_jungle_wood', '#ab8555'], ['brown_mushroom_block', '#957051'],
    ['stripped_spruce_wood', '#745a34'], ['stripped_dark_oak_wood', '#493924'], ['terracotta', '#985e44'], ['stripped_acacia_wood', '#af5d3c'],
    ['smooth_red_sandstone', '#b5621f'], ['stripped_mangrove_wood', '#783630'], ['nether_wart_block', '#730302'],
    ['stripped_cherry_wood', '#d79195'], ['stripped_crimson_hyphae', '#89395a'], ['redstone_block', '#b01905'],
    ['purpur_block', '#aa7eaa'], ['amethyst_block', '#8662bf'],
    // 초록 · 청록 · 파랑
    ['moss_block', '#596e2d'], ['waxed_weathered_copper', '#6c996e'], ['waxed_oxidized_copper', '#52a385'], ['dark_prismarine', '#345c4c'],
    ['prismarine_bricks', '#63ac9e'], ['stripped_warped_hyphae', '#3a9794'], ['warped_wart_block', '#177879'],
    ['packed_ice', '#8eb4fa'], ['blue_ice', '#74a8fd'], ['lapis_block', '#1f438c'],
    ['emerald_block', '#2acb58'], ['diamond_block', '#62ede4'],
];

export const MINECRAFT_PALETTE: MinecraftColor[] = [
    ...DYES.map((dye, i) => ({ block: `minecraft:${dye}_concrete`, color: CONCRETE[i] })),
    ...DYES.map((dye, i) => ({ block: `minecraft:${dye}_terracotta`, color: TERRACOTTA[i] })),
    ...DYES.map((dye, i) => ({ block: `minecraft:${dye}_wool`, color: WOOL[i] })),
    ...OTHERS.map(([name, color]) => ({ block: `minecraft:${name}`, color })),
];

/**
 * '#rrggbb' 를 사람 눈이 느끼는 차이에 맞춘 색 공간(Oklab)의 값으로 바꾼다: [밝기, 초록–빨강, 파랑–노랑].
 * 빨강 · 초록 · 파랑 숫자의 차이로 고르면 채도가 낮은 초록이나 갈색이 회색 · 보라로 넘어가서 이 공간에서 비교한다.
 */
function toOklab(hex: string): [number, number, number] {
    const [r, g, b] = hexToRgb(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
        0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
}

/** 밝기 차이는 절반만 센다. 밝기가 조금 달라도 색감(빨강인지 분홍인지)이 맞는 블록을 고르기 위해서다. */
const LIGHTNESS_WEIGHT = 0.5;

const LAB = MINECRAFT_PALETTE.map((entry) => toOklab(entry.color));

/** '#rrggbb' 에 가장 가까운 마인크래프트 블록 이름. */
export function nearestMinecraftBlock(hex: string): string {
    const [l, a, b] = toOklab(hex);
    let best = 0;
    let bestDistance = Infinity;
    LAB.forEach(([pl, pa, pb], i) => {
        const distance = LIGHTNESS_WEIGHT * (l - pl) ** 2 + (a - pa) ** 2 + (b - pb) ** 2;
        if (distance < bestDistance) { bestDistance = distance; best = i; }
    });
    return MINECRAFT_PALETTE[best].block;
}

/** 블록 모양의 색 목록(palette)과 같은 순서의 마인크래프트 블록 이름 목록. */
export function minecraftMaterials(model: Pick<BlockModel, 'palette'>): string[] {
    return model.palette.map(nearestMinecraftBlock);
}
