package com.domain.kride.domain.kpop.show.service;

import com.domain.kride.domain.kpop.show.service.ShowArtistMatcher.Alias;
import com.domain.kride.domain.kpop.show.service.ShowArtistMatcher.Kind;
import com.domain.kride.domain.kpop.show.service.ShowArtistMatcher.Level;
import com.domain.kride.domain.kpop.show.service.ShowArtistMatcher.Match;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/** 실제 별명표(V142)로 KOPIS 에 실제로 올라온 공연을 찾아 본다. */
class ShowArtistMatcherTest {

    private static final Map<String, Long> IDS = new LinkedHashMap<>();
    private static final ShowArtistMatcher MATCHER = new ShowArtistMatcher(seed());

    private static List<Alias> seed() {
        try (var in = ShowArtistMatcherTest.class.getResourceAsStream("/db/migration/V142__seed_artist_alias.sql")) {
            String sql = new String(in.readAllBytes(), StandardCharsets.UTF_8), text = "(NULL|'((?:[^']|'')*)')";
            Matcher row = Pattern.compile("^\\s+\\(" + text + ", " + text + ", " + text + ", " + text + ", " + text + ", " + text + ", (true|false)\\)", Pattern.MULTILINE).matcher(sql);
            List<Alias> out = new ArrayList<>();
            while (row.find()) {
                String slug = row.group(2);
                long id = IDS.computeIfAbsent(slug, key -> IDS.size() + 1L);
                out.add(new Alias(id, slug, Kind.valueOf(row.group(4)), row.group(6), row.group(8), row.group(10), row.group(12).replace("''", "'"), row.group(13).equals("true")));
            }
            return out;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Match match(String title, String cast) {
        return MATCHER.match(title, cast);
    }

    private static String artist(Match match) {
        return IDS.entrySet().stream().filter(entry -> entry.getValue().equals(match.artistId())).map(Map.Entry::getKey).findFirst().orElse(null);
    }

    @Test
    void readsTheWholeSeed() {
        assertThat(IDS).hasSize(44);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', nullValues = "-", value = {
            "NCT WISH 2nd CONCERT TOUR INTO THE WISH: Face Our WISH [서울]|-|nct|NCT WISH",
            "ATEEZ WORLD TOUR: ZERO TO ALL [인천]|송민기, 김홍중, 박성화, 정윤호, 강여상, 최산, 정우영 등|ateez|-",
            "TAEYEON CONCERT: F.L.Y. [서울]|김태연|태연(taeyeon)|-",
            "이무진 전국투어 콘서트, 겨울 인사: From Winter [서울]|이무진|이무진|-",
            "EXO-KASE Fancon Tour SILENT CITY 서울|김종인, 오세훈|exo|EXO-KASE",
            "EXO-KASE Fancon Tour SILENT CITY 서울|-|exo|EXO-KASE",
            "KAI B-day PARTY: 곰일파티 2|김종인|exo|카이",
            "TAEYONG CONCERT, TY TRACK II – PA: JANG|이태용|nct|태용",
            "IVE WORLD TOUR: SHOW WHAT I AM (앵콜)|이현서, 김가을, 안유진, 나오이 레이, 장원영, 김지원|ive|-",
            "JEONGHAN X JOSHUA JOURNEY INTO: DREAMING [부산]|윤정한, 홍지수|seventeen|정한 × 조슈아",
            "TOMORROW X TOGETHER WORLD TOUR STEAL THE WIND 서울|-|tomorrow x together|-",
            "EXO PLANET #6 EXhOrizon dot|-|exo|-",
            "성시경 연말 콘서트 [서울]|성시경|성시경|-",
            "엔시티 위시 팬콘|-|nct|NCT WISH",
            "정한 X 조슈아 팬미팅|-|seventeen|정한 × 조슈아",
            "Johnny’s Celebration Center 3|서영호|nct|쟈니",
            "WINTER Solo Concert|김민정|aespa|윈터",
    })
    void findsOurShows(String title, String cast, String slug, String act) {
        Match match = match(title, cast);
        assertThat(match.level()).as(match.reason()).isEqualTo(Level.SURE);
        assertThat(artist(match)).isEqualTo(slug);
        assertThat(match.actKo()).isEqualTo(act);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', nullValues = "-", value = {
            "요네즈 켄시 내한공연|요네즈 켄시|NONE",
            "후지이 카제 Prema 월드 투어 서울|후지이 카제|NONE",
            "I AM KORESAWA vol.1|코레사와 하시미|NONE",
            "터치드 (TOUCHED) 단독 콘서트 HIGHLIGHT Ⅴ|-|NONE",
            "무명전설 전국투어 콘서트 [서울 (앵콜) ]|김성리, 이찬호, 장한별, 황윤성, 정연호, 이창민, 김이도|NONE",
            "LIVE CLUB DAY 2027|-|NONE",
            "선우정아 단독 공연|선우정아|NONE",
            // 팀 이름은 있는데 출연자가 다르면 헌정 공연일 수 있다.
            "심포니로 듣는 BTS|서울오케스트라|UNSURE",
            "임영웅 노래 모음|홍길동|UNSURE",
            // 출연자 칸이 비고 멤버 이름이나 보통 말만 있으면 사람이 고른다.
            "2027 가을 음악회|-|UNSURE",
            "아이들과 함께하는 영화음악|-|UNSURE",
            "2027 가을 음악회|홍길동밴드|NONE",
            // 본명만 같으면 찾기에서만 보인다.
            "정원 콘서트|김지원|NAME_ONLY",
            "연극 배우들의 콘서트|이지은, 홍길동|NAME_ONLY",
            // 혼자 활동하는 아티스트가 출연자에만 있으면 여럿이 나오는 공연일 수 있다.
            "겨울 노래 한마당|이무진, 홍길동|UNSURE",
    })
    void neverClaimsOthersShows(String title, String cast, Level level) {
        assertThat(match(title, cast).level()).as(match(title, cast).reason()).isEqualTo(level);
    }

    @Test
    void reasonsTellWhatMatched() {
        assertThat(match("KAI B-day PARTY: 곰일파티 2", "김종인").reason()).isEqualTo("공연 이름에 KAI, 출연자에 김종인(카이의 본명)");
        assertThat(match("심포니로 듣는 BTS", "서울오케스트라").reason()).isEqualTo("공연 이름에 BTS, 출연자는 서울오케스트라");
        assertThat(match("2027 가을 음악회", null).reason()).isEqualTo("공연 이름에 가을, 출연자 칸이 비어 있음");
        assertThat(match("정원 콘서트", "김지원").reason()).isEqualTo("출연자에 김지원(리즈의 본명). 이름이 같은 다른 사람일 수 있음");
    }

    @Test
    void festivalsWithSeveralOfOursAreLeftToAPerson() {
        Match match = match("2027 드림콘서트", "ATEEZ, NCT WISH, IVE, 홍길동");
        assertThat(match.level()).isEqualTo(Level.UNSURE);
        assertThat(match.reason()).contains("우리 아티스트가 여럿 맞음").contains("NCT WISH").contains("ateez").contains("ive");
    }

    @Test
    void jangWonyoungGoesToOneArtistOnly() {
        assertThat(artist(match("IVE WORLD TOUR", "장원영, 안유진, 김가을"))).isEqualTo("ive");
        Match alone = match("장원영 팬미팅", "장원영");
        assertThat(alone.level()).isEqualTo(Level.SURE);
        assertThat(artist(alone)).isEqualTo("장원영");
        assertThat(alone.actKo()).isNull();
    }
}
