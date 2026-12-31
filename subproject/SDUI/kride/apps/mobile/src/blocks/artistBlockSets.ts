// 웹 metadata-project/lib/blocks/artistBlockSets.ts 와 같은 내용이다. 한쪽을 고치면 다른 쪽도 같이 고친다(blocks.test.tsx 가 확인한다).
import type { BlockSet } from './blockCatalog';

const CHECK = '가기 전에 여는 시간을 확인해 주세요.';
const WITH_SHOPS = `가게와 식당도 있어요. ${CHECK}`;
const ONLY_SHOPS = `가게와 식당이에요. ${CHECK}`;

/**
 * 아티스트별 묶음 (2026-12-30). 기본 묶음(bts-seoul-outdoor)에 더하는 것이고 기본 묶음은 바꾸지 않는다.
 *
 * 장소를 고른 기준: 아티스트 장소 근거(V125 artist_place_evidence)를 사람이 검수해
 * '확정'(VERIFIED) 또는 '비공식'(UNOFFICIAL, 팬 자료로만 확인)으로 정한 곳만 넣는다.
 * '확인 필요'(PENDING)와 '아님'(REVOKED)은 넣지 않는다. 검수 기록은 docs/2026-11-14, 2026-11-16, 2026-11-24 에 있다.
 * 이름 · 주소 · 좌표는 검수가 끝난 자료의 값을 그대로 옮겼다.
 *
 * 비공식 가운데 넣지 않은 곳: 여는지 · 주소를 확인하지 못했거나(까사누아, 카페 캠프통, 더이삭플라워, 그 집, 오브스토리지 앤게더),
 * 옮겼거나(미어캣 프랜즈), 좌표가 크게 어긋나거나(벅구베이크), 근거가 다른 곳을 가리키거나(형도, 블레스 유 플라워, 티에이티디),
 * 예약 손님만 들어가는 곳(AD646 펜션).
 * 기본 묶음에 이미 있는 곳(서울시립 북서울미술관, 화랑대 철도공원)도 두 번 넣지 않는다.
 *
 * placeKey 는 받은 기록에 저장되므로 바꾸지 않는다. 한 장소는 도감 전체에서 한 번만 나온다.
 * 장소를 빼도 받은 기록은 남지만 도감 칸에서는 안 보이게 되므로, 빼기 전에 어떻게 보여 줄지 정한다.
 */
export const ARTIST_BLOCK_SETS: BlockSet[] = [
    {
        id: 'artist-bts',
        title: '방탄소년단',
        artist: '방탄소년단',
        subtitle: WITH_SHOPS,
        places: [
            { placeKey: 'kride-media-3714', title: 'K STAR ROAD', addr: '서울특별시 강남구 압구정로 339-3', lat: 37.527676, lng: 127.041637, blockId: 'street' },
            { placeKey: 'kride-media-3679', title: '구하우스미술관', addr: '경기도 양평군 서종면 무내미길 49-12', lat: 37.603022, lng: 127.351257, blockId: 'museum' },
            { placeKey: 'kride-media-3735', title: '길상도예', addr: '서울특별시 서초구 강남대로39길 15-9 101호', lat: 37.48574, lng: 127.03241, blockId: 'shop', shop: true },
            { placeKey: 'kride-media-3693', title: '동래밀면 본점', addr: '부산광역시 동래구 명륜로 47', lat: 35.198295, lng: 129.084155, blockId: 'bowl', shop: true },
            { placeKey: 'kride-media-3665', title: '맹방해수욕장', addr: '강원도 삼척시 근덕면 맹방해변로', lat: 37.38928, lng: 129.2341, blockId: 'beach' },
            { placeKey: 'kride-media-3700', title: '부산시립미술관', addr: '부산광역시 해운대구 APEC로 58', lat: 35.166705, lng: 129.137013, blockId: 'museum' },
            { placeKey: 'kride-media-3696', title: '부산시민공원', addr: '부산광역시 부산진구 연지동 195-1', lat: 35.168097, lng: 129.057307, blockId: 'park' },
            { placeKey: 'kride-media-3687', title: '불국사', addr: '경상북도 경주시 불국로 385', lat: 35.790102, lng: 129.332092, blockId: 'gate' },
            { placeKey: 'kride-media-3763', title: '새만금홍보관', addr: '전라북도 부안군 변산면 새만금로 6', lat: 35.697106, lng: 126.559206, blockId: 'museum', note: '건물 앞 매립지가 촬영지예요' },
            { placeKey: 'kride-media-3677', title: '서후리숲', addr: '경기도 양평군 서종면 거북바위1길 200', lat: 37.566378, lng: 127.430016, blockId: 'tree' },
            { placeKey: 'kride-media-3766', title: '아원', addr: '전라북도 완주군 소양면 송광수만로 516-7', lat: 35.903446, lng: 127.244641, blockId: 'gate', note: '입장료와 나이 제한이 있어요' },
            { placeKey: 'kride-media-3765', title: '오성한옥마을', addr: '전라북도 완주군 소양면 송광수만로 472-23', lat: 35.903056, lng: 127.24376, blockId: 'gate' },
            { placeKey: 'kride-media-3680', title: '용인대장금파크', addr: '경기도 용인시 처인구 백암면 용천드라마길 25', lat: 37.121215, lng: 127.336851, blockId: 'gate' },
            { placeKey: 'kride-media-3709', title: '유정식당', addr: '서울특별시 강남구 도산대로28길 14', lat: 37.51835, lng: 127.028103, blockId: 'bowl', shop: true },
            { placeKey: 'kride-media-3676', title: '일영역', addr: '경기도 양주시 장흥면 일영로647번길 25', lat: 37.700698, lng: 126.929166, blockId: 'train' },
            { placeKey: 'kride-media-3662', title: '정동심곡 바다부채길', addr: '강원도 강릉시 강동면 심곡리 114-3', lat: 37.682086, lng: 129.046346, blockId: 'beach' },
            { placeKey: 'kride-media-3779', title: '제천 모산 비행장', addr: '충청북도 제천시 고암동 1200-1', lat: 37.162841, lng: 128.220289, blockId: 'street' },
            { placeKey: 'kride-media-3702', title: '학동공원', addr: '서울특별시 강남구 강남대로140길 47', lat: 37.515596, lng: 127.025464, blockId: 'park' },
            { placeKey: 'kride-media-3688', title: '한국대중음악박물관', addr: '경상북도 경주시 엑스포로 9', lat: 35.840215, lng: 129.28925, blockId: 'museum' },
            { placeKey: 'kride-media-3664', title: '향호해변', addr: '강원도 강릉시 주문진읍 동해대로', lat: 37.912609, lng: 128.816635, blockId: 'beach' },
            { placeKey: 'kride-media-3711', title: 'Scopa The Chef', addr: '서울특별시 강남구 도산대로89길 13', lat: 37.525503, lng: 127.050759, blockId: 'bowl', shop: true, unofficial: true },
            { placeKey: 'kride-media-3683', title: '검단산', addr: '경기도 하남시 배알미동 산 13-6', lat: 37.521492, lng: 127.247106, blockId: 'mountain', unofficial: true },
            { placeKey: 'kride-media-3689', title: '경주 역사 유적지구', addr: '경상북도 경주시 인왕동 839-1', lat: 35.834837, lng: 129.219114, blockId: 'park', unofficial: true },
            { placeKey: 'kride-media-3755', title: '국립현대미술관 덕수궁', addr: '서울특별시 중구 세종대로 99', lat: 37.565924, lng: 126.97501, blockId: 'museum', unofficial: true },
            { placeKey: 'kride-media-3666', title: '금강산대게횟집', addr: '강원도 양양군 강현면 해맞이길 8-5', lat: 38.120139, lng: 128.63069, blockId: 'bowl', shop: true, unofficial: true },
            { placeKey: 'kride-media-3667', title: '내린천번지점프장', addr: '강원도 인제군 인제읍 설악로 2254', lat: 38.076117, lng: 128.186743, blockId: 'mountain', unofficial: true },
            { placeKey: 'kride-media-3673', title: '다람쥐마을 누룽지백숙', addr: '경기도 고양시 일산동구 애니골길43번길 48', lat: 37.673249, lng: 126.789149, blockId: 'bowl', shop: true, unofficial: true },
            { placeKey: 'kride-media-3690', title: '달성공원', addr: '대구광역시 중구 달성공원로 35 달성공원', lat: 35.874006, lng: 128.578096, blockId: 'park', unofficial: true },
            { placeKey: 'kride-media-3777', title: '문쏘 제주협재점', addr: '제주특별자치도 제주시 한림읍 한림상로 15-5', lat: 33.405621, lng: 126.256687, blockId: 'bowl', shop: true, unofficial: true },
            { placeKey: 'kride-media-3772', title: '본태박물관', addr: '제주특별자치도 서귀포시 안덕면 산록남로762번길 69', lat: 33.303682, lng: 126.392402, blockId: 'museum', unofficial: true },
            { placeKey: 'kride-media-3738', title: '성수연방', addr: '서울특별시 성동구 성수이로14길 14', lat: 37.541511, lng: 127.056869, blockId: 'shop', shop: true, unofficial: true },
            { placeKey: 'kride-media-3778', title: '아라리오갤러리', addr: '충청남도 천안시 동남구 만남로 43', lat: 36.819426, lng: 127.157806, blockId: 'museum', unofficial: true },
            { placeKey: 'kride-media-3725', title: '안동참찜닭 본점', addr: '서울특별시 광진구 동일로 20길 117', lat: 37.53954, lng: 127.0699, blockId: 'bowl', shop: true, unofficial: true },
            { placeKey: 'kride-media-3692', title: '오륙도', addr: '부산광역시 남구 용호동 936-941', lat: 35.098046, lng: 129.123975, blockId: 'beach', unofficial: true },
            { placeKey: 'kride-media-3691', title: '용문각', addr: '부산광역시 금정구 금사로 149', lat: 35.225153, lng: 129.115574, blockId: 'bowl', shop: true, unofficial: true },
            { placeKey: 'kride-media-3759', title: '월미도', addr: '인천광역시 중구 북성동1가 산 1', lat: 37.475466, lng: 126.597801, blockId: 'beach', unofficial: true },
            { placeKey: 'kride-media-3752', title: '윤동주문학관', addr: '서울특별시 종로구 창의문로 119', lat: 37.5919695, lng: 126.966814, blockId: 'museum', unofficial: true },
            { placeKey: 'kride-media-3770', title: '전주전통술박물관', addr: '전라북도 전주시 완산구 한지길 74', lat: 35.817007, lng: 127.153499, blockId: 'museum', unofficial: true },
            { placeKey: 'kride-media-3756', title: '코끼리볼링장', addr: '서울특별시 중구 퇴계로 166 흥국빌딩', lat: 37.560852, lng: 126.990109, blockId: 'shop', shop: true, unofficial: true },
            { placeKey: 'kride-media-3695', title: '콘피오', addr: '부산광역시 부산진구 성지로8번길 33', lat: 35.171967, lng: 129.057761, blockId: 'cup', shop: true, unofficial: true },
            { placeKey: 'kride-media-3745', title: '해쉬더우드', addr: '서울특별시 용산구 후암로 38', lat: 37.549247, lng: 126.977755, blockId: 'shop', shop: true, unofficial: true },
            { placeKey: 'kride-media-3774', title: '환상숲곶자왈공원', addr: '제주특별자치도 제주시 한경면 녹차분재로 594-1', lat: 33.322573, lng: 126.263343, blockId: 'tree', unofficial: true },
        ],
    },
    {
        id: 'artist-blackpink',
        title: '블랙핑크',
        artist: '블랙핑크',
        subtitle: WITH_SHOPS,
        places: [
            { placeKey: 'kride-media-4437', title: '경주식당', addr: '서울특별시 마포구 와우산로13길 49-7', lat: 37.548391, lng: 126.921111, blockId: 'bowl', shop: true },
            { placeKey: 'kride-media-4414', title: '고운님', addr: '서울특별시 강남구 삼성로 81길 22 한정빌딩 2층 201호', lat: 37.504299, lng: 127.055927, blockId: 'bowl', shop: true },
            { placeKey: 'kride-media-4438', title: '내맘대로 폰케이스 홍대점', addr: '서울특별시 마포구 와우산로19길 21', lat: 37.551158, lng: 126.921877, blockId: 'shop', shop: true },
            { placeKey: 'kride-media-4397', title: '대관령 하늘목장', addr: '강원도 평창군 대관령면 꽃밭양지길 458-23', lat: 37.705564, lng: 128.720685, blockId: 'ranch' },
            { placeKey: 'kride-media-4435', title: '도자기 카페 줄', addr: '서울특별시 마포구 신촌로4길 11 세광빌딩 3층', lat: 37.5573822, lng: 126.9285064, blockId: 'cup', shop: true },
            { placeKey: 'kride-media-4427', title: '상도실내포장마차', addr: '서울특별시 동작구 상도로 288', lat: 37.502369, lng: 126.94794, blockId: 'bowl', shop: true },
            { placeKey: 'kride-media-4469', title: '이정의댁', addr: '제주특별자치도 서귀포시 예래로144번길 22-1', lat: 33.249713, lng: 126.392071, blockId: 'cup', shop: true },
            { placeKey: 'kride-media-4460', title: '카페콤포트', addr: '서울특별시 용산구 두텁바위로60길 45', lat: 37.5494036, lng: 126.9832832, blockId: 'cup', shop: true },
            { placeKey: 'kride-media-4448', title: '피터팬 1978', addr: '서울특별시 서대문구 증가로 10', lat: 37.5693392, lng: 126.9316962, blockId: 'shop', shop: true },
            { placeKey: 'kride-media-4403', title: '흥환간이해수욕장', addr: '경상북도 포항시 남구 동해면 호미로', lat: 36.0233791, lng: 129.4986613, blockId: 'beach' },
            { placeKey: 'kride-media-4450', title: '레프레미스', addr: '서울특별시 서초구 남부순환로337길 36', lat: 37.484341, lng: 127.020641, blockId: 'shop', shop: true, unofficial: true },
            { placeKey: 'kride-media-4471', title: '오일장떡볶이', addr: '제주특별자치도 제주시 동문로4길 17', lat: 33.512217, lng: 126.527408, blockId: 'bowl', shop: true, unofficial: true },
        ],
    },
    {
        id: 'artist-red-velvet',
        title: '레드벨벳',
        artist: '레드벨벳',
        subtitle: WITH_SHOPS,
        places: [
            { placeKey: 'kride-media-2567', title: '남해독일마을', addr: '경상남도 남해군 삼동면 독일로 92', lat: 34.800903, lng: 128.037776, blockId: 'village' },
            { placeKey: 'kride-media-2568', title: '남해양떼목장 양모리학교', addr: '경상남도 남해군 설천면 설천로775번길 256-17', lat: 34.932423, lng: 127.897719, blockId: 'ranch' },
            { placeKey: 'kride-media-2579', title: '엘림들깨수제비칼국수', addr: '서울특별시 강북구 삼각산로 67', lat: 37.639943, lng: 127.011794, blockId: 'bowl', shop: true },
            { placeKey: 'kride-media-2585', title: '송파파크하비오워터킹덤워터파크&찜질스파', addr: '서울특별시 송파구 송파대로 111 202동 지하1층', lat: 37.480282, lng: 127.124267, blockId: 'shop', shop: true, unofficial: true },
            { placeKey: 'kride-media-2587', title: '얼큰한 조벡이 수제비', addr: '서울특별시 종로구 인사동5길 15-1', lat: 37.57256, lng: 126.985525, blockId: 'bowl', shop: true, unofficial: true },
        ],
    },
    {
        id: 'artist-exo',
        title: '엑소',
        artist: '엑소',
        subtitle: ONLY_SHOPS,
        places: [
            { placeKey: 'kride-media-6986', title: '카몽', addr: '서울특별시 서초구 서초대로42길 17', lat: 37.4918317, lng: 127.008739, blockId: 'cup', shop: true },
            { placeKey: 'kride-media-6982', title: '커피더쏠', addr: '서울특별시 광진구 능동로 18 이튼타워리버3차 1층', lat: 37.53258, lng: 127.067932, blockId: 'cup', shop: true },
            { placeKey: 'kride-media-6970', title: '투썸플레이스 춘천구봉산점', addr: '강원도 춘천시 동면 순환대로 1154-105', lat: 37.89233, lng: 127.776238, blockId: 'cup', shop: true },
        ],
    },
    {
        id: 'artist-seventeen',
        title: '세븐틴',
        artist: '세븐틴',
        subtitle: WITH_SHOPS,
        places: [
            { placeKey: 'kride-media-5657', title: '평창 송어축제', addr: '강원도 평창군 진부면 경강로 3562번지', lat: 37.633112, lng: 128.55708, blockId: 'icefishing', note: '겨울 축제 때만 열려요' },
            { placeKey: 'kride-media-5662', title: '33호 할머니 칼국수', addr: '경기도 안산시 단원구 대부황금로 1297 1층', lat: 37.2718664, lng: 126.5708967, blockId: 'bowl', shop: true, unofficial: true },
            { placeKey: 'kride-media-5684', title: '포동푸딩', addr: '서울특별시 성동구 서울숲2길 21 1층', lat: 37.5470318, lng: 127.0410062, blockId: 'shop', shop: true, unofficial: true },
        ],
    },
    {
        id: 'artist-ateez',
        title: '에이티즈',
        artist: '에이티즈',
        subtitle: CHECK,
        places: [
            { placeKey: 'kride-media-8332', title: '백남준아트센터', addr: '경기도 용인시 기흥구 백남준로 10', lat: 37.269256, lng: 127.110448, blockId: 'museum' },
        ],
    },
    {
        id: 'artist-i-dle',
        title: '(여자)아이들',
        artist: '(여자)아이들',
        subtitle: ONLY_SHOPS,
        places: [
            { placeKey: 'kride-media-7022', title: '까폼', addr: '서울특별시 강남구 선릉로153길 18', lat: 37.524815, lng: 127.038017, blockId: 'bowl', shop: true },
        ],
    },
    {
        id: 'artist-day6',
        title: '데이식스',
        artist: '데이식스',
        subtitle: ONLY_SHOPS,
        places: [
            { placeKey: 'kride-media-8374', title: '영진돼지국밥 본점', addr: '부산광역시 사하구 하신번영로157번길 39', lat: 35.096658, lng: 128.957916, blockId: 'bowl', shop: true },
        ],
    },
    {
        id: 'artist-itzy',
        title: '있지',
        artist: '있지',
        subtitle: ONLY_SHOPS,
        places: [
            { placeKey: 'kride-media-8414', title: '성수미술관', addr: '서울특별시 성동구 성수일로8길 39 지층 B02', lat: 37.545648, lng: 127.054802, blockId: 'cup', shop: true },
        ],
    },
    {
        id: 'artist-nct',
        title: 'NCT',
        artist: 'NCT',
        subtitle: CHECK,
        places: [
            { placeKey: 'kride-media-8530', title: '춘천의암호스카이워크', addr: '강원도 춘천시 칠전동 486', lat: 37.8488836, lng: 127.6807212, blockId: 'bridge', unofficial: true, note: '겨울에는 쉴 수 있어요' },
        ],
    },
    {
        id: 'artist-g-dragon',
        title: '지드래곤',
        artist: '지드래곤',
        subtitle: ONLY_SHOPS,
        places: [
            { placeKey: 'kride-media-7658', title: '천짓골식당', addr: '제주특별자치도 서귀포시 중앙로41번길 4', lat: 33.248229, lng: 126.561332, blockId: 'bowl', shop: true, unofficial: true },
        ],
    },
];
