package com.domain.kride.domain.transit.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class TransitRulesTest {

    @Test
    @DisplayName("걷는 시간은 1분 67m, 최소 1분이다 (도착 키링과 같은 규칙)")
    void walkMin() {
        assertThat(TransitRules.walkMin(330)).isEqualTo(5);
        assertThat(TransitRules.walkMin(10)).isEqualTo(1);
        assertThat(TransitRules.walkMin(Double.NaN)).isZero();
    }

    @Test
    @DisplayName("카카오 장소 이름에서 역 이름만 뽑는다")
    void stationName() {
        assertThat(TransitRules.stationName("강남역 2호선")).isEqualTo("강남");
        assertThat(TransitRules.stationName("신용산역 4호선")).isEqualTo("신용산");
    }

    @Test
    @DisplayName("한국 밖 좌표는 거절한다")
    void inKorea() {
        assertThat(TransitRules.inKorea(37.5, 127.0)).isTrue();
        assertThat(TransitRules.inKorea(0, 0)).isFalse();
        assertThat(TransitRules.inKorea(Double.NaN, 127)).isFalse();
    }

    @Test
    @DisplayName("서울 전철 응답을 공통 줄로 바꾸고 몇 역 전인지 읽는다")
    void normalizeSubway() {
        Map<String, Object> json = Map.of("realtimeArrivalList", List.of(
                Map.of("subwayId", "1004", "updnLine", "상행", "trainLineNm", "당고개행 - 삼각지방면",
                        "bstatnNm", "당고개", "barvlDt", "240", "arvlMsg2", "[2]번째 전역 (용산)", "arvlCd", "99"),
                Map.of("subwayId", "1004", "updnLine", "하행", "trainLineNm", "오이도행 - 서울역방면",
                        "bstatnNm", "오이도", "barvlDt", "0", "arvlMsg2", "전역 출발", "arvlCd", "2")));

        List<TransitRules.Row> rows = TransitRules.normalizeSubway(json);

        assertThat(rows).hasSize(2);
        assertThat(rows.get(0).name()).isEqualTo("당고개행");
        assertThat(rows.get(0).line()).isEqualTo("4호선");
        assertThat(rows.get(0).away()).isEqualTo(2);
        assertThat(rows.get(0).etaSec()).isEqualTo(240.0);
        assertThat(rows.get(1).away()).isEqualTo(-1);
    }

    @Test
    @DisplayName("경기 버스 응답을 공통 줄로 바꾼다")
    void normalizeGbus() {
        Map<String, Object> json = Map.of("response", Map.of("msgBody", Map.of("busArrivalList",
                Map.of("routeName", "7770", "routeDestName", "사당역", "predictTime1", "6",
                        "locationNo1", "3", "remainSeatCnt1", "11"))));

        List<TransitRules.Row> rows = TransitRules.normalizeGbus(json);

        assertThat(rows).singleElement().satisfies(r -> {
            assertThat(r.kind()).isEqualTo("B");
            assertThat(r.etaSec()).isEqualTo(360.0);
            assertThat(r.away()).isEqualTo(3);
            assertThat(r.seats()).isEqualTo(11);
        });
    }

    @Test
    @DisplayName("카드 줄은 빠른 차부터, 걷는 시간에 맞춰 한마디를 붙이고 떠난 차는 맨 뒤로 보낸다")
    void present() {
        List<TransitRules.Row> rows = List.of(
                new TransitRules.Row("T", "a", "떠난행", "4호선", "", null, -1, null),
                new TransitRules.Row("T", "b", "당고개행", "4호선", "삼각지방면", 240.0, 2, null),
                new TransitRules.Row("B", "c", "7770", "사당역", "사당역", 600.0, 4, 11));

        List<Map<String, Object>> out = TransitRules.present(rows, 3, 3);

        assertThat(out).extracting(m -> m.get("name")).containsExactly("당고개행", "7770", "떠난행");
        assertThat(out.get(0)).containsEntry("eta", "4분").containsEntry("status", "2역 전")
                .containsEntry("msg", "지금 나가요").containsEntry("pos", 50).containsEntry("etaSec", 240);
        assertThat(out.get(1)).containsEntry("extra", "11석").containsEntry("msg", "여유 있어요");
        assertThat(out.get(2)).containsEntry("eta", "출발").containsEntry("gone", true).containsEntry("etaSec", -1);
    }

    @Test
    @DisplayName("가상 도착 정보는 시간이 흐르면 차가 다가온다")
    void mockRowsMoveWithTime() {
        double first = TransitRules.mockRows("subway", 0).get(0).etaSec();
        double later = TransitRules.mockRows("subway", 60_000).get(0).etaSec();
        assertThat(later).isEqualTo(first - 60);
        assertThat(TransitRules.mockRows("gbus", 0)).extracting(TransitRules.Row::name).containsExactly("7770", "88", "M5107");
    }
}
