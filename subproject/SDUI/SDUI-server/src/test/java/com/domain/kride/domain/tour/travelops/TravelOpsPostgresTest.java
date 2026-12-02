package com.domain.kride.domain.tour.travelops;

import com.domain.kride.domain.admin.service.B2bPilotService;
import com.domain.kride.domain.tour.travelops.controller.TravelOpsController;
import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.*;
import com.domain.kride.domain.tour.travelops.repository.PromotionRepository;
import com.domain.kride.domain.tour.travelops.repository.TravelAdRepository;
import com.domain.kride.domain.tour.travelops.repository.TravelPlaceRepository;
import com.domain.kride.domain.tour.travelops.service.TravelOpsService;
import com.domain.kride.global.security.CustomUserDetails;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * V131 을 실제 PostgreSQL 에 적용해 보고(V77 위에), 저장 장소·광고·예약 이동·쿠폰/샘플·여행 기록 규칙을 확인한다.
 * 테스트마다 따로 만든 스키마 안에서만 움직이고 끝나면 지운다.
 */
@EnabledIfEnvironmentVariable(named = "F6_POSTGRES_URL", matches = ".+/f6_contract")
class TravelOpsPostgresTest {
    String schema;
    Connection connection;
    final List<Connection> extra = new ArrayList<>();
    TravelOpsService service;
    B2bPilotService b2b;
    TransactionTemplate tx;
    MockMvc mvc;

    Connection open() throws Exception {
        Connection c = DriverManager.getConnection(System.getenv("F6_POSTGRES_URL"), "f6_test", "f6_test_only");
        try (var s = c.createStatement()) { s.execute("SET search_path TO " + schema); }
        return c;
    }

    void sql(String value) throws Exception { try (var s = connection.createStatement()) { s.execute(value); } }

    String migration(String name) throws Exception {
        return new String(new ClassPathResource("db/migration/" + name).getInputStream().readAllBytes(), StandardCharsets.UTF_8);
    }

    TravelOpsService serviceOn(SingleConnectionDataSource ds) {
        var jdbc = new NamedParameterJdbcTemplate(ds);
        return new TravelOpsService(new TravelPlaceRepository(jdbc), new TravelAdRepository(jdbc), new PromotionRepository(jdbc));
    }

    void user(long id) {
        var principal = mock(CustomUserDetails.class);
        when(principal.getUserSqno()).thenReturn(id);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(principal, null, List.of()));
    }

    @BeforeEach
    void setup() throws Exception {
        schema = "travelops_" + Long.toHexString(System.nanoTime());
        try (Connection admin = DriverManager.getConnection(System.getenv("F6_POSTGRES_URL"), "f6_test", "f6_test_only");
             var s = admin.createStatement()) {
            s.execute("CREATE SCHEMA " + schema);
        }
        connection = open();
        sql("CREATE TABLE users(user_sqno bigint PRIMARY KEY)");
        sql("CREATE TABLE tour_poi(poi_sqno bigint PRIMARY KEY)");
        sql("INSERT INTO users SELECT generate_series(1, 10)");
        sql(migration("V77__b2b_pilot_slots.sql"));
        // 기존 파트너 신청 행 하나: V131 뒤에도 그대로 보여야 한다.
        sql("INSERT INTO b2b_partner(owner_user_sqno, partner_name) VALUES (5, '파트너 카페')");
        sql("INSERT INTO b2b_exposure_slot(partner_id, slot_key, title, destination_url, status) VALUES (1, 'EXPLORE', '옛 신청', 'https://example.com', 'PENDING')");
        sql(migration("V131__travel_ops_ads.sql"));
        sql(migration("V131__travel_ops_ads.sql")); // 두 번 돌려도 깨지지 않아야 한다(IF NOT EXISTS·DROP CONSTRAINT IF EXISTS).
        sql(migration("V132__travel_trip_idempotency.sql"));
        sql(migration("V132__travel_trip_idempotency.sql"));
        var ds = new SingleConnectionDataSource(connection, true);
        service = serviceOn(ds);
        b2b = new B2bPilotService(new JdbcTemplate(ds));
        tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
        mvc = MockMvcBuilders.standaloneSetup(new TravelOpsController(service))
                .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
        user(1);
    }

    @AfterEach
    void close() throws Exception {
        SecurityContextHolder.clearContext();
        for (Connection c : extra) c.close();
        if (connection != null) connection.close();
        try (Connection admin = DriverManager.getConnection(System.getenv("F6_POSTGRES_URL"), "f6_test", "f6_test_only");
             var s = admin.createStatement()) {
            s.execute("DROP SCHEMA " + schema + " CASCADE");
        }
    }

    @Test
    void savedPlacesAreKeptPerAccountAndImportSkipsBadRows() throws Exception {
        String body = """
                {"id":"126508","title":"경복궁","addr":"서울 종로구","lat":37.5796,"lng":126.977,"areaCode":"1","contentTypeId":"12"}""";
        mvc.perform(put("/api/v1/travel/me/saved-places").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "private, no-store"))
                .andExpect(jsonPath("$.data.length()").value(1)).andExpect(jsonPath("$.data[0].id").value("126508"));
        // 같은 장소를 다시 저장해도 한 줄.
        mvc.perform(put("/api/v1/travel/me/saved-places").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(jsonPath("$.data.length()").value(1));
        var imported = service.importPlaces(1, new SavedPlaceImport(List.of(
                new SavedPlace("holy-9", "성지 카페", null, 37.5, 127.0, null, null, null),
                new SavedPlace("bad", "좌표 없음", null, 0, 0, null, null, null),
                new SavedPlace("", "번호 없음", null, 37.5, 127.0, null, null, null))));
        assertThat(imported).extracting(SavedPlace::id).containsExactly("126508", "holy-9");
        user(2);
        mvc.perform(get("/api/v1/travel/me/sync-status").header("X-Kride-Travel-Account", "1")).andExpect(status().isConflict());
        mvc.perform(get("/api/v1/travel/me/sync-status").header("X-Kride-Travel-Account", "2"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.protocol").value(2));
        mvc.perform(get("/api/v1/travel/me/saved-places")).andExpect(jsonPath("$.data").isEmpty());
        mvc.perform(delete("/api/v1/travel/me/saved-places").param("placeKey", "126508")).andExpect(status().isOk());
        assertThat(service.savedPlaces(1)).hasSize(2);
        user(1);
        mvc.perform(delete("/api/v1/travel/me/saved-places").param("placeKey", "126508")).andExpect(jsonPath("$.data.length()").value(1));
    }

    @Test
    void adminAdsShowByPlacementPriorityAndPeriodAndOldPartnerSlotsStay() throws Exception {
        var low = new AdRequest("낮은 광고", "BANNER", "MAIN_TOP_BANNER", "본문", "보기", "/view/BENEFITS", null, "KRIDE", 1, null, null, "ACTIVE");
        var high = new AdRequest("높은 광고", "BANNER", "MAIN_TOP_BANNER", null, null, "https://partner.example.com/a", null, "제휴사", 9, null, null, "ACTIVE");
        var ended = new AdRequest("끝난 광고", "BANNER", "MAIN_TOP_BANNER", null, null, "/x", null, "KRIDE", 50,
                LocalDateTime.now().minusDays(3), LocalDateTime.now().minusDays(1), "ACTIVE");
        service.createAd(low, 3);
        long highId = service.createAd(high, 3);
        service.createAd(ended, 3);
        mvc.perform(get("/api/v1/travel/ads").param("placement", "MAIN_TOP_BANNER"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.title").value("높은 광고"))
                .andExpect(jsonPath("$.data.advertiser").value("제휴사"));
        service.deleteAd(highId);
        assertThat(service.liveAd("MAIN_TOP_BANNER")).get().extracting(LiveAd::title).isEqualTo("낮은 광고");
        assertThat(service.liveAd("MAIN_POPUP")).isEmpty();
        // 꺼 둔 광고(기본 PAUSED)는 안 나온다.
        service.createAd(new AdRequest("팝업", "POPUP", "MAIN_POPUP", null, null, "/p", null, "KRIDE", 0, null, null, null), 3);
        assertThat(service.liveAd("MAIN_POPUP")).isEmpty();
        // 위험한 링크·없는 자리·광고주 없음은 거절.
        assertThatThrownBy(() -> service.createAd(new AdRequest("x", "BANNER", "MAIN_POPUP", null, null, "javascript:alert(1)", null, "a", 0, null, null, null), 3))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.createAd(new AdRequest("x", "BANNER", "SIDEBAR", null, null, "/a", null, "a", 0, null, null, null), 3))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.createAd(new AdRequest("x", "BANNER", "MAIN_POPUP", null, null, "/a", null, null, 0, null, null, null), 3))
                .isInstanceOf(IllegalArgumentException.class);
        // 관리자 목록·기존 대시보드: 지운 것 빼고, 파트너 없는 광고와 옛 파트너 신청이 함께 보인다.
        assertThat(service.adminAds()).extracting(AdminAd::title).contains("낮은 광고", "끝난 광고", "옛 신청").doesNotContain("높은 광고");
        assertThat(b2b.dashboard(null, true).slots()).extracting(s -> s.title()).contains("낮은 광고", "옛 신청").doesNotContain("높은 광고");
        assertThat(b2b.dashboard(5L, false).slots()).extracting(s -> s.title()).containsExactly("옛 신청");
        // 지운 광고에는 노출 기록을 더 못 남긴다.
        assertThatThrownBy(() -> b2b.recordEvent(highId, "CLICK", "s1")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void bookingClicksCountForAdminAndOnlyOwnSlotsForPartner() throws Exception {
        mvc.perform(post("/api/v1/travel/booking-clicks").contentType(MediaType.APPLICATION_JSON)
                .content("{\"placeKey\":\"126508\",\"category\":\"stay\",\"source\":\"poi_detail\",\"sessionKey\":\"s\"}")).andExpect(status().isOk());
        service.recordBookingClick(new BookingClickRequest("126508", "TOUR", "trip_live", 1L, null), null);
        service.recordBookingClick(new BookingClickRequest("126508", "TRANSPORT", "trip_live", 99999L, null), null); // 없는 칸 번호는 비운다
        assertThat(service.bookingStats(null)).isEqualTo(new BookingStats(3, 1, 1, 1, 0));
        assertThat(service.bookingStats(5L).total()).isEqualTo(1);
        assertThat(service.bookingStats(6L).total()).isZero();
        assertThatThrownBy(() -> service.recordBookingClick(new BookingClickRequest("1", "HOTEL", "x", null, null), null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    PromotionRequest promo(String kind, int qty) {
        return new PromotionRequest(kind, kind + " 혜택", "카페", "10%", "계산할 때 보여 주세요",
                LocalDate.now().minusDays(1), LocalDate.now().plusDays(7), qty, "ACTIVE");
    }

    @Test
    void couponIsIssuedOncePerPersonAndStopsAtZero() throws Exception {
        long id = service.createPromotion(promo("COUPON", 2), 3);
        mvc.perform(post("/api/v1/travel/promotions/" + id + "/claim")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("ISSUED"));
        mvc.perform(post("/api/v1/travel/promotions/" + id + "/claim")).andExpect(status().isConflict());
        user(2);
        mvc.perform(post("/api/v1/travel/promotions/" + id + "/claim")).andExpect(status().isOk());
        user(3);
        assertThatThrownBy(() -> tx.executeWithoutResult(s -> service.claim(id, 3))).isInstanceOf(ResponseStatusException.class);
        assertThat(service.myClaims(3)).isEmpty(); // 마감이면 받은 기록도 되돌린다
        assertThat(service.livePromotions()).singleElement().extracting(Promotion::remainingQty).isEqualTo(0);
        assertThat(service.markUsed(id, 2).status()).isEqualTo("USED");
        assertThatThrownBy(() -> service.markUsed(id, 2)).isInstanceOf(IllegalArgumentException.class);
        // 이미 2개 나갔으면 총 수량을 1로 못 줄인다. 5로 늘리면 남은 3.
        assertThatThrownBy(() -> service.updatePromotion(id, promo("COUPON", 1))).isInstanceOf(IllegalArgumentException.class);
        service.updatePromotion(id, promo("COUPON", 5));
        assertThat(service.allPromotions()).singleElement().extracting(Promotion::remainingQty).isEqualTo(3);
    }

    @Test
    void lastCouponGoesToExactlyOneOfTwoPeopleAtTheSameTime() throws Exception {
        long id = service.createPromotion(promo("COUPON", 1), 3);
        var start = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        List<Future<String>> results = new ArrayList<>();
        for (long user : new long[]{4, 5}) {
            Connection c = open();
            extra.add(c);
            var ds = new SingleConnectionDataSource(c, true);
            var other = serviceOn(ds);
            var otherTx = new TransactionTemplate(new DataSourceTransactionManager(ds));
            results.add(pool.submit(() -> {
                start.await();
                try { return otherTx.execute(s -> other.claim(id, user).status()); }
                catch (ResponseStatusException e) { return "CONFLICT"; }
            }));
        }
        start.countDown();
        List<String> outcomes = new ArrayList<>();
        for (var f : results) outcomes.add(f.get(20, TimeUnit.SECONDS));
        pool.shutdown();
        assertThat(outcomes).containsExactlyInAnyOrder("ISSUED", "CONFLICT");
        assertThat(new JdbcTemplate(new SingleConnectionDataSource(connection, true))
                .queryForObject("SELECT COUNT(*) FROM promotion_claim", Integer.class)).isEqualTo(1);
    }

    @Test
    void sampleRequestsFollowApproveShipOrRejectWithStockReturned() {
        long id = service.createPromotion(promo("SAMPLE", 2), 3);
        long a = service.claim(id, 1).claimId();
        long b = service.claim(id, 2).claimId();
        assertThat(service.myClaims(1)).singleElement().extracting(Claim::status).isEqualTo("REQUESTED");
        assertThatThrownBy(() -> service.moveClaim(a, "SHIPPED", 3)).isInstanceOf(ResponseStatusException.class); // 승인 전 발송 금지
        service.moveClaim(a, "APPROVED", 3);
        service.moveClaim(a, "SHIPPED", 3);
        assertThatThrownBy(() -> service.moveClaim(a, "REJECTED", 3)).isInstanceOf(ResponseStatusException.class);
        service.moveClaim(b, "REJECTED", 3);
        assertThat(service.allPromotions()).singleElement().extracting(Promotion::remainingQty).isEqualTo(1);
        assertThat(service.adminClaims("SHIPPED")).singleElement().extracting(AdminClaim::userSqno).isEqualTo(1L);
        long coupon = service.createPromotion(promo("COUPON", 1), 3);
        long c = service.claim(coupon, 1).claimId();
        assertThatThrownBy(() -> service.moveClaim(c, "APPROVED", 3)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void tripsSaveStopStatusesAndStayPrivate() throws Exception {
        String body = """
                {"title":"성수 하루","travelDate":"2026-12-05","source":"saved","stops":[
                  {"id":"a","title":"카페","lat":37.54,"lng":127.05,"status":"PLANNED","plannedTime":"10:00"},
                  {"id":"b","title":"공원","lat":37.55,"lng":127.04}]}""";
        String created = mvc.perform(post("/api/v1/travel/me/trips").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.stops.length()").value(2))
                .andExpect(jsonPath("$.data.stops[1].status").value("PLANNED")).andReturn().getResponse().getContentAsString();
        long id = new com.fasterxml.jackson.databind.ObjectMapper().readTree(created).get("data").get("id").asLong();
        var updated = service.updateTrip(1, id, new Trip(null, "성수 하루", LocalDate.of(2026, 12, 5), "saved", null, List.of(
                new TripStop("a", "카페", null, 37.54, 127.05, null, "REPLACED", null, "옆 카페", "waiting", "10:00"),
                new TripStop("c", "옆 카페", null, 37.541, 127.051, null, "VISITED", "좋았음", null, null, null),
                new TripStop("b", "공원", null, 37.55, 127.04, null, "SKIPPED", null, null, "rain", null))));
        assertThat(updated.stops()).extracting(TripStop::status).containsExactly("REPLACED", "VISITED", "SKIPPED");
        assertThatThrownBy(() -> service.updateTrip(1, id, new Trip(null, "x", LocalDate.now(), "saved", null, List.of(
                new TripStop("a", "카페", null, 37.5, 127.0, null, "GONE", null, null, null, null))))).isInstanceOf(IllegalArgumentException.class);
        user(2);
        mvc.perform(get("/api/v1/travel/me/trips")).andExpect(jsonPath("$.data").isEmpty());
        assertThatThrownBy(() -> service.updateTrip(2, id, updated)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.deleteTrip(2, id)).isInstanceOf(IllegalArgumentException.class);
        service.deleteTrip(1, id);
        assertThat(service.trips(1)).isEmpty();
        assertThat(new JdbcTemplate(new SingleConnectionDataSource(connection, true))
                .queryForObject("SELECT COUNT(*) FROM trip_stop", Integer.class)).isZero();
    }
    @Test
    void concurrentSavedPlacesNeverExceed200() throws Exception {
        sql("INSERT INTO user_saved_place(user_sqno, place_key, title, lat, lng) SELECT 1, 'seed-' || n, 'seed', 37.5, 127 FROM generate_series(1,199) n");
        var start = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            List<Future<Boolean>> futures = new ArrayList<>();
            for (String key : List.of("one", "two")) {
                Connection c = open();
                extra.add(c);
                var ds = new SingleConnectionDataSource(c, true);
                var other = serviceOn(ds);
                var otherTx = new TransactionTemplate(new DataSourceTransactionManager(ds));
                futures.add(pool.submit(() -> {
                    start.await();
                    try {
                        otherTx.executeWithoutResult(st -> other.savePlace(1, new SavedPlace(key, key, null, 37.5, 127, null, null, null)));
                        return true;
                    } catch (IllegalArgumentException ex) { return false; }
                }));
            }
            start.countDown();
            assertThat(List.of(futures.get(0).get(20, TimeUnit.SECONDS), futures.get(1).get(20, TimeUnit.SECONDS))).containsExactlyInAnyOrder(true, false);
            assertThat(service.savedPlaces(1)).hasSize(200);
        } finally { pool.shutdownNow(); }
    }

    @Test
    void lostTripCreateResponseIsRetryableAndDeletionWins() {
        Trip t = new Trip(null, "test", LocalDate.now(), "saved", null, List.of(
                new TripStop("a", "카페", null, 37.5, 127, null, "PLANNED", null, null, null, null)));
        String key = "trip-abc-123";
        Trip first = tx.execute(st -> service.createTrip(1, t, key));
        Trip retry = tx.execute(st -> service.createTrip(1, t, key));
        assertThat(retry.id()).isEqualTo(first.id());
        assertThat(service.trips(1)).hasSize(1);
        Trip other = tx.execute(st -> service.createTrip(2, t, key));
        assertThat(other.id()).isNotEqualTo(first.id());
        tx.executeWithoutResult(st -> service.cancelTrip(1, null, key));
        tx.executeWithoutResult(st -> service.cancelTrip(1, null, key));
        assertThat(service.trips(1)).isEmpty();
        assertThat(service.trips(2)).hasSize(1);
        assertThatThrownBy(() -> tx.execute(st -> service.createTrip(1, t, key))).isInstanceOf(ResponseStatusException.class);
        tx.executeWithoutResult(st -> service.cancelTrip(1, null, "trip-later-1"));
        assertThatThrownBy(() -> tx.execute(st -> service.createTrip(1, t, "trip-later-1"))).isInstanceOf(ResponseStatusException.class);
    }

}
