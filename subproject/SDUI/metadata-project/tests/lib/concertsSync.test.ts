import { readFileSync } from 'fs';
import { resolve } from 'path';

// 웹과 앱이 같은 공연을 다르게 보여 주지 않도록 같은 파일을 쓴다. 한쪽만 고치면 여기서 멈춘다.
test.each(['showLang.ts', 'concerts.ts', 'venues.ts', 'showCourse.ts', 'showText.ts', 'showDay.ts', 'saleAlert.ts', 'partners.ts'])('웹과 앱의 %s 가 같다', (file) => {
    const web = readFileSync(resolve(process.cwd(), 'lib/kpop', file), 'utf8');
    const app = readFileSync(resolve(process.cwd(), '../kride/apps/mobile/src/concerts', file), 'utf8');
    expect(app).toBe(web);
});
