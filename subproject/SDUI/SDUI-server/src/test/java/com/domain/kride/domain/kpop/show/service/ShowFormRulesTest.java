package com.domain.kride.domain.kpop.show.service;

import com.domain.kride.domain.kpop.show.dto.ShowForm;
import com.domain.kride.domain.kpop.show.dto.ShowForm.Round;
import com.domain.kride.domain.kpop.show.dto.ShowForm.SaleOpen;
import com.domain.kride.domain.kpop.show.service.ShowFormRules.Diff;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ShowFormRulesTest {

    private static final LocalDate TODAY = LocalDate.of(2027, 1, 2);

    private static ShowForm form(String title, String venue, Integer min, Integer max, String age, String seller, String url, String checked, Round... rounds) {
        return new ShowForm(14L, title, null, "콘서트", "NCT WISH", "NCT WISH", "NCT 유닛", "서울", venue, null, null, null, min, max, null, age, seller, url, null, List.of(),
                "OFFICIAL", "https://weverse.io/nctwish/notice/41332", checked, List.of(rounds));
    }

    private static ShowForm nctWish() {
        return form("NCT WISH 2nd CONCERT TOUR", "고척스카이돔", 165000, 220000, "7세 이상(2020년생까지)", "멜론티켓", "https://ticket.melon.com/performance/index.htm?prodId=214071", "2027-01-01",
                new Round(1L, "2027-01-14", "19:00"), new Round(2L, "2027-01-15", "18:00"), new Round(3L, "2027-01-16", "17:00"));
    }

    private static ShowForm kopis(Round... rounds) {
        return new ShowForm(14L, "NCT WISH 2nd CONCERT TOUR INTO THE WISH: Face Our WISH [서울]", null, "콘서트", "NCT WISH", "NCT WISH", "NCT 유닛", "서울", "고척스카이돔", "서울특별시 구로구 경인로 430", 37.498, 126.867,
                165000, 220000, "VIP석 220,000원, 일반석 165,000원", "만 6세 이상", "멜론티켓", "https://ticket.melon.com/x", null, List.of(), "PUBLIC", "https://www.kopis.or.kr/x", "2027-01-02", List.of(rounds));
    }

    @Test
    void differencesMatchTheApprovedScreen() {
        List<Diff> diffs = ShowFormRules.diffs(nctWish(), kopis(new Round(null, "2027-01-15", "18:00"), new Round(null, "2027-01-16", "17:00")), List.of("멜론티켓"), false);
        assertThat(diffs).extracting(Diff::key).containsExactly("round:2027-01-14", "address", "priceText", "age");
        Diff extra = diffs.get(0);
        assertThat(extra.label()).isEqualTo("1월 14일 회차");
        assertThat(extra.now()).isEqualTo("19:00");
        assertThat(extra.kopis()).isEqualTo("없음");
        assertThat(extra.note()).contains("지우지 않고 그대로 둡니다");
        assertThat(extra.takeable()).isFalse();
        Diff age = diffs.get(3);
        assertThat(age.now()).isEqualTo("7세 이상(2020년생까지)");
        assertThat(age.kopis()).isEqualTo("만 6세 이상");
        assertThat(age.blank()).isFalse();
        assertThat(diffs.get(1).blank()).isTrue();
    }

    @Test
    void timesSellersAndNewRounds() {
        ShowForm now = nctWish();
        List<Diff> diffs = ShowFormRules.diffs(now, kopis(new Round(null, "2027-01-15", "19:00"), new Round(null, "2027-01-16", null), new Round(null, "2027-01-17", "17:00")), List.of("티켓링크", "NOL 티켓"), true);
        assertThat(diffs).extracting(Diff::key).containsExactly("title", "round:2027-01-14", "round:2027-01-15", "round:2027-01-17", "address", "priceText", "age", "seller");
        assertThat(diffs.get(2).kopis()).isEqualTo("19:00");
        // KOPIS 가 시간을 모르는 회차(1/16)는 다르다고 하지 않는다.
        assertThat(diffs.get(3).now()).isEqualTo("없음");
        assertThat(diffs.get(7).kopis()).isEqualTo("티켓링크, NOL 티켓");
    }

    @Test
    void descriptionKeepsTheShapeThePublishedAppReads() {
        ShowForm form = new ShowForm(23L, "2027 MIYEON FAN-CON [this is MY scene]", null, "팬콘서트", "미연", "Miyeon", "(여자)아이들 멤버", "서울", "YES24 LIVE HALL", null, null, null,
                132000, 132000, null, null, "YES24 티켓", "https://ticket.yes24.com/Perf/61661", null, List.of(new SaleOpen("선예매", "2027-01-05", "20:00"), new SaleOpen("일반 예매", "2027-01-06", "20:00")),
                "OFFICIAL", "https://www.youtube.com/watch?v=Tw7onwuBk2I", "2027-01-01", List.of(new Round(null, "2027-01-31", "18:00")));
        assertThat(ShowFormRules.describe(form, form.rounds().get(0))).isEqualTo("무대 미연 ((여자)아이들 멤버) / 시작 18:00 / 가격 132,000원 / 예매처 YES24 티켓 https://ticket.yes24.com/Perf/61661"
                + " / 예매 열림 선예매 2027-01-05 20:00 / 예매 열림 일반 예매 2027-01-06 20:00 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 팬콘서트");
    }

    @Test
    void cleaningSortsRoundsAndRemovesTheSeparator() {
        ShowForm messy = form("  NCT   WISH / 콘서트 ", "고척스카이돔", null, 50000, "", "멜론티켓", "", "2027-01-02", new Round(null, "2027-01-16", "17:00"), new Round(null, "2027-01-15", "18:00:00"));
        ShowForm clean = ShowFormRules.clean(messy, TODAY);
        assertThat(clean.title()).isEqualTo("NCT WISH, 콘서트");
        assertThat(clean.priceMin()).isEqualTo(50000);
        assertThat(clean.ageLimit()).isNull();
        assertThat(clean.ticketUrl()).isNull();
        assertThat(clean.rounds()).containsExactly(new Round(null, "2027-01-15", "18:00"), new Round(null, "2027-01-16", "17:00"));
    }

    @Test
    void sameDayRoundsNeedTimesAndGetThemInTheTitle() {
        ShowForm twice = form("JOHNNY B-day PARTY", "YES24 LIVE HALL", null, null, null, null, null, "2027-01-02", new Round(null, "2027-02-09", "20:00"), new Round(null, "2027-02-09", "16:00"));
        ShowForm clean = ShowFormRules.clean(twice, TODAY);
        assertThat(clean.rounds()).extracting(round -> ShowFormRules.roundTitle(clean.title(), clean, round)).containsExactly("JOHNNY B-day PARTY (16:00)", "JOHNNY B-day PARTY (20:00)");
        ShowForm unknown = form("JOHNNY B-day PARTY", "YES24 LIVE HALL", null, null, null, null, null, "2027-01-02", new Round(null, "2027-02-09", null), new Round(null, "2027-02-09", "16:00"));
        assertThatThrownBy(() -> ShowFormRules.clean(unknown, TODAY)).isInstanceOf(IllegalArgumentException.class).hasMessageContaining("시작 시간을 모두");
    }

    @ParameterizedTest
    @ValueSource(strings = {"artist", "title", "region", "venue", "price", "position", "source", "http", "checked", "noSource", "rounds", "duplicate", "sale"})
    void refusesWhatMustNotBePublished(String broken) {
        ShowForm ok = nctWish();
        boolean http = broken.equals("http"), duplicate = broken.equals("duplicate");
        List<Round> rounds = new ArrayList<>(ok.rounds());
        if (duplicate) rounds.add(ok.rounds().get(0));
        ShowForm form = new ShowForm(broken.equals("artist") ? null : 14L, broken.equals("title") ? " " : ok.title(), null, null, null, null, null, broken.equals("region") ? "도쿄" : "서울",
                broken.equals("venue") ? null : ok.venue(), null, broken.equals("position") ? 35.6 : null, broken.equals("position") ? 139.7 : null,
                broken.equals("price") ? 2000 : 1000, 1500, null, null, null, http ? "http://ticket.melon.com/x" : null, null, broken.equals("sale") ? List.of(new SaleOpen("선예매", "2027-01-05", null)) : List.of(),
                broken.equals("source") ? "GUESS" : "OFFICIAL", broken.equals("noSource") ? null : ok.officialUrl(), broken.equals("checked") ? "2027-01-03" : "2027-01-02", broken.equals("rounds") ? List.of() : rounds);
        assertThatThrownBy(() -> ShowFormRules.clean(form, TODAY)).isInstanceOf(IllegalArgumentException.class);
    }
}
