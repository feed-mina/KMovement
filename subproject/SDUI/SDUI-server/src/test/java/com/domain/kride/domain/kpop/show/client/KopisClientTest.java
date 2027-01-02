package com.domain.kride.domain.kpop.show.client;

import com.domain.kride.domain.kpop.show.FakeKopis;
import com.domain.kride.domain.kpop.show.FakeKopis.Answer;
import com.domain.kride.domain.kpop.show.client.KopisClient.KopisException;
import com.domain.kride.domain.kpop.show.dto.KopisShow;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

class KopisClientTest {

    private static final LocalDate FROM = LocalDate.of(2027, 1, 2), TO = LocalDate.of(2027, 2, 1);
    private final FakeKopis kopis = new FakeKopis();
    private KopisClient client;

    @BeforeEach
    void setup() {
        client = new KopisClient(" " + FakeKopis.KEY + "\n", kopis.url() + "/", Duration.ofSeconds(5));
        kopis.venue("FC001", "고척스카이돔 (고척스카이돔)", "서울특별시", "서울특별시 구로구 경인로 430 (고척동)", "37.498", "126.867");
        kopis.show(new FakeKopis.Show("PF305189", "NCT WISH 2nd CONCERT TOUR INTO THE WISH: Face Our WISH [서울]", "2027-01-15", "2027-01-16", "FC001", null, "만 6세 이상",
                "VIP석 220,000원, 일반석 165,000원", "금요일(18:00), 토요일(17:00)", "멜론티켓|http://ticket.melon.com/performance/index.htm?prodId=214071&a=1", "2026-12-20"));
    }

    @AfterEach
    void close() {
        kopis.close();
    }

    @Test
    void readsListDetailAndPlace() {
        KopisClient.Page page = client.page(FROM, TO, LocalDate.of(2026, 12, 1), 1);
        assertThat(page.last()).isTrue();
        assertThat(page.shows()).hasSize(1);
        KopisShow listed = page.shows().get(0);
        assertThat(listed.id()).isEqualTo("PF305189");
        assertThat(listed.from()).isEqualTo("2027-01-15");
        assertThat(listed.cast()).isNull();
        assertThat(kopis.asked()).containsExactly("/pblprfr afterdate=20261201 cpage=1 eddate=20270201 rows=100 shcate=CCCD stdate=20270102");

        KopisShow detail = client.detail("PF305189");
        assertThat(detail.cast()).as("빈칸만 든 칸은 모르는 값이다").isNull();
        assertThat(detail.guide()).isEqualTo("금요일(18:00), 토요일(17:00)");
        assertThat(detail.venueId()).isEqualTo("FC001");
        assertThat(detail.company()).isEqualTo("주최 회사");
        assertThat(detail.sellers()).containsExactly(new KopisShow.Seller("멜론티켓", "http://ticket.melon.com/performance/index.htm?prodId=214071&a=1"));
        assertThat(client.place("FC001")).isEqualTo(new KopisShow.Place("서울특별시 구로구 경인로 430 (고척동)", 37.498, 126.867));
    }

    @Test
    void neverKeepsPosterAddresses() {
        assertThat(client.detail("PF305189").toString()).doesNotContain("pfmPoster").doesNotContain("pfmIntroImage");
    }

    @Test
    void fullPagesMeanThereIsMore() {
        for (int i = 0; i < 100; i++) kopis.show(new FakeKopis.Show("PF9%05d".formatted(i), "공연 " + i, "2027-01-20", "2027-01-20", "FC001", null, null, null, null, null, "2026-12-01"));
        assertThat(client.page(FROM, TO, null, 1).last()).isFalse();
        KopisClient.Page second = client.page(FROM, TO, null, 2);
        assertThat(second.last()).isTrue();
        assertThat(second.shows()).hasSize(1);
    }

    @Test
    void brokenRowsAreDroppedButStillCountAsAFullPage() {
        String bad = "<db><mt20id>PF1</mt20id><prfnm>날짜가 이상한 공연</prfnm><prfpdfrom>미정</prfpdfrom><prfpdto>2027.01.16</prfpdto></db>";
        kopis.trouble(path -> Answer.body("<dbs>" + bad.repeat(100) + "</dbs>"));
        KopisClient.Page page = client.page(FROM, TO, null, 1);
        assertThat(page.shows()).isEmpty();
        assertThat(page.last()).isFalse();
    }

    @Test
    void venueOutsideKoreaHasNoPosition() {
        kopis.venue("FC002", "좌표가 이상한 곳", "서울특별시", "서울특별시 어딘가", "126.9", "37.5");
        assertThat(client.place("FC002")).isEqualTo(new KopisShow.Place("서울특별시 어딘가", null, null));
    }

    @Test
    void noDataIsAnEmptyListNotAnError() {
        kopis.trouble(path -> Answer.error("04"));
        assertThat(client.page(FROM, TO, null, 1).shows()).isEmpty();
        assertThatThrownBy(() -> client.detail("PF000000")).isInstanceOf(KopisException.class).hasMessageContaining("찾지 못했습니다");
    }

    @ParameterizedTest
    @CsvSource({"01,true", "02,true", "03,false", "05,false", "99,false"})
    void errorNumbersInsideA200AreErrors(String code, boolean fatal) {
        kopis.trouble(path -> Answer.error(code));
        KopisException error = catchThrowableOfType(() -> client.page(FROM, TO, null, 1), KopisException.class);
        assertThat(error.fatal()).isEqualTo(fatal);
        assertThat(error.getMessage()).contains(code);
    }

    @Test
    void wrongKeyIsReportedWithoutTheKey() {
        KopisException error = catchThrowableOfType(() -> new KopisClient("wrong-key", kopis.url(), Duration.ofSeconds(5)).detail("PF305189"), KopisException.class);
        assertThat(error.fatal()).isTrue();
        assertThat(error.getMessage()).isEqualTo("KOPIS 오류 02: 등록되지 않은 열쇠입니다");
    }

    @Test
    void failuresNeverCarryTheKeyOrTheAddress() {
        List<Answer> answers = List.of(Answer.status(403), Answer.status(500), Answer.body("<html>점검 중"), Answer.body("{\"json\":true}"), Answer.body("<response><msg>x</msg></response>"),
                Answer.body("<!DOCTYPE dbs [<!ENTITY x SYSTEM \"file:///etc/passwd\">]><dbs><db><mt20id>&x;</mt20id></db></dbs>"), new Answer(200, "<dbs/>", 1500));
        KopisClient quick = new KopisClient(FakeKopis.KEY, kopis.url(), Duration.ofMillis(700));
        for (Answer answer : answers) {
            kopis.trouble(path -> answer);
            check(catchThrowableOfType(() -> quick.detail("PF305189"), KopisException.class));
        }
        kopis.close();
        check(catchThrowableOfType(() -> quick.detail("PF305189"), KopisException.class));
        assertThat(new KopisClient("", kopis.url(), Duration.ofSeconds(1)).ready()).isFalse();
        check(catchThrowableOfType(() -> new KopisClient("", kopis.url(), Duration.ofSeconds(1)).detail("PF305189"), KopisException.class));
    }

    private static void check(KopisException error) {
        assertThat(error).isNotNull();
        StringWriter trace = new StringWriter();
        error.printStackTrace(new PrintWriter(trace));
        assertThat(error.getCause()).isNull();
        assertThat(trace.toString()).doesNotContain("test+key").doesNotContain("test%2Bkey").doesNotContain("service=").doesNotContain("127.0.0.1");
    }

    @Test
    void refusesStrangeIds() {
        assertThatThrownBy(() -> client.detail("../prfplc/FC001")).isInstanceOf(KopisException.class);
        assertThat(kopis.asked()).isEmpty();
    }
}
