package com.domain.kride.domain.tour.domain;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.List;

/** Reads the verified visit catalog view used by the recommendation pipeline. */
@Repository
public class VerifiedVisitCatalogJdbcRepository {

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public VerifiedVisitCatalogJdbcRepository(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    public List<JsonNode> findAllPayloads() {
        return read("SELECT payload::text FROM verified_visit_catalog ORDER BY poi_sqno");
    }

    /** PENDING visit hours. Used only when the user explicitly accepts unverified conditions. */
    public List<JsonNode> findPendingPayloads() {
        return read("SELECT payload::text FROM pending_visit_catalog ORDER BY poi_sqno");
    }

    /**
     * 여행 기록(trip_stop)을 장소별로 센다. 메모·여행·회원 정보는 꺼내지 않는다.
     * <ul>
     *   <li>한 사람이 여러 번 적어도 1명이고, 3명이 안 되는 숫자는 0으로 바꾼다(누구 기록인지 짐작하지 못하게).</li>
     *   <li>PLANNED 는 세지 않는다: 누르지 않은 것은 "안 갔다"가 아니라 "모른다"이다.</li>
     *   <li>비·웨이팅 때문에 바꾼 것은 장소 탓이 아니라서 건너뜀에 넣지 않는다.</li>
     *   <li>place_key 는 화면마다 poi:번호, tour:contentId, contentId 로 다르게 들어온다.
     *       우리 장소 표에 없는 값은 돌려주지 않는다.</li>
     *   <li>since 뒤에 만든, 그날 이후의 여행만 센다. 손님으로 남긴 옛 기록은 로그인할 때 올라오며
     *       created_at 이 새로 찍히므로 여행 날짜도 함께 본다.</li>
     * </ul>
     */
    public List<PlaceOutcome> findPlaceOutcomes(OffsetDateTime since) {
        return jdbc.query("""
            WITH stop AS (
                SELECT t.user_sqno, s.status, s.reason, t.travel_date,
                       COALESCE('poi:' || COALESCE(by_id.poi_sqno, by_content.poi_sqno),
                                CASE WHEN s.place_key ~ '^curated:seoul:[1-9][0-9]*$' THEN s.place_key END) AS id,
                       COALESCE(by_id.content_id, by_content.content_id) AS content_id
                FROM trip_stop s
                JOIN trip t ON t.trip_id = s.trip_id
                LEFT JOIN tour_poi by_id
                       ON by_id.poi_sqno = CASE WHEN s.place_key ~ '^poi:[1-9][0-9]{0,17}$'
                                                THEN substring(s.place_key FROM 5)::bigint END
                LEFT JOIN tour_poi by_content
                       ON by_content.content_id = CASE WHEN s.place_key LIKE 'tour:%'
                                                       THEN substring(s.place_key FROM 6) ELSE s.place_key END
                WHERE s.status <> 'PLANNED'
                  AND t.travel_date BETWEEN CURRENT_DATE - 365 AND CURRENT_DATE + 1
                  AND t.created_at >= (?::timestamptz)::timestamp
                  AND t.travel_date >= (?::timestamptz AT TIME ZONE 'Asia/Seoul')::date
            ), counted AS (
                SELECT id, max(content_id) AS content_id,
                       count(DISTINCT user_sqno) FILTER (WHERE status = 'VISITED') AS visited,
                       count(DISTINCT user_sqno) FILTER (WHERE status IN ('SKIPPED', 'REPLACED')
                           AND COALESCE(reason, 'other') = 'other') AS skipped,
                       count(DISTINCT user_sqno) FILTER (WHERE status IN ('SKIPPED', 'REPLACED')
                           AND reason = 'closed' AND travel_date >= CURRENT_DATE - 90) AS closed
                FROM stop GROUP BY id
            )
            SELECT id, content_id,
                   CASE WHEN visited >= 3 THEN visited ELSE 0 END AS visited,
                   CASE WHEN skipped >= 3 THEN skipped ELSE 0 END AS skipped,
                   CASE WHEN closed >= 3 THEN closed ELSE 0 END AS closed
            FROM counted
            WHERE GREATEST(visited, skipped, closed) >= 3
              AND id IS NOT NULL
            ORDER BY id
            """,
            (rs, n) -> new PlaceOutcome(rs.getString("id"), rs.getString("content_id"),
                    rs.getInt("visited"), rs.getInt("skipped"), rs.getInt("closed")),
            since.toString(), since.toString());
    }

    private List<JsonNode> read(String sql) {
        return jdbc.query(sql,
            (rs, n) -> {
                try { return mapper.readTree(rs.getString(1)); }
                catch (Exception ex) { throw new IllegalStateException("Invalid visit catalog", ex); }
            });
    }
}
