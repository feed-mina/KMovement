-- V141: KOPIS(공연예술통합전산망) 공연을 매일 받아 확인 대기에 쌓고, 관리자가 승인한 것만 공개한다.
-- 설계: ME 저장소 docs/2027-01-01/kmovement-reference-benchmark 가이드 2단계. 2027-01-02에 승인받음.
--
-- 1) event 에 공연 정보 칸을 더한다. 모두 비어 있어도 된다. 공연 한 회 = 한 줄은 그대로다.
-- 2) V140 으로 넣은 한국 공연 34회분만 description 에 적힌 값을 새 칸에도 적는다. 다른 일정은 건드리지 않는다.
-- 3) 새 표 세 개: artist_alias(아티스트 별명표), show_intake(확인 대기함), show_intake_run(받은 기록).
-- 포스터 주소는 어디에도 저장하지 않는다.

ALTER TABLE event
    ADD COLUMN start_time        TIME,
    ADD COLUMN round_no          SMALLINT,
    ADD COLUMN run_end_date      DATE,
    ADD COLUMN venue_address     VARCHAR(300),
    ADD COLUMN venue_lat         DOUBLE PRECISION,
    ADD COLUMN venue_lng         DOUBLE PRECISION,
    ADD COLUMN price_min         INTEGER,
    ADD COLUMN price_max         INTEGER,
    ADD COLUMN price_text        TEXT,
    ADD COLUMN age_limit         VARCHAR(100),
    ADD COLUMN ticket_seller     VARCHAR(100),
    ADD COLUMN ticket_url        TEXT,
    ADD COLUMN ticket_url_global TEXT,
    ADD COLUMN sale_opens        JSONB,
    ADD COLUMN act_ko            VARCHAR(120),
    ADD COLUMN act_en            VARCHAR(120),
    ADD COLUMN act_note          VARCHAR(200),
    ADD COLUMN source_kind       VARCHAR(20),
    ADD COLUMN checked_on        DATE,
    ADD COLUMN kopis_id          VARCHAR(20),
    ADD CONSTRAINT ck_event_price       CHECK (price_min IS NULL OR (price_min >= 0 AND price_max >= price_min)),
    ADD CONSTRAINT ck_event_position    CHECK ((venue_lat IS NULL) = (venue_lng IS NULL)),
    ADD CONSTRAINT ck_event_source_kind CHECK (source_kind IN ('OFFICIAL', 'SELLER', 'PUBLIC', 'REFERENCE'));

CREATE INDEX idx_event_kopis_id ON event (kopis_id) WHERE kopis_id IS NOT NULL;

COMMENT ON COLUMN event.start_time        IS '시작 시간(한국). 모르면 비워 두고 화면은 확인 중이라고 적는다.';
COMMENT ON COLUMN event.round_no          IS '몇 번째 회인지. 승인할 때 날짜 순서로 매긴다.';
COMMENT ON COLUMN event.run_end_date      IS '이 공연의 마지막 날.';
COMMENT ON COLUMN event.price_text        IS '좌석별 가격 글.';
COMMENT ON COLUMN event.sale_opens        IS '예매 열리는 때: [{"label":"일반 예매","date":"2027-01-06","time":"20:00"}]';
COMMENT ON COLUMN event.act_ko            IS '무대에 서는 멤버나 유닛. 팀 전체 공연이면 비운다.';
COMMENT ON COLUMN event.source_kind       IS '날짜를 확인한 곳: OFFICIAL 공식 공지, SELLER 예매처, PUBLIC 공공 자료, REFERENCE 참고 글.';
COMMENT ON COLUMN event.kopis_id          IS 'KOPIS 공연 번호(PF...). 있으면 화면 아래에 출처 문구를 적는다.';

-- 설명 글의 "이름 값 / 이름 값" 을 새 칸으로 옮겨 적는다. 설명 글은 그대로 둔다(지금 쓰는 앱이 읽는다).
WITH packed AS (
    SELECT event_id, part
    FROM event, LATERAL regexp_split_to_table(description, ' / ') AS part
    WHERE description ~ '(^| / )확인한 날 \d{4}-\d{2}-\d{2}( / |$)'
), fact AS (
    SELECT event_id,
           MAX(substring(part FROM '^시작 (\d{2}:\d{2})$'))                                 AS start_time,
           MAX(replace(substring(part FROM '^가격 ([\d,]+)'), ',', ''))                     AS price_min,
           MAX(replace(substring(part FROM '^가격 [\d,]+~([\d,]+)원$'), ',', ''))            AS price_max,
           MAX(substring(part FROM '^나이 (.+)$'))                                          AS age_limit,
           MAX(substring(part FROM '^예매처 (.+?)(?: https://\S+)?$'))                       AS ticket_seller,
           MAX(substring(part FROM '^예매처 .*(https://\S+)$'))                              AS ticket_url,
           MAX(substring(part FROM '^해외 예매 (https://\S+)$'))                             AS ticket_url_global,
           MAX(substring(part FROM '^무대 (.+?)(?: \(.+\))?$'))                             AS act_ko,
           MAX(substring(part FROM '^무대 .+? \((.+)\)$'))                                  AS act_note,
           MAX(substring(part FROM '^확인처 (.+)$'))                                        AS source_word,
           MAX(substring(part FROM '^확인한 날 (\d{4}-\d{2}-\d{2})$'))                       AS checked_on,
           jsonb_agg(jsonb_build_object(
               'label', substring(part FROM '^예매 열림 (.+) \d{4}-\d{2}-\d{2} \d{2}:\d{2}$'),
               'date',  substring(part FROM '^예매 열림 .+ (\d{4}-\d{2}-\d{2}) \d{2}:\d{2}$'),
               'time',  substring(part FROM '^예매 열림 .+ \d{4}-\d{2}-\d{2} (\d{2}:\d{2})$')))
               FILTER (WHERE part ~ '^예매 열림 .+ \d{4}-\d{2}-\d{2} \d{2}:\d{2}$')         AS sale_opens
    FROM packed
    GROUP BY event_id
), run AS (
    -- 제목 끝의 " (16:00)" 은 하루에 두 번 하는 공연을 가르려고 붙인 것이라 떼고 묶는다.
    SELECT e.event_id,
           MAX(e.event_date) OVER same_show AS run_end_date,
           ROW_NUMBER() OVER (PARTITION BY e.artist_id, regexp_replace(e.title_ko, ' \(\d{2}:\d{2}\)$', ''), e.venue
                              ORDER BY e.event_date, f.start_time, e.event_id) AS round_no,
           MIN(e.event_date) OVER same_show AS run_start_date
    FROM event e JOIN fact f ON f.event_id = e.event_id
    WINDOW same_show AS (PARTITION BY e.artist_id, regexp_replace(e.title_ko, ' \(\d{2}:\d{2}\)$', ''), e.venue)
)
UPDATE event e
SET start_time        = f.start_time::time,
    price_min         = f.price_min::integer,
    price_max         = COALESCE(f.price_max, f.price_min)::integer,
    age_limit         = f.age_limit,
    ticket_seller     = f.ticket_seller,
    ticket_url        = f.ticket_url,
    ticket_url_global = f.ticket_url_global,
    sale_opens        = f.sale_opens,
    act_ko            = f.act_ko,
    act_note          = f.act_note,
    source_kind       = CASE f.source_word WHEN '공식 공지' THEN 'OFFICIAL' WHEN '예매처' THEN 'SELLER'
                                           WHEN '공공 자료' THEN 'PUBLIC' WHEN '참고 글' THEN 'REFERENCE' END,
    checked_on        = f.checked_on::date,
    run_end_date      = r.run_end_date,
    -- V140 은 이미 시작한 1월 1일 회차를 뺐다. 1월 2일에 시작한 것으로 보이는 공연은 몇 번째 회인지 알 수 없어 비운다.
    round_no          = CASE WHEN r.run_start_date > DATE '2027-01-02' THEN r.round_no END
FROM fact f JOIN run r ON r.event_id = f.event_id
WHERE e.event_id = f.event_id;

-- 아티스트 별명표. KOPIS 는 출연자를 본명으로 적어서 팀·유닛·멤버·본명을 모두 팀에 잇는다.
CREATE TABLE artist_alias (
    alias_id    BIGSERIAL PRIMARY KEY,
    artist_id   BIGINT       NOT NULL REFERENCES artist (artist_id) ON DELETE CASCADE,
    kind        VARCHAR(10)  NOT NULL CHECK (kind IN ('TEAM', 'UNIT', 'MEMBER', 'REAL')),
    act_ko      VARCHAR(120) NOT NULL DEFAULT '',
    act_en      VARCHAR(120),
    act_note    VARCHAR(200),
    name        VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
    weak        BOOLEAN      NOT NULL DEFAULT FALSE,
    created_by  BIGINT,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_artist_alias_act CHECK (kind IN ('TEAM', 'REAL') OR act_ko <> '')
);
CREATE UNIQUE INDEX uq_artist_alias ON artist_alias (artist_id, kind, act_ko, lower(name));
COMMENT ON TABLE  artist_alias        IS '아티스트 별명표. TEAM 팀 이름, UNIT 유닛 이름, MEMBER 활동 이름, REAL 본명.';
COMMENT ON COLUMN artist_alias.act_ko IS '무대 이름(멤버나 유닛). 팀과 혼자 활동하는 아티스트는 빈 글자.';
COMMENT ON COLUMN artist_alias.weak   IS '보통 말로도 쓰이는 이름(아이들, 있지). 이것만 맞으면 애매로 둔다.';

-- 확인 대기함. KOPIS 공연 하나가 한 줄이다.
CREATE TABLE show_intake (
    intake_id     BIGSERIAL PRIMARY KEY,
    kopis_id      VARCHAR(20)  NOT NULL UNIQUE,
    status        VARCHAR(20)  NOT NULL DEFAULT 'UNMATCHED'
                  CHECK (status IN ('UNMATCHED', 'NEW', 'APPROVED', 'CHANGED', 'REJECTED', 'MERGED', 'HIDDEN')),
    match_level   VARCHAR(20)  NOT NULL DEFAULT 'NONE' CHECK (match_level IN ('SURE', 'UNSURE', 'NAME_ONLY', 'NONE')),
    match_reason  TEXT,
    artist_id     BIGINT       REFERENCES artist (artist_id) ON DELETE SET NULL,
    act_ko        VARCHAR(120),
    act_en        VARCHAR(120),
    act_note      VARCHAR(200),
    title         VARCHAR(500) NOT NULL,
    starts_on     DATE         NOT NULL,
    ends_on       DATE         NOT NULL,
    venue         VARCHAR(500),
    region        VARCHAR(80),
    received      JSONB        NOT NULL,
    received_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    approved      JSONB,
    changes       JSONB,
    detail_state  VARCHAR(10)  NOT NULL DEFAULT 'WAITING' CHECK (detail_state IN ('WAITING', 'DONE', 'FAILED')),
    detail_at     TIMESTAMPTZ,
    missing_at    TIMESTAMPTZ,
    merged_into   BIGINT       REFERENCES show_intake (intake_id),
    first_seen_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    decided_at    TIMESTAMPTZ,
    decided_by    BIGINT
);
CREATE INDEX idx_show_intake_status ON show_intake (status, starts_on);
CREATE INDEX idx_show_intake_artist ON show_intake (artist_id, starts_on);
COMMENT ON TABLE  show_intake          IS 'KOPIS 에서 받은 공연의 확인 대기함. 공개되는 값은 event 표에만 있다.';
COMMENT ON COLUMN show_intake.received IS 'KOPIS 가 마지막으로 준 값(포스터 주소는 뺀다).';
COMMENT ON COLUMN show_intake.approved IS '관리자가 마지막으로 정했을 때의 received. 이것과 달라져야 다시 물어본다.';
COMMENT ON COLUMN show_intake.changes  IS '정한 뒤에 KOPIS 에서 바뀐 항목 이름.';

-- 받은 기록. 실패 이유에는 열쇠나 주소를 적지 않는다.
CREATE TABLE show_intake_run (
    run_id          BIGSERIAL PRIMARY KEY,
    started_by      VARCHAR(10) NOT NULL CHECK (started_by IN ('DAILY', 'MANUAL')),
    status          VARCHAR(10) NOT NULL CHECK (status IN ('RUNNING', 'DONE', 'PARTIAL', 'FAILED')),
    started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    alive_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at     TIMESTAMPTZ,
    listed_count    INTEGER     NOT NULL DEFAULT 0,
    detail_count    INTEGER     NOT NULL DEFAULT 0,
    waiting_count   INTEGER     NOT NULL DEFAULT 0,
    list_done       BOOLEAN     NOT NULL DEFAULT FALSE,
    message         TEXT,
    actor_user_sqno BIGINT
);
CREATE UNIQUE INDEX uq_show_intake_run_running ON show_intake_run (status) WHERE status = 'RUNNING';
CREATE INDEX idx_show_intake_run_started ON show_intake_run (started_at DESC);
COMMENT ON TABLE  show_intake_run           IS 'KOPIS 에서 받은 기록. 한 번에 하나만 돈다.';
COMMENT ON COLUMN show_intake_run.list_done IS '목록을 끝까지 받았는지. 다음 번에는 이때부터 바뀐 공연을 묻는다.';
