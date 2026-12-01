package com.domain.kride.domain.tour.travelops.repository;

import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.AdRequest;
import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.AdminAd;
import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.BookingClickRequest;
import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.BookingStats;
import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.LiveAd;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static com.domain.kride.domain.tour.travelops.repository.TravelPlaceRepository.toLocal;

/** 광고 칸(b2b_exposure_slot 확장)과 예약 이동 기록(booking_click). */
@Repository
public class TravelAdRepository {
    private final NamedParameterJdbcTemplate jdbc;

    public TravelAdRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

    /** 자리에 지금 켜진 광고 1개: 켜짐(ACTIVE)·안 지움·기간 안, priority 큰 것 먼저. */
    public Optional<LiveAd> liveAd(String placement) {
        return jdbc.query("""
                SELECT s.slot_id, s.placement, s.ad_type, s.title, s.body, s.cta, s.destination_url, s.image_url,
                       COALESCE(s.advertiser_name, p.partner_name) advertiser, s.priority, s.starts_at, s.ends_at
                FROM b2b_exposure_slot s LEFT JOIN b2b_partner p ON p.partner_id=s.partner_id
                WHERE s.placement=:placement AND s.status='ACTIVE' AND s.deleted_at IS NULL
                  AND s.destination_url IS NOT NULL
                  AND (s.starts_at IS NULL OR s.starts_at<=CURRENT_TIMESTAMP)
                  AND (s.ends_at IS NULL OR s.ends_at>=CURRENT_TIMESTAMP)
                ORDER BY s.priority DESC, s.approved_at DESC NULLS LAST, s.slot_id DESC
                LIMIT 1
                """, Map.of("placement", placement), (rs, n) -> new LiveAd(rs.getLong("slot_id"), rs.getString("placement"),
                rs.getString("ad_type"), rs.getString("title"), rs.getString("body"), rs.getString("cta"),
                rs.getString("destination_url"), rs.getString("image_url"), rs.getString("advertiser"), rs.getInt("priority"),
                toLocal(rs.getTimestamp("starts_at")), toLocal(rs.getTimestamp("ends_at")))).stream().findFirst();
    }

    public List<AdminAd> adminAds() {
        return jdbc.query("""
                SELECT s.slot_id, s.title, s.status, s.ad_type, s.placement, s.body, s.cta, s.destination_url, s.image_url,
                       COALESCE(s.advertiser_name, p.partner_name) advertiser, s.priority, s.starts_at, s.ends_at,
                       COUNT(e.event_id) FILTER (WHERE e.event_type='IMPRESSION') impressions,
                       COUNT(e.event_id) FILTER (WHERE e.event_type='CLICK') clicks
                FROM b2b_exposure_slot s
                LEFT JOIN b2b_partner p ON p.partner_id=s.partner_id
                LEFT JOIN b2b_slot_event e ON e.slot_id=s.slot_id
                WHERE s.deleted_at IS NULL
                GROUP BY s.slot_id, p.partner_name
                ORDER BY s.created_at DESC, s.slot_id DESC
                """, Map.of(), (rs, n) -> new AdminAd(rs.getLong("slot_id"), rs.getString("title"), rs.getString("status"),
                rs.getString("ad_type"), rs.getString("placement"), rs.getString("body"), rs.getString("cta"),
                rs.getString("destination_url"), rs.getString("image_url"), rs.getString("advertiser"), rs.getInt("priority"),
                toLocal(rs.getTimestamp("starts_at")), toLocal(rs.getTimestamp("ends_at")), rs.getLong("impressions"), rs.getLong("clicks")));
    }

    private MapSqlParameterSource params(AdRequest r, String status) {
        return new MapSqlParameterSource().addValue("title", r.title()).addValue("type", r.adType())
                .addValue("placement", r.placement()).addValue("body", r.body()).addValue("cta", r.cta())
                .addValue("href", r.href()).addValue("image", r.imageUrl()).addValue("advertiser", r.advertiser())
                .addValue("priority", r.priority() == null ? 0 : r.priority())
                .addValue("starts", r.startsAt()).addValue("ends", r.endsAt()).addValue("status", status);
    }

    /** 관리자가 직접 등록하는 광고. slot_key 는 자리 이름으로 채운다(기존 칸 필수). */
    public long insertAd(AdRequest r, String status, long admin) {
        return jdbc.queryForObject("""
                INSERT INTO b2b_exposure_slot(partner_id, slot_key, title, destination_url, status, starts_at, ends_at,
                    ad_type, placement, body, cta, image_url, advertiser_name, priority, approved_by, approved_at)
                VALUES (NULL, :placement, :title, :href, :status, :starts, :ends,
                    :type, :placement, :body, :cta, :image, :advertiser, :priority,
                    CASE WHEN :status='ACTIVE' THEN :admin END, CASE WHEN :status='ACTIVE' THEN CURRENT_TIMESTAMP END)
                RETURNING slot_id
                """, params(r, status).addValue("admin", admin), Long.class);
    }

    public int updateAd(long slotId, AdRequest r, String status) {
        return jdbc.update("""
                UPDATE b2b_exposure_slot SET title=:title, destination_url=:href, status=:status, starts_at=:starts, ends_at=:ends,
                    ad_type=:type, placement=:placement, slot_key=COALESCE(:placement, slot_key), body=:body, cta=:cta,
                    image_url=:image, advertiser_name=COALESCE(:advertiser, advertiser_name), priority=:priority
                WHERE slot_id=:id AND deleted_at IS NULL
                """, params(r, status).addValue("id", slotId));
    }

    public int softDeleteAd(long slotId) {
        return jdbc.update("UPDATE b2b_exposure_slot SET deleted_at=CURRENT_TIMESTAMP, status='PAUSED' WHERE slot_id=:id AND deleted_at IS NULL",
                Map.of("id", slotId));
    }

    public void insertBookingClick(BookingClickRequest r, Long user) {
        jdbc.update("""
                INSERT INTO booking_click(place_key, category, source, slot_id, user_sqno, session_key)
                VALUES (:key, :category, :source,
                    (SELECT slot_id FROM b2b_exposure_slot WHERE slot_id=:slot AND deleted_at IS NULL), :user, :session)
                """, new MapSqlParameterSource().addValue("key", r.placeKey()).addValue("category", r.category())
                .addValue("source", r.source()).addValue("slot", r.slotId()).addValue("user", user)
                .addValue("session", r.sessionKey()));
    }

    /** owner 가 null 이면 전체(관리자), 있으면 그 파트너 광고 칸에서 넘어간 이동만. */
    public BookingStats bookingStats(Long owner) {
        String where = owner == null ? "" : """
                WHERE b.slot_id IN (SELECT s.slot_id FROM b2b_exposure_slot s JOIN b2b_partner p ON p.partner_id=s.partner_id
                                    WHERE p.owner_user_sqno=:owner)
                """;
        return jdbc.queryForObject("""
                SELECT COUNT(*) total,
                       COUNT(*) FILTER (WHERE category='STAY') stay,
                       COUNT(*) FILTER (WHERE category='TOUR') tour,
                       COUNT(*) FILTER (WHERE category='TRANSPORT') transport,
                       COUNT(*) FILTER (WHERE converted_at IS NOT NULL) converted
                FROM booking_click b
                """ + where, new MapSqlParameterSource().addValue("owner", owner), (rs, n) -> new BookingStats(
                rs.getLong("total"), rs.getLong("stay"), rs.getLong("tour"), rs.getLong("transport"), rs.getLong("converted")));
    }
}
