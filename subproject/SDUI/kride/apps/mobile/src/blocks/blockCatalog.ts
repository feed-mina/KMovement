// 웹 metadata-project/lib/blocks/blockCatalog.ts 와 같은 내용이다. 한쪽을 고치면 다른 쪽도 같이 고친다(blocks.test.tsx 가 확인한다).
import { ARTIST_BLOCK_SETS } from './artistBlockSets';
import { PLACE_BLOCKS } from './placeBlocks';
import type { BlockModel } from './blockModel';

/** 블록을 받을 수 있는 장소 한 곳. placeKey 는 저장 장소 · 여행 기록과 같은 장소 번호다. */
export interface BlockPlace {
    placeKey: string;
    title: string;
    addr: string;
    lat: number;
    lng: number;
    blockId: string;
    /** 가게 · 식당 · 카페처럼 여는 시간이 있는 곳. */
    shop?: boolean;
    /** 공식 발표나 언론 보도 없이 팬 자료로만 확인한 곳. 화면에 '비공식'으로 표시한다. */
    unofficial?: boolean;
    /** 가기 전에 알아야 할 한 줄 (겨울에만 열림 등). */
    note?: string;
}

/** 도감의 한 묶음. */
export interface BlockSet {
    id: string;
    title: string;
    /** 아티스트별 묶음이면 아티스트 이름. 기본 묶음에는 없다. */
    artist?: string;
    subtitle: string;
    places: BlockPlace[];
}

/**
 * 첫 묶음. 성지 자료(V90, kcisa_media_2023)의 방탄소년단 관련 서울 장소 가운데
 * 식당 · 카페 · 가게를 빼고 누구나 갈 수 있는 야외 · 공공 장소 9곳이다.
 * 이름 · 주소 · 좌표는 그 자료의 값을 그대로 옮겼다. 언제나 맨 앞에 둔다(도감을 열면 처음 보이는 묶음).
 * 그 뒤에 아티스트별 묶음(artistBlockSets.ts)이 이어진다.
 */
export const BLOCK_SETS: BlockSet[] = [
    {
        id: 'bts-seoul-outdoor',
        title: '방탄소년단 · 서울',
        subtitle: '누구나 갈 수 있는 야외 · 공공 장소',
        places: [
            { placeKey: 'kride-media-3747', title: '북악팔각정', addr: '서울특별시 종로구 북악산로 267', lat: 37.601612, lng: 126.98065, blockId: 'pavilion' },
            { placeKey: 'kride-media-3750', title: '조계사', addr: '서울특별시 종로구 우정국로 55', lat: 37.57446, lng: 126.982655, blockId: 'gate' },
            { placeKey: 'kride-media-3742', title: '올림픽공원 나홀로나무', addr: '서울특별시 송파구 올림픽로 424', lat: 37.5209657, lng: 127.116064, blockId: 'tree' },
            { placeKey: 'kride-media-3736', title: '동작대교', addr: '서울특별시 서초구 동작대로 350', lat: 37.505448, lng: 126.980798, blockId: 'bridge' },
            { placeKey: 'kride-media-3746', title: '인왕산', addr: '서울특별시 종로구 무악동 산2-1', lat: 37.578839, lng: 126.960586, blockId: 'mountain' },
            { placeKey: 'kride-media-3727', title: '화랑대 철도공원', addr: '서울특별시 노원구 공릉동 29-51', lat: 37.62436, lng: 127.093182, blockId: 'train' },
            { placeKey: 'kride-media-3728', title: '서울시립 북서울미술관', addr: '서울특별시 노원구 동일로 1238', lat: 37.640757, lng: 127.066803, blockId: 'museum' },
            { placeKey: 'kride-media-3731', title: '평화의 공원', addr: '서울특별시 마포구 상암동 월드컵로 243-60', lat: 37.562336, lng: 126.895002, blockId: 'park' },
            { placeKey: 'kride-media-3749', title: '돈의문 박물관 마을', addr: '서울특별시 종로구 송월길 14-3', lat: 37.568787, lng: 126.968511, blockId: 'house' },
        ],
    },
    ...ARTIST_BLOCK_SETS,
];

export function findBlockPlace(placeKey: string): BlockPlace | undefined {
    for (const set of BLOCK_SETS) {
        const hit = set.places.find((place) => place.placeKey === placeKey);
        if (hit) return hit;
    }
    return undefined;
}

/** 장소가 들어 있는 묶음. */
export function findBlockSet(placeKey: string): BlockSet | undefined {
    return BLOCK_SETS.find((set) => set.places.some((place) => place.placeKey === placeKey));
}

/** 주소에서 지역만 짧게: "강원도 강릉시 ..." → "강원 강릉". 전국에 흩어진 아티스트별 묶음에서 어디인지 보여 준다. */
export function placeRegion(addr: string): string {
    const [province = '', city = ''] = addr.split(' ');
    const short: Record<string, string> = { 충청북도: '충북', 충청남도: '충남', 전라북도: '전북', 전라남도: '전남', 경상북도: '경북', 경상남도: '경남' };
    const head = short[province] ?? province.replace(/(특별자치도|특별자치시|특별시|광역시|도)$/, '');
    return `${head} ${city.length > 2 ? city.replace(/[시군구]$/, '') : city}`.trim();
}

export function blockShape(blockId: string): BlockModel | undefined {
    return PLACE_BLOCKS[blockId];
}
