package com.domain.kride.domain.kpop.show.service;

import com.domain.kride.domain.kpop.show.dto.KopisShow;
import com.domain.kride.domain.kpop.show.dto.ShowForm;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** KOPIS 에 실제로 올라온 글자 모양(2026년 11~12월에 본 것)을 우리 칸으로 읽는 규칙. */
class KopisRulesTest {

    private static final LocalDate TODAY = LocalDate.of(2027, 1, 2);

    private static List<String> rounds(String from, String to, String guide) {
        return KopisRules.rounds(from, to, guide, TODAY).rounds().stream().map(round -> round.date().substring(5) + " " + round.time()).toList();
    }

    @Test
    void weekdayTimesBecomeOneRoundPerDate() {
        assertThat(rounds("2027-01-15", "2027-01-16", "금요일(18:00), 토요일(17:00)")).containsExactly("01-15 18:00", "01-16 17:00");
        assertThat(rounds("2027-01-15", "2027-01-17", "금요일(19:00), 토요일 ~ 일요일(17:00)")).containsExactly("01-15 19:00", "01-16 17:00", "01-17 17:00");
        // "화요일" 안의 "일" 을 일요일로 읽지 않는다.
        assertThat(rounds("2027-01-12", "2027-01-12", "화요일(20:00)")).containsExactly("01-12 20:00");
        // 쉬는 날이 사이에 있는 공연(요네즈 켄시 1/14 목, 16 토, 17 일).
        assertThat(rounds("2027-01-14", "2027-01-17", "목요일(19:30), 토요일 ~ 일요일(19:00)")).containsExactly("01-14 19:30", "01-16 19:00", "01-17 19:00");
        assertThat(rounds("2027-01-19", "2027-01-24", "화요일 ~ 금요일(20:00), 토요일(16:00,19:00), 일요일(15:00,18:00)"))
                .containsExactly("01-19 20:00", "01-20 20:00", "01-21 20:00", "01-22 20:00", "01-23 16:00", "01-23 19:00", "01-24 15:00", "01-24 18:00");
        // 토요일부터 월요일까지처럼 한 주를 넘어가는 범위.
        assertThat(rounds("2027-01-16", "2027-01-18", "토요일 ~ 월요일(9:30)")).containsExactly("01-16 09:30", "01-17 09:30", "01-18 09:30");
    }

    @Test
    void unknownTimesStayEmptyAndAreExplained() {
        KopisRules.Rounds none = KopisRules.rounds("2027-01-15", "2027-01-16", null, TODAY);
        assertThat(none.rounds()).extracting(ShowForm.Round::time).containsExactly(null, null);
        assertThat(none.notes()).containsExactly("KOPIS에 시작 시간이 없어요.");
        // 첫날은 공연이 있는 날이므로 요일이 시간표에 없어도 회차를 빼지 않는다.
        KopisRules.Rounds edge = KopisRules.rounds("2027-01-15", "2027-01-17", "토요일 ~ 일요일(17:00), HOL(14:00)", TODAY);
        assertThat(edge.rounds()).extracting(ShowForm.Round::time).containsExactly(null, "17:00", "17:00");
        assertThat(edge.notes()).hasSize(2).allMatch(note -> note.contains("토요일 ~ 일요일(17:00)"));
        // 시간표 없이 몇 달짜리 기간이면 날마다 회차를 지어내지 않는다.
        assertThat(rounds("2027-01-15", "2027-03-31", "")).containsExactly("01-15 null", "03-31 null");
    }

    @Test
    void longRunsKeepOnlyUpcomingRounds() {
        KopisRules.Rounds many = KopisRules.rounds("2026-11-01", "2027-03-31", "월요일 ~ 일요일(20:00)", TODAY);
        assertThat(many.rounds()).hasSize(KopisRules.MAX_ROUNDS);
        assertThat(many.rounds().get(0).date()).isEqualTo("2027-01-02");
        assertThat(many.notes()).hasSize(1);
    }

    @Test
    void pricesAndAges() {
        assertThat(KopisRules.price("VIP석 220,000원, 일반석 165,000원")).isEqualTo(new KopisRules.Price(165000, 220000));
        assertThat(KopisRules.price("전석 77,000원")).isEqualTo(new KopisRules.Price(77000, 77000));
        assertThat(KopisRules.price("플로어 FR 210,000원, 플로어 SR 198,000원")).isEqualTo(new KopisRules.Price(198000, 210000));
        assertThat(KopisRules.price("전석무료")).isEqualTo(new KopisRules.Price(0, 0));
        assertThat(KopisRules.price("전석 50,000원, 24개월 미만 무료")).isEqualTo(new KopisRules.Price(50000, 50000));
        assertThat(KopisRules.price(null)).isEqualTo(new KopisRules.Price(null, null));
        assertThat(KopisRules.sameAge("7세 이상(2020년생까지)", "만 7세 이상")).isTrue();
        assertThat(KopisRules.sameAge("7세 이상(2020년생까지)", "만 6세 이상")).isFalse();
        assertThat(KopisRules.sameAge("전체 관람가", "전체관람가")).isTrue();
        assertThat(KopisRules.sameAge("초등학생 이상", "만 7세 이상")).isFalse();
    }

    @Test
    void sellersUseOurNamesAndHttps() {
        assertThat(KopisRules.sellers(List.of(new KopisShow.Seller("NHN티켓링크", "http://www.ticketlink.co.kr/product/67446"), new KopisShow.Seller("놀유니버스", "https://nol.yanolja.com/ticket/products/26015983"))))
                .containsExactly(new KopisShow.Seller("티켓링크", "https://www.ticketlink.co.kr/product/67446"), new KopisShow.Seller("NOL 티켓", "https://nol.yanolja.com/ticket/products/26015983"));
        assertThat(KopisRules.sellers(List.of(new KopisShow.Seller("예스24", "http://ticket.yes24.com/Perf/61379"), new KopisShow.Seller("멜론티켓", null))))
                .containsExactly(new KopisShow.Seller("YES24 티켓", "https://ticket.yes24.com/Perf/61379"), new KopisShow.Seller("멜론티켓", null));
        // 모르는 예매처의 http 주소는 https 로 짐작해 바꾸지 않고 버린다.
        assertThat(KopisRules.sellers(List.of(new KopisShow.Seller("어느 공연장", "http://example.org/a"), new KopisShow.Seller("다른 곳", "https://example.org/b"))))
                .containsExactly(new KopisShow.Seller("어느 공연장", null), new KopisShow.Seller("다른 곳", "https://example.org/b"));
        assertThat(KopisRules.sellers(List.of(new KopisShow.Seller("멜론티켓", "https://ticket.melon.com.evil.example/x")))).containsExactly(new KopisShow.Seller("멜론티켓", "https://ticket.melon.com.evil.example/x"));
        assertThat(KopisRules.sellers(null)).isEmpty();
    }

    @Test
    void regionsAndVenues() {
        assertThat(KopisRules.region("서울특별시", null)).isEqualTo("서울");
        assertThat(KopisRules.region("경기도", "경기도 광주시 …")).isEqualTo("경기");
        assertThat(KopisRules.region("충청남도", null)).isEqualTo("충남");
        assertThat(KopisRules.region("강원특별자치도", null)).isEqualTo("강원");
        assertThat(KopisRules.region("전북특별자치도", null)).isEqualTo("전북");
        assertThat(KopisRules.region(null, "부산광역시 해운대구 APEC로 55")).isEqualTo("부산");
        assertThat(KopisRules.region("해외", null)).isNull();
        assertThat(KopisRules.venue("네이버 아레나 앳 인스파이어(구. 인스파이어 엔터테인먼트 리조트) (아레나)")).isEqualTo("인스파이어 아레나 (새 이름 NAVER ARENA)");
        assertThat(KopisRules.venue("올림픽공원 티켓링크 라이브 아레나 (핸드볼경기장)")).isEqualTo("티켓링크 라이브 아레나");
        assertThat(KopisRules.venue("예스24 라이브홀 (구. 악스코리아)")).isEqualTo("YES24 LIVE HALL");
        assertThat(KopisRules.venue("블루스퀘어 (블루스퀘어)")).isEqualTo("블루스퀘어");
        assertThat(KopisRules.venue("블루스퀘어 (SOL트래블홀)")).isEqualTo("블루스퀘어 (SOL트래블홀)");
        assertThat(KopisRules.sameVenue("벡스코 제1전시장", "벡스코 (BEXCO) 제1전시장")).isTrue();
        assertThat(KopisRules.sameVenue("킨텍스 제1전시장 3, 4홀", "킨텍스 (KINTEX) (제2전시장)")).isFalse();
        assertThat(KopisRules.sameVenue("고려대학교 화정체육관", "고려대학교 화정체육관 (주경기장)")).isTrue();
        assertThat(KopisRules.sameVenue("KSPO DOME", "올림픽공원 (올림픽홀)")).isFalse();
    }

    @Test
    void titlesAndKinds() {
        assertThat(KopisRules.title("무명전설 전국투어 콘서트  [서울 (앵콜) ]")).isEqualTo("무명전설 전국투어 콘서트 [서울 (앵콜)]");
        assertThat(KopisRules.titleEn("TAEYEON CONCERT: F.L.Y. [서울]")).isEqualTo("TAEYEON CONCERT: F.L.Y. in Seoul");
        assertThat(KopisRules.titleEn("IVE WORLD TOUR: SHOW WHAT I AM (앵콜)")).isEqualTo("IVE WORLD TOUR: SHOW WHAT I AM ENCORE");
        assertThat(KopisRules.titleEn("EXO-KASE Fancon Tour SILENT CITY 서울")).isEqualTo("EXO-KASE Fancon Tour SILENT CITY in Seoul");
        assertThat(KopisRules.titleEn("JEONGHAN X JOSHUA JOURNEY INTO: DREAMING [부산]")).isEqualTo("JEONGHAN X JOSHUA JOURNEY INTO: DREAMING in Busan");
        assertThat(KopisRules.titleEn("SHOW [서울 (앵콜)]")).isEqualTo("SHOW in Seoul ENCORE");
        assertThat(KopisRules.titleEn("이무진 전국투어 콘서트, 겨울 인사: From Winter [서울]")).isNull();
        assertThat(KopisRules.kind("EXO-KASE Fancon Tour SILENT CITY 서울")).isEqualTo("팬콘서트");
        assertThat(KopisRules.kind("KAI B-day PARTY: 곰일파티 2")).isEqualTo("팬미팅");
        assertThat(KopisRules.kind("IVE WORLD TOUR: SHOW WHAT I AM (앵콜)")).isEqualTo("콘서트");
    }

    @Test
    void proposalNeverInventsWhatKopisDoesNotHave() {
        KopisShow show = new KopisShow("PF305189", "NCT WISH 2nd CONCERT TOUR INTO THE WISH: Face Our WISH [서울]", "2027-01-15", "2027-01-16", "고척스카이돔 (고척스카이돔)", "서울특별시", "공연예정",
                "FC001", null, "만 6세 이상", "VIP석 220,000원, 일반석 165,000원", "금요일(18:00), 토요일(17:00)", null, null, null,
                List.of(new KopisShow.Seller("멜론티켓", "https://ticket.melon.com/performance/index.htm?prodId=214071")), "서울특별시 구로구 경인로 430", 37.498, 126.867);
        ShowForm form = KopisRules.proposal(show, 14L, "NCT WISH", "NCT WISH", "NCT 유닛", TODAY).form();
        assertThat(form.ticketUrlGlobal()).isNull();
        assertThat(form.saleOpens()).isEmpty();
        assertThat(form.sourceKind()).isEqualTo("PUBLIC");
        assertThat(form.officialUrl()).isEqualTo("https://www.kopis.or.kr/por/db/pblprfr/pblprfrView.do?menuId=MNU_00020&mt20Id=PF305189");
        assertThat(form.checkedOn()).isEqualTo("2027-01-02");
        assertThat(form.venue()).isEqualTo("고척스카이돔");
        assertThat(form.region()).isEqualTo("서울");
        assertThat(ShowFormRules.clean(form, TODAY)).isEqualTo(form);
    }
}
