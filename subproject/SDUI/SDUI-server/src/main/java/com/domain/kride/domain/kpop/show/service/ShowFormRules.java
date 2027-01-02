package com.domain.kride.domain.kpop.show.service;

import com.domain.kride.domain.kpop.show.dto.ShowForm;
import com.domain.kride.domain.kpop.show.repository.ShowIntakeRepository.EventRow;

import java.net.URI;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 공개할 값을 검사하고, 설명 글을 쓰고, 두 값을 견주는 규칙. */
public final class ShowFormRules {

    /** 확인한 곳의 종류와 화면에 적는 말. */
    static final Map<String, String> SOURCES = Map.of("OFFICIAL", "공식 공지", "SELLER", "예매처", "PUBLIC", "공공 자료", "REFERENCE", "참고 글");

    private ShowFormRules() {
    }

    // ── 검사 ────────────────────────────────────────────────

    /** 공개할 수 있는 값으로 다듬는다. 안 되면 사람이 읽을 까닭을 담아 IllegalArgumentException. */
    public static ShowForm clean(ShowForm form, LocalDate today) {
        if (form == null) throw bad("보낸 값이 없어요.");
        if (form.artistId() == null) throw bad("아티스트를 골라 주세요.");
        String title = need(text(form.title(), 180, "공연 이름"), "공연 이름을 적어 주세요.");
        String region = need(text(form.region(), 20, "지역"), "지역을 골라 주세요.");
        if (!KopisRules.isRegion(region)) throw bad("지역은 서울, 경기처럼 목록에 있는 이름이어야 해요.");
        String venue = need(text(form.venue(), 200, "공연장"), "공연장을 적어 주세요.");
        Double lat = form.venueLat(), lng = form.venueLng();
        if ((lat == null) != (lng == null)) throw bad("공연장 좌표는 위도와 경도를 모두 적거나 모두 비워 주세요.");
        if (lat != null && !(lat >= 33 && lat <= 39 && lng >= 124 && lng <= 132)) throw bad("공연장 좌표가 한국이 아니에요.");
        Integer min = form.priceMin() == null ? form.priceMax() : form.priceMin(), max = form.priceMax() == null ? min : form.priceMax();
        if (min != null && (min < 0 || max > 10_000_000 || min > max)) throw bad("가격을 다시 확인해 주세요. 낮은 값이 높은 값보다 클 수 없어요.");
        String source = form.sourceKind() == null ? null : form.sourceKind().trim();
        if (source == null || !SOURCES.containsKey(source)) throw bad("확인한 곳의 종류를 골라 주세요.");
        LocalDate checked = date(form.checkedOn(), "확인한 날");
        if (checked.isAfter(today)) throw bad("확인한 날이 오늘보다 뒤예요.");

        List<ShowForm.SaleOpen> sales = new ArrayList<>();
        for (ShowForm.SaleOpen open : form.saleOpens()) {
            String label = need(text(open.label(), 40, "예매 이름"), "예매가 열리는 때에는 선예매, 일반 예매 같은 이름을 적어 주세요.");
            sales.add(new ShowForm.SaleOpen(label, date(open.date(), "예매 열리는 날").toString(), need(time(open.time()), "예매가 열리는 시각을 적어 주세요.")));
        }
        if (sales.size() > 10) throw bad("예매 열리는 때는 10개까지 적을 수 있어요.");
        sales.sort(Comparator.comparing(ShowForm.SaleOpen::date).thenComparing(ShowForm.SaleOpen::time));

        return new ShowForm(form.artistId(), title, text(form.titleEn(), 180, "영어 공연 이름"),
                Objects.requireNonNullElse(text(form.kind(), 20, "구분"), "콘서트"),
                text(form.actKo(), 120, "무대 이름"), text(form.actEn(), 120, "영어 무대 이름"), text(form.actNote(), 200, "무대 설명"),
                region, venue, text(form.venueAddress(), 300, "공연장 주소"), lat, lng, min, max, text(form.priceText(), 1000, "좌석별 가격"),
                text(form.ageLimit(), 100, "나이 제한"), text(form.ticketSeller(), 100, "예매처"), https(form.ticketUrl(), "예매 주소"), https(form.ticketUrlGlobal(), "해외 팬용 예매 주소"),
                List.copyOf(sales), source, need(https(form.officialUrl(), "확인한 곳 주소"), "확인한 곳 주소를 적어 주세요. 출처가 없는 공연은 공개하지 않아요."),
                checked.toString(), rounds(form.rounds()));
    }

    private static List<ShowForm.Round> rounds(List<ShowForm.Round> received) {
        if (received.isEmpty()) throw bad("회차를 하나 이상 적어 주세요.");
        if (received.size() > KopisRules.MAX_ROUNDS) throw bad("회차는 " + KopisRules.MAX_ROUNDS + "개까지 적을 수 있어요.");
        List<ShowForm.Round> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        Map<String, List<String>> byDate = new TreeMap<>();
        for (ShowForm.Round round : received) {
            String date = date(round.date(), "공연 날짜").toString(), time = time(round.time());
            if (!seen.add(date + " " + time)) throw bad(date + " 회차가 두 번 적혀 있어요.");
            byDate.computeIfAbsent(date, key -> new ArrayList<>()).add(time);
            out.add(new ShowForm.Round(round.eventId(), date, time));
        }
        byDate.forEach((date, times) -> {
            if (times.size() > 1 && times.contains(null)) throw bad(date + "에 두 번 하는 공연은 시작 시간을 모두 적어 주세요.");
        });
        out.sort(Comparator.comparing(ShowForm.Round::date).thenComparing(round -> Objects.requireNonNullElse(round.time(), "")));
        return List.copyOf(out);
    }

    private static IllegalArgumentException bad(String message) {
        return new IllegalArgumentException(message);
    }

    private static String need(String value, String message) {
        if (value == null) throw bad(message);
        return value;
    }

    /** 줄바꿈과 겹친 빈칸을 없앤다. 빈 글은 null. 설명 글이 " / " 로 칸을 나누므로 그 글자도 바꾼다. */
    private static String text(String value, int max, String name) {
        if (value == null) return null;
        String clean = value.replaceAll("[\\p{Cntrl}\\s]+", " ").replace(" / ", ", ").trim();
        if (clean.length() > max) throw bad(name + "은(는) " + max + "자까지 적을 수 있어요.");
        return clean.isEmpty() ? null : clean;
    }

    private static LocalDate date(String value, String name) {
        try {
            return LocalDate.parse(Objects.requireNonNullElse(value, "").trim());
        } catch (RuntimeException e) {
            throw bad(name + "은(는) 2027-01-15처럼 적어 주세요.");
        }
    }

    private static String time(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return LocalTime.parse(value.trim()).toString().substring(0, 5);
        } catch (RuntimeException e) {
            throw bad("시각은 19:00처럼 적어 주세요.");
        }
    }

    private static String https(String value, String name) {
        if (value == null || value.isBlank()) return null;
        String clean = value.trim();
        try {
            URI uri = URI.create(clean);
            if (clean.length() <= 500 && "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && uri.getUserInfo() == null) return clean;
        } catch (IllegalArgumentException ignored) {
            // 아래에서 알려 준다.
        }
        throw bad(name + "는 https:// 로 시작하는 주소여야 해요.");
    }

    // ── 설명 글 ─────────────────────────────────────────────

    /**
     * 공개된 앱이 읽는 설명 글. V140 과 같은 "이름 값 / 이름 값" 모양이다.
     * 읽는 쪽: metadata-project/lib/kpop/concerts.ts 의 parseShowFacts.
     */
    public static String describe(ShowForm form, ShowForm.Round round) {
        List<String> parts = new ArrayList<>();
        if (form.actKo() != null) parts.add("무대 " + form.actKo() + (form.actNote() == null ? "" : " (" + form.actNote() + ")"));
        if (round.time() != null) parts.add("시작 " + round.time());
        if (form.priceMin() != null) parts.add("가격 " + won(form.priceMin(), form.priceMax()));
        if (form.ageLimit() != null) parts.add("나이 " + form.ageLimit());
        if (form.ticketSeller() != null || form.ticketUrl() != null) {
            parts.add("예매처 " + String.join(" ", java.util.stream.Stream.of(form.ticketSeller(), form.ticketUrl()).filter(Objects::nonNull).toList()));
        }
        if (form.ticketUrlGlobal() != null) parts.add("해외 예매 " + form.ticketUrlGlobal());
        for (ShowForm.SaleOpen open : form.saleOpens()) parts.add("예매 열림 " + open.label() + " " + open.date() + " " + open.time());
        parts.add("확인처 " + SOURCES.get(form.sourceKind()));
        parts.add("확인한 날 " + form.checkedOn());
        parts.add("구분: " + form.kind());
        return String.join(" / ", parts);
    }

    private static String won(Integer min, Integer max) {
        return max == null || max.equals(min) ? "%,d원".formatted(min) : "%,d~%,d원".formatted(min, max);
    }

    /** 같은 날 두 번 하는 공연은 제목 끝에 시작 시간을 붙여 가른다. 화면은 이 꼬리를 떼고 묶는다. */
    public static String roundTitle(String title, ShowForm form, ShowForm.Round round) {
        boolean twice = form.rounds().stream().filter(item -> item.date().equals(round.date())).count() > 1;
        return twice ? title + " (" + round.time() + ")" : title;
    }

    private static final Pattern TIME_TAIL = Pattern.compile(" \\(\\d{2}:\\d{2}\\)$");

    static String baseTitle(String title) {
        return title == null ? null : TIME_TAIL.matcher(title).replaceFirst("");
    }

    /** 공개 표의 여러 줄(같은 공연의 회차들)을 한 공연의 값으로 모은다. */
    public static ShowForm published(List<EventRow> rows) {
        EventRow first = rows.get(0);
        String title = baseTitle(first.titleKo()), titleEn = baseTitle(first.titleEn());
        Matcher kind = Pattern.compile("(?:^| / )구분: ([^/]+)$").matcher(Objects.requireNonNullElse(first.description(), ""));
        return new ShowForm(first.artistId(), title, title.equals(titleEn) && title.matches(".*[가-힣].*") ? null : titleEn,
                kind.find() ? kind.group(1).trim() : KopisRules.kind(title), first.actKo(), first.actEn(), first.actNote(),
                first.region(), first.venue(), first.venueAddress(), first.venueLat(), first.venueLng(),
                first.priceMin(), first.priceMax(), first.priceText(), first.ageLimit(), first.ticketSeller(), first.ticketUrl(), first.ticketUrlGlobal(),
                first.saleOpens(), first.sourceKind(), first.officialUrl(), first.checkedOn(),
                rows.stream().map(row -> new ShowForm.Round(row.id(), row.date(), row.startTime())).toList());
    }

    // ── 견주기 ──────────────────────────────────────────────

    /**
     * 다른 항목 하나. key 는 화면이 어떤 칸을 바꿀지 알려 준다(회차는 "round:2027-01-14").
     * blank 면 지금 공개된 값이 비어 있어 KOPIS 값으로 채울 수 있고, takeable 이 아니면 보여 주기만 한다.
     */
    public record Diff(String key, String label, String now, String kopis, String note, boolean blank, boolean takeable) {
    }

    /** kopisSellers 는 KOPIS 에 적힌 예매처 전부다. 우리 예매처가 그 가운데 있으면 다르지 않다. */
    public static List<Diff> diffs(ShowForm now, ShowForm kopis, List<String> kopisSellers, boolean withTitle) {
        List<Diff> out = new ArrayList<>();
        if (withTitle && !KopisRules.plain(now.title()).equals(KopisRules.plain(kopis.title()))) {
            out.add(new Diff("title", "공연 이름", now.title(), kopis.title(), null, false, true));
        }
        out.addAll(roundDiffs(now.rounds(), kopis.rounds()));
        if (kopis.venue() != null && !KopisRules.sameVenue(now.venue(), kopis.venue())) {
            out.add(new Diff("venue", "공연장", shown(now.venue()), kopis.venue(), null, now.venue() == null, true));
        }
        if (kopis.venueAddress() != null && !KopisRules.plain(kopis.venueAddress()).equals(KopisRules.plain(now.venueAddress()))) {
            out.add(new Diff("address", "공연장 주소", shown(now.venueAddress()), kopis.venueAddress(), null, now.venueAddress() == null, true));
        }
        boolean samePrice = Objects.equals(now.priceMin(), kopis.priceMin()) && Objects.equals(now.priceMax(), kopis.priceMax());
        if (kopis.priceMin() != null && !samePrice) {
            out.add(new Diff("price", "가격", now.priceMin() == null ? shown(null) : price(now), price(kopis), null, now.priceMin() == null, true));
        } else if (samePrice && kopis.priceText() != null && !KopisRules.plain(kopis.priceText()).equals(KopisRules.plain(now.priceText()))) {
            out.add(new Diff("priceText", "좌석별 가격", shown(now.priceText()), kopis.priceText(), null, now.priceText() == null, true));
        }
        if (kopis.ageLimit() != null && !KopisRules.sameAge(now.ageLimit(), kopis.ageLimit())) {
            out.add(new Diff("age", "나이 제한", shown(now.ageLimit()), kopis.ageLimit(), null, now.ageLimit() == null, true));
        }
        if (kopis.ticketSeller() != null && !kopisSellers.contains(now.ticketSeller())) {
            out.add(new Diff("seller", "예매처", shown(now.ticketSeller()), String.join(", ", kopisSellers), null, now.ticketSeller() == null, true));
        } else if (now.ticketUrl() == null && kopis.ticketUrl() != null && kopis.ticketSeller().equals(now.ticketSeller())) {
            out.add(new Diff("seller", "예매 주소", shown(null), kopis.ticketUrl(), null, true, true));
        }
        return out;
    }

    private static List<Diff> roundDiffs(List<ShowForm.Round> now, List<ShowForm.Round> kopis) {
        Map<String, TreeSet<String>> ours = byDate(now), theirs = byDate(kopis);
        List<Diff> out = new ArrayList<>();
        TreeSet<String> dates = new TreeSet<>(ours.keySet());
        dates.addAll(theirs.keySet());
        for (String date : dates) {
            TreeSet<String> a = ours.get(date), b = theirs.get(date);
            if (Objects.equals(a, b) || (a != null && b != null && b.equals(new TreeSet<>(Set.of(""))))) continue;
            LocalDate day = LocalDate.parse(date);
            String label = day.getMonthValue() + "월 " + day.getDayOfMonth() + "일 회차";
            boolean timeUnknown = a != null && a.equals(new TreeSet<>(Set.of("")));
            // KOPIS 에는 나중에 더해진 회차가 빠지는 때가 있어서, 없다고 지우지 않는다.
            String note = b == null ? "KOPIS에는 없어요. 지우지 않고 그대로 둡니다." : a == null ? "지금 공개된 회차에는 없어요." : null;
            out.add(new Diff("round:" + date, label, times(a), times(b), note, timeUnknown, b != null));
        }
        return out;
    }

    private static Map<String, TreeSet<String>> byDate(List<ShowForm.Round> rounds) {
        Map<String, TreeSet<String>> out = new TreeMap<>();
        for (ShowForm.Round round : rounds) out.computeIfAbsent(round.date(), key -> new TreeSet<>()).add(Objects.requireNonNullElse(round.time(), ""));
        return out;
    }

    private static String times(TreeSet<String> times) {
        return times == null ? "없음" : String.join(", ", times.stream().map(time -> time.isEmpty() ? "확인 중" : time).toList());
    }

    private static String price(ShowForm form) {
        return Integer.valueOf(0).equals(form.priceMax()) ? "무료" : won(form.priceMin(), form.priceMax());
    }

    private static String shown(String value) {
        return value == null ? "확인 중" : value;
    }
}
