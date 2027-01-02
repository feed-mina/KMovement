package com.domain.kride.domain.kpop.show.service;

import com.domain.kride.domain.kpop.show.FakeKopis;
import com.domain.kride.domain.kpop.show.FakeKopis.Answer;
import com.domain.kride.domain.kpop.show.FakeKopis.Show;
import com.domain.kride.domain.kpop.show.client.KopisClient;
import com.domain.kride.domain.kpop.show.dto.ShowForm;
import com.domain.kride.domain.kpop.show.repository.ShowIntakeRepository;
import com.domain.kride.domain.kpop.show.repository.ShowIntakeRepository.EventRow;
import com.domain.kride.domain.token.domain.RefreshTokenRepository;
import com.domain.kride.domain.user.domain.User;
import com.domain.kride.domain.user.domain.UserRepository;
import com.domain.kride.global.security.CustomUserDetails;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.nio.charset.StandardCharsets;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** KOPIS 받기부터 관리자 승인, 공개 목록까지를 진짜 PostgreSQL 과 진짜 마이그레이션, 진짜 권한 검사로 돌려 본다. */
@SpringBootTest(properties = {"jwt.secret=test_secret_key_must_be_at_least_32_bytes_long_for_security", "jwt.expiration=3600000", "jwt.refresh-token.expiration=86400000"})
@AutoConfigureMockMvc(printOnlyOnFailure = false, print = org.springframework.boot.test.autoconfigure.web.servlet.MockMvcPrint.NONE)
@ActiveProfiles("test")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@EnabledIfEnvironmentVariable(named = "F6_POSTGRES_URL", matches = ".+/f6_contract")
class ShowIntakePostgresTest {

    private static final Clock NOON = Clock.fixed(Instant.parse("2027-01-02T03:00:00Z"), ZoneOffset.UTC);
    private static final FakeKopis KOPIS = new FakeKopis();

    /** 공연 날짜가 정해져 있으므로 오늘을 2027-01-02 로 고정하고, 사이를 띄우는 시간은 기다리지 않는다. */
    @TestConfiguration
    static class FixedDay {
        @Bean
        @Primary
        ShowIntakeService fixedDayIntake(KopisClient kopis, ShowIntakeRepository repository) {
            return new ShowIntakeService(kopis, repository, NOON, time -> { });
        }
    }

    @DynamicPropertySource
    static void settings(DynamicPropertyRegistry registry) {
        String base = System.getenv("F6_POSTGRES_URL");
        if (base == null || !base.endsWith("/f6_contract")) throw new IllegalStateException("Disposable CI database required");
        String database = "shows_" + UUID.randomUUID().toString().replace("-", "");
        try (var connection = DriverManager.getConnection(base, "f6_test", "f6_test_only"); var statement = connection.createStatement()) {
            statement.execute("CREATE DATABASE " + database);
        } catch (SQLException e) {
            throw new IllegalStateException("Cannot create isolated show test database", e);
        }
        String url = base.substring(0, base.lastIndexOf('/') + 1) + database;
        Flyway.configure().dataSource(url, "f6_test", "f6_test_only").locations("classpath:db/migration").load().migrate();
        registry.add("spring.datasource.url", () -> url);
        registry.add("spring.datasource.username", () -> "f6_test");
        registry.add("spring.datasource.password", () -> "f6_test_only");
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "none");
        registry.add("spring.flyway.enabled", () -> "false");
        registry.add("kopis.service-key", () -> FakeKopis.KEY);
        registry.add("kopis.base-url", KOPIS::url);
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    @Autowired ShowIntakeService intake;
    @Autowired ShowIntakeRepository repository;
    @MockBean RefreshTokenRepository refreshTokenRepository;
    private CustomUserDetails admin, member;

    @BeforeAll
    void prepare() {
        admin = new CustomUserDetails(account("shows-admin", "ROLE_ADMIN"));
        member = new CustomUserDetails(account("shows-member", "ROLE_USER"));
        jdbc.execute("CREATE TABLE event_before AS SELECT * FROM event");
        jdbc.execute("CREATE TABLE alias_before AS SELECT * FROM artist_alias");
        KOPIS.venue("FC001", "고척스카이돔 (고척스카이돔)", "서울특별시", "서울특별시 구로구 경인로 430 (고척동)", "37.498", "126.867")
                .venue("FC002", "네이버 아레나 앳 인스파이어(구. 인스파이어 엔터테인먼트 리조트) (아레나)", "인천광역시", "인천광역시 중구 공항문화로 127", "37.466", "126.390")
                .venue("FC003", "고려대학교 화정체육관 (주경기장)", "서울특별시", "서울특별시 성북구 안암로 145", "37.590", "127.031")
                .venue("FC004", "예스24 라이브홀 (구. 악스코리아)", "서울특별시", "서울특별시 광진구 구천면로 20", "37.545", "127.107")
                .venue("FC005", "올림픽공원 (KSPO DOME (체조경기장))", "서울특별시", "서울특별시 송파구 올림픽로 424", "37.519", "127.127")
                .venue("FC006", "벡스코 (BEXCO) 제1전시장", "부산광역시", "부산광역시 해운대구 APEC로 55", "35.169", "129.136")
                .venue("FC007", "예술의전당 (콘서트홀)", "서울특별시", "서울특별시 서초구 남부순환로 2406", "37.479", "127.012");
    }

    @AfterAll
    void close() {
        KOPIS.close();
    }

    private User account(String id, String role) {
        return users.save(User.builder().userId(id).email(id + "@example.test").hashedPassword("test-only").role(role).phone("010-0000-0000")
                .zipCode("12345").roadAddress("서울특별시 성동구").delYn("N").verifyYn("Y").socialType("N").build());
    }

    /** 시험마다 처음 상태로 되돌린다. */
    @BeforeEach
    void reset() {
        jdbc.execute("DELETE FROM show_intake_run");
        jdbc.execute("DELETE FROM show_intake");
        jdbc.execute("DELETE FROM kpop_moderation_audit WHERE target_type IN ('KOPIS_SHOW', 'ARTIST_ALIAS')");
        jdbc.execute("DELETE FROM event WHERE kopis_id IS NOT NULL");
        jdbc.execute("INSERT INTO event SELECT * FROM event_before b WHERE NOT EXISTS (SELECT 1 FROM event e WHERE e.event_id = b.event_id)");
        jdbc.execute("DELETE FROM artist_alias");
        jdbc.execute("INSERT INTO artist_alias SELECT * FROM alias_before");
        KOPIS.clear();
        KOPIS.show(new Show("PF305189", "NCT WISH 2nd CONCERT TOUR INTO THE WISH: Face Our WISH [서울]", "2027-01-15", "2027-01-16", "FC001", null, "만 6세 이상", "VIP석 220,000원, 일반석 165,000원", "금요일(18:00), 토요일(17:00)", "멜론티켓|https://ticket.melon.com/performance/index.htm?prodId=214071", "2026-12-10"));
        KOPIS.show(new Show("PF308031", "ATEEZ WORLD TOUR: ZERO TO ALL [인천]", "2027-01-22", "2027-01-24", "FC002", "송민기, 김홍중, 박성화, 정윤호, 강여상, 최산, 정우영 등", "만 7세 이상", "VIP석 209,000원, 일반석 165,000원", "금요일(19:00), 토요일(17:00), 일요일(16:00)", "놀유니버스|https://nol.yanolja.com/ticket/products/26015983", "2026-12-10"));
        KOPIS.show(new Show("PF307001", "EXO-KASE Fancon Tour SILENT CITY 서울", "2027-01-08", "2027-01-10", "FC003", "김종인, 오세훈", "만 7세 이상", "VIP석 165,000원, 일반석 143,000원", "금요일(19:00), 토요일(18:00), 일요일(17:00)", "멜론티켓|https://ticket.melon.com/performance/index.htm?prodId=1", "2026-12-10"));
        KOPIS.show(new Show("PF307002", "EXO-KASE Fancon Tour SILENT CITY 서울", "2027-01-09", "2027-01-10", "FC003", null, "만 7세 이상", "VIP석 165,000원, 일반석 143,000원", "토요일(18:00), 일요일(17:00)", "멜론티켓|https://ticket.melon.com/performance/index.htm?prodId=1", "2026-12-10"));
        KOPIS.show(new Show("PF308455", "KAI B-day PARTY: 곰일파티 2", "2027-01-12", "2027-01-12", "FC004", "김종인", "만 7세 이상", "전석 77,000원", "화요일(20:00)", "예스24|http://ticket.yes24.com/Perf/61379", "2026-12-10"));
        KOPIS.show(new Show("PF309236", "JEONGHAN X JOSHUA JOURNEY INTO: DREAMING [부산]", "2027-01-30", "2027-01-31", "FC006", "윤정한, 홍지수", "만 9세 이상", "전석 143,000원", "토요일(18:00), 일요일(17:00)", "놀유니버스|https://nol.yanolja.com/ticket/products/1", "2026-12-10"));
        KOPIS.show(new Show("PF302337", "TOMORROW X TOGETHER WORLD TOUR STEAL THE WIND 서울", "2027-03-05", "2027-03-07", "FC005", null, "만 7세 이상", "VIP석 198,000원, 일반석 154,000원", "금요일(19:30), 토요일(18:00), 일요일(17:00)", "예스24|http://ticket.yes24.com/Perf/70000", "2026-12-10"));
        KOPIS.show(new Show("PF310001", "심포니로 듣는 BTS", "2027-02-10", "2027-02-10", "FC007", "서울오케스트라", "만 7세 이상", "R석 50,000원", "수요일(19:30)", null, "2026-12-10"));
        KOPIS.show(new Show("PF310002", "정원 콘서트", "2027-02-11", "2027-02-11", "FC007", "김지원", "전체 관람가", "전석무료", "목요일(19:30)", null, "2026-12-10"));
        KOPIS.show(new Show("PF310003", "요네즈 켄시 내한공연", "2027-01-14", "2027-01-17", "FC005", "요네즈 켄시", "만 7세 이상", "전석 154,000원", "목요일(19:30), 토요일 ~ 일요일(19:00)", null, "2026-12-10"));
    }

    // ── 도우미 ──────────────────────────────────────────────

    private String receive() {
        intake.run(repository.startRun("DAILY", null).orElseThrow());
        return repository.recentRuns(1).get(0).status();
    }

    private JsonNode call(MockHttpServletRequestBuilder request, int status) throws Exception {
        var response = mvc.perform(request.with(user(admin))).andReturn().getResponse();
        String body = response.getContentAsString(StandardCharsets.UTF_8);
        assertThat(response.getStatus()).as(body).isEqualTo(status);
        assertThat(response.getHeader("Cache-Control")).contains("no-store");
        return json.readTree(body);
    }

    private JsonNode send(String path, Object body, int status) throws Exception {
        return call(post("/api/admin/shows" + path).contentType("application/json").content(json.writeValueAsString(body)), status);
    }

    private JsonNode overview() throws Exception {
        return call(get("/api/admin/shows"), 200).path("data");
    }

    private static Map<String, String> tabs(JsonNode overview) {
        return StreamSupport.stream(overview.path("items").spliterator(), false).collect(Collectors.toMap(item -> item.path("kopisId").asText(), item -> item.path("tab").asText()));
    }

    private JsonNode item(String kopisId) throws Exception {
        return item(overview().path("items"), kopisId);
    }

    private static JsonNode item(JsonNode items, String kopisId) {
        return StreamSupport.stream(items.spliterator(), false).filter(item -> item.path("kopisId").asText().equals(kopisId)).findFirst().orElse(null);
    }

    private JsonNode found(String words) throws Exception {
        return call(get("/api/admin/shows/find").param("q", words), 200).path("data");
    }

    private static List<String> keys(JsonNode item) {
        return StreamSupport.stream(item.path("diffs").spliterator(), false).map(diff -> diff.path("key").asText()).toList();
    }

    private void approve(JsonNode item, JsonNode form, int status) throws Exception {
        send("/" + item.path("id").asLong() + "/publish", Map.of("version", item.path("version").asText(), "form", form), status);
    }

    private JsonNode publicShows(String from, String to) throws Exception {
        var response = mvc.perform(get("/api/v1/kpop/event-feed").param("geography", "domestic").param("from", from).param("to", to).param("size", "100")).andReturn().getResponse();
        assertThat(response.getStatus()).isEqualTo(200);
        return json.readTree(response.getContentAsString(StandardCharsets.UTF_8)).path("data").path("items");
    }

    private List<String> rounds(String kopisId) {
        return jdbc.queryForList("SELECT to_char(event_date, 'MM-DD ') || COALESCE(to_char(start_time, 'HH24:MI'), '?') FROM event WHERE kopis_id = ? AND approved_yn = 'Y' ORDER BY event_date, start_time", String.class, kopisId);
    }

    private String everything() {
        return jdbc.queryForObject("SELECT md5(string_agg(e::text, '|' ORDER BY event_id)) FROM event e", String.class);
    }

    // ── 표 옮기기 ───────────────────────────────────────────

    @Test
    void newColumnsSayTheSameAsTheThirtyFourDescriptions() {
        List<Long> ids = jdbc.queryForList("SELECT event_id FROM event WHERE checked_on IS NOT NULL ORDER BY event_id", Long.class);
        assertThat(ids).hasSize(34);
        List<EventRow> rows = repository.events(ids).stream().sorted(java.util.Comparator.comparing(EventRow::date).thenComparing(EventRow::startTime)).toList();
        var shows = rows.stream().collect(Collectors.groupingBy(row -> row.artistId() + "|" + ShowFormRules.baseTitle(row.titleKo()) + "|" + row.venue()));
        assertThat(shows).hasSize(16);
        shows.values().forEach(show -> {
            ShowForm form = ShowFormRules.published(show);
            assertThat(ShowFormRules.clean(form, LocalDate.of(2027, 1, 2))).as(form.title()).isEqualTo(form);
            for (int i = 0; i < show.size(); i++) {
                assertThat(ShowFormRules.describe(form, form.rounds().get(i))).isEqualTo(show.get(i).description());
                assertThat(ShowFormRules.roundTitle(form.title(), form, form.rounds().get(i))).isEqualTo(show.get(i).titleKo());
            }
        });
        // 다른 일정의 새 칸은 모두 비어 있다.
        assertThat(jdbc.queryForObject("SELECT count(*) FROM event WHERE checked_on IS NULL AND num_nonnulls(start_time, round_no, run_end_date, venue_address, venue_lat, price_min, price_text, age_limit, ticket_seller, ticket_url, ticket_url_global, sale_opens, act_ko, act_en, act_note, source_kind, kopis_id) > 0", Integer.class)).isZero();
    }

    // ── 받기 ────────────────────────────────────────────────

    @Test
    void firstRunSortsShowsAndChangesNothingPublic() throws Exception {
        String before = everything();
        assertThat(receive()).isEqualTo("DONE");
        assertThat(everything()).isEqualTo(before);

        JsonNode overview = overview();
        assertThat(tabs(overview)).isEqualTo(Map.of("PF305189", "changed", "PF308031", "changed", "PF307001", "changed", "PF307002", "changed", "PF308455", "changed", "PF309236", "changed",
                "PF302337", "new", "PF310001", "unsure"));
        assertThat(overview.path("keyReady").asBoolean()).isTrue();
        assertThat(overview.path("lastRun").path("message").asText()).isEqualTo("대중음악 공연 10건을 확인하고 자세한 값 10건을 새로 받았어요.");

        JsonNode wish = item(overview.path("items"), "PF305189");
        assertThat(keys(wish)).containsExactly("round:2027-01-14", "address", "priceText", "age");
        assertThat(wish.path("now").path("rounds")).hasSize(3);
        assertThat(wish.path("reason").asText()).isEqualTo("공연 이름에 NCT WISH");
        assertThat(keys(item(overview.path("items"), "PF308455"))).containsExactly("address", "priceText");

        JsonNode txt = item(overview.path("items"), "PF302337");
        assertThat(txt.path("now").isNull()).isTrue();
        assertThat(txt.path("kopis").path("venue").asText()).isEqualTo("KSPO DOME");
        assertThat(txt.path("kopis").path("ticketUrl").asText()).isEqualTo("https://ticket.yes24.com/Perf/70000");
        assertThat(txt.path("kopis").path("titleEn").asText()).isEqualTo("TOMORROW X TOGETHER WORLD TOUR STEAL THE WIND in Seoul");
        assertThat(item(overview.path("items"), "PF307001").path("twins").get(0).path("startsOn").asText()).isEqualTo("2027-01-09");

        // 포스터 주소는 어디에도 남기지 않는다.
        assertThat(jdbc.queryForObject("SELECT count(*) FROM show_intake WHERE received::text ILIKE '%poster%'", Integer.class)).isZero();
        // 우리 공연이 아닌 것은 찾기에서만 나온다.
        assertThat(found("요네즈").get(0).path("tab").asText()).isEqualTo("find");
        assertThat(found("김지원").get(0).path("reason").asText()).contains("이름이 같은 다른 사람일 수 있음");
        assertThat(found("100%_")).isEmpty();
    }

    @Test
    void secondRunAsksOnlyWhatChanged() {
        receive();
        KOPIS.forget();
        KOPIS.show(KOPIS.show("PF310001").withPrice("R석 60,000원").updated("2027-01-02"));
        assertThat(receive()).isEqualTo("DONE");
        assertThat(KOPIS.asked().stream().filter(path -> path.startsWith("/pblprfr/")).toList()).containsExactly("/pblprfr/PF310001");
        assertThat(KOPIS.asked().stream().filter(path -> path.startsWith("/prfplc/")).toList()).isEmpty();
        assertThat(KOPIS.asked()).anyMatch(path -> path.contains("afterdate="));
    }

    @Test
    void onlyAdminsMayLookOrTouch() throws Exception {
        for (MockHttpServletRequestBuilder request : List.of(get("/api/admin/shows"), get("/api/admin/shows/aliases"), get("/api/admin/shows/find"), post("/api/admin/shows/fetch"),
                post("/api/admin/shows/1/publish").contentType("application/json").content("{}"), post("/api/admin/shows/1/hide"), delete("/api/admin/shows/aliases/1"))) {
            assertThat(mvc.perform(request.with(user(member))).andReturn().getResponse().getStatus()).isEqualTo(403);
        }
        assertThat(mvc.perform(get("/api/admin/shows")).andReturn().getResponse().getStatus()).isEqualTo(401);
        assertThat(KOPIS.asked()).isEmpty();
    }

    // ── 승인 ────────────────────────────────────────────────

    @Test
    void approvedShowsGoPublicAndCanBeHiddenAgain() throws Exception {
        receive();
        JsonNode txt = item("PF302337");
        assertThat(publicShows("2027-03-01", "2027-03-31")).isEmpty();
        approve(txt, txt.path("kopis"), 200);

        JsonNode shows = publicShows("2027-03-01", "2027-03-31");
        assertThat(shows).hasSize(3);
        JsonNode first = shows.get(0);
        assertThat(first.path("date").asText()).isEqualTo("2027-03-05");
        assertThat(first.path("startTime").asText()).isEqualTo("19:30");
        assertThat(first.path("roundNo").asInt()).isEqualTo(1);
        assertThat(first.path("runEndDate").asText()).isEqualTo("2027-03-07");
        assertThat(first.path("kopisId").asText()).isEqualTo("PF302337");
        assertThat(first.path("sourceKind").asText()).isEqualTo("PUBLIC");
        assertThat(first.path("officialUrl").asText()).startsWith("https://www.kopis.or.kr/");
        assertThat(first.path("venueLat").asDouble()).isEqualTo(37.519);
        assertThat(first.has("actKo")).as("모르는 값은 보내지 않는다").isFalse();
        assertThat(first.path("description").asText()).isEqualTo("시작 19:30 / 가격 154,000~198,000원 / 나이 만 7세 이상 / 예매처 YES24 티켓 https://ticket.yes24.com/Perf/70000 / 확인처 공공 자료 / 확인한 날 2027-01-02 / 구분: 콘서트");
        assertThat(item("PF302337")).isNull();

        // 날마다 다시 받아도 다시 묻지 않는다.
        receive();
        assertThat(item("PF302337")).isNull();

        long id = txt.path("id").asLong();
        send("/" + id + "/hide", Map.of(), 200);
        assertThat(publicShows("2027-03-01", "2027-03-31")).isEmpty();
        assertThat(found("TOMORROW").get(0).path("now").path("rounds")).hasSize(3);
        send("/" + id + "/show", Map.of(), 200);
        assertThat(publicShows("2027-03-01", "2027-03-31")).hasSize(3);
        send("/" + id + "/reject", Map.of(), 409);
        assertThat(jdbc.queryForList("SELECT to_status FROM kpop_moderation_audit WHERE target_type = 'KOPIS_SHOW' AND target_id = ? AND actor_user_sqno = ? ORDER BY audit_id", String.class, id, admin.getUserSqno()))
                .containsExactly("APPROVED", "HIDDEN", "APPROVED");
    }

    @Test
    void linkingAPublicShowKeepsItsRowsAndOurValues() throws Exception {
        receive();
        JsonNode wish = item("PF305189");
        List<Long> before = jdbc.queryForList("SELECT event_id FROM event WHERE act_ko = 'NCT WISH' AND approved_yn = 'Y' ORDER BY event_id", Long.class);
        ObjectNode form = (ObjectNode) wish.path("now").deepCopy();
        for (String blank : List.of("venueAddress", "venueLat", "venueLng", "priceText")) form.set(blank, wish.path("kopis").path(blank));
        approve(wish, form, 200);

        assertThat(jdbc.queryForList("SELECT event_id FROM event WHERE kopis_id = 'PF305189' ORDER BY event_id", Long.class)).isEqualTo(before);
        assertThat(rounds("PF305189")).as("KOPIS 에 없는 14일 회차도 남는다").containsExactly("01-14 19:00", "01-15 18:00", "01-16 17:00");
        Map<String, Object> row = jdbc.queryForMap("SELECT age_limit, source_kind, checked_on::text AS checked, venue_address, price_text, official_url, ticket_url_global FROM event WHERE event_id = ?", before.get(0));
        assertThat(row.get("age_limit")).isEqualTo("7세 이상(2020년생까지)");
        assertThat(row.get("source_kind")).isEqualTo("OFFICIAL");
        assertThat(row.get("checked")).isEqualTo("2027-01-01");
        assertThat(row.get("venue_address")).isEqualTo("서울특별시 구로구 경인로 430 (고척동)");
        assertThat(row.get("ticket_url_global")).isNotNull();
        // 공개된 앱이 읽는 설명 글은 글자 하나 바뀌지 않는다.
        assertThat(jdbc.queryForObject("SELECT count(*) FROM event e JOIN event_before b USING (event_id) WHERE e.kopis_id = 'PF305189' AND e.description = b.description AND e.title_ko = b.title_ko", Integer.class)).isEqualTo(3);
        receive();
        assertThat(item("PF305189")).isNull();
    }

    @Test
    void onlyRealChangesComeBackAfterApproval() throws Exception {
        receive();
        JsonNode txt = item("PF302337");
        approve(txt, txt.path("kopis"), 200);

        KOPIS.show(KOPIS.show("PF302337").withGuide("금요일(20:00), 토요일(18:00), 일요일(17:00)").updated("2027-01-02"));
        receive();
        JsonNode changed = item("PF302337");
        assertThat(changed.path("tab").asText()).isEqualTo("changed");
        assertThat(changed.path("status").asText()).isEqualTo("CHANGED");
        assertThat(keys(changed)).containsExactly("round:2027-03-05");
        assertThat(rounds("PF302337")).as("승인하기 전에는 그대로다").contains("03-05 19:30");

        send("/" + changed.path("id").asLong() + "/keep", Map.of("version", changed.path("version").asText()), 200);
        receive();
        assertThat(item("PF302337")).as("그대로 두기로 한 차이는 다시 묻지 않는다").isNull();

        KOPIS.show(KOPIS.show("PF302337").withDates("2027-03-05", "2027-03-08").withGuide("금요일(20:00), 토요일(18:00), 일요일(17:00), 월요일(18:00)").updated("2027-01-02"));
        receive();
        JsonNode again = item("PF302337");
        assertThat(keys(again)).containsExactly("round:2027-03-08");
        ObjectNode form = (ObjectNode) again.path("now").deepCopy();
        ((ArrayNode) form.path("rounds")).add(json.createObjectNode().put("date", "2027-03-08").put("time", "18:00"));
        approve(again, form, 200);
        assertThat(rounds("PF302337")).containsExactly("03-05 19:30", "03-06 18:00", "03-07 17:00", "03-08 18:00");
        assertThat(jdbc.queryForList("SELECT DISTINCT run_end_date::text FROM event WHERE kopis_id = 'PF302337'", String.class)).containsExactly("2027-03-08");
        receive();
        assertThat(item("PF302337")).isNull();
    }

    @Test
    void droppedRoundsAreHiddenNotDeletedAndComeBackToTheSameRow() throws Exception {
        receive();
        JsonNode txt = item("PF302337");
        approve(txt, txt.path("kopis"), 200);
        List<Long> ids = jdbc.queryForList("SELECT event_id FROM event WHERE kopis_id = 'PF302337' ORDER BY event_date", Long.class);

        JsonNode mine = found("PF302337").get(0);
        ObjectNode fewer = (ObjectNode) mine.path("now").deepCopy();
        ((ArrayNode) fewer.path("rounds")).remove(1);
        approve(mine, fewer, 200);
        assertThat(rounds("PF302337")).containsExactly("03-05 19:30", "03-07 17:00");
        long id = mine.path("id").asLong();
        send("/" + id + "/hide", Map.of(), 200);
        send("/" + id + "/show", Map.of(), 200);
        assertThat(rounds("PF302337")).as("뺀 회차는 다시 공개할 때도 나오지 않는다").containsExactly("03-05 19:30", "03-07 17:00");

        JsonNode now = found("PF302337").get(0);
        ObjectNode all = (ObjectNode) now.path("now").deepCopy();
        ((ArrayNode) all.path("rounds")).add(json.createObjectNode().put("date", "2027-03-06").put("time", "18:00"));
        approve(now, all, 200);
        assertThat(jdbc.queryForList("SELECT event_id FROM event WHERE kopis_id = 'PF302337' ORDER BY event_date", Long.class)).isEqualTo(ids);
    }

    @Test
    void refusesOldScreensAndBadValues() throws Exception {
        receive();
        JsonNode txt = item("PF302337");
        KOPIS.show(KOPIS.show("PF302337").withPrice("전석 100,000원").updated("2027-01-02"));
        receive();
        approve(txt, txt.path("kopis"), 409);
        assertThat(publicShows("2027-03-01", "2027-03-31")).isEmpty();

        JsonNode fresh = item("PF302337");
        ObjectNode noSource = (ObjectNode) fresh.path("kopis").deepCopy();
        noSource.remove("officialUrl");
        assertThat(send("/" + fresh.path("id").asLong() + "/publish", Map.of("version", fresh.path("version").asText(), "form", noSource), 400).path("message").asText()).contains("출처가 없는 공연은 공개하지 않아요");

        // 남의 공연 줄을 회차로 보내면 거절한다.
        long other = jdbc.queryForObject("SELECT min(event_id) FROM event WHERE checked_on IS NULL", Long.class);
        ObjectNode stolen = (ObjectNode) fresh.path("kopis").deepCopy();
        ((ObjectNode) stolen.path("rounds").get(0)).put("eventId", other);
        approve(fresh, stolen, 409);
        ObjectNode nobody = (ObjectNode) fresh.path("kopis").deepCopy();
        nobody.put("artistId", 999999);
        approve(fresh, nobody, 400);
        send("/" + fresh.path("id").asLong() + "/publish", Map.of(), 409);
        assertThat(publicShows("2027-03-01", "2027-03-31")).isEmpty();
    }

    @Test
    void rejectedShowsNeverComeBackUntilRestored() throws Exception {
        receive();
        long id = item("PF310001").path("id").asLong();
        send("/" + id + "/reject", Map.of(), 200);
        KOPIS.show(KOPIS.show("PF310001").withTitle("심포니로 듣는 BTS 앙코르").withPrice("R석 70,000원").updated("2027-01-02"));
        receive();
        assertThat(item("PF310001")).isNull();
        assertThat(found("").get(0).path("status").asText()).as("최근에 정한 공연에서 찾을 수 있다").isEqualTo("REJECTED");
        send("/" + id + "/restore", Map.of(), 200);
        assertThat(item("PF310001").path("tab").asText()).isEqualTo("unsure");
        receive();
        assertThat(item("PF310001").path("kopis").path("priceMax").asInt()).as("쉬는 동안 바뀐 값도 다시 받는다").isEqualTo(70000);
    }

    @Test
    void duplicatesAreTiedTogether() throws Exception {
        receive();
        JsonNode full = item("PF307001"), half = item("PF307002");
        send("/" + half.path("id").asLong() + "/merge", Map.of("into", half.path("id").asLong()), 400);
        send("/" + half.path("id").asLong() + "/merge", Map.of("into", full.path("id").asLong()), 200);
        assertThat(item("PF307002")).isNull();
        assertThat(item("PF307001").path("twins")).isEmpty();
        receive();
        assertThat(item("PF307002")).isNull();
        send("/" + half.path("id").asLong() + "/publish", Map.of("version", half.path("version").asText(), "form", half.path("kopis")), 409);
        send("/" + half.path("id").asLong() + "/restore", Map.of(), 200);
        assertThat(item("PF307002")).isNotNull();
    }

    @Test
    void approvingTheSecondCopyDoesNotDoubleTheShow() throws Exception {
        receive();
        JsonNode full = item("PF307001");
        approve(full, full.path("now"), 200);
        JsonNode half = item("PF307002");
        assertThat(half.path("tab").asText()).as("이미 이은 공연은 다시 잇지 않고 짝으로 알려 준다").isEqualTo("new");
        assertThat(half.path("twins").get(0).path("status").asText()).isEqualTo("APPROVED");
        assertThat(publicShows("2027-01-08", "2027-01-10")).hasSize(3);
    }

    // ── 별명표 ──────────────────────────────────────────────

    @Test
    void aliasEditsFindStoredShowsAtOnce() throws Exception {
        KOPIS.show(new Show("PF311000", "꿈꾸는 다섯 소년의 밤", "2027-02-20", "2027-02-20", "FC007", null, null, null, null, null, "2026-12-10"));
        receive();
        assertThat(item("PF311000")).isNull();
        long txt = jdbc.queryForObject("SELECT artist_id FROM artist WHERE slug = 'txt' OR name_en ILIKE 'tomorrow x together' LIMIT 1", Long.class);
        KOPIS.forget();
        send("/aliases", Map.of("artistId", txt, "kind", "TEAM", "act", "", "name", "꿈꾸는 다섯 소년", "weak", false), 200);
        assertThat(item("PF311000").path("tab").asText()).isEqualTo("new");
        send("/aliases", Map.of("artistId", txt, "kind", "TEAM", "act", "", "name", "꿈꾸는 다섯  소년", "weak", false), 400);
        send("/aliases", Map.of("artistId", txt, "kind", "MEMBER", "act", "", "name", "아무개", "weak", false), 400);
        send("/aliases", Map.of("artistId", txt, "kind", "TEAM", "act", "", "name", "!!", "weak", false), 400);
        JsonNode aliases = call(get("/api/admin/shows/aliases"), 200).path("data");
        assertThat(aliases).hasSize(581);
        long alias = StreamSupport.stream(aliases.spliterator(), false).filter(row -> row.path("name").asText().equals("꿈꾸는 다섯 소년")).findFirst().orElseThrow().path("id").asLong();
        call(delete("/api/admin/shows/aliases/" + alias), 200);
        assertThat(item("PF311000")).isNull();
        assertThat(KOPIS.asked()).as("별명을 고칠 때는 KOPIS 를 부르지 않는다").isEmpty();
    }

    // ── 사라짐과 막힘 ───────────────────────────────────────

    @Test
    void vanishedShowsAreFlaggedButStayPublic() throws Exception {
        receive();
        JsonNode txt = item("PF302337");
        approve(txt, txt.path("kopis"), 200);
        Show gone = KOPIS.show("PF302337");
        KOPIS.remove("PF302337");
        receive();
        JsonNode missing = item("PF302337");
        assertThat(missing.path("status").asText()).isEqualTo("CHANGED");
        assertThat(missing.path("notes").get(0).asText()).contains("KOPIS 목록에서 사라졌어요");
        assertThat(publicShows("2027-03-01", "2027-03-31")).hasSize(3);
        send("/" + missing.path("id").asLong() + "/keep", Map.of("version", missing.path("version").asText()), 200);
        receive();
        assertThat(item("PF302337")).isNull();
        KOPIS.show(gone);
        receive();
        assertThat(item("PF302337")).isNull();
        assertThat(found("PF302337").get(0).path("notes")).isEmpty();
    }

    @Test
    void aSuddenlyShortListFlagsNothing() throws Exception {
        receive();
        for (String id : List.of("PF308031", "PF307001", "PF307002", "PF308455", "PF309236", "PF302337", "PF310001")) KOPIS.remove(id);
        assertThat(receive()).isEqualTo("PARTIAL");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM show_intake WHERE missing_at IS NOT NULL", Integer.class)).isZero();
        assertThat(overview().path("lastRun").path("message").asText()).contains("목록이 평소보다 많이 짧아서");
    }

    @Test
    void blockedDetailsContinueNextTime() throws Exception {
        KOPIS.trouble(path -> path.startsWith("/pblprfr/") && !path.contains("PF305189") ? Answer.status(403) : null);
        assertThat(receive()).isEqualTo("PARTIAL");
        JsonNode overview = overview();
        assertThat(overview.path("lastRun").path("message").asText()).contains("남은 ").contains("KOPIS 가 403 로 답했습니다");
        assertThat(tabs(overview)).containsEntry("PF305189", "changed");
        KOPIS.trouble(path -> null);
        assertThat(receive()).isEqualTo("DONE");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM show_intake WHERE detail_state <> 'DONE'", Integer.class)).isZero();
        assertThat(tabs(overview())).hasSize(8);
    }

    @Test
    void aBadKeyOrOutageLeavesPublicShowsAlone() throws Exception {
        String before = everything();
        KOPIS.trouble(path -> Answer.error("02"));
        assertThat(receive()).isEqualTo("FAILED");
        assertThat(overview().path("lastRun").path("message").asText()).isEqualTo("KOPIS 오류 02: 등록되지 않은 열쇠입니다. 지금 공개된 공연은 그대로예요.");
        KOPIS.trouble(path -> Answer.status(503));
        assertThat(receive()).isEqualTo("FAILED");
        assertThat(everything()).isEqualTo(before);
        assertThat(publicShows("2027-01-02", "2027-02-28")).hasSize(34);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM show_intake_run WHERE message LIKE '%test%key%' OR message LIKE '%http%'", Integer.class)).isZero();
    }

    @Test
    void oneFetchAtATimeAndStuckOnesAreReleased() throws Exception {
        long running = repository.startRun("DAILY", null).orElseThrow();
        assertThat(send("/fetch", Map.of(), 409).path("message").asText()).contains("이미 받는 중");
        assertThat(overview().path("running").path("id").asLong()).isEqualTo(running);
        jdbc.update("UPDATE show_intake_run SET alive_at = now() - INTERVAL '6 minutes' WHERE run_id = ?", running);
        assertThat(overview().path("running").isNull()).isTrue();
        assertThat(overview().path("lastRun").path("status").asText()).isEqualTo("FAILED");
        assertThat(overview().path("lastRun").path("message").asText()).contains("다시 받아 오기를 눌러 주세요");
        send("/fetch", Map.of(), 202);
        JsonNode run = null;
        for (int i = 0; i < 100 && (run == null || run.path("status").asText().equals("RUNNING")); i++) {
            Thread.sleep(100);
            run = call(get("/api/admin/shows/run"), 200).path("data");
        }
        assertThat(run.path("status").asText()).isEqualTo("DONE");
        assertThat(run.path("startedBy").asText()).isEqualTo("MANUAL");
        assertThat(jdbc.queryForObject("SELECT status FROM show_intake_run WHERE run_id = ?", String.class, running)).isEqualTo("FAILED");
    }

    @Test
    void twoPressesPublishOnce() throws Exception {
        receive();
        JsonNode txt = item("PF302337");
        String body = json.writeValueAsString(Map.of("version", txt.path("version").asText(), "form", txt.path("kopis")));
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            List<java.util.concurrent.Future<Integer>> answers = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                answers.add(pool.submit(() -> mvc.perform(post("/api/admin/shows/" + txt.path("id").asLong() + "/publish").with(user(admin)).contentType("application/json").content(body)).andReturn().getResponse().getStatus()));
            }
            for (var answer : answers) assertThat(answer.get()).isEqualTo(200);
        } finally {
            pool.shutdownNow();
        }
        assertThat(rounds("PF302337")).hasSize(3);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM event WHERE kopis_id = 'PF302337'", Integer.class)).isEqualTo(3);
    }
}
