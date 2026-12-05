package com.domain.kride.domain.tour.travelops.repository;

import com.domain.kride.domain.tour.travelops.dto.PhotoBlockDtos.PhotoBlock;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.util.List;
import java.util.Map;

/** 사진 블록(user_photo_block). 모든 조회는 user_sqno 로 묶는다. */
@Repository
public class PhotoBlockRepository {
    /** model_json 안의 모양. 이름 · 번호 · 시각은 표의 칸에 따로 있다. */
    record Shape(List<Integer> size, List<String> palette, List<List<Integer>> voxels) {}

    private static final ObjectMapper JSON = new ObjectMapper();
    private final NamedParameterJdbcTemplate jdbc;

    public PhotoBlockRepository(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

    /** 한 사람의 올리기가 겹쳐도 개수 한도를 정확히 지키도록 서비스 트랜잭션 안에서 줄을 세운다. */
    public void lock(long user) {
        jdbc.queryForObject("SELECT user_sqno FROM users WHERE user_sqno=:user FOR UPDATE", Map.of("user", user), Long.class);
    }

    /** 새로 만든 것이 앞에 온다. */
    public List<PhotoBlock> list(long user) {
        return jdbc.query("""
                SELECT client_id, name, model_json, made_at
                FROM user_photo_block WHERE user_sqno=:user ORDER BY made_at DESC, photo_block_id DESC
                """, Map.of("user", user), (rs, n) -> {
            Shape shape = read(rs.getString("model_json"));
            return new PhotoBlock(rs.getString("client_id"), rs.getString("name"), shape.size(), shape.palette(), shape.voxels(),
                    rs.getTimestamp("made_at").getTime());
        });
    }

    /** 같은 번호의 블록이 이미 있으면 아무것도 바꾸지 않는다. */
    public int insertIfAbsent(long user, PhotoBlock b) {
        return jdbc.update("""
                INSERT INTO user_photo_block(user_sqno, client_id, name, model_json, made_at)
                VALUES (:user, :id, :name, :model, :at)
                ON CONFLICT (user_sqno, client_id) DO NOTHING
                """, new MapSqlParameterSource().addValue("user", user).addValue("id", b.clientId()).addValue("name", b.name())
                .addValue("model", write(new Shape(b.size(), b.palette(), b.voxels()))).addValue("at", new Timestamp(b.madeAtMs())));
    }

    public int delete(long user, List<String> clientIds) {
        if (clientIds.isEmpty()) return 0;
        return jdbc.update("DELETE FROM user_photo_block WHERE user_sqno=:user AND client_id IN (:ids)",
                new MapSqlParameterSource().addValue("user", user).addValue("ids", clientIds));
    }

    /** 새것부터 keep 개만 남기고 나머지를 지운다. 지운 줄 수를 돌려준다. */
    public int trim(long user, int keep) {
        return jdbc.update("""
                DELETE FROM user_photo_block WHERE user_sqno=:user AND photo_block_id NOT IN (
                    SELECT photo_block_id FROM user_photo_block WHERE user_sqno=:user
                    ORDER BY made_at DESC, photo_block_id DESC LIMIT :keep)
                """, new MapSqlParameterSource().addValue("user", user).addValue("keep", keep));
    }

    static String write(Shape shape) {
        try {
            return JSON.writeValueAsString(shape);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Photo block could not be written", e);
        }
    }

    static Shape read(String json) {
        try {
            return JSON.readValue(json, new TypeReference<Shape>() {});
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Stored photo block is not readable", e);
        }
    }
}
