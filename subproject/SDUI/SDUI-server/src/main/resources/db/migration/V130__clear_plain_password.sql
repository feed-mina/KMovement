-- 원문 비밀번호 칸 비우기.
-- 가입·비밀번호 변경 때 users.password 에 비밀번호 원문(카카오는 액세스 토큰)이 저장되고 있었다.
-- 로그인 확인은 hashed_password 만 쓰므로 원문은 지워도 로그인에 영향이 없다.
-- 칸 자체 삭제(DROP COLUMN)는 이 배포가 안정된 뒤 다음 마이그레이션에서 한다.
UPDATE users SET password = NULL WHERE password IS NOT NULL;
