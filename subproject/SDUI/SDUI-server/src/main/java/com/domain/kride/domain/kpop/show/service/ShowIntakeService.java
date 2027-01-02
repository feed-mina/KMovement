package com.domain.kride.domain.kpop.show.service;

import com.domain.kride.domain.kpop.service.EventCatalogService;
import com.domain.kride.domain.kpop.show.client.KopisClient;
import com.domain.kride.domain.kpop.show.client.KopisClient.KopisException;
import com.domain.kride.domain.kpop.show.dto.KopisShow;
import com.domain.kride.domain.kpop.show.dto.ShowForm;
import com.domain.kride.domain.kpop.show.repository.ShowIntakeRepository;
import com.domain.kride.domain.kpop.show.repository.ShowIntakeRepository.Intake;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import java.util.function.Supplier;
import java.util.stream.Collectors;

/**
 * KOPIS 에서 앞으로 약 6개월의 대중음악 공연을 받아 확인 대기함에 쌓는다. 공개 표(event)는 여기서 바꾸지 않는다.
 * KOPIS 는 짧은 사이에 여러 번 부르면 막으므로 한 번에 하나씩 천천히 묻고, 못 받은 것은 남겨 두었다가 다음에 이어서 받는다.
 */
@Slf4j
@Service
public class ShowIntakeService {

    static final int DAYS_AHEAD = 184;
    /** 한 번에 받을 자세한 값. 처음 며칠은 이만큼씩 나누어 받고, 그 뒤로는 새로 오른 것만 받는다. */
    static final int DETAILS_PER_RUN = 400;
    private static final int MAX_PAGES = 40;
    private static final int GIVE_UP_AFTER = 5;
    private static final Duration GAP = Duration.ofMillis(700);
    private static final List<Duration> RETRY = List.of(Duration.ofSeconds(10), Duration.ofSeconds(30));
    /** 승인한 뒤 바뀌어도 다시 묻지 않는 항목. 사람이 고를 만한 차이가 아니다. */
    private static final Set<String> QUIET = Set.of("address", "priceText");

    /** 기다리기. 시험에서는 기다리지 않는다. */
    interface Pause {
        void sleep(Duration time) throws InterruptedException;
    }

    private final KopisClient kopis;
    private final ShowIntakeRepository repository;
    private final Clock clock;
    private final Pause pause;
    /** 몇 분씩 걸리는 일이라 예약 작업들이 함께 쓰는 스레드를 막지 않게 따로 둔다. */
    private final ExecutorService worker = Executors.newSingleThreadExecutor(task -> {
        Thread thread = new Thread(task, "kopis-intake");
        thread.setDaemon(true);
        return thread;
    });

    @Autowired
    public ShowIntakeService(KopisClient kopis, ShowIntakeRepository repository) {
        this(kopis, repository, Clock.systemUTC(), time -> Thread.sleep(time.toMillis()));
    }

    ShowIntakeService(KopisClient kopis, ShowIntakeRepository repository, Clock clock, Pause pause) {
        this.kopis = kopis;
        this.repository = repository;
        this.clock = clock;
        this.pause = pause;
    }

    @PreDestroy
    void stop() {
        worker.shutdownNow();
    }

    public boolean ready() {
        return kopis.ready();
    }

    LocalDate today() {
        return LocalDate.now(clock.withZone(EventCatalogService.ZONE));
    }

    /** 뒤에서 받기 시작한다. 이미 받는 중이면 false. */
    public boolean start(String startedBy, Long actor) {
        if (!kopis.ready()) throw new IllegalArgumentException("KOPIS 열쇠가 아직 서버에 없어요. GitHub의 'KOPIS 열쇠 넣기'를 먼저 눌러 주세요.");
        Optional<Long> run = repository.startRun(startedBy, actor);
        run.ifPresent(id -> worker.execute(() -> run(id)));
        return run.isPresent();
    }

    /** 받는 동안 센 것과 못 받은 까닭. */
    private final class Progress {
        final long runId;
        final Set<String> problems = new LinkedHashSet<>();
        int listed, detailed, waiting;

        Progress(long runId) {
            this.runId = runId;
        }

        void beat() {
            repository.beat(runId, listed, detailed, waiting);
        }
    }

    void run(long runId) {
        Progress progress = new Progress(runId);
        try {
            collect(progress);
            String message = "대중음악 공연 %,d건을 확인하고 자세한 값 %,d건을 새로 받았어요.".formatted(progress.listed, progress.detailed)
                    + (progress.waiting > 0 ? " 남은 %,d건은 다음에 이어서 받아요.".formatted(progress.waiting) : "")
                    + (progress.problems.isEmpty() ? "" : " 받지 못한 것이 있어요: " + String.join(", ", progress.problems));
            progress.beat();
            repository.finishRun(runId, progress.problems.isEmpty() ? "DONE" : "PARTIAL", message);
            log.info("[KOPIS] 받기 끝 - run={}, 목록={}, 자세한 값={}, 남은 것={}, 문제={}", runId, progress.listed, progress.detailed, progress.waiting, progress.problems.size());
        } catch (KopisException e) {
            // 이 오류의 글에는 열쇠도 주소도 없다.
            log.warn("[KOPIS] 받기 실패 - run={}, {}", runId, e.getMessage());
            repository.finishRun(runId, "FAILED", e.getMessage() + ". 지금 공개된 공연은 그대로예요.");
        } catch (RuntimeException e) {
            log.error("[KOPIS] 받기 중 서버 오류 - run={}", runId, e);
            repository.finishRun(runId, "FAILED", "서버 오류로 멈췄어요. 지금 공개된 공연은 그대로예요.");
        }
    }

    private void collect(Progress progress) {
        LocalDate today = today(), end = today.plusDays(DAYS_AHEAD);
        LocalDate since = repository.lastListDone().map(at -> at.atZone(EventCatalogService.ZONE).toLocalDate().minusDays(1)).orElse(null);
        Map<String, KopisShow> listed = new LinkedHashMap<>();
        Set<String> touched = new LinkedHashSet<>();
        boolean complete = true;
        for (LocalDate from = today; !from.isAfter(end); from = from.plusDays(KopisClient.MAX_DAYS)) {
            LocalDate last = from.plusDays(KopisClient.MAX_DAYS - 1), to = last.isAfter(end) ? end : last;
            complete &= pages(progress, from, to, null, show -> listed.putIfAbsent(show.id(), show));
            // 가격이나 시간처럼 목록에 없는 값이 바뀐 공연을 찾는다.
            if (since != null) complete &= pages(progress, from, to, since, show -> touched.add(show.id()));
            progress.listed = listed.size();
            progress.beat();
        }
        if (listed.isEmpty()) throw new KopisException(progress.problems.isEmpty() ? "KOPIS 목록이 비어 있어요" : String.join(", ", progress.problems), false);
        saveList(progress, listed, since == null ? null : touched, complete, today);
        if (complete) repository.listDone(progress.runId);
        details(progress, today);
    }

    private boolean pages(Progress progress, LocalDate from, LocalDate to, LocalDate since, Consumer<KopisShow> each) {
        for (int number = 1; number <= MAX_PAGES; number++) {
            int page = number;
            KopisClient.Page received;
            try {
                received = ask(progress, () -> kopis.page(from, to, since, page));
            } catch (KopisException e) {
                if (e.fatal()) throw e;
                progress.problems.add("목록(" + from + "부터): " + e.getMessage());
                return false;
            }
            received.shows().forEach(each);
            if (received.last()) return true;
        }
        progress.problems.add("목록(" + from + "부터)이 너무 길어요");
        return false;
    }

    /** 사이를 띄워 묻고, 막히면 쉬었다가 다시 묻는다. */
    private <T> T ask(Progress progress, Supplier<T> question) {
        for (int attempt = 0; ; attempt++) {
            sleep(GAP);
            try {
                return question.get();
            } catch (KopisException e) {
                if (e.fatal() || attempt >= RETRY.size()) throw e;
                sleep(RETRY.get(attempt));
                progress.beat();
            }
        }
    }

    private void sleep(Duration time) {
        try {
            pause.sleep(time);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new KopisException("서버가 꺼지면서 멈췄어요", true);
        }
    }

    private static boolean closed(Intake row) {
        return row.status().equals("REJECTED") || row.status().equals("MERGED");
    }

    /** touched 는 지난번 뒤로 바뀌었다고 한 공연. null 이면 알 수 없으므로 우리 공연은 모두 다시 묻는다. */
    private void saveList(Progress progress, Map<String, KopisShow> listed, Set<String> touched, boolean complete, LocalDate today) {
        List<Intake> known = repository.known(listed.keySet(), today);
        Map<String, Intake> rows = known.stream().collect(Collectors.toMap(Intake::kopisId, row -> row));
        Set<String> changed = new LinkedHashSet<>();
        for (KopisShow show : listed.values()) {
            Intake row = rows.get(show.id());
            String region = KopisRules.region(show.area(), null);
            if (row == null) {
                repository.insert(show, region);
            } else if (!row.received().sameList(show)) {
                repository.saveReceived(row.id(), row.received().withList(show), region, closed(row) ? row.detailState() : "WAITING");
            } else {
                if (row.missingAt() != null) repository.seenAgain(row.id());
                boolean again = touched == null ? !row.status().equals("UNMATCHED") : touched.contains(show.id());
                if (again && !closed(row)) changed.add(show.id());
            }
        }
        repository.waitForDetail(changed);
        List<Intake> gone = known.stream().filter(row -> !listed.containsKey(row.kopisId()) && row.missingAt() == null).toList();
        // 목록을 끝까지 받았고 수가 갑자기 줄지 않았을 때만 사라졌다고 본다.
        if (complete && gone.size() * 2 <= known.size()) gone.forEach(row -> repository.missing(row.id()));
        else if (!gone.isEmpty() && complete) progress.problems.add("목록이 평소보다 많이 짧아서 사라진 공연은 표시하지 않았어요");
    }

    private void details(Progress progress, LocalDate today) {
        ShowArtistMatcher matcher = matcher();
        List<Intake> rows = repository.upcoming(today);
        // 공개 중인 공연과 이름으로 보아 우리 것 같은 공연부터 받는다.
        Comparator<Intake> order = Comparator.comparingInt((Intake row) -> switch (row.status()) {
            case "APPROVED", "CHANGED", "HIDDEN" -> 0;
            default -> matcher.match(row.received().title(), null).level() == ShowArtistMatcher.Level.NONE ? 2 : 1;
        });
        List<Intake> waiting = rows.stream().filter(row -> !closed(row) && !row.detailState().equals("DONE")).sorted(order).toList();
        Set<Long> settled = waiting.stream().map(Intake::id).collect(Collectors.toSet());
        rows.stream().filter(row -> !closed(row) && !settled.contains(row.id())).forEach(row -> settle(progress, row, matcher, today));
        progress.waiting = waiting.size();
        progress.beat();
        int tried = 0, failedInRow = 0;
        for (Intake row : waiting) {
            if (tried >= DETAILS_PER_RUN || failedInRow >= GIVE_UP_AFTER) break;
            tried++;
            try {
                // 제목과 기간은 목록의 글자를 쓴다. 두 글자가 조금 달라도 날마다 바뀐 것으로 보지 않게 한다.
                KopisShow detail = ask(progress, () -> kopis.detail(row.kopisId())).withList(row.received()).keepPlace(row.received());
                repository.saveReceived(row.id(), detail, KopisRules.region(detail.area(), detail.address()), "DONE");
                progress.detailed++;
                failedInRow = 0;
            } catch (KopisException e) {
                if (e.fatal()) throw e;
                repository.detailFailed(row.id());
                progress.problems.add("자세한 값: " + e.getMessage());
                failedInRow++;
            }
            progress.waiting--;
            repository.find(row.id()).ifPresent(now -> settle(progress, now, matcher, today));
            progress.beat();
        }
    }

    /** 받은 값으로 아티스트를 다시 찾거나, 이미 승인한 공연이면 무엇이 바뀌었는지 적는다. */
    private void settle(Progress progress, Intake row, ShowArtistMatcher matcher, LocalDate today) {
        boolean ours = switch (row.status()) {
            case "UNMATCHED", "NEW" -> rematch(row, matcher);
            case "APPROVED", "CHANGED", "HIDDEN" -> true;
            default -> false;
        };
        Intake latest = ours ? withPlace(progress, row) : row;
        if (row.status().equals("APPROVED") || row.status().equals("CHANGED")) repository.saveChanges(row.id(), changes(latest, today));
    }

    private Intake withPlace(Progress progress, Intake row) {
        KopisShow show = row.received();
        if (show.venueId() == null || show.address() != null) return row;
        KopisShow.Place place = repository.knownPlace(show.venueId()).orElse(null);
        if (place == null) {
            try {
                place = ask(progress, () -> kopis.place(show.venueId()));
            } catch (KopisException e) {
                if (e.fatal()) throw e;
                progress.problems.add("공연장: " + e.getMessage());
                return row;
            }
        }
        if (place.address() == null) return row;
        KopisShow full = show.withPlace(place);
        repository.saveReceived(row.id(), full, KopisRules.region(full.area(), full.address()), row.detailState());
        return repository.find(row.id()).orElse(row);
    }

    // ── 아티스트 찾기 ───────────────────────────────────────

    ShowArtistMatcher matcher() {
        return new ShowArtistMatcher(repository.aliases().stream().map(row -> new ShowArtistMatcher.Alias(row.artistId(), row.artistName(),
                ShowArtistMatcher.Kind.valueOf(row.kind()), row.actKo(), row.actEn(), row.actNote(), row.name(), row.weak())).toList());
    }

    /** 우리 아티스트의 공연 같으면 확인 대기(NEW)로, 아니면 찾기에서만 보이게(UNMATCHED) 둔다. */
    private boolean rematch(Intake row, ShowArtistMatcher matcher) {
        ShowArtistMatcher.Match match = matcher.match(row.received().title(), row.received().cast());
        boolean ours = match.level() == ShowArtistMatcher.Level.SURE || match.level() == ShowArtistMatcher.Level.UNSURE;
        boolean same = row.status().equals(ours ? "NEW" : "UNMATCHED") && row.matchLevel().equals(match.level().name())
                && java.util.Objects.equals(row.artistId(), match.artistId()) && java.util.Objects.equals(row.actKo(), match.actKo())
                && java.util.Objects.equals(row.matchReason(), match.reason());
        if (!same) repository.saveMatch(row.id(), ours ? "NEW" : "UNMATCHED", match);
        return ours;
    }

    /** 별명표가 바뀌었을 때 이미 받은 공연에서 다시 찾는다. KOPIS 는 부르지 않는다. */
    public void rematchAll() {
        ShowArtistMatcher matcher = matcher();
        repository.byStatus(List.of("UNMATCHED", "NEW"), today()).forEach(row -> rematch(row, matcher));
    }

    void rematchOne(long id) {
        ShowArtistMatcher matcher = matcher();
        repository.find(id).ifPresent(row -> rematch(row, matcher));
    }

    // ── 승인한 뒤 바뀐 것 ───────────────────────────────────

    /**
     * 마지막으로 정한 뒤에 KOPIS 에서 바뀌었고, 지금 공개된 값과도 다른 항목.
     * 이미 그대로 두기로 한 차이는 KOPIS 값이 또 바뀌기 전까지 다시 나오지 않는다.
     */
    List<String> changes(Intake row, LocalDate today) {
        List<String> out = new ArrayList<>();
        if (row.missingAt() != null && (row.decidedAt() == null || row.missingAt().isAfter(row.decidedAt()))) out.add("missing");
        List<ShowIntakeRepository.EventRow> rows = repository.eventsOf(List.of(row.kopisId())).stream().filter(ShowIntakeRepository.EventRow::open).toList();
        if (row.approved() == null || rows.isEmpty()) return out;
        KopisRules.Proposal before = proposal(row, row.approved(), today), after = proposal(row, row.received(), today);
        Set<String> moved = ShowFormRules.diffs(before.form(), after.form(), after.sellerNames(), true).stream().map(ShowFormRules.Diff::key).collect(Collectors.toSet());
        ShowForm now = ShowFormRules.published(rows);
        ShowFormRules.diffs(now, after.form(), after.sellerNames(), true).stream().map(ShowFormRules.Diff::key)
                .filter(key -> moved.contains(key) && !QUIET.contains(key)).distinct().forEach(out::add);
        return out;
    }

    static KopisRules.Proposal proposal(Intake row, KopisShow show, LocalDate today) {
        return KopisRules.proposal(show, row.artistId(), row.actKo(), row.actEn(), row.actNote(), today);
    }
}
