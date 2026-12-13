package com.domain.kride.domain.transit.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 도착 카드 계산 규칙. 도착 키링(feed-mina/esp32_koreaTraffic shared/live.js)의 규칙을 그대로 옮겼다.
 * 공급사 응답 → 공통 줄(Row) → 카드에 그릴 줄(Map). 좌표·주소·열쇠는 여기서 저장하지 않는다.
 */
public final class TransitRules {

    private TransitRules() {
    }

    /** 걷는 속도. 도착 키링과 같이 1분에 67m로 잡는다. */
    public static final double WALK_METERS_PER_MIN = 67.0;

    private static final Map<String, String> LINE = Map.ofEntries(
            Map.entry("1001", "1호선"), Map.entry("1002", "2호선"), Map.entry("1003", "3호선"),
            Map.entry("1004", "4호선"), Map.entry("1005", "5호선"), Map.entry("1006", "6호선"),
            Map.entry("1007", "7호선"), Map.entry("1008", "8호선"), Map.entry("1009", "9호선"),
            Map.entry("1032", "GTX-A"), Map.entry("1063", "경의중앙"), Map.entry("1065", "공항철도"),
            Map.entry("1067", "경춘선"), Map.entry("1075", "수인분당"), Map.entry("1077", "신분당"),
            Map.entry("1081", "경강선"), Map.entry("1092", "우이신설"), Map.entry("1093", "서해선"),
            Map.entry("1094", "신림선"));

    private static final Pattern NTH_STATION = Pattern.compile("\\[(\\d+)\\]번째 전역");

    /** 공통 줄. etaSec·away·seats 는 모르면 null. away: 0 = 들어오는 중, -1 = 떠남. */
    public record Row(String kind, String key, String name, String line, String toward,
                      Double etaSec, Integer away, Integer seats) {
    }

    public static boolean inKorea(double lat, double lng) {
        return Double.isFinite(lat) && Double.isFinite(lng) && lng >= 124 && lng <= 132 && lat >= 33 && lat <= 39;
    }

    public static int walkMin(double meters) {
        if (!Double.isFinite(meters)) return 0;
        return (int) Math.max(1, Math.round(meters / WALK_METERS_PER_MIN));
    }

    public static String clean(Object value) {
        if (value == null) return "";
        return String.valueOf(value).replaceAll("[|\\r\\n\\x00-\\x1f]", " ").replaceAll("\\s+", " ").trim();
    }

    /** 카카오 장소 이름("강남역 2호선") → 전철 도착 정보에 넣을 역 이름("강남"). */
    public static String stationName(String placeName) {
        String first = clean(placeName).split(" ")[0];
        return first.length() > 1 && first.endsWith("역") ? first.substring(0, first.length() - 1) : first;
    }

    private static Double num(Object value) {
        if (value == null) return null;
        String text = String.valueOf(value).trim();
        if (text.isEmpty()) return null;
        try {
            double parsed = Double.parseDouble(text);
            return Double.isFinite(parsed) ? parsed : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static List<Map<?, ?>> list(Object value) {
        List<Map<?, ?>> out = new ArrayList<>();
        if (value instanceof List<?> items) {
            for (Object item : items) if (item instanceof Map<?, ?> map) out.add(map);
        } else if (value instanceof Map<?, ?> map) {
            out.add(map);
        }
        return out;
    }

    private static Object path(Object root, String... keys) {
        Object cur = root;
        for (String key : keys) {
            if (!(cur instanceof Map<?, ?> map)) return null;
            cur = map.get(key);
        }
        return cur;
    }

    /** 수도권 전철 실시간 도착(realtimeStationArrival) → 공통 줄. */
    public static List<Row> normalizeSubway(Map<String, Object> json) {
        List<Row> rows = new ArrayList<>();
        for (Map<?, ?> t : list(path(json, "realtimeArrivalList"))) {
            String code = clean(t.get("arvlCd"));
            String msg = clean(t.get("arvlMsg2"));
            Double sec = num(t.get("barvlDt"));
            Integer away = null;
            Matcher nth = NTH_STATION.matcher(msg);
            if (nth.find()) away = Integer.parseInt(nth.group(1));
            else if ("2".equals(code)) away = -1;
            else if ("0".equals(code) || "1".equals(code)) away = 0;
            else if ("3".equals(code) || "4".equals(code) || "5".equals(code)) away = 1;
            else if (sec != null && sec > 0) away = (int) Math.max(1, Math.round(sec / 120));

            String lineNm = clean(t.get("trainLineNm"));
            int dash = lineNm.indexOf(" - ");
            String dest = clean(t.get("bstatnNm"));
            if (dest.isEmpty()) dest = dash > 0 ? lineNm.substring(0, dash).replaceAll("행$", "") : lineNm;
            String toward = dash > 0 ? lineNm.substring(dash + 3) : "";
            String line = LINE.getOrDefault(clean(t.get("subwayId")), "");
            String updn = clean(t.get("updnLine"));
            Double etaSec = sec != null && sec > 0 ? sec : (away != null && away == 0 ? 0.0 : null);
            if (dest.isEmpty() || (away == null && etaSec == null)) continue;
            rows.add(new Row("T", line + "|" + updn, dest + "행", line, toward, etaSec, away, null));
        }
        return rows;
    }

    /** 경기 버스 도착(getBusArrivalListv2) → 공통 줄. 한 노선에서 가장 먼저 오는 차만 쓴다. */
    public static List<Row> normalizeGbus(Map<String, Object> json) {
        List<Row> rows = new ArrayList<>();
        for (Map<?, ?> b : list(path(json, "response", "msgBody", "busArrivalList"))) {
            Double min = num(b.get("predictTime1"));
            Double sec = num(b.get("predictTimeSec1"));
            Double seats = num(b.get("remainSeatCnt1"));
            Double location = num(b.get("locationNo1"));
            String name = clean(b.get("routeName"));
            Double etaSec = sec != null && sec > 0 ? sec : (min != null && min > 0 ? min * 60 : null);
            Integer away = location == null ? null : location.intValue();
            if (name.isEmpty() || (away == null && etaSec == null)) continue;
            String dest = clean(b.get("routeDestName"));
            rows.add(new Row("B", name, name, dest, dest, etaSec,
                    away, seats != null && seats >= 0 ? seats.intValue() : null));
        }
        return rows;
    }

    private static double order(Row r) {
        if (r.away() != null && r.away() == -1) return 1e9;
        if (r.etaSec() != null) return r.etaSec();
        if (r.away() != null) return r.away() * 120.0;
        return 1e8;
    }

    /** 공통 줄 → 카드에 그릴 줄. walk = 정류장까지 걷는 분. 가장 먼저 오는 차부터 max 대. */
    public static List<Map<String, Object>> present(List<Row> rows, int walk, int max) {
        List<Map<String, Object>> out = new ArrayList<>();
        rows.stream().sorted(Comparator.comparingDouble(TransitRules::order)).limit(max).forEach(r -> {
            boolean gone = r.away() != null && r.away() == -1;
            Integer min = r.etaSec() == null ? null : (int) Math.ceil(r.etaSec() / 60);
            String unit = "B".equals(r.kind()) ? "정류장" : "역";
            String eta;
            String status;
            String msg;
            if (gone) {
                eta = "출발";
                status = "출발";
                msg = "출발했어요";
            } else if ((r.away() != null && r.away() == 0) || (min != null && min == 0)
                    || (r.etaSec() != null && r.etaSec() <= 30)) {
                eta = "곧";
                status = "곧 도착";
                msg = walk > 1 ? "다음 차 타요" : "지금 타요";
            } else {
                eta = min != null ? min + "분" : r.away() + unit;
                status = r.away() != null ? r.away() + unit + " 전" : min + "분 뒤";
                msg = min == null ? "" : spareMessage(min - walk);
            }
            double steps = gone ? 0 : r.away() != null ? r.away() : min != null ? min / 2.0 : 4;
            int pos = (int) Math.max(0, Math.min(100, Math.round(100 - steps * 25)));
            String extra = r.seats() != null ? r.seats() + "석" : "T".equals(r.kind()) ? r.line() : "";
            int sec = !gone && r.etaSec() != null ? (int) Math.max(0, Math.round(r.etaSec())) : -1;

            Map<String, Object> item = new LinkedHashMap<>();
            item.put("kind", r.kind());
            item.put("name", r.name());
            item.put("line", r.line());
            item.put("toward", r.toward());
            item.put("eta", eta);
            item.put("etaSec", sec);
            item.put("pos", pos);
            item.put("status", status);
            item.put("extra", extra);
            item.put("msg", msg);
            item.put("gone", gone);
            out.add(item);
        });
        return out;
    }

    /** 걸어가고 남는 분 → 한마디. 도착 키링과 같은 경계값. */
    public static String spareMessage(int spare) {
        if (spare < 0) return "다음 차 타요";
        if (spare <= 1) return "지금 나가요";
        if (spare <= 4) return "슬슬 준비해요";
        return "여유 있어요";
    }

    /** 열쇠가 없을 때 쓰는 가상 도착 정보. 시간이 흐르면 차가 다가온다(실제 노선이 아니다). */
    public static List<Row> mockRows(String type, long nowMs) {
        long t = nowMs / 1000;
        if ("gbus".equals(type)) {
            return List.of(mock("B", "7770", "가상 종점", t, 420, 0, 11),
                    mock("B", "88", "가상 종점", t, 660, 200, null),
                    mock("B", "M5107", "가상 종점", t, 900, 500, 23));
        }
        return List.of(mock("T", "가상종점행", "가상선", t, 360, 0, null),
                mock("T", "가상기점행", "가상선", t, 480, 150, null),
                mock("T", "가상종점행", "가상선", t, 360, 180, null));
    }

    private static Row mock(String kind, String name, String line, long t, int period, int offset, Integer seats) {
        long etaSec = period - ((t + offset) % period);
        int away = etaSec <= 20 ? 0 : (int) Math.max(1, Math.ceil(etaSec / 110.0));
        String key = "B".equals(kind) ? name : line + "|" + name;
        String toward = "B".equals(kind) ? line : "가상종점행".equals(name) ? "가상역 나 방면" : "가상역 가 방면";
        return new Row(kind, key, name, line, toward, (double) etaSec, away, seats);
    }
}
