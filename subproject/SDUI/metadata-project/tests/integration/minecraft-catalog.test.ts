/** @jest-environment node */
import { GET } from '@/app/api/kride/minecraft/catalog/route';
import { PLACE_BLOCKS } from '@/lib/blocks/placeBlocks';
import { BLOCK_SETS } from '@/lib/blocks/blockCatalog';

test('게임 서버가 읽을 모양과 색 대응표를 로그인 없이 준다', async () => {
    const result = GET();
    expect(result.status).toBe(200);
    expect(result.headers.get('Cache-Control')).toBe('public, max-age=300');
    const body = await result.json();
    expect(body.version).toBe(1);
    expect(body.palette).toHaveLength(32);
    expect(Object.keys(body.shapes).sort()).toEqual(Object.keys(PLACE_BLOCKS).sort());
    for (const shape of Object.values(body.shapes) as Array<{ palette: string[]; materials: string[]; voxels: number[][]; size: number[] }>) {
        expect(shape.materials).toHaveLength(shape.palette.length);
        expect(shape.size).toHaveLength(3);
        expect(shape.voxels.length).toBeGreaterThan(0);
    }
});

test('도감의 모든 장소가 가리키는 블록 모양이 들어 있다', async () => {
    const body = await GET().json();
    for (const set of BLOCK_SETS) for (const place of set.places) expect(body.shapes[place.blockId]).toBeDefined();
});
