-- V138: "나만 보기" 기록은 작성자만 상세 조회할 수 있게 한다.
-- 목록(GET_CONTENT_LIST_PAGE, V37/V38)과 같은 조건이다. V38 이후 상세 조회에만 이 조건이 없어서
-- 글 번호만 알면 비공개 글의 제목과 본문이 로그인 없이 내려갔다.
-- :userSqno 는 서버가 로그인 정보에서 채우는 값이라 param_mapping 에 넣지 않는다(V88).
-- 이 값이 필요한 조회문은 로그인하지 않으면 401 이다. CONTENT_DETAIL/CONTENT_MODIFY 는 원래 로그인 화면이다.
UPDATE query_master
SET query_text =
  'SELECT d.content_id, d.user_id, d.title, d.content, d.date, d.emotion,
          d.day_tag1, d.day_tag2, d.day_tag3, d.content_status, d.role_nm,
          d.selected_times, d.daily_slots, d.reg_dt, d.is_private
     FROM content d
    WHERE d.content_id = CAST(:contentId AS BIGINT)
      AND d.del_yn = ''N''
      AND (d.is_private = FALSE OR d.user_sqno = CAST(:userSqno AS BIGINT))',
    updated_at = NOW()
WHERE sql_key = 'GET_CONTENT_DETAIL';
