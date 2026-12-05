package com.domain.kride.domain.tour.travelops.repository;

import com.domain.kride.domain.tour.travelops.dto.MinecraftLinkDtos.LinkRow;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** 마인크래프트 연결(user_minecraft_link). */
@Repository
public class MinecraftLinkRepository {
    private static final String COLUMNS = "user_sqno, link_code, code_expires_at, player_uuid, player_name, linked_at";
    private static final RowMapper<LinkRow> ROW = (rs, n) -> new LinkRow(rs.getLong("user_sqno"), rs.getString("link_code"),
            ms(rs.getTimestamp("code_expires_at")), rs.getString("player_uuid"), rs.getString("player_name"), ms(rs.getTimestamp("linked_at")));

    private final NamedParameterJdbcTemplate jdbc;

    public MinecraftLinkRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

    private static Long ms(Timestamp t) { return t == null ? null : t.getTime(); }

    private Optional<LinkRow> one(String where, Map<String, ?> params) {
        List<LinkRow> rows = jdbc.query("SELECT " + COLUMNS + " FROM user_minecraft_link WHERE " + where, params, ROW);
        return rows.stream().findFirst();
    }

    public Optional<LinkRow> findByUser(long user) { return one("user_sqno=:user", Map.of("user", user)); }

    /** 코드를 확인하는 동안 다른 요청이 같은 코드를 쓰지 못하게 줄을 잠근다. */
    public Optional<LinkRow> findByCodeForUpdate(String code) { return one("link_code=:code FOR UPDATE", Map.of("code", code)); }

    public Optional<LinkRow> findByPlayer(String playerUuid) { return one("player_uuid=:player", Map.of("player", playerUuid)); }

    /** 새 연결 코드를 적는다. 줄이 없으면 만든다. 다른 사람이 같은 코드를 쓰고 있으면 DuplicateKeyException. */
    public void saveCode(long user, String code, long expiresAtMs) {
        jdbc.update("""
                INSERT INTO user_minecraft_link(user_sqno, link_code, code_expires_at) VALUES (:user, :code, :at)
                ON CONFLICT (user_sqno) DO UPDATE SET link_code=EXCLUDED.link_code, code_expires_at=EXCLUDED.code_expires_at
                """, new MapSqlParameterSource().addValue("user", user).addValue("code", code).addValue("at", new Timestamp(expiresAtMs)));
    }

    /** 이 게임 계정이 다른 KRIDE 계정에 이어져 있으면 그 연결을 푼다. */
    public void releasePlayer(String playerUuid, long exceptUser) {
        jdbc.update("""
                UPDATE user_minecraft_link SET player_uuid=NULL, player_name=NULL, linked_at=NULL
                WHERE player_uuid=:player AND user_sqno<>:user
                """, Map.of("player", playerUuid, "user", exceptUser));
    }

    /** 게임 계정을 잇고 쓴 코드를 지운다. */
    public void link(long user, String playerUuid, String playerName, long nowMs) {
        jdbc.update("""
                UPDATE user_minecraft_link SET player_uuid=:player, player_name=:name, linked_at=:at, link_code=NULL, code_expires_at=NULL
                WHERE user_sqno=:user
                """, new MapSqlParameterSource().addValue("user", user).addValue("player", playerUuid).addValue("name", playerName)
                .addValue("at", new Timestamp(nowMs)));
    }

    public void delete(long user) {
        jdbc.update("DELETE FROM user_minecraft_link WHERE user_sqno=:user", Map.of("user", user));
    }
}
