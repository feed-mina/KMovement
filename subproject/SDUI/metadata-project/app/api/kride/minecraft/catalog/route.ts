import { NextResponse } from 'next/server';
import { PLACE_BLOCKS } from '@/lib/blocks/placeBlocks';
import { MINECRAFT_PALETTE, minecraftMaterials } from '@/lib/blocks/minecraftPalette';

/**
 * 마인크래프트 게임 서버가 읽는 공개 자료 (마인크래프트 연결 M2). 개인 정보가 없어 로그인 없이 준다.
 * - shapes: 도감에서 받는 블록의 모양. 서버(Spring)는 블록 번호만 알고 모양은 웹에 있어서 여기서 내준다.
 *   materials 는 palette 와 같은 순서의 마인크래프트 블록 이름이다.
 * - palette: 색 대응표. 사진으로 만든 블록은 색이 제각각이라 게임 서버가 이 표로 가장 가까운 블록을 고른다.
 */
export function GET() {
    const shapes = Object.fromEntries(Object.entries(PLACE_BLOCKS).map(([id, model]) => [id, {
        name: model.name, size: model.size, palette: model.palette, voxels: model.voxels, materials: minecraftMaterials(model),
    }]));
    return NextResponse.json({ version: 1, palette: MINECRAFT_PALETTE, shapes }, { headers: { 'Cache-Control': 'public, max-age=300' } });
}
