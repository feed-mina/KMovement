import React from 'react';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TourExploreScreen from '@/components/plugins/travel/TourExploreScreen';
import { fetchHolyContents, fetchHolyPois, fetchRestaurants, fetchTourAreas, fetchTourDistricts, fetchTourPois } from '@/services/tourApi';
import { HOLY_SITES } from '@/lib/data/holySites';

jest.mock('@/services/tourApi', () => ({
    __esModule: true,
    fetchTourPois: jest.fn(),
    fetchRestaurants: jest.fn(),
    fetchHolyPois: jest.fn(),
    fetchHolyContents: jest.fn(),
    fetchTourAreas: jest.fn(),
    fetchTourDistricts: jest.fn(),
}));

jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { socialType: 'K' }, isLoggedIn: true }) }));

// 진입 URL의 ?area= 를 테스트마다 갈아끼운다.
let mockSearchParams = new URLSearchParams();
jest.mock('next/navigation', () => ({
    useSearchParams: () => mockSearchParams,
}));

const mockedFetch = fetchTourPois as jest.Mock;
jest.mock('@/components/plugins/travel/TourExploreMap', () => ({
    __esModule: true,
    ...jest.requireActual('@/components/plugins/travel/TourExploreMap'),
    default: ({pois, onSelect, selectedId}: any) => <div data-testid="explore-map" data-selected={selectedId}>
        {pois.map((poi: any) => <button key={poi.contentId} onClick={() => onSelect(poi.contentId)} aria-label={`${poi.title} 지도 핀`}>핀</button>)}
    </div>,
}));
const mockedRestaurants = fetchRestaurants as jest.Mock;
const mockedHolyFetch = fetchHolyPois as jest.Mock;
const mockedContentFetch = fetchHolyContents as jest.Mock;
const mockedAreaFetch = fetchTourAreas as jest.Mock;
const mockedDistrictFetch = fetchTourDistricts as jest.Mock;

const sample = [
    { contentId: '1', title: '가나돈까스의집', addr: '서울 강남구', firstImage: 'http://img/a.jpg', mapX: 127, mapY: 37.5, recommendReason: '근처 공연장과 함께 들르기 좋아요.' },
    { contentId: '2', title: '가담', addr: '서울 강남구', firstImage: '', mapX: 127.03, mapY: 37.52 },
];

describe('TourExploreScreen — [탐색] TourAPI 카드', () => {
    beforeEach(() => {
        mockSearchParams = new URLSearchParams();
        mockedFetch.mockReset();
        mockedFetch.mockResolvedValue(sample);
        mockedRestaurants.mockReset();
        mockedRestaurants.mockResolvedValue(sample);
        mockedHolyFetch.mockReset();
        mockedHolyFetch.mockResolvedValue(HOLY_SITES);
        mockedContentFetch.mockReset();
        mockedContentFetch.mockResolvedValue([
            { contentSqno: 77, name: '김비서가 왜 그럴까', category: 'drama', poiCount: 12 },
        ]);
        mockedAreaFetch.mockReset();
        mockedAreaFetch.mockResolvedValue([
            { code: '1', name: '서울' },
            { code: '31', name: '경기도' },
            { code: '32', name: '강원특별자치도' },
        ]);
        mockedDistrictFetch.mockReset();
        mockedDistrictFetch.mockImplementation((areaCode: string) => Promise.resolve(
            areaCode === '31'
                ? [{ code: '13', name: '수원시' }, { code: '17', name: '안양시' }]
                : [{ code: '1', name: '강남구' }, { code: '23', name: '종로구' }],
        ));
    });

    const renderScreen = () => {
        const result = render(<TourExploreScreen screenId="TOUR_EXPLORE" refId={null} />);
        fireEvent.click(screen.getByRole('button', {name: '세부 필터'}));
        return result;
    };

    it('검색 범위를 명시하고 검색과 초기화를 제공한다', async () => {
        render(<TourExploreScreen screenId="TOUR_EXPLORE" refId={null} />);
        expect(screen.getByRole('button', {name: '세부 필터'})).toHaveAttribute('aria-expanded', 'false');
        await screen.findByText('가담');
        fireEvent.change(screen.getByLabelText('이 목록에서 찾기'), {target: {value: '돈까스'}});
        expect(screen.queryByText('가담')).not.toBeInTheDocument();
        expect(screen.getByText(/서울 맛집 1곳/)).toBeInTheDocument();
        expect(screen.getByText(/불러온 2곳 중/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', {name: '필터 초기화'}));
        expect(screen.getByText('가담')).toBeInTheDocument();
    });

    it('맛집 POI 카드를 렌더링해야 함', async () => {
        renderScreen();
        await waitFor(() => expect(screen.getByText('가나돈까스의집')).toBeInTheDocument());
        expect(screen.getByText('가담')).toBeInTheDocument();
    });

    it('카드 선택은 지도에 전달하고 핀 선택은 카드로 초점을 돌린다', async () => {
        renderScreen();
        await screen.findByText('가담');
        fireEvent.click(screen.getByRole('button', {name: '가담 지도에서 선택'}));
        expect(screen.getByTestId('explore-map')).toHaveAttribute('data-selected', '2');
        fireEvent.click(screen.getByRole('button', {name: '가나돈까스의집 지도 핀'}));
        await waitFor(() => expect(document.getElementById('tour-card-1')).toHaveFocus());
        expect(document.getElementById('tour-card-1')).toHaveAttribute('data-selected', 'true');
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('기본 카테고리는 맛집(39)으로 조회해야 함', async () => {
        renderScreen();
        await waitFor(() => expect(mockedRestaurants).toHaveBeenCalled());
        expect(mockedRestaurants).toHaveBeenCalledWith(expect.objectContaining({
            areaCode: '1', numOfRows: 24, pageNo: 1,
        }));
    });

    it('카테고리 전환 시 해당 contentTypeId로 재조회해야 함', async () => {
        renderScreen();
        await waitFor(() => expect(screen.getByText('가담')).toBeInTheDocument());
        fireEvent.click(screen.getByText('관광지'));
        await waitFor(() =>
            expect(mockedFetch).toHaveBeenCalledWith(expect.objectContaining({ contentTypeId: '12' })),
        );
    });

    it('http 이미지 URL을 https로 업그레이드해야 함', async () => {
        renderScreen();
        const img = await screen.findByAltText('가나돈까스의집') as HTMLImageElement;
        expect(img.src).toBe('https://img/a.jpg');
    });

    it('카드와 상세 모달에서 같은 대표 이미지와 대체 텍스트를 사용한다', async () => {
        renderScreen();
        const cardImage = await screen.findByAltText('가나돈까스의집') as HTMLImageElement;
        fireEvent.click(screen.getByRole('button', { name: '가나돈까스의집 상세 보기' }));

        const images = await screen.findAllByAltText('가나돈까스의집') as HTMLImageElement[];
        expect(images).toHaveLength(2);
        expect(images[0].src).toBe(cardImage.src);
        expect(images[1].src).toBe(cardImage.src);
    });

    it('동일한 추천 이유를 카드와 상세 모달에서 함께 사용하고 없는 카드는 영역을 생략한다', async () => {
        renderScreen();

        expect(await screen.findByText('근처 공연장과 함께 들르기 좋아요.')).toBeInTheDocument();
        expect(screen.getAllByTestId('tour-poi-recommend-reason')).toHaveLength(1);

        fireEvent.click(screen.getByRole('button', {name: '가나돈까스의집 상세 보기'}));
        expect(await screen.findByText('왜 추천하나요?')).toBeInTheDocument();
        expect(screen.getAllByText('근처 공연장과 함께 들르기 좋아요.')).toHaveLength(2);
    });

    it('썸네일이 오면 카드는 썸네일을, 모달은 원본을 쓴다', async () => {
        mockedRestaurants.mockResolvedValue([{
            contentId: '9', title: '남산타워', addr: '서울 용산구',
            firstImage: 'https://img/original.jpg', thumbnail: 'https://img/thumb.jpg',
        }]);
        renderScreen();

        const cardImage = await screen.findByAltText('남산타워') as HTMLImageElement;
        expect(cardImage.src).toBe('https://img/thumb.jpg');

        fireEvent.click(screen.getByRole('button', { name: '남산타워 상세 보기' }));
        const images = await screen.findAllByAltText('남산타워') as HTMLImageElement[];
        expect(images[1].src).toBe('https://img/original.jpg');
    });

    it('목록이 길면 끊어서 그리고 더 보기로 이어 붙인다', async () => {
        const restaurants = Array.from({ length: 30 }, (_, i) => ({
            contentId: String(100 + i), title: `장소${i}`, addr: '서울 강남구',
        }));
        mockedRestaurants.mockImplementation(({ pageNo }: { pageNo: number }) => Promise.resolve(
            pageNo === 1 ? restaurants.slice(0, 24) : restaurants.slice(24),
        ));
        renderScreen();

        await waitFor(() => expect(screen.getByText('장소0')).toBeInTheDocument());
        expect(screen.getByText('장소23')).toBeInTheDocument();
        expect(screen.queryByText('장소24')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /더 보기/ }));

        expect(await screen.findByText('장소29')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /더 보기/ })).not.toBeInTheDocument();
        expect(mockedRestaurants).toHaveBeenLastCalledWith(expect.objectContaining({ pageNo: 2 }));
    });

    it('?category=HOLY로 들어오면 승인 성지 조회로 바로 연다', async () => {
        mockSearchParams = new URLSearchParams('area=1&category=HOLY');
        renderScreen();

        await waitFor(() => expect(mockedHolyFetch).toHaveBeenCalledWith(expect.objectContaining({ areaCode: '1' })));
        expect(mockedRestaurants).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: '성지' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('모르는 category는 맛집으로 안전하게 되돌린다', async () => {
        mockSearchParams = new URLSearchParams('category=UNKNOWN');
        renderScreen();

        await waitFor(() => expect(mockedRestaurants).toHaveBeenCalled());
        expect(screen.getByRole('button', { name: '맛집' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('카테고리를 바꾸면 목록이 첫 페이지로 돌아간다', async () => {
        const restaurants = Array.from({ length: 30 }, (_, i) => ({
            contentId: String(200 + i), title: `장소${i}`, addr: '서울 강남구',
        }));
        mockedRestaurants.mockImplementation(({ pageNo }: { pageNo: number }) => Promise.resolve(
            pageNo === 1 ? restaurants.slice(0, 24) : restaurants.slice(24),
        ));
        mockedFetch.mockResolvedValue(restaurants);
        renderScreen();

        await waitFor(() => expect(screen.getByText('장소0')).toBeInTheDocument());
        fireEvent.click(screen.getByRole('button', { name: /더 보기/ }));
        expect(await screen.findByText('장소29')).toBeInTheDocument();

        fireEvent.click(screen.getByText('관광지'));

        await waitFor(() => expect(screen.queryByText('장소29')).not.toBeInTheDocument());
        expect(screen.getByRole('button', { name: /더 보기/ })).toBeInTheDocument();
    });

    it('조회 실패 시 안내 문구를 표시해야 함', async () => {
        mockedRestaurants.mockRejectedValueOnce(new Error('network'));
        renderScreen();
        await waitFor(() => expect(screen.getByText(/불러오지 못했어요/)).toBeInTheDocument());
    });

    it('일반 장소와 성지 오류를 구분하고 현재 조건으로 재시도한다', async () => {
        mockedRestaurants.mockRejectedValueOnce(new Error('TourAPI unavailable'));
        renderScreen();
        expect(await screen.findByRole('alert')).toHaveAttribute('data-error-source', 'tour-api');
        fireEvent.click(screen.getByRole('button', {name:'장소 다시 시도'}));
        await screen.findByText('가담');
        mockedHolyFetch.mockRejectedValueOnce(new Error('holy backend unavailable'));
        fireEvent.click(screen.getByRole('button', {name:'성지'}));
        expect(await screen.findByRole('alert')).toHaveAttribute('data-error-source', 'holy-postgres-api');
        fireEvent.click(screen.getByRole('button', {name:'장소 다시 시도'}));
        await screen.findByText('서울숲');
        expect(mockedHolyFetch).toHaveBeenLastCalledWith(expect.objectContaining({areaCode:'1'}));
    });

    it('지역을 바꾼 후 도착한 이전 맛집 추가 페이지를 버린다', async () => {
        mockedRestaurants.mockResolvedValueOnce(Array.from({length:24},(_,i)=>({...sample[0],contentId:`page-${i}`,title:`첫페이지${i}`})));
        let resolveMore!: (data: any[]) => void;
        mockedRestaurants.mockImplementationOnce(()=>new Promise(resolve=>{resolveMore=resolve;}));
        renderScreen();
        await screen.findByText('첫페이지0');
        fireEvent.click(screen.getByRole('button',{name:/더 보기/}));
        fireEvent.click(screen.getByRole('button',{name:'관광지'}));
        await screen.findByText('가담');
        await act(async () => { resolveMore([{contentId:'stale',title:'이전 지역의 늦은 응답'}]); });
        await waitFor(()=>expect(screen.queryByText('이전 지역의 늦은 응답')).not.toBeInTheDocument());
    });

    it('지역(구) 선택 시 sigunguCode로 재조회해야 함', async () => {
        renderScreen();
        await waitFor(() => expect(screen.getByText('가담')).toBeInTheDocument());
        fireEvent.click(screen.getByText('종로구'));
        await waitFor(() =>
            expect(mockedRestaurants).toHaveBeenCalledWith(expect.objectContaining({ sigunguCode: '23' })),
        );
    });

    it('시·도 변경 시 하위 목록을 바꾸고 이전 시·군·구 선택을 초기화한다', async () => {
        renderScreen();
        fireEvent.click(await screen.findByRole('button', { name: '종로구' }));
        await waitFor(() => expect(mockedRestaurants).toHaveBeenCalledWith(expect.objectContaining({ areaCode: '1', sigunguCode: '23' })));

        fireEvent.click(screen.getByRole('button', { name: '경기도' }));

        expect(await screen.findByRole('button', { name: '경기도 전체' })).toHaveAttribute('aria-pressed', 'true');
        expect(await screen.findByRole('button', { name: '수원시' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: '종로구' })).not.toBeInTheDocument();
        await waitFor(() => expect(mockedRestaurants).toHaveBeenCalledWith(expect.objectContaining({ areaCode: '31', sigunguCode: '' })));
    });

    it('환경 설정 API가 없으면 칩 레일을 즉시 이동하고 끝 지점을 표시한다', async () => {
        renderScreen();
        const rail = screen.getByRole('group', { name: '시·도 선택' });
        const scrollBy = jest.fn();
        Object.defineProperties(rail, {
            clientWidth: { configurable: true, value: 300 },
            scrollWidth: { configurable: true, value: 900 },
            scrollLeft: { configurable: true, value: 0, writable: true },
            scrollBy: { configurable: true, value: scrollBy },
        });

        fireEvent.scroll(rail);
        const nextButton = screen.getByRole('button', { name: '시·도 선택 다음 항목' });
        await waitFor(() => expect(nextButton).toBeEnabled());
        fireEvent.click(nextButton);
        expect(scrollBy).toHaveBeenCalledWith({ left: 220, behavior: 'auto' });

        Object.defineProperty(rail, 'scrollLeft', { configurable: true, value: 600 });
        fireEvent.scroll(rail);
        await waitFor(() => expect(nextButton).toBeDisabled());
        expect(screen.getByRole('button', { name: '시·도 선택 이전 항목' })).toBeEnabled();
    });

    it('시·도 전체와 시·군·구 선택을 같은 지역 코드 계약으로 조회한다', async () => {
        renderScreen();
        fireEvent.click(await screen.findByRole('button', { name: '경기도' }));
        fireEvent.click(await screen.findByRole('button', { name: '수원시' }));

        await waitFor(() => expect(mockedRestaurants).toHaveBeenCalledWith(expect.objectContaining({ areaCode: '31', sigunguCode: '13' })));
        fireEvent.click(screen.getByRole('button', { name: '성지' }));
        // 전국 시드(V90)는 시·군·구 코드가 없어 주소 매칭용 이름도 함께 보낸다.
        await waitFor(() => expect(mockedHolyFetch).toHaveBeenCalledWith(
            { areaCode: '31', sigunguCode: '13', sigunguName: '수원시' }));
    });

    it('?area= 로 들어오면 해당 시·도로 열린다', async () => {
        // 맛집 랜딩(/travel/food/busan)의 "부산 탐색하기" 진입 경로.
        mockSearchParams = new URLSearchParams('area=6');
        renderScreen();

        await waitFor(() => expect(mockedRestaurants).toHaveBeenCalledWith(expect.objectContaining({ areaCode: '6' })));
        // 시·군·구 목록도 같은 지역으로 따라간다.
        await waitFor(() => expect(mockedDistrictFetch).toHaveBeenCalledWith('6'));
        expect(mockedRestaurants).not.toHaveBeenCalledWith(expect.objectContaining({ areaCode: '1' }));
    });

    it('?area= 가 없거나 모르는 코드면 기본 지역으로 연다', async () => {
        mockSearchParams = new URLSearchParams('area=9999');
        const { unmount } = renderScreen();
        await waitFor(() => expect(mockedRestaurants).toHaveBeenCalledWith(expect.objectContaining({ areaCode: '1' })));
        unmount();

        mockedFetch.mockClear();
        mockSearchParams = new URLSearchParams();
        renderScreen();
        await waitFor(() => expect(mockedRestaurants).toHaveBeenCalledWith(expect.objectContaining({ areaCode: '1' })));
    });

    it('?area= 로 열어도 이후 칩 선택이 URL에 묶이지 않는다', async () => {
        mockSearchParams = new URLSearchParams('area=6');
        renderScreen();
        await waitFor(() => expect(mockedRestaurants).toHaveBeenCalledWith(expect.objectContaining({ areaCode: '6' })));

        fireEvent.click(await screen.findByRole('button', { name: '경기도' }));

        await waitFor(() => expect(mockedRestaurants).toHaveBeenCalledWith(expect.objectContaining({ areaCode: '31' })));
    });

    it('성지 맛집 칩은 kind=FOOD로 조회하고 작품 필터를 함께 쓸 수 있다', async () => {
        renderScreen();
        fireEvent.click(await screen.findByRole('button', { name: '성지 맛집' }));

        await waitFor(() => expect(mockedHolyFetch).toHaveBeenCalledWith(
            expect.objectContaining({ kind: 'FOOD' })));
        // 성지 계열이므로 작품 검색 입력이 함께 제공된다.
        expect(screen.getByLabelText('작품·아티스트로 성지 찾기')).toBeInTheDocument();
        // 제보 배너는 일반 성지 칩 전용이다.
        expect(screen.queryByText('새로운 팬 성지를 알고 있나요?')).not.toBeInTheDocument();
    });

    it('작품 검색에서 선택하면 contentSqno로 성지를 거르고 칩 해제 시 전체로 돌아간다', async () => {
        renderScreen();
        fireEvent.click(await screen.findByRole('button', { name: '성지' }));
        await waitFor(() => expect(mockedHolyFetch).toHaveBeenCalled());

        fireEvent.change(screen.getByLabelText('작품·아티스트로 성지 찾기'), { target: { value: '김비서' } });
        await waitFor(() => expect(mockedContentFetch).toHaveBeenCalledWith({ q: '김비서', limit: 8 }));

        fireEvent.click(await screen.findByRole('button', { name: /김비서가 왜 그럴까/ }));
        await waitFor(() => expect(mockedHolyFetch).toHaveBeenCalledWith(
            expect.objectContaining({ contentSqno: 77 })));
        expect(screen.getByText(/김비서가 왜 그럴까 · 드라마/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: '김비서가 왜 그럴까 필터 해제' }));
        await waitFor(() => expect(mockedHolyFetch).toHaveBeenCalledWith(
            expect.objectContaining({ contentSqno: undefined })));
    });

    it('지역 카탈로그가 실패하면 전국 시/도 기본값과 전체 선택을 안전하게 제공한다', async () => {
        mockedAreaFetch.mockRejectedValueOnce(new Error('network'));
        mockedDistrictFetch.mockRejectedValueOnce(new Error('network'));

        renderScreen();

        expect(await screen.findByRole('button', { name: '서울' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '서울 전체' })).toHaveAttribute('aria-pressed', 'true');
        // 폴백이 서울로 쪼그라들지 않고 전국 시/도를 제공해야 한다.
        expect(screen.getByRole('button', { name: '부산' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '제주' })).toBeInTheDocument();
        expect(await screen.findByRole('status')).toHaveTextContent(/지역 전체로 탐색/);
    });

    it('정렬(최신순) 선택 시 arrange=C로 재조회해야 함', async () => {
        renderScreen();
        await waitFor(() => expect(screen.getByText('가담')).toBeInTheDocument());
        fireEvent.click(screen.getByText('최신순'));
        await waitFor(() =>
            expect(mockedRestaurants).toHaveBeenCalledWith(expect.objectContaining({ arrange: 'C' })),
        );
    });

    it('카드 클릭 시 상세 모달(구글지도 링크)이 열려야 함', async () => {
        renderScreen();
        await waitFor(() => expect(screen.getByText('가나돈까스의집')).toBeInTheDocument());
        fireEvent.click(screen.getByText('가나돈까스의집'));
        const link = await screen.findByText('구글지도에서 보기') as HTMLAnchorElement;
        expect(link).toBeInTheDocument();
        expect(link.getAttribute('href')).toContain('37.5,127');
    });

    it('성지 카테고리는 TourAPI 대신 성지 API를 호출한다 (#96-A)', async () => {
        renderScreen();
        await waitFor(() => expect(screen.getByText('가나돈까스의집')).toBeInTheDocument());
        mockedFetch.mockClear();
        fireEvent.click(screen.getByText('성지'));
        await waitFor(() => expect(mockedHolyFetch).toHaveBeenCalled());
        expect(mockedFetch).not.toHaveBeenCalled();
    });

    it('성지 탐색 중에만 공개 전 검수·사진 미지원 안내를 표시한다', async () => {
        renderScreen();
        await waitFor(() => expect(screen.getByText('가나돈까스의집')).toBeInTheDocument());
        expect(screen.queryByRole('link', { name: '새 성지 제보하기' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('성지'));
        await screen.findByText('서울숲');
        expect(screen.getByText('제보는 공개 전 운영진이 검수하며, 사진 업로드는 지원하지 않아요.')).toBeInTheDocument();

        fireEvent.click(screen.getByText('관광지'));
        await screen.findByText('가나돈까스의집');
        expect(screen.queryByRole('link', { name: '새 성지 제보하기' })).not.toBeInTheDocument();
    });

    it('성지 제보 CTA를 접근 가능한 제출 링크로 제공한다', async () => {
        renderScreen();
        await screen.findByText('가나돈까스의집');
        fireEvent.click(screen.getByText('성지'));
        await screen.findByText('서울숲');

        const link = screen.getByRole('link', { name: '새 성지 제보하기' });
        expect(link).toHaveAttribute('href', '/holy/submit');
        expect(link).toHaveAccessibleDescription('제보는 공개 전 운영진이 검수하며, 사진 업로드는 지원하지 않아요.');
    });

    it('성지 API 결과가 있으면 그대로 표시한다', async () => {
        mockedHolyFetch.mockResolvedValue([
            { contentId: 'holy-db-1', title: 'DB성지', addr: '서울', mapX: 127, mapY: 37.5, contentTypeId: 'HOLY', artist: 'BTS' },
        ]);
        renderScreen();
        fireEvent.click(await screen.findByText('성지'));
        await waitFor(() => expect(screen.getByText('DB성지')).toBeInTheDocument());
    });

    it('성지 API가 실패하면 정적 시드로 숨기지 않고 오류를 표시한다', async () => {
        mockedHolyFetch.mockRejectedValueOnce(new Error('network'));
        renderScreen();
        fireEvent.click(await screen.findByText('성지'));
        await waitFor(() => expect(screen.getByText(/성지 목록을 불러오지 못했어요/)).toBeInTheDocument());
        expect(screen.queryByText('서울숲')).not.toBeInTheDocument();
    });

    it('작품 검색 API 실패를 빈 결과로 숨기지 않는다', async () => {
        mockedContentFetch.mockRejectedValueOnce(new Error('network'));
        renderScreen();
        fireEvent.click(await screen.findByText('성지'));
        fireEvent.change(screen.getByLabelText('작품·아티스트로 성지 찾기'), { target: { value: '방탄' } });

        await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('작품·아티스트 검색을 불러오지 못했어요.'));
    });

    it('성지 카드 모달에 팬덤 발자취·추천 이유를 표시', async () => {
        renderScreen();
        fireEvent.click(await screen.findByText('성지'));
        fireEvent.click(await screen.findByText('서울숲'));
        expect(await screen.findByText('왜 추천하나요?')).toBeInTheDocument();
        expect(screen.getByText('팬덤 발자취')).toBeInTheDocument();
    });

    it('성지 상세에 허용된 외부 출처 URL만 안전한 새 창 링크로 제공한다', async () => {
        mockedHolyFetch.mockResolvedValue([
            {
                contentId: 'holy-safe-source',
                title: '출처 있는 성지',
                contentTypeId: 'HOLY',
                sourceUrl: 'https://example.com/articles/holy-place?verified=true',
            },
            {
                contentId: 'holy-unsafe-source',
                title: '잘못된 출처 성지',
                contentTypeId: 'HOLY',
                sourceUrl: 'javascript:alert(document.domain)',
            },
        ]);
        renderScreen();
        fireEvent.click(await screen.findByRole('button', { name: '성지' }));

        fireEvent.click(await screen.findByRole('button', { name: '출처 있는 성지 상세 보기' }));
        const sourceLink = await screen.findByRole('link', { name: '출처 확인' });
        expect(sourceLink).toHaveAttribute('href', 'https://example.com/articles/holy-place?verified=true');
        expect(sourceLink).toHaveAttribute('target', '_blank');
        expect(sourceLink).toHaveAttribute('rel', 'noopener noreferrer');

        fireEvent.click(screen.getByRole('button', { name: '닫기' }));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        fireEvent.click(screen.getByRole('button', { name: '잘못된 출처 성지 상세 보기' }));
        expect(await screen.findByRole('dialog', { name: '잘못된 출처 성지' })).toBeInTheDocument();
        expect(screen.queryByRole('link', { name: '출처 확인' })).not.toBeInTheDocument();
    });

    it('상세 모달을 키보드로 열고 이름·초점 고정·Escape 종료·초점 복귀를 지원한다', async () => {
        const user = userEvent.setup();
        mockedHolyFetch.mockResolvedValue([
            { contentId: 'holy-keyboard', title: '키보드 성지', contentTypeId: 'HOLY' },
        ]);
        renderScreen();
        await user.click(await screen.findByRole('button', { name: '성지' }));

        const trigger = await screen.findByRole('button', { name: '키보드 성지 상세 보기' });
        trigger.focus();
        await user.keyboard('{Enter}');

        const dialog = await screen.findByRole('dialog', { name: '키보드 성지' });
        expect(dialog).toBeInTheDocument();
        const closeButton = screen.getByRole('button', { name: '닫기' });
        await waitFor(() => expect(closeButton).toHaveFocus());

        // 모달 마지막 칸은 '장소 상세 아래' 안내 칸이다 (여행 운영 가이드 2단계).
        fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
        expect(within(dialog).getByRole('link', { name: /이 근처로 하루 코스 받기/ })).toHaveFocus();

        fireEvent.keyDown(document, { key: 'Escape' });
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        await waitFor(() => expect(trigger).toHaveFocus());
    });
});

// 벤치마킹 H4: 조건이 URL 에 남고(뒤로가기·공유), URL 로 들어온 조건을 그대로 읽는다
describe('TourExploreScreen — URL 동기화', () => {
    beforeEach(() => {
        mockSearchParams = new URLSearchParams();
        mockedRestaurants.mockReset();
        mockedRestaurants.mockResolvedValue(sample);
        mockedHolyFetch.mockReset();
        mockedHolyFetch.mockResolvedValue(HOLY_SITES);
        mockedAreaFetch.mockReset();
        mockedAreaFetch.mockResolvedValue([{ code: '1', name: '서울' }, { code: '6', name: '부산' }]);
        mockedDistrictFetch.mockReset();
        mockedDistrictFetch.mockResolvedValue([]);
        mockedContentFetch.mockReset();
        mockedContentFetch.mockResolvedValue([]);
    });

    it('카테고리·정렬·검색어를 바꾸면 주소에 반영되고 기본값은 비운다', async () => {
        // jest.setup 이 window.location 을 정적으로 모킹하므로 history 호출 자체를 본다.
        const replaceState = jest.spyOn(window.history, 'replaceState').mockImplementation(() => {});
        const lastUrl = () => String(replaceState.mock.calls[replaceState.mock.calls.length - 1]?.[2] ?? '');
        try {
            render(<TourExploreScreen screenId="TOUR_EXPLORE" refId={null} />);
            await screen.findByText('가담');
            expect(replaceState).not.toHaveBeenCalled();
            fireEvent.click(screen.getByText('최신순'));
            await waitFor(() => expect(lastUrl()).toMatch(/\?arrange=C$/));
            fireEvent.change(screen.getByLabelText('이 목록에서 찾기'), { target: { value: '가담' } });
            await waitFor(() => expect(lastUrl()).toMatch(/\?arrange=C&q=%EA%B0%80%EB%8B%B4$/));
            fireEvent.click(screen.getByRole('button', { name: '필터 초기화' }));
            await waitFor(() => expect(lastUrl()).not.toContain('?'));
        } finally {
            replaceState.mockRestore();
        }
    });

    it('URL 의 arrange·q 로 들어오면 그 조건으로 시작한다', async () => {
        mockSearchParams = new URLSearchParams('arrange=C&q=가나');
        render(<TourExploreScreen screenId="TOUR_EXPLORE" refId={null} />);
        await waitFor(() => expect(mockedRestaurants).toHaveBeenCalledWith(expect.objectContaining({ arrange: 'C' })));
        expect(screen.getByLabelText('이 목록에서 찾기')).toHaveValue('가나');
        await screen.findByText('가나돈까스의집');
        expect(screen.queryByText('가담')).not.toBeInTheDocument();
        expect(screen.getByText(/서울 맛집 1곳/)).toBeInTheDocument();
    });
});
