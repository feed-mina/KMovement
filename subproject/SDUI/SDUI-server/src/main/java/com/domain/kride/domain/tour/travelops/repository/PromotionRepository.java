package com.domain.kride.domain.tour.travelops.repository;

import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.AdminClaim;
import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.Claim;
import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.Promotion;
import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.PromotionRequest;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static com.domain.kride.domain.tour.travelops.repository.TravelPlaceRepository.toLocal;

/** 쿠폰·샘플(promotion)과 받은 기록(promotion_claim). */
@Repository
public class PromotionRepository {
    private static final String COLUMNS = "promotion_id, kind, title, partner_name, benefit, how_to_use, starts_at, ends_at, total_qty, remaining_qty, status";
    private static final RowMapper<Promotion> PROMOTION = (rs, n) -> new Promotion(rs.getLong("promotion_id"), rs.getString("kind"),
            rs.getString("title"), rs.getString("partner_name"), rs.getString("benefit"), rs.getString("how_to_use"),
            rs.getDate("starts_at").toLocalDate(), rs.getDate("ends_at").toLocalDate(), rs.getInt("total_qty"),
            rs.getInt("remaining_qty"), rs.getString("status"));
    private static final RowMapper<Claim> CLAIM = (rs, n) -> new Claim(rs.getLong("claim_id"), rs.getLong("promotion_id"),
            rs.getString("status"), toLocal(rs.getTimestamp("claimed_at")), toLocal(rs.getTimestamp("processed_at")));

    private final NamedParameterJdbcTemplate jdbc;

    public PromotionRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

    /** 혜택함에 보이는 것: 켜짐·기간 안·안 지움. 다 나간 것도 '마감'으로 보여 주려고 수량은 따지지 않는다. */
    public List<Promotion> livePromotions() {
        return jdbc.query("SELECT " + COLUMNS + """
                 FROM promotion WHERE status='ACTIVE' AND deleted_at IS NULL
                  AND CURRENT_DATE BETWEEN starts_at AND ends_at
                ORDER BY ends_at, promotion_id
                """, Map.of(), PROMOTION);
    }

    public List<Promotion> allPromotions() {
        return jdbc.query("SELECT " + COLUMNS + " FROM promotion WHERE deleted_at IS NULL ORDER BY created_at DESC, promotion_id DESC",
                Map.of(), PROMOTION);
    }

    public Optional<Promotion> find(long id) {
        return jdbc.query("SELECT " + COLUMNS + " FROM promotion WHERE promotion_id=:id AND deleted_at IS NULL",
                Map.of("id", id), PROMOTION).stream().findFirst();
    }

    public long insert(PromotionRequest r, String status, long admin) {
        return jdbc.queryForObject("""
                INSERT INTO promotion(kind, title, partner_name, benefit, how_to_use, starts_at, ends_at, total_qty, remaining_qty, status, created_by)
                VALUES (:kind, :title, :partner, :benefit, :how, :starts, :ends, :qty, :qty, :status, :admin)
                RETURNING promotion_id
                """, params(r, status).addValue("admin", admin), Long.class);
    }

    /** 총 수량을 바꾸면 이미 나간 만큼(총-남은)을 빼고 남은 수량을 다시 계산한다. 이미 나간 것보다 적게는 못 줄인다. */
    public int update(long id, PromotionRequest r, String status) {
        return jdbc.update("""
                UPDATE promotion SET kind=:kind, title=:title, partner_name=:partner, benefit=:benefit, how_to_use=:how,
                    starts_at=:starts, ends_at=:ends, status=:status,
                    remaining_qty = :qty - (total_qty - remaining_qty), total_qty=:qty
                WHERE promotion_id=:id AND deleted_at IS NULL AND :qty >= (total_qty - remaining_qty)
                """, params(r, status).addValue("id", id));
    }

    public int softDelete(long id) {
        return jdbc.update("UPDATE promotion SET deleted_at=CURRENT_TIMESTAMP, status='PAUSED' WHERE promotion_id=:id AND deleted_at IS NULL",
                Map.of("id", id));
    }

    private MapSqlParameterSource params(PromotionRequest r, String status) {
        return new MapSqlParameterSource().addValue("kind", r.kind()).addValue("title", r.title())
                .addValue("partner", r.partnerName()).addValue("benefit", r.benefit())
                .addValue("how", r.howToUse() == null ? "" : r.howToUse()).addValue("starts", r.startsAt())
                .addValue("ends", r.endsAt()).addValue("qty", r.totalQty()).addValue("status", status);
    }

    /** 남은 수량이 있을 때만 1 뺀다. 동시에 눌러도 행 잠금 때문에 수량 밑으로 나가지 않는다. */
    public boolean takeOne(long id) {
        return jdbc.update("""
                UPDATE promotion SET remaining_qty=remaining_qty-1
                WHERE promotion_id=:id AND remaining_qty>0 AND status='ACTIVE' AND deleted_at IS NULL
                  AND CURRENT_DATE BETWEEN starts_at AND ends_at
                """, Map.of("id", id)) == 1;
    }

    /** 같은 사람이 이미 받았으면 0 을 돌려준다. */
    public int insertClaim(long promotionId, long user, String status) {
        return jdbc.update("""
                INSERT INTO promotion_claim(promotion_id, user_sqno, status) VALUES (:id, :user, :status)
                ON CONFLICT (promotion_id, user_sqno) DO NOTHING
                """, Map.of("id", promotionId, "user", user, "status", status));
    }

    public Optional<Claim> claimOf(long promotionId, long user) {
        return jdbc.query("SELECT claim_id, promotion_id, status, claimed_at, processed_at FROM promotion_claim WHERE promotion_id=:id AND user_sqno=:user",
                Map.of("id", promotionId, "user", user), CLAIM).stream().findFirst();
    }

    public List<Claim> claimsOf(long user) {
        return jdbc.query("SELECT claim_id, promotion_id, status, claimed_at, processed_at FROM promotion_claim WHERE user_sqno=:user ORDER BY claimed_at DESC",
                Map.of("user", user), CLAIM);
    }

    /** 쿠폰을 쓴 것은 본인이 표시한다(ISSUED → USED). */
    public int markUsed(long promotionId, long user) {
        return jdbc.update("""
                UPDATE promotion_claim SET status='USED', processed_at=CURRENT_TIMESTAMP
                WHERE promotion_id=:id AND user_sqno=:user AND status='ISSUED'
                """, Map.of("id", promotionId, "user", user));
    }

    public List<AdminClaim> adminClaims(String status) {
        String where = status == null ? "" : " WHERE c.status=:status";
        return jdbc.query("""
                SELECT c.claim_id, c.promotion_id, p.title, p.kind, c.user_sqno, c.status, c.claimed_at, c.processed_at
                FROM promotion_claim c JOIN promotion p ON p.promotion_id=c.promotion_id
                """ + where + " ORDER BY c.claimed_at DESC LIMIT 200",
                new MapSqlParameterSource().addValue("status", status), (rs, n) -> new AdminClaim(rs.getLong("claim_id"),
                        rs.getLong("promotion_id"), rs.getString("title"), rs.getString("kind"), rs.getLong("user_sqno"),
                        rs.getString("status"), toLocal(rs.getTimestamp("claimed_at")), toLocal(rs.getTimestamp("processed_at"))));
    }

    public Optional<String> claimKind(long claimId) {
        return jdbc.query("SELECT p.kind FROM promotion_claim c JOIN promotion p ON p.promotion_id=c.promotion_id WHERE c.claim_id=:id",
                Map.of("id", claimId), (rs, n) -> rs.getString(1)).stream().findFirst();
    }

    /** 샘플 신청 처리: from 상태일 때만 to 로. 이미 처리된 걸 두 번 바꾸지 않는다. */
    public int moveClaim(long claimId, List<String> from, String to, long admin) {
        return jdbc.update("""
                UPDATE promotion_claim SET status=:to, processed_by=:admin, processed_at=CURRENT_TIMESTAMP
                WHERE claim_id=:id AND status IN (:from)
                """, new MapSqlParameterSource().addValue("to", to).addValue("admin", admin).addValue("id", claimId).addValue("from", from));
    }

    /** 반려한 샘플은 수량을 되돌린다. */
    public void giveBack(long claimId) {
        jdbc.update("""
                UPDATE promotion SET remaining_qty=LEAST(total_qty, remaining_qty+1)
                WHERE promotion_id=(SELECT promotion_id FROM promotion_claim WHERE claim_id=:id)
                """, Map.of("id", claimId));
    }
}
