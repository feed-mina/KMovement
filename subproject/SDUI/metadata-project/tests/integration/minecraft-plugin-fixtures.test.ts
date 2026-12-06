/** @jest-environment node */
import fs from 'fs';
import path from 'path';
import { GET } from '@/app/api/kride/minecraft/catalog/route';
import { nearestMinecraftBlock } from '@/lib/blocks/minecraftPalette';

/**
 * 마인크래프트 플러그인(subproject/minecraft-plugin)의 시험 자료가 웹이 지금 내주는 것과 같은지 본다.
 * 플러그인은 같은 표와 같은 계산을 자바로 따로 갖고 있어서, 이 자료가 두 쪽을 묶는 끈이다.
 * 색 대응표나 도감 블록 모양을 고쳤으면 아래처럼 자료를 다시 만들고, 플러그인의 MinecraftPalette.java 도 같이 고친다:
 *   UPDATE_MINECRAFT_FIXTURES=1 npx jest tests/integration/minecraft-plugin-fixtures.test.ts
 */
const DIR = path.resolve(__dirname, '../../../../minecraft-plugin/src/test/resources');
const UPDATE = process.env.UPDATE_MINECRAFT_FIXTURES === '1';
const HINT = '색 대응표나 블록 모양이 바뀌었다. 이 파일 위의 설명대로 플러그인 시험 자료를 다시 만든다.';

/** 빨강 · 초록 · 파랑을 9단계씩 섞은 729가지 색과 그 색이 바뀌는 블록. 한 줄에 "#rrggbb 블록이름". */
function colorPicks(): string {
    const levels = [0, 32, 64, 96, 128, 160, 192, 224, 255];
    const lines: string[] = [];
    for (const r of levels) for (const g of levels) for (const b of levels) {
        const hex = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
        lines.push(`${hex} ${nearestMinecraftBlock(hex)}`);
    }
    return lines.join('\n') + '\n';
}

const pluginIsHere = fs.existsSync(DIR);
const check = pluginIsHere ? test : test.skip;

check('플러그인 시험 자료의 catalog.json 은 웹이 내주는 것과 같다', async () => {
    const served = await GET().json();
    const file = path.join(DIR, 'catalog.json');
    if (UPDATE) fs.writeFileSync(file, JSON.stringify(served));
    expect({ hint: HINT, catalog: JSON.parse(fs.readFileSync(file, 'utf8')) }).toEqual({ hint: HINT, catalog: served });
});

check('플러그인 시험 자료의 color-picks.txt 는 웹이 고르는 블록과 같다', () => {
    const file = path.join(DIR, 'color-picks.txt');
    if (UPDATE) fs.writeFileSync(file, colorPicks());
    const saved = fs.readFileSync(file, 'utf8');
    expect(saved.split('\n').length).toBe(730);
    expect({ hint: HINT, same: saved === colorPicks() }).toEqual({ hint: HINT, same: true });
});
