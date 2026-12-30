package com.domain.kride.domain.tour.service;

import com.domain.kride.domain.tour.controller.VerifiedVisitCatalogController;
import com.domain.kride.domain.tour.domain.PlaceOutcome;
import com.domain.kride.domain.tour.domain.VerifiedVisitCatalogJdbcRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.time.OffsetDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** 여행 기록을 장소별 숫자로 바꾸는 규칙을 실제 PostgreSQL 에서 확인한다. 만든 스키마는 끝나면 지운다. */
@EnabledIfEnvironmentVariable(named = "F6_POSTGRES_URL", matches = ".+/f6_contract")
class PlaceOutcomePostgresTest {
    String schema;
    Connection connection;
    VerifiedVisitCatalogJdbcRepository repository;
    VerifiedVisitCatalogService service;

    Connection open() throws Exception {
        return DriverManager.getConnection(System.getenv("F6_POSTGRES_URL"), "f6_test", "f6_test_only");
    }

    void sql(String value) throws Exception { try (var s = connection.createStatement()) { s.execute(value); } }

    String migration(String name) throws Exception {
        return new String(new ClassPathResource("db/migration/" + name).getInputStream().readAllBytes(), StandardCharsets.UTF_8);
    }

    @BeforeEach
    void setup() throws Exception {
        schema = "outcomes_" + Long.toHexString(System.nanoTime());
        connection = open();
        sql("CREATE SCHEMA " + schema);
        sql("SET search_path TO " + schema);
        sql("CREATE TABLE users(user_sqno bigint PRIMARY KEY)");
        sql("INSERT INTO users SELECT generate_series(1, 10)");
        sql("CREATE TABLE tour_poi(poi_sqno bigint PRIMARY KEY, content_id varchar(50) UNIQUE)");
        sql("INSERT INTO tour_poi VALUES (11, 'kride-media-001'), (12, 'holy-2'), (13, NULL)");
        sql(migration("V77__b2b_pilot_slots.sql"));
        sql(migration("V131__travel_ops_ads.sql"));
        var jdbc = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
        repository = new VerifiedVisitCatalogJdbcRepository(jdbc, new ObjectMapper());
        service = new VerifiedVisitCatalogService(repository);
    }

    /** 세는 규칙만 볼 때는 시작 시점을 아주 옛날로 둔다. */
    List<PlaceOutcome> outcomes() { return repository.findPlaceOutcomes(OffsetDateTime.parse("2000-01-01T00:00:00+09:00")); }

    @AfterEach
    void close() throws Exception {
        if (connection != null) {
            sql("DROP SCHEMA " + schema + " CASCADE");
            connection.close();
        }
    }

    /** 한 사람의 여행 하나에 장소 하나를 남긴다. */
    void stop(long user, String placeKey, String status, String reason, int daysAgo) throws Exception {
        sql("WITH t AS (INSERT INTO trip(user_sqno, title, travel_date) VALUES (" + user + ", '비밀 여행', CURRENT_DATE - " + daysAgo
                + ") RETURNING trip_id) INSERT INTO trip_stop(trip_id, order_no, place_key, title, lat, lng, status, reason, memo) SELECT trip_id, 1, '"
                + placeKey + "', '장소', 37.5, 127, '" + status + "', " + (reason == null ? "NULL" : "'" + reason + "'") + ", '혼자 쓰는 메모' FROM t");
    }

    @Test
    void theSamePlaceIsCountedOnceUnderItsThreeKeys() throws Exception {
        stop(1, "poi:11", "VISITED", null, 3);
        stop(2, "tour:kride-media-001", "VISITED", null, 3);
        assertThat(outcomes()).isEmpty(); // 두 명까지는 보이지 않는다.
        stop(3, "kride-media-001", "VISITED", null, 3);
        stop(3, "poi:11", "VISITED", null, 2); // 같은 사람이 또 가도 한 명.
        assertThat(outcomes()).containsExactly(new PlaceOutcome("poi:11", "kride-media-001", 3, 0, 0));
    }

    @Test
    void smallNumbersUnpressedStopsAndBadWeatherAreNotHeldAgainstAPlace() throws Exception {
        for (long user = 1; user <= 4; user++) stop(user, "holy-2", "VISITED", null, 5);
        stop(5, "holy-2", "SKIPPED", "other", 5);
        stop(6, "holy-2", "SKIPPED", null, 5); // 두 명뿐이라 0으로 보인다.
        for (long user = 5; user <= 9; user++) {
            stop(user, "holy-2", "PLANNED", null, 5);
            stop(user, "holy-2", "REPLACED", user % 2 == 0 ? "rain" : "waiting", 5);
        }
        assertThat(outcomes()).containsExactly(new PlaceOutcome("poi:12", "holy-2", 4, 0, 0));
        stop(7, "holy-2", "SKIPPED", "other", 5);
        assertThat(outcomes()).containsExactly(new PlaceOutcome("poi:12", "holy-2", 4, 3, 0));
    }

    @Test
    void closedReportsExpireAndUnknownKeysStayOut() throws Exception {
        for (long user = 1; user <= 3; user++) {
            stop(user, "poi:13", "REPLACED", "closed", 10);
            stop(user, "poi:11", "REPLACED", "closed", 120); // 석 달이 지난 휴무 기록
            stop(user, "poi:12", "VISITED", null, 400);      // 1년이 지난 기록
            stop(user, "우리 집", "VISITED", null, 1);
            stop(user, "poi:99999999999999999999", "VISITED", null, 1);
            stop(user, "curated:seoul:2", "VISITED", null, 1);
        }
        assertThat(outcomes()).containsExactly(
                new PlaceOutcome("curated:seoul:2", null, 3, 0, 0), new PlaceOutcome("poi:13", null, 0, 0, 3));
    }

    @Test
    void recordsFromBeforeTheNoticeAreNotCounted() throws Exception {
        OffsetDateTime since = OffsetDateTime.now().minusDays(2);
        for (long user = 1; user <= 3; user++) stop(user, "poi:11", "VISITED", null, 0);
        sql("UPDATE trip SET created_at = CURRENT_TIMESTAMP - INTERVAL '3 days'"); // 안내 전에 만든 여행
        for (long user = 1; user <= 3; user++) stop(user, "poi:12", "VISITED", null, 10); // 옛 여행이 뒤늦게 계정에 올라온 것
        assertThat(repository.findPlaceOutcomes(since)).isEmpty();
        for (long user = 1; user <= 3; user++) stop(user, "poi:13", "VISITED", null, 0);
        assertThat(repository.findPlaceOutcomes(since)).containsExactly(new PlaceOutcome("poi:13", null, 3, 0, 0));
    }

    @Test
    void theAnswerHoldsOnlyPlaceNumbers() throws Exception {
        for (long user = 1; user <= 3; user++) stop(user, "poi:11", "VISITED", null, 0);
        String body = MockMvcBuilders.standaloneSetup(new VerifiedVisitCatalogController(service)).build()
                .perform(get("/api/v1/tour/recommendation-catalog/outcomes"))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.data.length()").value(1)).andExpect(jsonPath("$.data[0].visited").value(3))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(body).doesNotContain("메모", "비밀 여행", "user", "trip");
    }
}
