package com.domain.kride.domain.tour.travelops.repository;

import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.SavedPlace;
import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.Trip;
import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.TripStop;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 저장 장소(user_saved_place)와 여행 기록(trip, trip_stop). 모든 조회는 user_sqno 로 묶는다. */
@Repository
public class TravelPlaceRepository {
    private final NamedParameterJdbcTemplate jdbc;

    public TravelPlaceRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

    /** Serialize concurrent saved-place mutations for one user inside the service transaction. */
    public void lockSavedPlaces(long user) {
        jdbc.queryForObject("SELECT user_sqno FROM users WHERE user_sqno=:user FOR UPDATE", Map.of("user", user), Long.class);
    }

    public List<SavedPlace> savedPlaces(long user) {
        return jdbc.query("""
                SELECT place_key, title, addr, lat, lng, area_code, content_type_id, created_at
                FROM user_saved_place WHERE user_sqno=:user ORDER BY created_at, saved_place_id
                """, Map.of("user", user), (rs, n) -> new SavedPlace(rs.getString("place_key"), rs.getString("title"),
                rs.getString("addr"), rs.getDouble("lat"), rs.getDouble("lng"), rs.getString("area_code"),
                rs.getString("content_type_id"), toLocal(rs.getTimestamp("created_at"))));
    }

    /** 같은 장소를 다시 저장하면 이름·좌표만 새로 쓰고 저장 시각은 그대로 둔다. */
    public void upsertSavedPlace(long user, SavedPlace p) {
        jdbc.update("""
                INSERT INTO user_saved_place(user_sqno, place_key, title, addr, lat, lng, area_code, content_type_id)
                VALUES (:user, :key, :title, :addr, :lat, :lng, :area, :type)
                ON CONFLICT (user_sqno, place_key) DO UPDATE
                SET title=EXCLUDED.title, addr=EXCLUDED.addr, lat=EXCLUDED.lat, lng=EXCLUDED.lng,
                    area_code=EXCLUDED.area_code, content_type_id=EXCLUDED.content_type_id
                """, new MapSqlParameterSource().addValue("user", user).addValue("key", p.id()).addValue("title", p.title())
                .addValue("addr", p.addr()).addValue("lat", p.lat()).addValue("lng", p.lng())
                .addValue("area", p.areaCode()).addValue("type", p.contentTypeId()));
    }

    public int deleteSavedPlace(long user, String key) {
        return jdbc.update("DELETE FROM user_saved_place WHERE user_sqno=:user AND place_key=:key", Map.of("user", user, "key", key));
    }

    public int countSavedPlaces(long user) {
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM user_saved_place WHERE user_sqno=:user", Map.of("user", user), Integer.class);
        return count == null ? 0 : count;
    }

    public List<Trip> trips(long user) {
        List<Trip> heads = jdbc.query("""
                SELECT trip_id, title, travel_date, source, created_at FROM trip
                WHERE user_sqno=:user ORDER BY travel_date DESC, trip_id DESC LIMIT 50
                """, Map.of("user", user), (rs, n) -> new Trip(rs.getLong("trip_id"), rs.getString("title"),
                rs.getDate("travel_date").toLocalDate(), rs.getString("source"), toLocal(rs.getTimestamp("created_at")), new ArrayList<>()));
        if (heads.isEmpty()) return heads;
        Map<Long, Trip> byId = new LinkedHashMap<>();
        heads.forEach(t -> byId.put(t.id(), t));
        jdbc.query("""
                SELECT trip_id, place_key, title, addr, lat, lng, area_code, status, memo, replaced_by, reason, planned_time
                FROM trip_stop WHERE trip_id IN (:ids) ORDER BY trip_id, order_no
                """, Map.of("ids", byId.keySet()), rs -> {
            byId.get(rs.getLong("trip_id")).stops().add(stop(rs));
        });
        return heads;
    }

    public java.util.Optional<Trip> tripById(long user, long id) {
        var head = jdbc.query("""
                SELECT trip_id, title, travel_date, source, created_at FROM trip
                WHERE user_sqno=:user AND trip_id=:id
                """, Map.of("user", user, "id", id), (rs, n) -> new Trip(rs.getLong("trip_id"), rs.getString("title"),
                rs.getDate("travel_date").toLocalDate(), rs.getString("source"), toLocal(rs.getTimestamp("created_at")), new ArrayList<>()));
        if (head.isEmpty()) return java.util.Optional.empty();
        Trip trip = head.get(0);
        trip.stops().addAll(jdbc.query("""
                SELECT place_key, title, addr, lat, lng, area_code, status, memo, replaced_by, reason, planned_time
                FROM trip_stop WHERE trip_id=:id ORDER BY order_no
                """, Map.of("id", id), (rs, n) -> stop(rs)));
        return java.util.Optional.of(trip);
    }

    public java.util.Optional<Long> tripIdByClientKey(long user, String key) {
        return jdbc.query("SELECT trip_id FROM trip WHERE user_sqno=:user AND client_key=:key",
                Map.of("user", user, "key", key), (rs, n) -> rs.getLong(1)).stream().findFirst();
    }

    public boolean tripKeyDeleted(long user, String key) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM travel_trip_tombstone WHERE user_sqno=:user AND client_key=:key)
                """, Map.of("user", user, "key", key), Boolean.class));
    }

    public void cancelTripKey(long user, String key) {
        jdbc.update("""
                INSERT INTO travel_trip_tombstone(user_sqno, client_key) VALUES (:user, :key)
                ON CONFLICT (user_sqno, client_key) DO NOTHING
                """, Map.of("user", user, "key", key));
        jdbc.update("DELETE FROM trip WHERE user_sqno=:user AND client_key=:key", Map.of("user", user, "key", key));
    }

    public void cancelTripId(long user, long id) {
        jdbc.update("""
                INSERT INTO travel_trip_tombstone(user_sqno, client_key)
                SELECT user_sqno, client_key FROM trip WHERE user_sqno=:user AND trip_id=:id AND client_key IS NOT NULL
                ON CONFLICT (user_sqno, client_key) DO NOTHING
                """, Map.of("user", user, "id", id));
        deleteTrip(user, id);
    }

    public boolean ownsTrip(long user, long tripId) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM trip WHERE trip_id=:id AND user_sqno=:user",
                Map.of("id", tripId, "user", user), Integer.class);
        return n != null && n > 0;
    }

    public long insertTrip(long user, Trip trip) { return insertTrip(user, trip, null); }

    public long insertTrip(long user, Trip trip, String clientKey) {
        Long id = jdbc.queryForObject("""
                INSERT INTO trip(user_sqno, title, travel_date, source, client_key) VALUES (:user, :title, :date, :source, :clientKey) RETURNING trip_id
                """, new MapSqlParameterSource().addValue("user", user).addValue("title", trip.title())
                .addValue("date", trip.travelDate()).addValue("source", trip.source()).addValue("clientKey", clientKey), Long.class);
        replaceStops(id, trip.stops());
        return id;
    }

    public void updateTrip(long tripId, Trip trip) {
        jdbc.update("UPDATE trip SET title=:title, travel_date=:date, source=:source, updated_at=CURRENT_TIMESTAMP WHERE trip_id=:id",
                new MapSqlParameterSource().addValue("id", tripId).addValue("title", trip.title()).addValue("date", trip.travelDate()).addValue("source", trip.source()));
        replaceStops(tripId, trip.stops());
    }

    /** 장소 목록은 통째로 바꾼다. 화면이 대체·순서 변경을 한 번에 보내기 때문이다. */
    private void replaceStops(long tripId, List<TripStop> stops) {
        jdbc.update("DELETE FROM trip_stop WHERE trip_id=:id", Map.of("id", tripId));
        int order = 0;
        for (TripStop s : stops) {
            jdbc.update("""
                    INSERT INTO trip_stop(trip_id, order_no, place_key, title, addr, lat, lng, area_code, status, memo, replaced_by, reason, planned_time)
                    VALUES (:trip, :order, :key, :title, :addr, :lat, :lng, :area, :status, :memo, :replaced, :reason, :time)
                    """, new MapSqlParameterSource().addValue("trip", tripId).addValue("order", order++)
                    .addValue("key", s.id()).addValue("title", s.title()).addValue("addr", s.addr())
                    .addValue("lat", s.lat()).addValue("lng", s.lng()).addValue("area", s.areaCode())
                    .addValue("status", s.status()).addValue("memo", s.memo()).addValue("replaced", s.replacedBy())
                    .addValue("reason", s.reason()).addValue("time", s.plannedTime()));
        }
    }

    public int deleteTrip(long user, long tripId) {
        return jdbc.update("DELETE FROM trip WHERE trip_id=:id AND user_sqno=:user", Map.of("id", tripId, "user", user));
    }

    private static TripStop stop(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new TripStop(rs.getString("place_key"), rs.getString("title"), rs.getString("addr"), rs.getDouble("lat"),
                rs.getDouble("lng"), rs.getString("area_code"), rs.getString("status"), rs.getString("memo"),
                rs.getString("replaced_by"), rs.getString("reason"), rs.getString("planned_time"));
    }

    static java.time.LocalDateTime toLocal(Timestamp t) { return t == null ? null : t.toLocalDateTime(); }
}
