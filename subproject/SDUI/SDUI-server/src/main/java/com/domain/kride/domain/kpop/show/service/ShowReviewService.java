package com.domain.kride.domain.kpop.show.service;

import com.domain.kride.domain.kpop.service.FanEventFeedService;
import com.domain.kride.domain.kpop.show.dto.ShowForm;
import com.domain.kride.domain.kpop.show.repository.ShowIntakeRepository;
import com.domain.kride.domain.kpop.show.repository.ShowIntakeRepository.AliasRow;
import com.domain.kride.domain.kpop.show.repository.ShowIntakeRepository.Artist;
import com.domain.kride.domain.kpop.show.repository.ShowIntakeRepository.EventRow;
import com.domain.kride.domain.kpop.show.repository.ShowIntakeRepository.Intake;
import com.domain.kride.domain.kpop.show.repository.ShowIntakeRepository.Run;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * 관리자 화면 "공연 확인" 의 보기와 결정. 공개 표(event)를 바꾸는 것은 여기뿐이고, 모두 관리자가 누른 때만 바뀐다.
 * 이미 있는 줄은 지우지 않는다. 회차를 빼거나 공연을 숨기면 approved_yn 만 바꾼다.
 */
@Service
public class ShowReviewService {

    /** 보고 있는 사이에 값이 바뀌었거나 할 수 없는 상태일 때. */
    public static class ShowConflictException extends RuntimeException {
        public ShowConflictException(String message) {
            super(message);
        }
    }

    /** 화면의 카드 하나. now 는 지금 공개된 값(없으면 null), kopis 는 KOPIS 값으로 채운 것. */
    public record Item(long id, String kopisId, String tab, String status, String match, String reason, String version,
                       String title, String cast, String startsOn, String endsOn, String venue, String artistName, String kopisUrl,
                       boolean linked, ShowForm now, ShowForm kopis, List<ShowFormRules.Diff> diffs, List<String> notes, List<Twin> twins) {
    }

    /** 같은 공연이 KOPIS 에 두 번 올라온 것 같을 때. */
    public record Twin(long id, String title, String startsOn, String endsOn, String status) {
    }

    public record Overview(boolean keyReady, Run running, Run lastRun, int waitingDetails, List<Item> items, List<Artist> artists) {
    }

    /** 이미 시작한 공연의 지난 회차도 함께 잇기 위해 돌아보는 날 수. */
    private static final int DAYS_BACK = 45;

    private final ShowIntakeRepository repository;
    private final ShowIntakeService intake;

    public ShowReviewService(ShowIntakeRepository repository, ShowIntakeService intake) {
        this.repository = repository;
        this.intake = intake;
    }

    // ── 보기 ────────────────────────────────────────────────

    /** 확인을 기다리는 공연 전부(새 공연, 바뀐 공연, 애매해요)와 받은 기록. */
    @Transactional(readOnly = true)
    public Overview overview() {
        List<Intake> rows = repository.byStatus(List.of("NEW", "CHANGED"), intake.today());
        List<Intake> ready = rows.stream().filter(row -> !(row.status().equals("NEW") && row.detailState().equals("WAITING"))).toList();
        List<Run> runs = repository.recentRuns(5);
        Run running = runs.stream().filter(run -> run.status().equals("RUNNING")).findFirst().orElse(null);
        Run last = runs.stream().filter(run -> !run.status().equals("RUNNING")).findFirst().orElse(null);
        return new Overview(intake.ready(), running, last, rows.size() - ready.size(), view(ready), repository.artists());
    }

    /** 받는 중인지만 가볍게 묻는다. */
    public Run latestRun() {
        return repository.recentRuns(1).stream().findFirst().orElse(null);
    }

    /** 이름으로 찾기. 찾는 말이 없으면 최근에 정한 공연을 보여 준다(되돌릴 수 있게). */
    @Transactional(readOnly = true)
    public List<Item> find(String words) {
        String clean = words == null ? "" : words.trim();
        if (clean.length() > 100) throw new IllegalArgumentException("찾는 말은 100자까지 적을 수 있어요.");
        return view(clean.isEmpty() ? repository.recentlyDecided(30) : repository.search(clean, 50));
    }

    private List<Item> view(List<Intake> rows) {
        LocalDate today = intake.today();
        Map<String, List<EventRow>> events = repository.eventsOf(rows.stream().map(Intake::kopisId).toList()).stream().collect(Collectors.groupingBy(EventRow::kopisId));
        List<List<EventRow>> unlinked = unlinkedShows(rows.stream().filter(row -> row.status().equals("NEW") || row.status().equals("UNMATCHED")).map(Intake::artistId).filter(Objects::nonNull).collect(Collectors.toSet()), today);
        List<Intake> siblings = repository.byStatus(List.of("NEW", "APPROVED", "CHANGED", "HIDDEN"), today);
        return rows.stream().map(row -> item(row, events.getOrDefault(row.kopisId(), List.of()), unlinked, siblings, today)).toList();
    }

    /** 아직 KOPIS 와 잇지 않은 한국 공개 공연을 공연마다 묶는다. */
    private List<List<EventRow>> unlinkedShows(Collection<Long> artistIds, LocalDate today) {
        return List.copyOf(repository.unlinked(artistIds, today.minusDays(DAYS_BACK)).stream()
                .filter(row -> "domestic".equals(FanEventFeedService.location(row.region()).get("geography")))
                .collect(Collectors.groupingBy(row -> row.artistId() + "|" + ShowFormRules.baseTitle(row.titleKo()) + "|" + row.venue(), LinkedHashMap::new, Collectors.toList())).values());
    }

    private Item item(Intake row, List<EventRow> mine, List<List<EventRow>> unlinked, List<Intake> siblings, LocalDate today) {
        boolean hidden = row.status().equals("HIDDEN");
        List<EventRow> open = mine.stream().filter(event -> hidden ? event.roundNo() != null : event.open()).toList();
        boolean waiting = row.status().equals("NEW") || row.status().equals("UNMATCHED");
        List<EventRow> same = open.isEmpty() && waiting ? sameShow(row, unlinked) : List.of();
        ShowForm now = !open.isEmpty() ? ShowFormRules.published(open) : !same.isEmpty() ? ShowFormRules.published(same) : null;
        KopisRules.Proposal proposal = ShowIntakeService.proposal(row, row.received(), today);
        List<String> changes = row.changes() == null ? List.of() : row.changes();
        List<ShowFormRules.Diff> diffs = now == null || !(waiting || row.status().equals("CHANGED")) ? List.of()
                : ShowFormRules.diffs(now, proposal.form(), proposal.sellerNames(), !waiting).stream().filter(diff -> waiting || diff.blank() || changes.contains(diff.key())).toList();
        List<String> notes = new ArrayList<>(proposal.notes());
        if (row.missingAt() != null) notes.add(0, "KOPIS 목록에서 사라졌어요. 취소됐을 수 있으니 예매처를 확인해 주세요.");
        if (row.detailState().equals("FAILED")) notes.add("자세한 값을 받지 못했어요. 다음에 받을 때 다시 물어봐요.");
        String tab = row.status().equals("CHANGED") || (row.status().equals("NEW") && now != null) ? "changed"
                : row.status().equals("NEW") ? (row.matchLevel().equals("SURE") ? "new" : "unsure") : "find";
        return new Item(row.id(), row.kopisId(), tab, row.status(), row.matchLevel(), row.matchReason(), version(row),
                KopisRules.title(row.received().title()), row.received().cast(), row.received().from(), row.received().to(), row.received().venue(), row.artistName(), KopisRules.PAGE + row.kopisId(),
                !open.isEmpty(), now, proposal.form(), diffs, notes, waiting ? twins(row, siblings) : List.of());
    }

    /** 같은 아티스트가 같은 때 한국에서 하는 공개 공연. 날짜가 가장 많이 겹치고 공연장이 같은 것을 고른다. */
    private static List<EventRow> sameShow(Intake row, List<List<EventRow>> shows) {
        if (row.artistId() == null) return List.of();
        String from = row.received().from(), to = row.received().to();
        return shows.stream().filter(show -> {
            EventRow first = show.get(0);
            return first.artistId() == row.artistId() && (first.actKo() == null || row.actKo() == null || first.actKo().equals(row.actKo())) && overlap(show, from, to) > 0;
        }).max(Comparator.comparing((List<EventRow> show) -> KopisRules.sameVenue(show.get(0).venue(), KopisRules.venue(row.received().venue()))).thenComparing(show -> overlap(show, from, to))).orElse(List.of());
    }

    private static long overlap(List<EventRow> show, String from, String to) {
        return show.stream().filter(event -> event.date().compareTo(from) >= 0 && event.date().compareTo(to) <= 0).count();
    }

    private static List<Twin> twins(Intake row, List<Intake> siblings) {
        if (row.artistId() == null) return List.of();
        return siblings.stream().filter(other -> other.id() != row.id() && row.artistId().equals(other.artistId())
                        && other.received().from().compareTo(row.received().to()) <= 0 && other.received().to().compareTo(row.received().from()) >= 0
                        && KopisRules.sameVenue(other.received().venue(), row.received().venue()))
                .map(other -> new Twin(other.id(), KopisRules.title(other.received().title()), other.received().from(), other.received().to(), other.status())).toList();
    }

    private static String version(Intake row) {
        return String.valueOf(row.receivedAt().toEpochMilli());
    }

    // ── 결정 ────────────────────────────────────────────────

    private Intake locked(long id) {
        return repository.lock(id).orElseThrow(() -> new ShowConflictException("공연을 찾을 수 없어요. 화면을 새로 고쳐 주세요."));
    }

    /** 화면에서 본 값과 지금 값이 같은지. 다르면 다시 보고 정하게 한다. */
    private static void seen(Intake row, String version) {
        if (!version(row).equals(version)) throw new ShowConflictException("그 사이에 KOPIS 값이 새로 들어왔어요. 다시 보고 눌러 주세요.");
    }

    private static void only(Intake row, String... statuses) {
        if (!List.of(statuses).contains(row.status())) throw new ShowConflictException("이미 다르게 정해진 공연이에요. 화면을 새로 고쳐 주세요.");
    }

    /**
     * 보낸 값 그대로 공개한다. 새로 승인하기, 이미 공개된 공연과 잇기, 고치기, 회차 더하고 빼기가 모두 이것이다.
     * 회차에 eventId 가 있으면 그 줄을 고치고, 없으면 같은 날의 우리 줄을 다시 쓰거나 새로 만든다.
     */
    @Transactional
    public void publish(long id, String version, ShowForm received, Long actor) {
        Intake row = locked(id);
        seen(row, version);
        if (row.status().equals("MERGED")) throw new ShowConflictException("다른 공연과 묶어 둔 줄이에요. 먼저 되돌려 주세요.");
        ShowForm form = ShowFormRules.clean(received, intake.today());
        if (repository.artists().stream().noneMatch(artist -> artist.id() == form.artistId())) throw new IllegalArgumentException("아티스트를 다시 골라 주세요.");

        List<Long> asked = form.rounds().stream().map(ShowForm.Round::eventId).filter(Objects::nonNull).toList();
        Map<Long, EventRow> chosen = repository.events(asked).stream().collect(Collectors.toMap(EventRow::id, event -> event));
        for (Long eventId : asked) {
            EventRow event = chosen.get(eventId);
            if (event == null || (event.kopisId() != null && !event.kopisId().equals(row.kopisId())) || (event.kopisId() == null && event.artistId() != form.artistId())) {
                throw new ShowConflictException("고른 회차가 그 사이에 바뀌었어요. 화면을 새로 고쳐 주세요.");
            }
        }
        if (new LinkedHashSet<>(asked).size() != asked.size()) throw new IllegalArgumentException("같은 회차가 두 번 들어 있어요.");
        // 전에 숨긴 우리 줄이나 아직 잇지 않은 같은 날 같은 곳의 줄이 있으면 새로 만들지 않고 그 줄을 쓴다.
        List<EventRow> spare = new ArrayList<>(Stream.concat(repository.eventsOf(List.of(row.kopisId())).stream(),
                repository.unlinked(List.of(form.artistId()), LocalDate.parse(form.rounds().get(0).date())).stream().filter(event -> KopisRules.sameVenue(event.venue(), form.venue())))
                .filter(event -> !chosen.containsKey(event.id())).toList());
        Set<Long> kept = new LinkedHashSet<>();
        int number = 0;
        for (ShowForm.Round round : form.rounds()) {
            Long eventId = round.eventId();
            if (eventId == null) {
                EventRow again = spare.stream().filter(event -> event.date().equals(round.date()) && (event.startTime() == null || Objects.equals(event.startTime(), round.time()))).findFirst().orElse(null);
                if (again != null) {
                    spare.remove(again);
                    eventId = again.id();
                }
            }
            String title = ShowFormRules.roundTitle(form.title(), form, round), titleEn = ShowFormRules.roundTitle(Objects.requireNonNullElse(form.titleEn(), form.title()), form, round);
            kept.add(repository.saveEvent(eventId, form, round, ++number, title, titleEn, ShowFormRules.describe(form, round), row.kopisId()));
        }
        repository.dropOtherRounds(row.kopisId(), kept);
        repository.assign(id, form);
        repository.decide(id, "APPROVED", null, actor);
        repository.audit("KOPIS_SHOW", id, row.status(), "APPROVED", actor, row.kopisId() + ", 회차 " + number + "개 공개");
    }

    /** 바뀐 공연을 보고 지금 공개된 값을 그대로 둔다. */
    @Transactional
    public void keep(long id, String version, Long actor) {
        Intake row = locked(id);
        only(row, "CHANGED");
        seen(row, version);
        repository.decide(id, "APPROVED", null, actor);
        repository.audit("KOPIS_SHOW", id, row.status(), "APPROVED", actor, row.kopisId() + ", 그대로 두기: " + String.join(", ", row.changes() == null ? List.of() : row.changes()));
    }

    /** 우리 공연이 아니다. 다시 올라오지 않는다. */
    @Transactional
    public void reject(long id, Long actor) {
        Intake row = locked(id);
        only(row, "NEW", "UNMATCHED");
        repository.decide(id, "REJECTED", null, actor);
        repository.audit("KOPIS_SHOW", id, row.status(), "REJECTED", actor, row.kopisId());
    }

    /** KOPIS 에 두 번 올라온 같은 공연을 하나로 묶는다. 묶인 쪽은 화면에서 사라진다. */
    @Transactional
    public void merge(long id, long into, Long actor) {
        Intake row = locked(id);
        only(row, "NEW", "UNMATCHED");
        Intake target = repository.find(into).orElseThrow(() -> new ShowConflictException("묶을 공연을 찾을 수 없어요."));
        if (id == into) throw new IllegalArgumentException("같은 줄에는 묶을 수 없어요.");
        only(target, "NEW", "UNMATCHED", "APPROVED", "CHANGED", "HIDDEN");
        repository.decide(id, "MERGED", into, actor);
        repository.audit("KOPIS_SHOW", id, row.status(), "MERGED", actor, row.kopisId() + " → " + target.kopisId());
    }

    /** 공개 중인 공연을 목록에서 내린다. 줄은 지우지 않는다. */
    @Transactional
    public void hide(long id, Long actor) {
        Intake row = locked(id);
        only(row, "APPROVED", "CHANGED");
        int count = repository.openEvents(row.kopisId(), false);
        repository.decide(id, "HIDDEN", null, actor);
        repository.audit("KOPIS_SHOW", id, row.status(), "HIDDEN", actor, row.kopisId() + ", 회차 " + count + "개 숨김");
    }

    @Transactional
    public void show(long id, Long actor) {
        Intake row = locked(id);
        only(row, "HIDDEN");
        int count = repository.openEvents(row.kopisId(), true);
        if (count == 0) throw new ShowConflictException("다시 공개할 회차가 없어요. 고치고 승인으로 회차를 적어 주세요.");
        repository.decide(id, "APPROVED", null, actor);
        repository.audit("KOPIS_SHOW", id, row.status(), "APPROVED", actor, row.kopisId() + ", 회차 " + count + "개 다시 공개");
    }

    /** '아님' 이나 '같은 공연' 으로 한 것을 되돌려 다시 찾는다. */
    @Transactional
    public void restore(long id, Long actor) {
        Intake row = locked(id);
        only(row, "REJECTED", "MERGED");
        repository.reopen(id);
        intake.rematchOne(id);
        repository.audit("KOPIS_SHOW", id, row.status(), "UNMATCHED", actor, row.kopisId() + ", 되돌림");
    }

    // ── 별명표 ──────────────────────────────────────────────

    public List<AliasRow> aliases() {
        return repository.aliases();
    }

    /** 이름을 더하고, 이미 받은 공연에서 바로 다시 찾는다. */
    @Transactional
    public void addAlias(long artistId, String kind, String act, String rawName, boolean weak, Long actor) {
        String name = rawName == null ? "" : rawName.replaceAll("\\s+", " ").trim();
        if (name.isEmpty() || name.length() > 120) throw new IllegalArgumentException("이름을 120자 안으로 적어 주세요.");
        if (ShowArtistMatcher.normalize(name).replaceAll("[^0-9a-z가-힣]", "").isEmpty()) throw new IllegalArgumentException("한글이나 영어, 숫자가 있는 이름이어야 해요.");
        if (kind == null || !List.of("TEAM", "UNIT", "MEMBER", "REAL").contains(kind)) throw new IllegalArgumentException("이름의 종류를 골라 주세요.");
        List<AliasRow> rows = repository.aliases().stream().filter(row -> row.artistId() == artistId).toList();
        Artist artist = repository.artists().stream().filter(item -> item.id() == artistId).findFirst().orElseThrow(() -> new IllegalArgumentException("아티스트를 골라 주세요."));
        String actKo = act == null || kind.equals("TEAM") ? "" : act.replaceAll("\\s+", " ").trim();
        if (actKo.length() > 120) throw new IllegalArgumentException("무대 이름을 120자 안으로 적어 주세요.");
        if (actKo.isEmpty() && (kind.equals("UNIT") || kind.equals("MEMBER"))) throw new IllegalArgumentException("멤버나 유닛의 무대 이름을 적어 주세요.");
        // 이미 있는 멤버나 유닛이면 영어 이름과 설명을 그대로 따른다.
        AliasRow known = rows.stream().filter(row -> !actKo.isEmpty() && row.actKo().equals(actKo)).findFirst().orElse(null);
        String note = actKo.isEmpty() ? null : known != null ? known.actNote() : artist.name() + (kind.equals("UNIT") ? " 유닛" : " 멤버");
        Long id = repository.addAlias(artistId, kind, actKo, known == null ? null : known.actEn(), note, name, weak, actor)
                .orElseThrow(() -> new IllegalArgumentException("이미 있는 이름이에요."));
        repository.audit("ARTIST_ALIAS", id, null, "ADDED", actor, artist.name() + ": " + name);
        intake.rematchAll();
    }

    @Transactional
    public void deleteAlias(long aliasId, Long actor) {
        AliasRow row = repository.deleteAlias(aliasId).orElseThrow(() -> new ShowConflictException("이미 지워진 이름이에요."));
        repository.audit("ARTIST_ALIAS", aliasId, "ADDED", "REMOVED", actor, row.artistName() + ": " + row.name());
        intake.rematchAll();
    }
}
