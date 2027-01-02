package com.domain.kride.domain.kpop.show.repository;

import com.domain.kride.domain.kpop.show.dto.KopisShow;
import com.domain.kride.domain.kpop.show.dto.ShowForm;
import com.domain.kride.domain.kpop.show.service.ShowArtistMatcher;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** KOPIS 확인 대기함(show_intake), 받은 기록(show_intake_run), 아티스트 별명표(artist_alias)와 승인할 때 적는 공연 표(event). */
@Repository
public class ShowIntakeRepository {

    /** 확인 대기함 한 줄. */
    public record Intake(long id, String kopisId, String status, String matchLevel, String matchReason,
                         Long artistId, String artistName, String actKo, String actEn, String actNote,
                         KopisShow received, Instant receivedAt, KopisShow approved, List<String> changes,
                         String detailState, Instant missingAt, Long mergedInto, Instant decidedAt) {
    }

    /** 공연 표 한 줄(공연 한 회). */
    public record EventRow(long id, long artistId, String titleKo, String titleEn, String region, String venue, String date,
                           String description, String officialUrl, boolean open, String startTime, Integer roundNo,
                           String venueAddress, Double venueLat, Double venueLng, Integer priceMin, Integer priceMax, String priceText,
                           String ageLimit, String ticketSeller, String ticketUrl, String ticketUrlGlobal, List<ShowForm.SaleOpen> saleOpens,
                           String actKo, String actEn, String actNote, String sourceKind, String checkedOn, String kopisId) {
    }

    public record Run(long id, String startedBy, String status, Instant startedAt, Instant finishedAt, int listed, int detailed, int waiting, String message) {
    }

    public record AliasRow(long id, long artistId, String artistName, String kind, String actKo, String actEn, String actNote, String name, boolean weak) {
    }

    public record Artist(long id, String name) {
    }

    private static final String INTAKE = """
            SELECT i.*, a.name_ko AS artist_name FROM show_intake i LEFT JOIN artist a ON a.artist_id = i.artist_id
            """;
    private static final String EVENT = """
            SELECT event_id, artist_id, title_ko, title_en, region, venue, event_date, description, official_url, approved_yn, start_time, round_no,
                   venue_address, venue_lat, venue_lng, price_min, price_max, price_text, age_limit, ticket_seller, ticket_url, ticket_url_global,
                   CAST(sale_opens AS text) AS sale_opens, act_ko, act_en, act_note, source_kind, checked_on, kopis_id
            FROM event
            """;

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper json;
    private final RowMapper<Intake> intakeRow = this::intake;
    private final RowMapper<EventRow> eventRow = this::event;
    private static final RowMapper<Run> RUN = (rs, n) -> new Run(rs.getLong("run_id"), rs.getString("started_by"), rs.getString("status"),
            instant(rs, "started_at"), instant(rs, "finished_at"), rs.getInt("listed_count"), rs.getInt("detail_count"), rs.getInt("waiting_count"), rs.getString("message"));

    public ShowIntakeRepository(NamedParameterJdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp value = rs.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }

    private <T> T parse(String value, TypeReference<T> type) {
        try {
            return value == null ? null : json.readValue(value, type);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("저장한 공연 값을 읽지 못했습니다", e);
        }
    }

    private String write(Object value) {
        try {
            return value == null ? null : json.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("공연 값을 저장할 모양으로 바꾸지 못했습니다", e);
        }
    }

    private static Long number(ResultSet rs, String column) throws SQLException {
        long value = rs.getLong(column);
        return rs.wasNull() ? null : value;
    }

    private Intake intake(ResultSet rs, int n) throws SQLException {
        return new Intake(rs.getLong("intake_id"), rs.getString("kopis_id"), rs.getString("status"), rs.getString("match_level"), rs.getString("match_reason"),
                number(rs, "artist_id"), rs.getString("artist_name"), rs.getString("act_ko"), rs.getString("act_en"), rs.getString("act_note"),
                parse(rs.getString("received"), new TypeReference<>() { }), instant(rs, "received_at"), parse(rs.getString("approved"), new TypeReference<>() { }),
                parse(rs.getString("changes"), new TypeReference<>() { }), rs.getString("detail_state"), instant(rs, "missing_at"), number(rs, "merged_into"), instant(rs, "decided_at"));
    }

    private EventRow event(ResultSet rs, int n) throws SQLException {
        String time = rs.getString("start_time"), date = rs.getString("event_date"), checked = rs.getString("checked_on");
        Long round = number(rs, "round_no"), min = number(rs, "price_min"), max = number(rs, "price_max");
        return new EventRow(rs.getLong("event_id"), rs.getLong("artist_id"), rs.getString("title_ko"), rs.getString("title_en"), rs.getString("region"), rs.getString("venue"), date,
                rs.getString("description"), rs.getString("official_url"), "Y".equals(rs.getString("approved_yn")), time == null ? null : time.substring(0, 5), round == null ? null : round.intValue(),
                rs.getString("venue_address"), rs.getObject("venue_lat", Double.class), rs.getObject("venue_lng", Double.class),
                min == null ? null : min.intValue(), max == null ? null : max.intValue(), rs.getString("price_text"),
                rs.getString("age_limit"), rs.getString("ticket_seller"), rs.getString("ticket_url"), rs.getString("ticket_url_global"),
                Optional.ofNullable(parse(rs.getString("sale_opens"), new TypeReference<List<ShowForm.SaleOpen>>() { })).orElse(List.of()),
                rs.getString("act_ko"), rs.getString("act_en"), rs.getString("act_note"), rs.getString("source_kind"), checked, rs.getString("kopis_id"));
    }

    private static MapSqlParameterSource params(String name, Object value) {
        return new MapSqlParameterSource(name, value);
    }

    // ── 받은 기록 ───────────────────────────────────────────

    /** 오래 소식이 없는 받기는 서버가 꺼지면서 멈춘 것으로 본다. */
    private static final String STUCK = "status = 'RUNNING' AND alive_at < now() - INTERVAL '5 minutes'";
    private static final String STUCK_MESSAGE = "서버가 다시 켜지면서 멈췄어요. 다시 받아 오기를 눌러 주세요.";

    /** 새로 받기 시작했다고 적는다. 이미 받는 중이면 빈 값. */
    public Optional<Long> startRun(String startedBy, Long actor) {
        jdbc.update("UPDATE show_intake_run SET status = 'FAILED', finished_at = now(), message = :message WHERE " + STUCK, params("message", STUCK_MESSAGE));
        return jdbc.queryForList("INSERT INTO show_intake_run (started_by, status, actor_user_sqno) VALUES (:by, 'RUNNING', :actor) ON CONFLICT DO NOTHING RETURNING run_id",
                params("by", startedBy).addValue("actor", actor), Long.class).stream().findFirst();
    }

    public void beat(long runId, int listed, int detailed, int waiting) {
        jdbc.update("UPDATE show_intake_run SET alive_at = now(), listed_count = :listed, detail_count = :detailed, waiting_count = :waiting WHERE run_id = :id",
                params("id", runId).addValue("listed", listed).addValue("detailed", detailed).addValue("waiting", waiting));
    }

    public void finishRun(long runId, String status, String message) {
        jdbc.update("UPDATE show_intake_run SET status = :status, message = :message, alive_at = now(), finished_at = now() WHERE run_id = :id",
                params("id", runId).addValue("status", status).addValue("message", message));
    }

    /** 멈춘 받기는 실패로 보여 준다. 그래야 화면에서 바로 다시 받아 올 수 있다. */
    public List<Run> recentRuns(int limit) {
        return jdbc.query("""
                SELECT run_id, started_by, CASE WHEN stuck THEN 'FAILED' ELSE status END AS status, started_at, finished_at,
                       listed_count, detail_count, waiting_count, CASE WHEN stuck THEN :message ELSE message END AS message
                FROM (SELECT *, %s AS stuck FROM show_intake_run) run ORDER BY started_at DESC, run_id DESC LIMIT :limit
                """.formatted(STUCK), params("limit", limit).addValue("message", STUCK_MESSAGE), RUN);
    }

    public void listDone(long runId) {
        jdbc.update("UPDATE show_intake_run SET list_done = TRUE WHERE run_id = :id", params("id", runId));
    }

    /** 목록을 끝까지 받은 마지막 때. 그 뒤로 바뀐 공연만 다시 물을 때 쓴다. */
    public Optional<Instant> lastListDone() {
        return jdbc.query("SELECT * FROM show_intake_run WHERE list_done ORDER BY started_at DESC LIMIT 1", Map.of(), RUN).stream().map(Run::startedAt).findFirst();
    }

    // ── 확인 대기함 ─────────────────────────────────────────

    /** 아직 끝나지 않은 공연 전부. */
    public List<Intake> upcoming(LocalDate today) {
        return jdbc.query(INTAKE + " WHERE i.ends_on >= :today ORDER BY i.starts_on, i.intake_id", params("today", today), intakeRow);
    }

    /** KOPIS 번호로 찾은 것과 아직 끝나지 않은 공연 전부. 날짜가 바뀌어 다시 올라온 지난 공연도 찾는다. */
    public List<Intake> known(Collection<String> kopisIds, LocalDate today) {
        return jdbc.query(INTAKE + " WHERE i.ends_on >= :today OR i.kopis_id IN (:ids) ORDER BY i.starts_on, i.intake_id",
                params("today", today).addValue("ids", kopisIds), intakeRow);
    }

    public List<Intake> byStatus(Collection<String> statuses, LocalDate today) {
        return jdbc.query(INTAKE + " WHERE i.status IN (:statuses) AND i.ends_on >= :today ORDER BY i.starts_on, i.intake_id",
                params("statuses", statuses).addValue("today", today), intakeRow);
    }

    /** 공연 이름, 출연자, 공연장, KOPIS 번호로 찾는다. 지난 공연과 '아님' 으로 한 공연도 나온다. */
    public List<Intake> search(String words, int limit) {
        String like = "%" + words.toLowerCase(java.util.Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        return jdbc.query(INTAKE + """
                 WHERE lower(i.title) LIKE :like OR lower(COALESCE(i.received ->> 'cast', '')) LIKE :like
                    OR lower(COALESCE(i.venue, '')) LIKE :like OR lower(i.kopis_id) LIKE :like
                 ORDER BY (i.ends_on < CURRENT_DATE), i.starts_on, i.intake_id LIMIT :limit
                """, params("like", like).addValue("limit", limit), intakeRow);
    }

    /** 최근에 정한 공연. 되돌릴 때 쓴다. */
    public List<Intake> recentlyDecided(int limit) {
        return jdbc.query(INTAKE + " WHERE i.decided_at IS NOT NULL ORDER BY i.decided_at DESC LIMIT :limit", params("limit", limit), intakeRow);
    }

    public Optional<Intake> find(long id) {
        return jdbc.query(INTAKE + " WHERE i.intake_id = :id", params("id", id), intakeRow).stream().findFirst();
    }

    /** 정하는 동안 다른 요청이나 매일 받기가 같은 줄을 바꾸지 못하게 잠근다. */
    public Optional<Intake> lock(long id) {
        return jdbc.query(INTAKE + " WHERE i.intake_id = :id FOR UPDATE OF i", params("id", id), intakeRow).stream().findFirst();
    }

    public long insert(KopisShow show, String region) {
        return jdbc.queryForObject("""
                INSERT INTO show_intake (kopis_id, title, starts_on, ends_on, venue, region, received)
                VALUES (:kopisId, :title, CAST(:from AS date), CAST(:to AS date), :venue, :region, CAST(:received AS jsonb)) RETURNING intake_id
                """, received(show, region).addValue("kopisId", show.id()), Long.class);
    }

    private MapSqlParameterSource received(KopisShow show, String region) {
        return params("title", show.title()).addValue("from", show.from()).addValue("to", show.to()).addValue("venue", show.venue())
                .addValue("region", region).addValue("received", write(show));
    }

    /** KOPIS 가 새로 준 값을 적는다. 다시 보였으므로 사라짐 표시는 지운다. */
    public void saveReceived(long id, KopisShow show, String region, String detailState) {
        jdbc.update("""
                UPDATE show_intake SET title = :title, starts_on = CAST(:from AS date), ends_on = CAST(:to AS date), venue = :venue, region = :region,
                       received_at = CASE WHEN received = CAST(:received AS jsonb) THEN received_at ELSE now() END,
                       received = CAST(:received AS jsonb), detail_state = :detail, missing_at = NULL,
                       detail_at = CASE WHEN :detail = 'DONE' THEN now() ELSE detail_at END
                WHERE intake_id = :id
                """, received(show, region).addValue("id", id).addValue("detail", detailState));
    }

    public void seenAgain(long id) {
        jdbc.update("UPDATE show_intake SET missing_at = NULL WHERE intake_id = :id AND missing_at IS NOT NULL", params("id", id));
    }

    public void waitForDetail(Collection<String> kopisIds) {
        if (!kopisIds.isEmpty()) jdbc.update("UPDATE show_intake SET detail_state = 'WAITING' WHERE kopis_id IN (:ids)", params("ids", kopisIds));
    }

    public void detailFailed(long id) {
        jdbc.update("UPDATE show_intake SET detail_state = 'FAILED', detail_at = now() WHERE intake_id = :id", params("id", id));
    }

    public void missing(long id) {
        jdbc.update("UPDATE show_intake SET missing_at = now() WHERE intake_id = :id AND missing_at IS NULL", params("id", id));
    }

    public void saveMatch(long id, String status, ShowArtistMatcher.Match match) {
        jdbc.update("""
                UPDATE show_intake SET status = :status, match_level = :level, match_reason = :reason, artist_id = :artist, act_ko = :actKo, act_en = :actEn, act_note = :actNote
                WHERE intake_id = :id AND status IN ('UNMATCHED', 'NEW')
                """, params("id", id).addValue("status", status).addValue("level", match.level().name()).addValue("reason", match.reason())
                .addValue("artist", match.artistId()).addValue("actKo", match.actKo()).addValue("actEn", match.actEn()).addValue("actNote", match.actNote()));
    }

    /** 승인한 뒤 KOPIS 에서 바뀐 항목. 비어 있으면 다시 승인 상태로 돌아간다. */
    public void saveChanges(long id, List<String> changes) {
        jdbc.update("""
                UPDATE show_intake SET status = CASE WHEN CAST(:changes AS jsonb) IS NULL THEN 'APPROVED' ELSE 'CHANGED' END, changes = CAST(:changes AS jsonb)
                WHERE intake_id = :id AND status IN ('APPROVED', 'CHANGED')
                """, params("id", id).addValue("changes", changes.isEmpty() ? null : write(changes)));
    }

    /** 관리자의 결정. 지금 받은 값을 함께 적어 두어, 이것과 달라질 때만 다시 물어본다. */
    public void decide(long id, String status, Long mergedInto, Long actor) {
        jdbc.update("""
                UPDATE show_intake SET status = :status, merged_into = :into, approved = received, changes = NULL, decided_at = now(), decided_by = :actor
                WHERE intake_id = :id
                """, params("id", id).addValue("status", status).addValue("into", mergedInto).addValue("actor", actor));
    }

    /** '아님' 이나 '같은 공연' 을 되돌린다. */
    public void reopen(long id) {
        jdbc.update("UPDATE show_intake SET status = 'UNMATCHED', merged_into = NULL, approved = NULL, decided_at = NULL, decided_by = NULL WHERE intake_id = :id", params("id", id));
    }

    public void assign(long id, ShowForm form) {
        jdbc.update("UPDATE show_intake SET artist_id = :artist, act_ko = :ko, act_en = :en, act_note = :note WHERE intake_id = :id",
                params("id", id).addValue("artist", form.artistId()).addValue("ko", form.actKo()).addValue("en", form.actEn()).addValue("note", form.actNote()));
    }

    /** 같은 공연장의 주소와 좌표를 이미 받은 적이 있으면 다시 묻지 않는다. */
    public Optional<KopisShow.Place> knownPlace(String venueId) {
        return jdbc.query("""
                SELECT received ->> 'address' AS address, CAST(received ->> 'lat' AS double precision) AS lat, CAST(received ->> 'lng' AS double precision) AS lng
                FROM show_intake WHERE received ->> 'venueId' = :venue AND received ->> 'address' IS NOT NULL ORDER BY detail_at DESC NULLS LAST LIMIT 1
                """, params("venue", venueId), (rs, n) -> new KopisShow.Place(rs.getString("address"), rs.getObject("lat", Double.class), rs.getObject("lng", Double.class))).stream().findFirst();
    }

    // ── 공연 표 ─────────────────────────────────────────────

    public List<EventRow> eventsOf(Collection<String> kopisIds) {
        return kopisIds.isEmpty() ? List.of()
                : jdbc.query(EVENT + " WHERE kopis_id IN (:ids) ORDER BY event_date, start_time NULLS LAST, event_id", params("ids", kopisIds), eventRow);
    }

    public List<EventRow> events(Collection<Long> ids) {
        return ids.isEmpty() ? List.of() : jdbc.query(EVENT + " WHERE event_id IN (:ids) ORDER BY event_id", params("ids", ids), eventRow);
    }

    /** 아직 KOPIS 와 잇지 않은 공개 공연. 같은 공연이 두 번 보이지 않게 이어 줄 후보다. */
    public List<EventRow> unlinked(Collection<Long> artistIds, LocalDate from) {
        return artistIds.isEmpty() ? List.of()
                : jdbc.query(EVENT + " WHERE kopis_id IS NULL AND approved_yn = 'Y' AND artist_id IN (:artists) AND event_date >= :from ORDER BY event_date, start_time NULLS LAST, event_id",
                params("artists", artistIds).addValue("from", from), eventRow);
    }

    /** 공연 한 회를 적는다. eventId 가 없으면 새 줄을 만든다. 돌려주는 것은 그 줄의 번호다. */
    public long saveEvent(Long eventId, ShowForm form, ShowForm.Round round, int roundNo, String titleKo, String titleEn, String description, String kopisId) {
        MapSqlParameterSource values = params("artist", form.artistId()).addValue("titleKo", titleKo).addValue("titleEn", titleEn).addValue("region", form.region())
                .addValue("venue", form.venue()).addValue("date", round.date()).addValue("description", description).addValue("officialUrl", form.officialUrl())
                .addValue("time", round.time()).addValue("roundNo", roundNo).addValue("lastDay", form.rounds().get(form.rounds().size() - 1).date())
                .addValue("address", form.venueAddress()).addValue("lat", form.venueLat()).addValue("lng", form.venueLng())
                .addValue("min", form.priceMin()).addValue("max", form.priceMax()).addValue("priceText", form.priceText()).addValue("age", form.ageLimit())
                .addValue("seller", form.ticketSeller()).addValue("url", form.ticketUrl()).addValue("urlGlobal", form.ticketUrlGlobal())
                .addValue("sales", form.saleOpens().isEmpty() ? null : write(form.saleOpens()))
                .addValue("actKo", form.actKo()).addValue("actEn", form.actEn()).addValue("actNote", form.actNote())
                .addValue("source", form.sourceKind()).addValue("checked", form.checkedOn()).addValue("kopis", kopisId).addValue("id", eventId);
        if (eventId != null) {
            jdbc.update("""
                    UPDATE event SET artist_id = :artist, title_ko = :titleKo, title_en = :titleEn, region = :region, venue = :venue, event_date = CAST(:date AS date),
                           description = :description, official_url = :officialUrl, approved_yn = 'Y', updated_at = now(),
                           start_time = CAST(:time AS time), round_no = :roundNo, run_end_date = CAST(:lastDay AS date),
                           venue_address = :address, venue_lat = :lat, venue_lng = :lng, price_min = :min, price_max = :max, price_text = :priceText, age_limit = :age,
                           ticket_seller = :seller, ticket_url = :url, ticket_url_global = :urlGlobal, sale_opens = CAST(:sales AS jsonb),
                           act_ko = :actKo, act_en = :actEn, act_note = :actNote, source_kind = :source, checked_on = CAST(:checked AS date), kopis_id = :kopis
                    WHERE event_id = :id
                    """, values);
            return eventId;
        }
        return jdbc.queryForObject("""
                INSERT INTO event (artist_id, title_ko, title_en, region, venue, event_date, description, official_url, approved_yn, start_time, round_no, run_end_date,
                                   venue_address, venue_lat, venue_lng, price_min, price_max, price_text, age_limit, ticket_seller, ticket_url, ticket_url_global, sale_opens,
                                   act_ko, act_en, act_note, source_kind, checked_on, kopis_id)
                VALUES (:artist, :titleKo, :titleEn, :region, :venue, CAST(:date AS date), :description, :officialUrl, 'Y', CAST(:time AS time), :roundNo, CAST(:lastDay AS date),
                        :address, :lat, :lng, :min, :max, :priceText, :age, :seller, :url, :urlGlobal, CAST(:sales AS jsonb),
                        :actKo, :actEn, :actNote, :source, CAST(:checked AS date), :kopis) RETURNING event_id
                """, values, Long.class);
    }

    /** 이번에 정한 회차에 없는 줄은 지우지 않고 숨긴다. 회차 번호를 비워 두면 공연을 다시 공개할 때도 숨은 채로 남는다. */
    public void dropOtherRounds(String kopisId, Collection<Long> keep) {
        jdbc.update("UPDATE event SET approved_yn = 'N', round_no = NULL, updated_at = now() WHERE kopis_id = :kopis AND event_id NOT IN (:keep) AND (approved_yn = 'Y' OR round_no IS NOT NULL)",
                params("kopis", kopisId).addValue("keep", keep));
    }

    public int openEvents(String kopisId, boolean open) {
        return jdbc.update("UPDATE event SET approved_yn = :open, updated_at = now() WHERE kopis_id = :kopis AND round_no IS NOT NULL",
                params("kopis", kopisId).addValue("open", open ? "Y" : "N"));
    }

    // ── 아티스트와 별명표 ───────────────────────────────────

    public List<Artist> artists() {
        return jdbc.query("SELECT artist_id, name_ko FROM artist WHERE approved_yn = 'Y' ORDER BY sort_order, name_ko", Map.of(),
                (rs, n) -> new Artist(rs.getLong("artist_id"), rs.getString("name_ko")));
    }

    public List<AliasRow> aliases() {
        return jdbc.query("""
                SELECT s.*, a.name_ko AS artist_name FROM artist_alias s JOIN artist a ON a.artist_id = s.artist_id
                WHERE a.approved_yn = 'Y' ORDER BY a.sort_order, a.name_ko, s.alias_id
                """, Map.of(), (rs, n) -> new AliasRow(rs.getLong("alias_id"), rs.getLong("artist_id"), rs.getString("artist_name"), rs.getString("kind"),
                rs.getString("act_ko"), rs.getString("act_en"), rs.getString("act_note"), rs.getString("name"), rs.getBoolean("weak")));
    }

    /** 이미 있는 이름이면 빈 값. */
    public Optional<Long> addAlias(long artistId, String kind, String actKo, String actEn, String actNote, String name, boolean weak, Long actor) {
        return jdbc.queryForList("""
                INSERT INTO artist_alias (artist_id, kind, act_ko, act_en, act_note, name, weak, created_by)
                VALUES (:artist, :kind, :actKo, :actEn, :actNote, :name, :weak, :actor) ON CONFLICT DO NOTHING RETURNING alias_id
                """, params("artist", artistId).addValue("kind", kind).addValue("actKo", actKo).addValue("actEn", actEn).addValue("actNote", actNote)
                .addValue("name", name).addValue("weak", weak).addValue("actor", actor), Long.class).stream().findFirst();
    }

    public Optional<AliasRow> deleteAlias(long aliasId) {
        Optional<AliasRow> row = aliases().stream().filter(item -> item.id() == aliasId).findFirst();
        row.ifPresent(item -> jdbc.update("DELETE FROM artist_alias WHERE alias_id = :id", params("id", aliasId)));
        return row;
    }

    // ── 관리 기록 ───────────────────────────────────────────

    public void audit(String type, long targetId, String from, String to, Long actor, String reason) {
        jdbc.update("INSERT INTO kpop_moderation_audit (target_type, target_id, from_status, to_status, actor_user_sqno, reason) VALUES (:type, :id, :from, :to, :actor, :reason)",
                params("type", type).addValue("id", targetId).addValue("from", from).addValue("to", to).addValue("actor", actor).addValue("reason", reason));
    }
}
