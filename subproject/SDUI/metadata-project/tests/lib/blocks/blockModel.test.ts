import { buildBlockInstances, frontProjection, hexToRgb, parseBlockModel, MAX_BLOCK_SIDE, type BlockModel } from '@/lib/blocks/blockModel';
import { SAMPLE_BLOCKS, SAMPLE_GATE } from '@/lib/blocks/sampleBlocks';

const cube = (n: number): BlockModel => {
    const voxels: BlockModel['voxels'] = [];
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) voxels.push([x, y, z, 0]);
    return { id: 'cube', name: '정육면체', size: [n, n, n], palette: ['#ff0000'], voxels };
};

describe('블록 읽기', () => {
    it('올바른 블록은 그대로 읽는다', () => {
        const model = parseBlockModel({ id: 'a', name: '가', size: [2, 2, 2], palette: ['#000000', '#FFFFFF'], voxels: [[0, 0, 0, 0], [1, 1, 1, 1]] });
        expect(model).toEqual({ id: 'a', name: '가', size: [2, 2, 2], palette: ['#000000', '#FFFFFF'], voxels: [[0, 0, 0, 0], [1, 1, 1, 1]] });
    });

    it.each([
        ['객체가 아님', 'block'],
        ['이름 없음', { id: 'a', name: '', size: [1, 1, 1], palette: ['#000000'], voxels: [[0, 0, 0, 0]] }],
        ['크기가 한도를 넘음', { id: 'a', name: '가', size: [MAX_BLOCK_SIDE + 1, 1, 1], palette: ['#000000'], voxels: [[0, 0, 0, 0]] }],
        ['색 표기가 틀림', { id: 'a', name: '가', size: [1, 1, 1], palette: ['red'], voxels: [[0, 0, 0, 0]] }],
        ['칸이 크기 밖', { id: 'a', name: '가', size: [1, 1, 1], palette: ['#000000'], voxels: [[1, 0, 0, 0]] }],
        ['없는 색 번호', { id: 'a', name: '가', size: [1, 1, 1], palette: ['#000000'], voxels: [[0, 0, 0, 1]] }],
        ['칸 값이 정수가 아님', { id: 'a', name: '가', size: [1, 1, 1], palette: ['#000000'], voxels: [[0.5, 0, 0, 0]] }],
        ['칸이 하나도 없음', { id: 'a', name: '가', size: [1, 1, 1], palette: ['#000000'], voxels: [] }],
    ])('%s → 읽지 않는다', (_label, input) => {
        expect(parseBlockModel(input)).toBeNull();
    });

    it('같은 칸이 두 번 나오면 나중 것만 남긴다', () => {
        const model = parseBlockModel({ id: 'a', name: '가', size: [1, 1, 1], palette: ['#000000', '#ffffff'], voxels: [[0, 0, 0, 0], [0, 0, 0, 1]] });
        expect(model?.voxels).toEqual([[0, 0, 0, 1]]);
    });
});

describe('그리기용 숫자 묶음', () => {
    it('사방이 막힌 속 칸은 그리지 않는다', () => {
        // 3×3×3 = 27칸 중 한가운데 1칸만 완전히 가려진다.
        expect(buildBlockInstances(cube(3)).count).toBe(26);
    });

    it('바닥 가운데가 원점이 되도록 옮긴다', () => {
        const { positions, count } = buildBlockInstances(cube(2));
        const xs = Array.from({ length: count }, (_, i) => positions[i * 3]);
        const ys = Array.from({ length: count }, (_, i) => positions[i * 3 + 1]);
        expect(Math.min(...xs)).toBe(-0.5);
        expect(Math.max(...xs)).toBe(0.5);
        expect(Math.min(...ys)).toBe(0.5);
    });

    it('색을 0~1 사이 값으로 바꾼다', () => {
        expect(hexToRgb('#ff8000')).toEqual([1, 128 / 255, 0]);
        expect(Array.from(buildBlockInstances(cube(1)).colors)).toEqual([1, 0, 0]);
    });
});

describe('앞모습 그림', () => {
    it('앞에 있는 칸의 색이 보이고 맨 윗줄이 먼저 온다', () => {
        const model: BlockModel = { id: 'a', name: '가', size: [2, 2, 2], palette: ['#111111', '#222222', '#333333'], voxels: [[0, 0, 0, 0], [0, 0, 1, 1], [1, 1, 0, 2]] };
        expect(frontProjection(model)).toEqual([[null, '#333333'], ['#222222', null]]);
    });
});

describe('손으로 만든 첫 블록', () => {
    it('규칙에 맞고 겹치는 칸이 없다', () => {
        for (const block of SAMPLE_BLOCKS) {
            const parsed = parseBlockModel(block);
            expect(parsed).not.toBeNull();
            expect(parsed?.voxels).toHaveLength(block.voxels.length);
        }
    });

    it('전통 대문은 문길이 뚫려 있다', () => {
        const filled = new Set(SAMPLE_GATE.voxels.map(([x, y, z]) => `${x},${y},${z}`));
        expect(filled.has('7,1,5')).toBe(false);
        expect(filled.has('7,0,5')).toBe(true);
    });
});
