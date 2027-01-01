-- V140: 앞으로 열릴 한국 공연 34회 넣기 (1월 2일 ~ 2월 21일, 공연 16건).
-- 근거: ME 저장소 docs/2027-01-01/kmovement-reference-benchmark (가이드 1단계, kride-korea-shows-20270101.csv).
-- 날짜·시간·공연장은 2027-01-01에 공식 공지와 예매처에서 다시 확인했다. 이미 시작한 1월 1일 공연 2회는 뺐다.
--
-- 표 구조는 바꾸지 않는다. 회차마다 한 줄이라 여러 날 하는 공연도 날짜마다 보인다.
-- 시작 시간·가격·예매처처럼 칸이 없는 값은 description 에 "이름 값 / 이름 값" 으로 적는다.
--   읽는 쪽: metadata-project/lib/kpop/concerts.ts, kride/apps/mobile/src/concerts/concerts.ts (parseShowFacts)
-- official_url 은 확인한 곳의 주소이고, 그 종류는 description 의 "확인처" 가 말한다.
-- 같은 (아티스트, 제목, 날짜) 가 있으면 건너뛰므로 다시 실행해도 겹치지 않는다.

WITH seed(slug_key, title_ko, title_en, region, venue, event_date, description, official_url) AS (
    VALUES
        ('성시경', '2026 성시경 연말 콘서트 〈성시경〉', '2026 Sung Si Kyung Year-end Concert', '서울', 'KSPO DOME', DATE '2027-01-02',
         '시작 18:00 / 가격 121,000~165,000원 / 나이 초등학생 이상 / 예매처 NOL 티켓 https://nol.yanolja.com/ticket/products/26015783 / 해외 예매 https://world.nol.com/en/ticket/products/26015783 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoView.es?evtSeq=5177&mid=a20301010100'),
        ('성시경', '2026 성시경 연말 콘서트 〈성시경〉', '2026 Sung Si Kyung Year-end Concert', '서울', 'KSPO DOME', DATE '2027-01-03',
         '시작 18:00 / 가격 121,000~165,000원 / 나이 초등학생 이상 / 예매처 NOL 티켓 https://nol.yanolja.com/ticket/products/26015783 / 해외 예매 https://world.nol.com/en/ticket/products/26015783 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoView.es?evtSeq=5177&mid=a20301010100'),
        ('stray kids', 'Stray Kids World Tour 〈RUN IT SEOUL SPECIAL〉', 'Stray Kids World Tour 〈RUN IT SEOUL SPECIAL〉', '서울', '고척스카이돔', DATE '2027-01-02',
         '시작 17:00 / 가격 132,000~165,000원 / 예매처 NOL 티켓 https://nol.yanolja.com/ticket/products/26016788 / 해외 예매 https://world.nol.com/en/ticket/products/26016788 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://straykids.jype.com/notice/b6bj5grg'),
        ('악뮤(akmu)', '2026 AKMU CONCERT [소문의 낙원] ENCORE', '2026 AKMU CONCERT [Paradise of Rumors] ENCORE', '경기', '킨텍스 제1전시장 3, 4홀', DATE '2027-01-02',
         '시작 17:00 / 가격 154,000~176,000원 / 예매처 YES24 티켓 https://ticket.yes24.com/Special/60840 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://weverse.io/akmu/notice/40739'),
        ('악뮤(akmu)', '2026 AKMU CONCERT [소문의 낙원] ENCORE', '2026 AKMU CONCERT [Paradise of Rumors] ENCORE', '경기', '킨텍스 제1전시장 3, 4홀', DATE '2027-01-03',
         '시작 16:00 / 가격 154,000~176,000원 / 예매처 YES24 티켓 https://ticket.yes24.com/Special/60840 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://weverse.io/akmu/notice/40739'),
        ('exo', 'EXO-KASE Fancon Tour - SILENT CITY in SEOUL', 'EXO-KASE Fancon Tour - SILENT CITY in SEOUL', '서울', '고려대학교 화정체육관', DATE '2027-01-08',
         '무대 EXO-KASE (엑소 유닛, 카이·세훈) / 시작 19:00 / 가격 143,000~165,000원 / 나이 7세 이상(2020년생까지) / 예매처 멜론티켓 https://ticket.melon.com/performance/index.htm?prodId=214310 / 해외 예매 https://tkglobal.melon.com/performance/index.htm?langCd=EN&prodId=214310 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 팬콘서트',
         'https://weverse.io/exo/notice/41359'),
        ('exo', 'EXO-KASE Fancon Tour - SILENT CITY in SEOUL', 'EXO-KASE Fancon Tour - SILENT CITY in SEOUL', '서울', '고려대학교 화정체육관', DATE '2027-01-09',
         '무대 EXO-KASE (엑소 유닛, 카이·세훈) / 시작 18:00 / 가격 143,000~165,000원 / 나이 7세 이상(2020년생까지) / 예매처 멜론티켓 https://ticket.melon.com/performance/index.htm?prodId=214310 / 해외 예매 https://tkglobal.melon.com/performance/index.htm?langCd=EN&prodId=214310 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 팬콘서트',
         'https://weverse.io/exo/notice/41359'),
        ('exo', 'EXO-KASE Fancon Tour - SILENT CITY in SEOUL', 'EXO-KASE Fancon Tour - SILENT CITY in SEOUL', '서울', '고려대학교 화정체육관', DATE '2027-01-10',
         '무대 EXO-KASE (엑소 유닛, 카이·세훈) / 시작 17:00 / 가격 143,000~165,000원 / 나이 7세 이상(2020년생까지) / 예매처 멜론티켓 https://ticket.melon.com/performance/index.htm?prodId=214310 / 해외 예매 https://tkglobal.melon.com/performance/index.htm?langCd=EN&prodId=214310 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 팬콘서트',
         'https://weverse.io/exo/notice/41359'),
        ('exo', '2027 KAI B-day PARTY [곰일파티 2]', '2027 KAI B-day PARTY [곰일파티 2]', '서울', 'YES24 LIVE HALL', DATE '2027-01-12',
         '무대 카이 (엑소 멤버) / 시작 20:00 / 가격 77,000원 / 나이 7세 이상(2020년생까지) / 예매처 YES24 티켓 https://ticket.yes24.com/Perf/61379 / 해외 예매 https://ticket.yes24.com/English/Perf/61379 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 팬미팅',
         'https://weverse.io/exo/notice/41544'),
        ('nct', 'NCT WISH 2nd CONCERT TOUR ‘INTO THE WISH : Face Our WISH’ IN SEOUL', 'NCT WISH 2nd CONCERT TOUR ‘INTO THE WISH : Face Our WISH’ IN SEOUL', '서울', '고척스카이돔', DATE '2027-01-14',
         '무대 NCT WISH (NCT 유닛) / 시작 19:00 / 가격 165,000~220,000원 / 나이 7세 이상(2020년생까지) / 예매처 멜론티켓 https://ticket.melon.com/performance/index.htm?prodId=214071 / 해외 예매 https://tkglobal.melon.com/performance/index.htm?langCd=EN&prodId=214071 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://weverse.io/nctwish/notice/41332'),
        ('nct', 'NCT WISH 2nd CONCERT TOUR ‘INTO THE WISH : Face Our WISH’ IN SEOUL', 'NCT WISH 2nd CONCERT TOUR ‘INTO THE WISH : Face Our WISH’ IN SEOUL', '서울', '고척스카이돔', DATE '2027-01-15',
         '무대 NCT WISH (NCT 유닛) / 시작 18:00 / 가격 165,000~220,000원 / 나이 7세 이상(2020년생까지) / 예매처 멜론티켓 https://ticket.melon.com/performance/index.htm?prodId=214071 / 해외 예매 https://tkglobal.melon.com/performance/index.htm?langCd=EN&prodId=214071 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://weverse.io/nctwish/notice/41332'),
        ('nct', 'NCT WISH 2nd CONCERT TOUR ‘INTO THE WISH : Face Our WISH’ IN SEOUL', 'NCT WISH 2nd CONCERT TOUR ‘INTO THE WISH : Face Our WISH’ IN SEOUL', '서울', '고척스카이돔', DATE '2027-01-16',
         '무대 NCT WISH (NCT 유닛) / 시작 17:00 / 가격 165,000~220,000원 / 나이 7세 이상(2020년생까지) / 예매처 멜론티켓 https://ticket.melon.com/performance/index.htm?prodId=214071 / 해외 예매 https://tkglobal.melon.com/performance/index.htm?langCd=EN&prodId=214071 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://weverse.io/nctwish/notice/41332'),
        ('태연(taeyeon)', 'TAEYEON CONCERT - F.L.Y. in Seoul', 'TAEYEON CONCERT - F.L.Y. in Seoul', '서울', 'KSPO DOME', DATE '2027-01-15',
         '시작 19:00 / 가격 165,000원 / 나이 7세 이상(2020년생까지) / 예매처 멜론티켓 https://ticket.melon.com/performance/index.htm?prodId=214353 / 해외 예매 https://tkglobal.melon.com/performance/index.htm?langCd=EN&prodId=214353 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://weverse.io/taeyeon/notice/41092'),
        ('태연(taeyeon)', 'TAEYEON CONCERT - F.L.Y. in Seoul', 'TAEYEON CONCERT - F.L.Y. in Seoul', '서울', 'KSPO DOME', DATE '2027-01-16',
         '시작 17:00 / 가격 165,000원 / 나이 7세 이상(2020년생까지) / 예매처 멜론티켓 https://ticket.melon.com/performance/index.htm?prodId=214353 / 해외 예매 https://tkglobal.melon.com/performance/index.htm?langCd=EN&prodId=214353 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://weverse.io/taeyeon/notice/41092'),
        ('태연(taeyeon)', 'TAEYEON CONCERT - F.L.Y. in Seoul', 'TAEYEON CONCERT - F.L.Y. in Seoul', '서울', 'KSPO DOME', DATE '2027-01-17',
         '시작 17:00 / 가격 165,000원 / 나이 7세 이상(2020년생까지) / 예매처 멜론티켓 https://ticket.melon.com/performance/index.htm?prodId=214353 / 해외 예매 https://tkglobal.melon.com/performance/index.htm?langCd=EN&prodId=214353 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://weverse.io/taeyeon/notice/41092'),
        ('이무진', '이무진 전국투어 콘서트 [겨울 인사 : From Winter] 서울', '2026-27 LEE MU JIN Tour Concert [From Winter] - Seoul', '서울', '연세대학교 대강당', DATE '2027-01-16',
         '시작 17:00 / 가격 143,000~154,000원 / 나이 8세 이상 / 예매처 티켓링크 https://www.ticketlink.co.kr/product/67446 / 해외 예매 https://www.ticketlink.co.kr/global/en/product/67446 / 확인처 예매처 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://www.ticketlink.co.kr/help/notice/66674'),
        ('이무진', '이무진 전국투어 콘서트 [겨울 인사 : From Winter] 서울', '2026-27 LEE MU JIN Tour Concert [From Winter] - Seoul', '서울', '연세대학교 대강당', DATE '2027-01-17',
         '시작 16:00 / 가격 143,000~154,000원 / 나이 8세 이상 / 예매처 티켓링크 https://www.ticketlink.co.kr/product/67446 / 해외 예매 https://www.ticketlink.co.kr/global/en/product/67446 / 확인처 예매처 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://www.ticketlink.co.kr/help/notice/66674'),
        ('ateez', '2027 ATEEZ WORLD TOUR [ZERO TO ALL] IN INCHEON', '2027 ATEEZ WORLD TOUR [ZERO TO ALL] IN INCHEON', '인천', '인스파이어 아레나 (새 이름 NAVER ARENA)', DATE '2027-01-22',
         '시작 19:00 / 가격 165,000~209,000원 / 나이 7세 이상 / 예매처 NOL 티켓 https://nol.yanolja.com/ticket/products/26015983 / 해외 예매 https://world.nol.com/en/ticket/products/26015983 / 예매 열림 추가 좌석 2027-01-05 20:00 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://ateez.kqent.com/contents/6ae94a808d38027a8d6b8b65'),
        ('ateez', '2027 ATEEZ WORLD TOUR [ZERO TO ALL] IN INCHEON', '2027 ATEEZ WORLD TOUR [ZERO TO ALL] IN INCHEON', '인천', '인스파이어 아레나 (새 이름 NAVER ARENA)', DATE '2027-01-23',
         '시작 17:00 / 가격 165,000~209,000원 / 나이 7세 이상 / 예매처 NOL 티켓 https://nol.yanolja.com/ticket/products/26015983 / 해외 예매 https://world.nol.com/en/ticket/products/26015983 / 예매 열림 추가 좌석 2027-01-05 20:00 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://ateez.kqent.com/contents/6ae94a808d38027a8d6b8b65'),
        ('ateez', '2027 ATEEZ WORLD TOUR [ZERO TO ALL] IN INCHEON', '2027 ATEEZ WORLD TOUR [ZERO TO ALL] IN INCHEON', '인천', '인스파이어 아레나 (새 이름 NAVER ARENA)', DATE '2027-01-24',
         '시작 16:00 / 가격 165,000~209,000원 / 나이 7세 이상 / 예매처 NOL 티켓 https://nol.yanolja.com/ticket/products/26015983 / 해외 예매 https://world.nol.com/en/ticket/products/26015983 / 예매 열림 추가 좌석 2027-01-05 20:00 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://ateez.kqent.com/contents/6ae94a808d38027a8d6b8b65'),
        ('볼빨간사춘기', '볼빨간사춘기 CONCERT TOUR [Red Square] After Party', 'BOL4 CONCERT TOUR [Red Square] After Party', '서울', '무신사 개러지', DATE '2027-01-23',
         '시작 18:00 / 가격 121,000원 / 예매처 29CM https://ticket.29cm.co.kr/catalog/4442129 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://bol4.bstage.in/contents/6b20e3d98b2cb4227f5e80c7'),
        ('볼빨간사춘기', '볼빨간사춘기 CONCERT TOUR [Red Square] After Party', 'BOL4 CONCERT TOUR [Red Square] After Party', '서울', '무신사 개러지', DATE '2027-01-24',
         '시작 17:00 / 가격 121,000원 / 예매처 29CM https://ticket.29cm.co.kr/catalog/4442129 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://bol4.bstage.in/contents/6b20e3d98b2cb4227f5e80c7'),
        ('ive', 'IVE WORLD TOUR 〈SHOW WHAT I AM〉 ENCORE', 'IVE WORLD TOUR 〈SHOW WHAT I AM〉 ENCORE', '서울', 'KSPO DOME', DATE '2027-01-29',
         '시작 19:30 / 가격 154,000~198,000원 / 나이 7세 이상(2020년생까지) / 예매처 멜론티켓 https://ticket.melon.com/performance/index.htm?prodId=214368 / 해외 예매 https://tkglobal.melon.com/performance/index.htm?langCd=EN&prodId=214368 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://berriz.in/ko/IVE/notice/2962/'),
        ('ive', 'IVE WORLD TOUR 〈SHOW WHAT I AM〉 ENCORE', 'IVE WORLD TOUR 〈SHOW WHAT I AM〉 ENCORE', '서울', 'KSPO DOME', DATE '2027-01-30',
         '시작 18:00 / 가격 154,000~198,000원 / 나이 7세 이상(2020년생까지) / 예매처 멜론티켓 https://ticket.melon.com/performance/index.htm?prodId=214368 / 해외 예매 https://tkglobal.melon.com/performance/index.htm?langCd=EN&prodId=214368 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://berriz.in/ko/IVE/notice/2962/'),
        ('ive', 'IVE WORLD TOUR 〈SHOW WHAT I AM〉 ENCORE', 'IVE WORLD TOUR 〈SHOW WHAT I AM〉 ENCORE', '서울', 'KSPO DOME', DATE '2027-01-31',
         '시작 16:00 / 가격 154,000~198,000원 / 나이 7세 이상(2020년생까지) / 예매처 멜론티켓 https://ticket.melon.com/performance/index.htm?prodId=214368 / 해외 예매 https://tkglobal.melon.com/performance/index.htm?langCd=EN&prodId=214368 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://berriz.in/ko/IVE/notice/2962/'),
        ('seventeen', 'JEONGHAN X JOSHUA JOURNEY INTO [DREAMING] - BUSAN', 'JEONGHAN X JOSHUA JOURNEY INTO [DREAMING] - BUSAN', '부산', '벡스코 제1전시장', DATE '2027-01-30',
         '무대 정한 × 조슈아 (세븐틴 유닛) / 시작 18:00 / 가격 143,000원 / 나이 만 9세 이상 / 예매처 NOL 티켓 https://nol.yanolja.com/ticket/products/26017337 / 해외 예매 https://world.nol.com/en/ticket/products/26017337 / 확인처 예매처 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://nol.yanolja.com/ticket/products/26017337'),
        ('seventeen', 'JEONGHAN X JOSHUA JOURNEY INTO [DREAMING] - BUSAN', 'JEONGHAN X JOSHUA JOURNEY INTO [DREAMING] - BUSAN', '부산', '벡스코 제1전시장', DATE '2027-01-31',
         '무대 정한 × 조슈아 (세븐틴 유닛) / 시작 17:00 / 가격 143,000원 / 나이 만 9세 이상 / 예매처 NOL 티켓 https://nol.yanolja.com/ticket/products/26017337 / 해외 예매 https://world.nol.com/en/ticket/products/26017337 / 확인처 예매처 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://nol.yanolja.com/ticket/products/26017337'),
        ('(여자)아이들', '2027 MIYEON FAN-CON [this is MY scene]', '2027 MIYEON FAN-CON [this is MY scene]', '서울', 'YES24 LIVE HALL', DATE '2027-01-31',
         '무대 미연 ((여자)아이들 멤버) / 시작 18:00 / 가격 132,000원 / 예매처 YES24 티켓 https://ticket.yes24.com/Perf/61661 / 예매 열림 선예매 2027-01-05 20:00 / 예매 열림 일반 예매 2027-01-06 20:00 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 팬콘서트',
         'https://www.youtube.com/watch?v=Tw7onwuBk2I'),
        ('nct', '2027 JOHNNY B-day PARTY [Johnny''s Celebration Center 3] (16:00)', '2027 JOHNNY B-day PARTY [Johnny''s Celebration Center 3] (16:00)', '서울', 'YES24 LIVE HALL', DATE '2027-02-09',
         '무대 쟈니 (NCT 멤버) / 시작 16:00 / 가격 77,000원 / 나이 7세 이상(2020년생까지) / 예매처 YES24 티켓 https://ticket.yes24.com/Perf/61616 / 해외 예매 https://ticket.yes24.com/English/Perf/61616 / 예매 열림 선예매 2027-01-11 20:00 / 예매 열림 일반 예매 2027-01-12 20:00 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 팬미팅',
         'https://weverse.io/nct127/notice/42185'),
        ('nct', '2027 JOHNNY B-day PARTY [Johnny''s Celebration Center 3] (20:00)', '2027 JOHNNY B-day PARTY [Johnny''s Celebration Center 3] (20:00)', '서울', 'YES24 LIVE HALL', DATE '2027-02-09',
         '무대 쟈니 (NCT 멤버) / 시작 20:00 / 가격 77,000원 / 나이 7세 이상(2020년생까지) / 예매처 YES24 티켓 https://ticket.yes24.com/Perf/61616 / 해외 예매 https://ticket.yes24.com/English/Perf/61616 / 예매 열림 선예매 2027-01-11 20:00 / 예매 열림 일반 예매 2027-01-12 20:00 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 팬미팅',
         'https://weverse.io/nct127/notice/42185'),
        ('이영지', '2027 LEE YOUNGJI WORLD TOUR 〈2.0〉 IN SEOUL ENCORE', '2027 LEE YOUNGJI WORLD TOUR 〈2.0〉 IN SEOUL ENCORE', '서울', '올림픽공원 올림픽홀', DATE '2027-02-13',
         '시작 18:00 / 가격 123,000~143,000원 / 나이 만 7세 이상 / 예매처 NOL 티켓 https://nol.yanolja.com/ticket/products/26017887 / 해외 예매 https://world.nol.com/en/ticket/products/26017887 / 확인처 예매처 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://nol.yanolja.com/ticket/products/26017887'),
        ('이영지', '2027 LEE YOUNGJI WORLD TOUR 〈2.0〉 IN SEOUL ENCORE', '2027 LEE YOUNGJI WORLD TOUR 〈2.0〉 IN SEOUL ENCORE', '서울', '올림픽공원 올림픽홀', DATE '2027-02-14',
         '시작 17:00 / 가격 123,000~143,000원 / 나이 만 7세 이상 / 예매처 NOL 티켓 https://nol.yanolja.com/ticket/products/26017887 / 해외 예매 https://world.nol.com/en/ticket/products/26017887 / 확인처 예매처 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://nol.yanolja.com/ticket/products/26017887'),
        ('nct', '2027 TAEYONG CONCERT 〈TY TRACK II – PA:JANG〉', '2027 TAEYONG CONCERT 〈TY TRACK II – PA:JANG〉', '서울', '티켓링크 라이브 아레나', DATE '2027-02-20',
         '무대 태용 (NCT 멤버) / 시작 18:00 / 가격 165,000~220,000원 / 나이 7세 이상(2020년생까지) / 예매처 티켓링크 https://www.ticketlink.co.kr/product/67639 / 해외 예매 https://www.ticketlink.co.kr/global/en/product/67639 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://weverse.io/nct127/notice/41934'),
        ('nct', '2027 TAEYONG CONCERT 〈TY TRACK II – PA:JANG〉', '2027 TAEYONG CONCERT 〈TY TRACK II – PA:JANG〉', '서울', '티켓링크 라이브 아레나', DATE '2027-02-21',
         '무대 태용 (NCT 멤버) / 시작 17:00 / 가격 165,000~220,000원 / 나이 7세 이상(2020년생까지) / 예매처 티켓링크 https://www.ticketlink.co.kr/product/67639 / 해외 예매 https://www.ticketlink.co.kr/global/en/product/67639 / 확인처 공식 공지 / 확인한 날 2027-01-01 / 구분: 콘서트',
         'https://weverse.io/nct127/notice/41934')
)
INSERT INTO event (artist_id, title_ko, title_en, region, venue, event_date, description, official_url, approved_yn)
SELECT a.artist_id, seed.title_ko, LEFT(seed.title_en, 200), seed.region, seed.venue, seed.event_date, seed.description, seed.official_url, 'Y'
FROM seed
JOIN artist a ON LOWER(a.slug) = seed.slug_key
WHERE a.approved_yn = 'Y'
  AND NOT EXISTS (
      SELECT 1 FROM event existing
      WHERE existing.artist_id = a.artist_id
        AND existing.title_ko = seed.title_ko
        AND existing.event_date = seed.event_date
  );
