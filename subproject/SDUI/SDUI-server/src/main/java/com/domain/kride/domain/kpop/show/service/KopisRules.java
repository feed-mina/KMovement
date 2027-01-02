package com.domain.kride.domain.kpop.show.service;

import com.domain.kride.domain.kpop.show.dto.KopisShow;
import com.domain.kride.domain.kpop.show.dto.ShowForm;

import java.net.URI;
import java.text.Normalizer;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * KOPIS 가 준 글자를 우리 공연 칸으로 읽는 규칙. 화면도 저장도 모르는 순수한 함수만 둔다.
 * 읽지 못한 값은 지어내지 않고 null 로 두며, 사람이 봐야 할 것은 notes 에 적는다.
 */
public final class KopisRules {

    /** KOPIS 공연 페이지(사람이 보는 화면). 뒤에 공연 번호를 붙인다. */
    public static final String PAGE = "https://www.kopis.or.kr/por/db/pblprfr/pblprfrView.do?menuId=MNU_00020&mt20Id=";
    /** 한 공연에 둘 수 있는 가장 많은 회차. */
    public static final int MAX_ROUNDS = 60;

    private static final String DAYS = "월화수목금토일";
    private static final Pattern SESSION = Pattern.compile("(?:([월화수목금토일])요일(?:\\s*~\\s*([월화수목금토일])요일)?|(HOL|공휴일))\\s*\\(([^)]*)\\)");
    private static final Pattern CLOCK = Pattern.compile("([01]?\\d|2[0-3]):([0-5]\\d)");
    private static final Pattern WON = Pattern.compile("(\\d[\\d,]*)\\s*원");
    private static final Pattern AGE = Pattern.compile("(\\d{1,2})\\s*세");
    private static final Pattern HANGUL = Pattern.compile("[가-힣]");

    private KopisRules() {
    }

    // ── 회차 ────────────────────────────────────────────────

    /** KOPIS 의 요일별 시간을 날짜마다 펼친 것과, 사람이 봐야 할 말. */
    public record Rounds(List<ShowForm.Round> rounds, List<String> notes) {
    }

    /**
     * "금요일(18:00), 토요일 ~ 일요일(17:00)" 을 기간의 날짜마다 한 회씩 펼친다.
     * 기간의 첫날과 마지막 날은 공연이 있는 날이므로, 그 요일의 시간이 없으면 시간만 비워 둔다.
     * 회차가 MAX_ROUNDS 를 넘으면 오늘부터의 회차만 앞에서부터 적는다.
     */
    public static Rounds rounds(String from, String to, String guide, LocalDate today) {
        LocalDate first = LocalDate.parse(from), last = LocalDate.parse(to);
        List<String> notes = new ArrayList<>();
        Map<DayOfWeek, List<String>> week = new EnumMap<>(DayOfWeek.class);
        boolean holiday = false;
        Matcher found = SESSION.matcher(guide == null ? "" : guide);
        while (found.find()) {
            List<String> times = new ArrayList<>();
            Matcher clock = CLOCK.matcher(found.group(4));
            while (clock.find()) times.add("%02d:%s".formatted(Integer.parseInt(clock.group(1)), clock.group(2)));
            if (found.group(3) != null) {
                holiday = true;
                continue;
            }
            int start = DAYS.indexOf(found.group(1)), end = found.group(2) == null ? start : DAYS.indexOf(found.group(2));
            for (int day = start; ; day = (day + 1) % 7) {
                week.computeIfAbsent(DayOfWeek.of(day + 1), key -> new ArrayList<>()).addAll(times);
                if (day == end) break;
            }
        }
        long length = last.toEpochDay() - first.toEpochDay() + 1;
        List<ShowForm.Round> rounds = new ArrayList<>();
        boolean edgeUnknown = false;
        for (LocalDate date = first; !date.isAfter(last); date = date.plusDays(1)) {
            List<String> times = week.get(date.getDayOfWeek());
            boolean edge = date.equals(first) || date.equals(last);
            if (times == null || times.isEmpty()) {
                // 시간표가 아예 없는 짧은 공연은 날마다 한 회로 본다. 긴 공연은 첫날과 마지막 날만 적는다.
                if (!edge && !(week.isEmpty() && length <= 7)) continue;
                rounds.add(new ShowForm.Round(null, date.toString(), null));
                edgeUnknown |= !week.isEmpty();
            } else {
                for (String time : times.stream().distinct().sorted().toList()) rounds.add(new ShowForm.Round(null, date.toString(), time));
            }
        }
        if (week.isEmpty()) notes.add("KOPIS에 시작 시간이 없어요.");
        if (edgeUnknown) notes.add("첫날이나 마지막 날의 요일이 시간표에 없어서 시간을 비워 뒀어요: " + guide);
        if (holiday) notes.add("공휴일 시간이 따로 적혀 있어요. 직접 확인해 주세요: " + guide);
        if (week.isEmpty() && length > 7) notes.add("기간이 길고 시간표가 없어 첫날과 마지막 날만 적었어요.");
        if (rounds.size() <= MAX_ROUNDS) return new Rounds(rounds, notes);
        notes.add("회차가 너무 많아 오늘부터 " + MAX_ROUNDS + "회만 적었어요.");
        return new Rounds(rounds.stream().filter(round -> round.date().compareTo(today.toString()) >= 0).limit(MAX_ROUNDS).toList(), notes);
    }

    // ── 가격, 나이 ──────────────────────────────────────────

    public record Price(Integer min, Integer max) {
    }

    /** "VIP석 220,000원, 일반석 165,000원" → 165000, 220000. "전석무료" → 0, 0. 모르면 null. */
    public static Price price(String text) {
        Integer min = null, max = null;
        Matcher found = WON.matcher(text == null ? "" : text);
        while (found.find()) {
            String digits = found.group(1).replace(",", "");
            if (digits.length() > 8) continue;
            int won = Integer.parseInt(digits);
            min = min == null ? won : Math.min(min, won);
            max = max == null ? won : Math.max(max, won);
        }
        if (min == null && text != null && text.contains("무료")) return new Price(0, 0);
        return new Price(min, max);
    }

    /** 견주기 위한 나이 숫자. "만 7세 이상" 과 "7세 이상(2020년생까지)" 는 둘 다 7, "전체 관람가" 는 0. 모르면 null. */
    public static Integer age(String text) {
        if (text == null) return null;
        Matcher found = AGE.matcher(text);
        if (found.find()) return Integer.valueOf(found.group(1));
        return text.replace(" ", "").startsWith("전체관람") ? 0 : null;
    }

    public static boolean sameAge(String a, String b) {
        Integer x = age(a), y = age(b);
        return x != null && y != null ? x.equals(y) : plain(a).equals(plain(b));
    }

    // ── 예매처 ──────────────────────────────────────────────

    private record Shop(String name, Pattern names, List<String> hosts) {
    }

    private static final List<Shop> SHOPS = List.of(
            new Shop("NOL 티켓", Pattern.compile("놀유니버스|놀\\s*티켓|nol|인터파크|interpark", Pattern.CASE_INSENSITIVE), List.of("yanolja.com", "nol.com", "interpark.com")),
            new Shop("YES24 티켓", Pattern.compile("예스\\s*24|예스이십사|yes24", Pattern.CASE_INSENSITIVE), List.of("yes24.com")),
            new Shop("멜론티켓", Pattern.compile("멜론|melon", Pattern.CASE_INSENSITIVE), List.of("melon.com")),
            new Shop("티켓링크", Pattern.compile("티켓링크|ticketlink", Pattern.CASE_INSENSITIVE), List.of("ticketlink.co.kr")),
            new Shop("29CM", Pattern.compile("29\\s*cm", Pattern.CASE_INSENSITIVE), List.of("29cm.co.kr")));

    private static String host(String url) {
        try {
            String host = url == null ? null : URI.create(url.trim()).getHost();
            return host == null ? "" : host.toLowerCase(Locale.ROOT);
        } catch (IllegalArgumentException e) {
            return "";
        }
    }

    private static boolean under(String host, String domain) {
        return host.equals(domain) || host.endsWith("." + domain);
    }

    /** 예매처 이름을 화면에서 쓰는 이름으로 맞추고, 아는 예매처의 http 주소는 https 로 바꾼다. 다른 http 주소는 버린다. */
    public static List<KopisShow.Seller> sellers(List<KopisShow.Seller> received) {
        Map<String, KopisShow.Seller> out = new LinkedHashMap<>();
        for (KopisShow.Seller seller : received == null ? List.<KopisShow.Seller>of() : received) {
            String host = host(seller.url()), name = seller.name() == null ? "" : seller.name().trim();
            Shop shop = SHOPS.stream().filter(item -> item.hosts.stream().anyMatch(domain -> under(host, domain))).findFirst()
                    .or(() -> SHOPS.stream().filter(item -> item.names.matcher(name).find()).findFirst()).orElse(null);
            String url = host.isEmpty() ? null : seller.url().trim();
            if (url != null && shop != null && shop.hosts.stream().anyMatch(domain -> under(host, domain))) url = url.replaceFirst("(?i)^http://", "https://");
            if (url != null && !url.regionMatches(true, 0, "https://", 0, 8)) url = null;
            String label = shop != null ? shop.name : name.isEmpty() ? host : name;
            if (!label.isEmpty()) out.merge(label, new KopisShow.Seller(label, url), (a, b) -> a.url() != null ? a : b);
        }
        return List.copyOf(out.values());
    }

    // ── 지역, 공연장 ────────────────────────────────────────

    private static final Map<String, String> REGIONS = new LinkedHashMap<>();

    static {
        for (String name : List.of("서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주")) REGIONS.put(name, name);
        REGIONS.putAll(Map.of("충청북", "충북", "충청남", "충남", "전라북", "전북", "전라남", "전남", "경상북", "경북", "경상남", "경남"));
    }

    /** "서울특별시" → "서울". 공연 목록이 쓰는 짧은 이름이다. 모르면 null. */
    public static String region(String area, String address) {
        for (String text : new String[]{area, address}) {
            if (text == null) continue;
            for (var entry : REGIONS.entrySet()) if (text.trim().startsWith(entry.getKey())) return entry.getValue();
        }
        return null;
    }

    public static boolean isRegion(String region) {
        return REGIONS.containsValue(region);
    }

    /** 우리가 이름을 정해 둔 공연장. 화면의 위치 자료(venues.ts)와 같은 곳이다. */
    private record KnownVenue(Pattern pattern, String name) {
    }

    private static final List<KnownVenue> VENUES = List.of(
            new KnownVenue(Pattern.compile("KSPO|체조경기장", Pattern.CASE_INSENSITIVE), "KSPO DOME"),
            new KnownVenue(Pattern.compile("올림픽홀"), "올림픽공원 올림픽홀"),
            new KnownVenue(Pattern.compile("티켓링크 라이브 아레나|핸드볼경기장"), "티켓링크 라이브 아레나"),
            new KnownVenue(Pattern.compile("YES24\\s*LIVE\\s*HALL|예스24\\s*라이브홀", Pattern.CASE_INSENSITIVE), "YES24 LIVE HALL"),
            new KnownVenue(Pattern.compile("고척"), "고척스카이돔"),
            new KnownVenue(Pattern.compile("무신사\\s*개러지|MUSINSA", Pattern.CASE_INSENSITIVE), "무신사 개러지"),
            new KnownVenue(Pattern.compile("화정체육관"), "고려대학교 화정체육관"),
            new KnownVenue(Pattern.compile("연세대학교.*대강당"), "연세대학교 대강당"),
            new KnownVenue(Pattern.compile("인스파이어|INSPIRE|네이버\\s*아레나|NAVER\\s*ARENA", Pattern.CASE_INSENSITIVE), "인스파이어 아레나 (새 이름 NAVER ARENA)"));
    private static final Pattern BEXCO = Pattern.compile("벡스코|BEXCO", Pattern.CASE_INSENSITIVE), KINTEX = Pattern.compile("킨텍스|KINTEX", Pattern.CASE_INSENSITIVE);

    /** "고척스카이돔 (고척스카이돔)" 처럼 같은 말이 겹치면 한 번만 적는다. 아는 공연장은 우리 이름으로 적는다. */
    public static String venue(String received) {
        if (received == null) return null;
        for (KnownVenue known : VENUES) if (known.pattern.matcher(received).find()) return known.name;
        Matcher hall = Pattern.compile("^(.+?)\\s*\\(([^()]*)\\)$").matcher(received.trim());
        if (hall.matches() && plain(hall.group(1)).contains(plain(hall.group(2)))) return hall.group(1);
        return received.trim();
    }

    private static String venueKey(String venue) {
        for (KnownVenue known : VENUES) if (known.pattern.matcher(venue).find()) return known.name;
        // 전시장은 같은 건물이라도 관이 다르면 다른 곳이다.
        for (Pattern center : List.of(BEXCO, KINTEX)) {
            if (!center.matcher(venue).find()) continue;
            Matcher number = Pattern.compile("제\\s*(\\d)").matcher(venue);
            return center.pattern() + (venue.contains("오디토리움") ? "오디토리움" : number.find() ? number.group(1) : "");
        }
        return null;
    }

    public static boolean sameVenue(String a, String b) {
        if (a == null || b == null) return a == null && b == null;
        String x = venueKey(a), y = venueKey(b);
        if (x != null || y != null) return x != null && x.equals(y);
        String p = plain(a), q = plain(b);
        return p.contains(q) || q.contains(p);
    }

    // ── 제목 ────────────────────────────────────────────────

    /** KOPIS 가 남기는 어색한 빈칸을 없앤다: "[서울 (앵콜) ]" → "[서울 (앵콜)]". */
    public static String title(String received) {
        return received.replaceAll("\\s+", " ").replaceAll("\\s+([)\\]])", "$1").replaceAll("([(\\[])\\s+", "$1").trim();
    }

    private static final Map<String, String> CITY = Map.ofEntries(Map.entry("서울", "Seoul"), Map.entry("부산", "Busan"), Map.entry("대구", "Daegu"),
            Map.entry("인천", "Incheon"), Map.entry("광주", "Gwangju"), Map.entry("대전", "Daejeon"), Map.entry("울산", "Ulsan"), Map.entry("세종", "Sejong"),
            Map.entry("고양", "Goyang"), Map.entry("일산", "Ilsan"), Map.entry("수원", "Suwon"), Map.entry("성남", "Seongnam"), Map.entry("창원", "Changwon"),
            Map.entry("전주", "Jeonju"), Map.entry("청주", "Cheongju"), Map.entry("천안", "Cheonan"), Map.entry("춘천", "Chuncheon"), Map.entry("강릉", "Gangneung"), Map.entry("제주", "Jeju"));

    /** 도시와 앵콜만 한글인 제목을 영어로. 다른 한글이 남으면 영어 이름을 모르는 것이라 null. */
    public static String titleEn(String title) {
        String text = title.replaceAll("\\(?앵콜\\)?", " ENCORE ");
        for (var city : CITY.entrySet()) text = text.replaceAll("[\\[(]?\\s*" + city.getKey() + "\\s*(ENCORE)?\\s*[\\])]?\\s*$", " in " + city.getValue() + " $1");
        text = text.replaceAll("\\[\\s*", "[").replaceAll("\\s*]", "]").replaceAll("\\s+", " ").trim();
        return HANGUL.matcher(text).find() ? null : text;
    }

    /** 팬콘서트, 팬미팅, 페스티벌, 콘서트 가운데 하나. */
    public static String kind(String title) {
        String text = title.toLowerCase(Locale.ROOT);
        if (Pattern.compile("팬\\s*-?\\s*콘|fan[\\s-]*con").matcher(text).find()) return "팬콘서트";
        if (Pattern.compile("팬\\s*미팅|fan[\\s-]*meeting|b-?day|birthday|생일").matcher(text).find()) return "팬미팅";
        if (Pattern.compile("페스티벌|festival|페스타|festa").matcher(text).find()) return "페스티벌";
        return "콘서트";
    }

    // ── 공개할 값으로 바꾸기 ────────────────────────────────

    /** KOPIS 값으로 채운 공개할 값과, 사람이 봐야 할 말. */
    public record Proposal(ShowForm form, List<String> sellerNames, List<String> notes) {
    }

    /** 해외 예매 주소와 예매 열리는 때는 KOPIS 에 없어서 비워 둔다. 무대 이름은 별명표에서 온다. */
    public static Proposal proposal(KopisShow show, Long artistId, String actKo, String actEn, String actNote, LocalDate today) {
        Rounds rounds = rounds(show.from(), show.to(), show.guide(), today);
        Price price = price(show.priceText());
        List<KopisShow.Seller> sellers = sellers(show.sellers());
        KopisShow.Seller seller = sellers.stream().filter(item -> item.url() != null).findFirst().orElse(sellers.isEmpty() ? null : sellers.get(0));
        String title = title(show.title());
        List<String> notes = new ArrayList<>(rounds.notes());
        if (price.min() == null && show.priceText() != null) notes.add("가격 글을 숫자로 읽지 못했어요: " + show.priceText());
        ShowForm form = new ShowForm(artistId, cut(title, 180), cut(titleEn(title), 180), kind(title), actKo, actEn, actNote,
                region(show.area(), show.address()), cut(venue(show.venue()), 200), cut(show.address(), 300),
                show.lat(), show.lng(),
                price.min(), price.max(), show.priceText(), cut(show.age(), 100),
                seller == null ? null : cut(seller.name(), 100), seller == null ? null : seller.url(), null, List.of(),
                "PUBLIC", PAGE + show.id(), today.toString(), rounds.rounds());
        return new Proposal(form, sellers.stream().map(KopisShow.Seller::name).toList(), notes);
    }

    private static String cut(String text, int max) {
        return text == null || text.length() <= max ? text : text.substring(0, max);
    }

    /** 견주기 위해 빈칸과 기호를 뺀 글. */
    static String plain(String text) {
        return Normalizer.normalize(text == null ? "" : text, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT).replaceAll("[^0-9a-z가-힣]", "");
    }
}
