package com.domain.kride.domain.kpop.show.service;

import com.domain.kride.domain.kpop.show.SeedAliases;
import com.domain.kride.domain.kpop.show.client.KopisClient;
import com.domain.kride.domain.kpop.show.client.KopisClient.KopisException;
import com.domain.kride.domain.kpop.show.dto.KopisShow;
import com.domain.kride.domain.kpop.show.dto.ShowForm;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Supplier;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 진짜 KOPIS 를 한 번 불러 안내서와 실제 답이 같은지, 우리 규칙이 실제 글자를 읽는지 본다.
 * KOPIS_SERVICE_KEY 가 있을 때만 돈다(워크플로 "KOPIS 실제 값 견주기").
 * 결과는 build/kopis-live.md 에 적는다. 공개된 공연 정보만 적고 열쇠와 주소는 적지 않는다.
 */
@EnabledIfEnvironmentVariable(named = "KOPIS_SERVICE_KEY", matches = "\\S+")
class KopisLiveTest {

    private static final int DETAILS = 30;
    private final KopisClient kopis = new KopisClient(System.getenv("KOPIS_SERVICE_KEY"),
            Objects.requireNonNullElse(System.getenv("KOPIS_BASE_URL"), "https://www.kopis.or.kr/openApi/restful"), Duration.ofSeconds(20));
    private final List<String> report = new ArrayList<>();

    private <T> T slowly(Supplier<T> question) throws InterruptedException {
        for (int attempt = 0; ; attempt++) {
            Thread.sleep(attempt == 0 ? 700 : 10_000);
            try {
                return question.get();
            } catch (KopisException e) {
                report.add("- 다시 물음: " + e.getMessage());
                if (e.fatal() || attempt == 2) throw e;
            }
        }
    }

    private static String cell(Object value) {
        return value == null ? "(빈칸)" : value.toString().replace("|", "/");
    }

    @Test
    void realAnswersFitOurRules() throws Exception {
        SeedAliases seed = new SeedAliases();
        ShowArtistMatcher matcher = new ShowArtistMatcher(seed.aliases());
        LocalDate today = LocalDate.now(java.time.ZoneId.of("Asia/Seoul"));
        try {
            Map<String, KopisShow> listed = new LinkedHashMap<>();
            for (int window = 0; window < 6; window++) {
                LocalDate from = today.plusDays(31L * window);
                int before = listed.size(), page = 0;
                boolean last = false;
                while (!last && page < 20) {
                    int number = ++page;
                    KopisClient.Page received = slowly(() -> kopis.page(from, from.plusDays(30), null, number));
                    received.shows().forEach(show -> listed.putIfAbsent(show.id(), show));
                    last = received.last();
                }
                report.add("- %s부터 31일: %d쪽, 새로 본 공연 %d건".formatted(from, page, listed.size() - before));
            }
            assertThat(listed).as("앞으로 6개월 대중음악 공연").isNotEmpty();
            int changed = slowly(() -> kopis.page(today, today.plusDays(30), today.minusDays(2), 1)).shows().size();
            report.add("- 앞으로 31일 가운데 사흘 안에 바뀐 공연(한 쪽): %d건".formatted(changed));

            List<KopisShow> ours = listed.values().stream().filter(show -> matcher.match(show.title(), null).level() != ShowArtistMatcher.Level.NONE).toList();
            report.add("- 합계 %d건, 이름으로 보아 우리 아티스트 같은 것 %d건".formatted(listed.size(), ours.size()));
            report.add("");
            report.add("| 번호 | 찾은 결과 | KOPIS 제목 | 기간 | 공연장 | 출연자 | 시간 | 가격 | 나이 | 예매처 | 우리가 읽은 회차 | 우리가 읽은 공연장, 지역, 가격 |");
            report.add("|---|---|---|---|---|---|---|---|---|---|---|---|");
            List<KopisShow> sample = new ArrayList<>(ours.stream().limit(DETAILS).toList());
            listed.values().stream().filter(show -> !ours.contains(show)).limit(5).forEach(sample::add);
            for (KopisShow show : sample) {
                KopisShow detail = slowly(() -> kopis.detail(show.id())).withList(show);
                assertThat(detail.id()).isEqualTo(show.id());
                ShowArtistMatcher.Match match = matcher.match(detail.title(), detail.cast());
                ShowForm form = KopisRules.proposal(detail, 1L, match.actKo(), match.actEn(), match.actNote(), today).form();
                report.add("| " + List.of(show.id(), match.level() + " " + cell(seed.slug(match.artistId())) + " " + cell(match.actKo()) + ": " + match.reason(), cell(detail.title()),
                        detail.from() + "~" + detail.to(), cell(detail.venue()) + " / " + cell(detail.area()), cell(detail.cast()), cell(detail.guide()), cell(detail.priceText()), cell(detail.age()),
                        detail.sellers().stream().map(seller -> cell(seller.name()) + " " + cell(seller.url())).collect(Collectors.joining(", ")),
                        form.rounds().stream().map(round -> round.date().substring(5) + " " + cell(round.time())).collect(Collectors.joining(", ")),
                        cell(form.venue()) + ", " + cell(form.region()) + ", " + cell(form.priceMin()) + "~" + cell(form.priceMax())).stream().map(KopisLiveTest::cell).collect(Collectors.joining(" | ")) + " |");
            }
            KopisShow placed = sample.isEmpty() ? null : slowly(() -> kopis.detail(sample.get(0).id()));
            if (placed != null && placed.venueId() != null) {
                KopisShow.Place place = slowly(() -> kopis.place(placed.venueId()));
                report.add("");
                report.add("- 공연장 자료: " + cell(placed.venue()) + ", " + cell(place.address()) + ", " + cell(place.lat()) + ", " + cell(place.lng()));
                assertThat(place.address()).isNotNull();
            }
            report.add("");
            report.add("출처: (재)예술경영지원센터 공연예술통합전산망(www.kopis.or.kr)");
        } finally {
            Files.createDirectories(Path.of("build"));
            Files.writeString(Path.of("build/kopis-live.md"), "## KOPIS 실제 값 견주기 (" + today + ")\n\n" + String.join("\n", report) + "\n");
        }
    }
}
