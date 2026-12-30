package com.domain.kride.domain.content;

import com.domain.kride.domain.query.domain.QueryMaster;
import com.domain.kride.domain.query.service.QueryParameterPolicy;
import com.domain.kride.domain.user.domain.User;
import com.domain.kride.global.security.CustomUserDetails;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** 실제 마이그레이션을 버리는 PostgreSQL DB에 적용하고, 저장된 조회문 그대로 비공개 글을 읽어 본다. */
@EnabledIfEnvironmentVariable(named = "F6_POSTGRES_URL", matches = ".+/f6_contract")
@DisplayName("GET_CONTENT_DETAIL: 비공개 글은 작성자만 읽는다")
class ContentDetailPrivacyPostgresTest {

    private static NamedParameterJdbcTemplate jdbc;
    private static QueryMaster query;
    private static long owner, other, privateId, publicId;

    @BeforeAll
    static void migrate() {
        String base = System.getenv("F6_POSTGRES_URL");
        String database = "content_" + UUID.randomUUID().toString().replace("-", "");
        new JdbcTemplate(new DriverManagerDataSource(base, "f6_test", "f6_test_only"))
                .execute("CREATE DATABASE " + database);
        var dataSource = new DriverManagerDataSource(
                base.substring(0, base.lastIndexOf('/') + 1) + database, "f6_test", "f6_test_only");
        Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").load().migrate();

        jdbc = new NamedParameterJdbcTemplate(dataSource);
        Map<String, Object> row = jdbc.queryForMap(
                "SELECT query_text, required_params::text AS required, param_mapping::text AS mapping "
                        + "FROM query_master WHERE sql_key = 'GET_CONTENT_DETAIL'", Map.of());
        query = mock(QueryMaster.class);
        when(query.getQueryText()).thenReturn((String) row.get("query_text"));
        when(query.getRequiredParams()).thenReturn((String) row.get("required"));
        when(query.getParamMapping()).thenReturn((String) row.get("mapping"));

        owner = member("owner");
        other = member("other");
        privateId = content(true);
        publicId = content(false);
    }

    private static long member(String id) {
        return jdbc.queryForObject("INSERT INTO users(user_id, email, role, del_yn, verify_yn, social_type) "
                        + "VALUES (:id, :id || '@example.test', 'ROLE_USER', 'N', 'Y', 'N') RETURNING user_sqno",
                Map.of("id", id), Long.class);
    }

    private static long content(boolean isPrivate) {
        return jdbc.queryForObject("INSERT INTO content(user_sqno, user_id, title, content, del_yn, is_private) "
                        + "VALUES (:owner, 'owner', '제목', '본문', 'N', :private) RETURNING content_id",
                Map.of("owner", owner, "private", isPrivate), Long.class);
    }

    private static List<Map<String, Object>> read(long contentId, Long userSqno) {
        CustomUserDetails principal = userSqno == null ? null
                : new CustomUserDetails(User.builder().userSqno(userSqno).role("ROLE_USER").build());
        var validated = new QueryParameterPolicy(new ObjectMapper())
                .validate(query, new HashMap<>(Map.of("contentId", String.valueOf(contentId))), principal);
        return jdbc.queryForList(query.getQueryText(), validated.parameters());
    }

    @Test
    void ownerReadsOwnPrivateContent() {
        assertThat(read(privateId, owner)).hasSize(1);
    }

    @Test
    void otherMemberReadsOnlyPublicContent() {
        assertThat(read(privateId, other)).isEmpty();
        assertThat(read(publicId, other)).hasSize(1);
    }

    @Test
    void anonymousIsRejected() {
        assertThatThrownBy(() -> read(privateId, null))
                .isInstanceOfSatisfying(QueryParameterPolicy.PolicyException.class,
                        e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED));
    }
}
