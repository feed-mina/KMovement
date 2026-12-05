package com.domain.kride.domain.tour.travelops.repository;

import com.domain.kride.domain.tour.travelops.dto.BlockSouvenirDtos.BlockSouvenir;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.util.List;
import java.util.Map;

/** 받은 블록 기록(user_block_souvenir). 모든 조회는 user_sqno 로 묶는다. */
@Repository
public class BlockSouvenirRepository {
    private final NamedParameterJdbcTemplate jdbc;

    public BlockSouvenirRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

    /** 한 사람의 올리기가 겹쳐도 개수 한도를 정확히 세도록 서비스 트랜잭션 안에서 줄을 세운다. */
    public void lock(long user) {
        jdbc.queryForObject("SELECT user_sqno FROM users WHERE user_sqno=:user FOR UPDATE", Map.of("user", user), Long.class);
    }

    public List<BlockSouvenir> list(long user) {
        return jdbc.query("""
                SELECT place_key, block_id, title, collected_at, verified_by
                FROM user_block_souvenir WHERE user_sqno=:user ORDER BY collected_at, souvenir_id
                """, Map.of("user", user), (rs, n) -> new BlockSouvenir(rs.getString("place_key"), rs.getString("block_id"),
                rs.getString("title"), rs.getTimestamp("collected_at").getTime(), rs.getString("verified_by")));
    }

    public int count(long user) {
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM user_block_souvenir WHERE user_sqno=:user", Map.of("user", user), Integer.class);
        return count == null ? 0 : count;
    }

    /** 같은 장소의 블록을 이미 받았으면 아무것도 바꾸지 않는다(처음 받은 기록이 남는다). 새로 넣은 줄 수를 돌려준다. */
    public int insertIfAbsent(long user, BlockSouvenir s) {
        return jdbc.update("""
                INSERT INTO user_block_souvenir(user_sqno, place_key, block_id, title, collected_at, verified_by)
                VALUES (:user, :key, :block, :title, :at, :verified)
                ON CONFLICT (user_sqno, place_key) DO NOTHING
                """, new MapSqlParameterSource().addValue("user", user).addValue("key", s.placeKey())
                .addValue("block", s.blockId()).addValue("title", s.title())
                .addValue("at", new Timestamp(s.collectedAtMs())).addValue("verified", s.verifiedBy()));
    }
}
