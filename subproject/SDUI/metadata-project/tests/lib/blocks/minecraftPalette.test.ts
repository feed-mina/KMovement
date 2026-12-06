import { MINECRAFT_PALETTE, minecraftMaterials, nearestMinecraftBlock } from '@/lib/blocks/minecraftPalette';
import { PLACE_BLOCKS } from '@/lib/blocks/placeBlocks';

const name = (hex: string) => nearestMinecraftBlock(hex).replace('minecraft:', '');

describe('마인크래프트 색 대응표', () => {
    it('콘크리트 · 테라코타 · 양털 16색씩과 나머지 35개이고 이름과 색이 겹치지 않는다', () => {
        expect(MINECRAFT_PALETTE).toHaveLength(83);
        expect(new Set(MINECRAFT_PALETTE.map((e) => e.block)).size).toBe(83);
        expect(new Set(MINECRAFT_PALETTE.map((e) => e.color)).size).toBe(83);
        for (const kind of ['concrete', 'terracotta', 'wool']) {
            expect(MINECRAFT_PALETTE.filter((e) => new RegExp(`^minecraft:[a-z_]+_${kind}$`).test(e.block))).toHaveLength(16);
        }
        for (const entry of MINECRAFT_PALETTE) {
            expect(entry.block).toMatch(/^minecraft:[a-z_]+$/);
            expect(entry.color).toMatch(/^#[0-9a-f]{6}$/);
        }
    });

    it('떨어지거나 사라지거나 변하는 블록은 쓰지 않는다', () => {
        const unsafe = /(sand|gravel|powder|leaves|glass|^minecraft:(?!waxed_)[a-z_]*copper|^minecraft:ice|glowstone|lamp|froglight|magma|tnt)$/;
        const allowed = /sandstone$/;
        for (const { block } of MINECRAFT_PALETTE) {
            if (allowed.test(block)) continue;
            expect(block).not.toMatch(unsafe);
        }
    });

    it('표에 있는 색은 그 블록으로 바뀐다', () => {
        for (const entry of MINECRAFT_PALETTE) expect(nearestMinecraftBlock(entry.color)).toBe(entry.block);
    });

    it.each([
        ['#ffffff', 'snow_block'],
        ['#000000', 'black_concrete'],
        ['#808080', 'stone'],
        ['#a02020', 'red_wool'],
        ['#d32f2f', 'redstone_block'],
        ['#ffd400', 'yellow_wool'],
        ['#FF7F00', 'orange_wool'],
        ['#1e90ff', 'light_blue_concrete'],
        ['#0000ff', 'blue_wool'],
        ['#00ff00', 'emerald_block'],
        ['#00ffff', 'diamond_block'],
        ['#ff00ff', 'magenta_wool'],
    ])('%s 는 %s', (hex, block) => {
        expect(name(hex)).toBe(block);
    });

    // 예전 계산(빨강 · 초록 · 파랑 숫자의 차이)에서는 나뭇잎이 회색, 나무 기둥이 보라색 블록으로 바뀌었다.
    it.each([
        ['나뭇잎 연두', '#7fae5a', 'lime_concrete'],
        ['나뭇잎 초록', '#6a9a4b', 'waxed_weathered_copper'],
        ['나뭇잎 짙은 초록', '#2f7540', 'moss_block'],
        ['나무 기둥', '#7a5536', 'stripped_spruce_wood'],
        ['기차 나무색', '#7a5a3c', 'stripped_spruce_wood'],
        ['대문 붉은 기둥', '#b23a2e', 'red_wool'],
        ['단청 청록', '#2f7a5b', 'warped_wart_block'],
        ['유리 하늘색', '#7fb4d6', 'light_blue_wool'],
        ['물 청록', '#7fc2b6', 'prismarine_bricks'],
        ['모래색', '#cbb58a', 'stripped_birch_wood'],
    ])('도감 블록의 %s(%s)은 %s', (_label, hex, block) => {
        expect(name(hex)).toBe(block);
    });

    it('도감 블록의 색이 뚜렷한 칸은 회색 블록으로 넘어가지 않는다', () => {
        const spread = (hex: string) => {
            const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
            return Math.max(...rgb) - Math.min(...rgb);
        };
        const colorOf = new Map(MINECRAFT_PALETTE.map((e) => [e.block, e.color]));
        for (const model of Object.values(PLACE_BLOCKS)) {
            const materials = minecraftMaterials(model);
            model.palette.forEach((hex, i) => {
                if (spread(hex) < 60) return; // 원래 회색에 가까운 색은 보지 않는다
                expect(`${hex} ${materials[i]}`).not.toMatch(/gray|stone|clay|purple|magenta/);
                expect(spread(colorOf.get(materials[i])!)).toBeGreaterThanOrEqual(30);
            });
        }
    });

    it('도감 블록마다 색 목록과 같은 길이의 블록 이름 목록이 나온다', () => {
        for (const model of Object.values(PLACE_BLOCKS)) {
            const materials = minecraftMaterials(model);
            expect(materials).toHaveLength(model.palette.length);
            expect(materials.every((m) => m.startsWith('minecraft:'))).toBe(true);
        }
    });
});
