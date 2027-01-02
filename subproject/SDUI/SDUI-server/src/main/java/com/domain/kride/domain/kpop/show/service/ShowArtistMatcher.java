package com.domain.kride.domain.kpop.show.service;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * 공연 이름과 출연자로 우리 아티스트를 찾는다. KOPIS 는 출연자를 본명으로 적고 비워 두는 때도 많아서,
 * 이름 하나만 맞으면 확실하다고 하지 않는다. 규칙은 설계 문서의 "어떻게 찾나" 표와 같다.
 */
public final class ShowArtistMatcher {

    public enum Kind { TEAM, UNIT, MEMBER, REAL }

    /** SURE 확실, UNSURE 애매(사람이 고른다), NAME_ONLY 본명만 같음(찾기에서만 보인다). */
    public enum Level { SURE, UNSURE, NAME_ONLY, NONE }

    /** 별명표 한 줄. actKo 는 멤버나 유닛의 무대 이름이고 팀 이름이면 빈 글자. */
    public record Alias(long artistId, String artistName, Kind kind, String actKo, String actEn, String actNote, String name, boolean weak) {
    }

    public record Match(Level level, Long artistId, String actKo, String actEn, String actNote, String reason) {
        static final Match NONE = new Match(Level.NONE, null, null, null, null, null);
    }

    private record Name(Alias alias, String normal, Pattern pattern) {
        boolean in(String title) {
            return pattern != null && pattern.matcher(title).find();
        }
    }

    /** 한 아티스트에서 찾은 것. via 는 무엇으로 찾았는지이고 length 는 맞은 이름의 길이다. */
    private record Found(Level level, long artistId, String label, Alias act, String reason, Kind via, int length) {
    }

    private static final Pattern COMBINING = Pattern.compile("\\p{Mn}+");
    private static final String PARTICLE = "(?:의|와|과|은|는|이|가|을|를|랑|하고)?";

    private final Map<Long, List<Name>> artists = new LinkedHashMap<>();

    public ShowArtistMatcher(Collection<Alias> aliases) {
        for (Alias alias : aliases) {
            String normal = normalize(alias.name());
            artists.computeIfAbsent(alias.artistId(), id -> new ArrayList<>()).add(new Name(alias, normal, pattern(normal)));
        }
    }

    /** 전각·악센트·여러 줄표와 따옴표를 한 가지로 맞추고 소문자로 바꾼다. */
    static String normalize(String text) {
        String value = Normalizer.normalize(text == null ? "" : text, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        value = Normalizer.normalize(COMBINING.matcher(Normalizer.normalize(value, Normalizer.Form.NFD)).replaceAll(""), Normalizer.Form.NFC);
        return value.replace('×', 'x').replaceAll("[‐‑‒–—−]", "-").replaceAll("[‘’`´]", "'").replaceAll("\\s+", " ").trim();
    }

    /** 낱말로 따로 서 있을 때만 맞게 한다. 한글 이름 뒤에는 조사가 붙을 수 있다. 한 글자 이름은 제목에서 찾지 않는다. */
    private static Pattern pattern(String normal) {
        if (normal.replaceAll("[^0-9a-z가-힣]", "").length() < 2) return null;
        // "정한x조슈아" 는 "정한 X 조슈아" 로도 적힌다.
        String spaced = normal.replaceAll("(?<=[가-힣])([x&])(?=[가-힣])", " $1 ");
        String body = Arrays.stream(spaced.split(" ")).map(Pattern::quote).collect(Collectors.joining("\\s*"));
        boolean hangul = normal.matches(".*[가-힣]$");
        return Pattern.compile("(?<![0-9a-z가-힣])" + body + (hangul ? PARTICLE + "(?![0-9a-z가-힣])" : "(?![0-9a-z])"));
    }

    private static Map<String, String> people(String cast) {
        Map<String, String> out = new LinkedHashMap<>();
        for (String part : (cast == null ? "" : cast).split("[,/]")) {
            String name = part.replaceAll("\\s*등\\s*$", "").trim();
            if (!name.isEmpty()) out.put(normalize(name), name);
        }
        return out;
    }

    public Match match(String rawTitle, String rawCast) {
        String title = normalize(rawTitle);
        Map<String, String> people = people(rawCast);
        List<Found> found = new ArrayList<>();
        artists.forEach((id, names) -> {
            Found one = artist(id, names, title, people);
            if (one != null) found.add(one);
        });
        dropSameMember(found);
        for (Level level : List.of(Level.SURE, Level.UNSURE, Level.NAME_ONLY)) {
            List<Found> same = found.stream().filter(item -> item.level == level).sorted(Comparator.comparingInt((Found item) -> -item.length)).toList();
            if (same.isEmpty()) continue;
            Found best = same.get(0);
            if (same.size() == 1) return result(level, best, best.reason);
            // 우리 아티스트가 여럿이면 어느 아티스트의 공연으로 올릴지 사람이 고른다.
            String all = same.stream().map(Found::label).collect(Collectors.joining(", "));
            return result(level == Level.SURE ? Level.UNSURE : level, best, "우리 아티스트가 여럿 맞음: " + all + ". " + best.reason);
        }
        return Match.NONE;
    }

    private static Match result(Level level, Found found, String reason) {
        Alias act = found.act;
        return new Match(level, found.artistId, act == null ? null : act.actKo(), act == null ? null : act.actEn(), act == null ? null : act.actNote(), reason);
    }

    private static Found artist(long id, List<Name> names, String title, Map<String, String> people) {
        boolean noCast = people.isEmpty();
        String team = names.get(0).alias.artistName();
        List<Name> hits = names.stream().filter(name -> !name.alias.weak() && (name.alias.kind() == Kind.TEAM || name.alias.kind() == Kind.UNIT))
                .filter(name -> name.in(title) || people.containsKey(name.normal))
                // 제목에서 찾은 것 먼저, 그 안에서는 유닛이 팀보다, 긴 이름이 짧은 이름보다 먼저다.
                .sorted(Comparator.comparing((Name name) -> !name.in(title)).thenComparing(name -> name.alias.kind() != Kind.UNIT).thenComparing(name -> -name.normal.length())).toList();
        Map<String, Name> inTitle = new LinkedHashMap<>(), inCast = new LinkedHashMap<>();
        boolean hasMembers = false;
        Name soloReal = null;
        for (Name name : names) {
            Alias alias = name.alias;
            if (alias.kind() == Kind.TEAM || alias.kind() == Kind.UNIT) continue;
            if (alias.actKo().isEmpty()) {
                if (people.containsKey(name.normal)) soloReal = name;
                continue;
            }
            hasMembers = true;
            if (alias.kind() == Kind.MEMBER && name.in(title)) inTitle.putIfAbsent(alias.actKo(), name);
            if (people.containsKey(name.normal)) inCast.merge(alias.actKo(), name, (a, b) -> b.alias.kind() == Kind.REAL ? b : a);
        }
        String castReason = castReason(inCast.values(), people);

        if (!hits.isEmpty()) {
            Name hit = hits.get(0);
            boolean titled = hit.in(title), teamInCast = hits.stream().anyMatch(name -> people.containsKey(name.normal));
            boolean someoneOurs = !inCast.isEmpty() || soloReal != null || teamInCast;
            // 이름은 맞는데 출연자가 모두 다른 사람이면 헌정 공연일 수 있다.
            // 혼자 활동하는 아티스트의 이름이 출연자에만 있으면 이름이 같은 다른 사람이나 여럿이 나오는 공연일 수 있다.
            Level level = (noCast || someoneOurs) && (titled || hasMembers) ? Level.SURE : Level.UNSURE;
            String where = titled ? "공연 이름에 " + hit.alias.name() : "출연자에 " + people.get(hit.normal);
            String why = where;
            if (titled && !inCast.isEmpty()) why += ", " + castReason;
            else if (titled && soloReal != null) why += ", 출연자에 " + people.get(soloReal.normal) + "(본명)";
            else if (titled && !teamInCast && !noCast) why += ", 출연자는 " + String.join(", ", people.values().stream().limit(3).toList());
            return new Found(level, id, hit.alias.kind() == Kind.UNIT ? hit.alias.actKo() : team, hit.alias.kind() == Kind.UNIT ? hit.alias : null, why, hit.alias.kind(), hit.normal.length());
        }
        List<Name> both = inTitle.entrySet().stream().filter(entry -> inCast.containsKey(entry.getKey())).map(Map.Entry::getValue).toList();
        if (!both.isEmpty()) {
            return new Found(Level.SURE, id, team, joined(both), "공연 이름에 " + listed(both) + ", " + castReason, Kind.MEMBER, longest(both));
        }
        if (inCast.size() >= 3) return new Found(Level.SURE, id, team, null, castReason, Kind.TEAM, team.length());
        List<Name> weak = names.stream().filter(name -> name.alias.weak() && name.in(title)).toList();
        if (noCast && !(inTitle.isEmpty() && weak.isEmpty())) {
            List<Name> hints = inTitle.isEmpty() ? weak : List.copyOf(inTitle.values());
            return new Found(Level.UNSURE, id, team, inTitle.isEmpty() ? null : joined(hints), "공연 이름에 " + listed(hints) + ", 출연자 칸이 비어 있음", Kind.MEMBER, longest(hints));
        }
        if (!inCast.isEmpty()) return new Found(Level.NAME_ONLY, id, team, joined(List.copyOf(inCast.values())), castReason + ". 이름이 같은 다른 사람일 수 있음", Kind.REAL, longest(inCast.values()));
        if (soloReal != null) return new Found(Level.NAME_ONLY, id, team, null, "출연자에 " + people.get(soloReal.normal) + "(" + team + "의 본명). 이름이 같은 다른 사람일 수 있음", Kind.REAL, soloReal.normal.length());
        return null;
    }

    private static int longest(Collection<Name> names) {
        return names.stream().mapToInt(name -> name.normal.length()).max().orElse(0);
    }

    private static String listed(Collection<Name> names) {
        return names.stream().map(name -> name.alias.name()).collect(Collectors.joining(", "));
    }

    /** "출연자에 김종인(카이의 본명)". 다섯 명까지만 적는다. */
    private static String castReason(Collection<Name> cast, Map<String, String> people) {
        if (cast.isEmpty()) return "";
        List<String> names = cast.stream().map(name -> {
            String written = people.get(name.normal), act = name.alias.actKo();
            return written.equals(act) ? written : written + "(" + act + "의 본명)";
        }).toList();
        return "출연자에 " + String.join(", ", names.subList(0, Math.min(5, names.size()))) + (names.size() > 5 ? " 등 " + names.size() + "명" : "");
    }

    /** 멤버 여럿이 함께 서면 이름을 이어 적는다. */
    private static Alias joined(List<Name> names) {
        List<Alias> acts = names.stream().map(Name::alias).collect(Collectors.toMap(Alias::actKo, item -> item, (a, b) -> a, LinkedHashMap::new)).values().stream().toList();
        Alias first = acts.get(0);
        if (acts.size() == 1) return first;
        String en = acts.stream().map(Alias::actEn).allMatch(Objects::nonNull) ? acts.stream().map(Alias::actEn).collect(Collectors.joining(" · ")) : null;
        return new Alias(first.artistId(), first.artistName(), first.kind(), acts.stream().map(Alias::actKo).collect(Collectors.joining(" · ")), en, first.actNote(), first.name(), false);
    }

    /**
     * 장원영처럼 팀 멤버이면서 혼자서도 등록된 아티스트는 한쪽에만 잇는다.
     * 팀이나 유닛으로 맞았으면 팀, 그 사람만 맞았으면 혼자 등록된 쪽이다.
     */
    private void dropSameMember(List<Found> found) {
        Set<Long> drop = new LinkedHashSet<>();
        for (Found solo : found) {
            List<Name> own = artists.get(solo.artistId);
            if (own.stream().anyMatch(name -> !name.alias.actKo().isEmpty())) continue;
            Set<String> ownNames = own.stream().map(Name::normal).collect(Collectors.toSet());
            for (Found team : found) {
                if (team.artistId == solo.artistId) continue;
                boolean member = artists.get(team.artistId).stream().anyMatch(name -> !name.alias.actKo().isEmpty() && name.alias.kind() != Kind.UNIT && ownNames.contains(name.normal));
                if (member) drop.add(team.via == Kind.TEAM || team.via == Kind.UNIT ? solo.artistId : team.artistId);
            }
        }
        found.removeIf(item -> drop.contains(item.artistId));
    }
}
