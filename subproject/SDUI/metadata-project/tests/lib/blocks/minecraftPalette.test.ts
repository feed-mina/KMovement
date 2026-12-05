import { MINECRAFT_PALETTE, minecraftMaterials, nearestMinecraftBlock } from '@/lib/blocks/minecraftPalette';
import { PLACE_BLOCKS } from '@/lib/blocks/placeBlocks';

describe('마인크래프트 색 대응표', () => {
    it('콘크리트 16색과 테라코타 16색이고 이름과 색이 겹치지 않는다', () => {
        expect(MINECRAFT_PALETTE).toHaveLength(32);
        expect(new Set(MINECRAFT_PALETTE.map((e) => e.block)).size).toBe(32);
        for (const entry of MINECRAFT_PALETTE) {
            expect(entry.block).toMatch(/^minecraft:[a-z_]+_(concrete|terracotta)$/);
            expect(entry.color).toMatch(/^#[0-9a-f]{6}$/);
        }
    });

    it('표에 있는 색은 그 블록으로 바뀐다', () => {
        for (const entry of MINECRAFT_PALETTE) expect(nearestMinecraftBlock(entry.color)).toBe(entry.block);
    });

    it.each([
        ['#ffffff', 'minecraft:white_concrete'],
        ['#000000', 'minecraft:black_concrete'],
        ['#a02020', 'minecraft:red_concrete'],
        ['#ffd400', 'minecraft:yellow_concrete'],
        ['#1e90ff', 'minecraft:light_blue_concrete'],
        ['#FF7F00', 'minecraft:orange_concrete'],
    ])('%s 는 %s', (hex, block) => {
        expect(nearestMinecraftBlock(hex)).toBe(block);
    });

    it('도감 블록마다 색 목록과 같은 길이의 블록 이름 목록이 나온다', () => {
        for (const model of Object.values(PLACE_BLOCKS)) {
            const materials = minecraftMaterials(model);
            expect(materials).toHaveLength(model.palette.length);
            expect(materials.every((m) => m.startsWith('minecraft:'))).toBe(true);
        }
    });
});
