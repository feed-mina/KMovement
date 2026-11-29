# 성지 장소 방문 시간 일괄 입력 (2026-11-29)

## 왜
운영 `tour_poi` 9,025곳 중 `poi_visit_policy`(방문 시간·요금)가 있는 곳은 URBAN81 1곳뿐이다.
그 1곳도 `{"mon":["08:30","19:30"]}` 모양이라 코스 판정기(`src/api/recommendation_policy.py`)가 읽지 못했다.

## 자료
- 성지 9,017곳(V90 `kride-media-*`)의 원본은 한국문화정보원 미디어콘텐츠 영상 촬영지 데이터(data.go.kr 15111405).
- 같은 원본의 `KC_MEDIA_VIDO_AREA_DATA_2023.csv`(15,034행)에 영업시간(OPER_TIME)·브레이크(REST_TIME)·휴무일(RSTDE_GUID_CN)이 있다.
- **요금 칸은 없다.** 그래서 요금은 NULL(모름)로 둔다.

## 결과 (생성기 통계)
| 구분 | 곳 |
|---|---|
| V90 장소 (생성기가 읽은 행) | 9,008 |
| 방문 시간 입력 가능 | **7,939** (그중 '매일 00시-24시' 1,528) |
| 원본 글을 읽을 수 없음(정보없음·숙소 입실·계절별·공연별·임시휴업) | 811 |
| 같은 장소에 시간이 서로 다름 | 50 |
| 원본에서 장소를 못 찾음 | 208 |

- n번째 요일 휴무(예: 1, 3번째 일요일)는 2026-12-01부터 12개월치 날짜로 `date_overrides`에 넣었다.
- 명절·공휴일 휴무는 날짜를 알 수 없어 넣지 않고 `hours_note`에 적었다. 원문도 `hours_note`에 남겼다.
- 모든 행은 `status='PENDING'`, `data_basis='PUBLIC_DATA_2022'`. VERIFIED 가 아니므로 **추천 코스는 바뀌지 않는다.**
  코스가 이 시간을 쓰게 하려면 별도 결정(공공데이터 시간 인정 여부, 요금 모름 처리)이 필요하다.

## 파일
- `V127__visit_policy_public_data_basis.sql`: 요금 NULL 허용, `data_basis`·`hours_note` 추가, VERIFIED 는 요금 필수, URBAN81 형식 수정. 멱등.
- `apply_kcisa_visit_policy.sql`: 생성된 입력 SQL. `ON CONFLICT DO NOTHING`, 운영 상호가 V90 과 다르면 건너뜀.
- 생성기: `scripts/visit_policy/build_kcisa_visit_policy.py`, 해석기: `scripts/visit_policy/kcisa_hours.py`, 시험: `tests/test_kcisa_hours.py`.

## 되돌리기
`DELETE FROM poi_visit_policy WHERE data_basis='PUBLIC_DATA_2022';` (또는 실행 전 백업 복원)
