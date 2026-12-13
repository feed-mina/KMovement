package com.domain.kride.domain.transit.service;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

/**
 * 도착 카드용 근처 역·정류장 찾기와 지금 오는 차.
 * 도착 키링(esp32_koreaTraffic server/live-api.mjs)과 같은 공급사·규칙을 쓴다:
 * 카카오 로컬 SW8 1.5km, 서울 전철 실시간 도착, 경기 버스 v2.
 * 열쇠가 비어 있으면 그 부분은 가상 정보를 돌려준다. 좌표·열쇠는 로그나 저장소에 남기지 않는다.
 */
@Service
public class TransitService {

    static final String KAKAO_CATEGORY = "https://dapi.kakao.com/v2/local/search/category.json";
    static final String GBUS = "https://apis.data.go.kr/6410000/";
    static final String SUBWAY = "http://swopenapi.seoul.go.kr/api/subway/";

    private static final long NEARBY_TTL_MS = 10 * 60 * 1000L;
    private static final long ARRIVALS_TTL_MS = 20 * 1000L;
    private static final int CACHE_MAX = 500;

    private final WebClient webClient;
    private final String kakaoKey;
    private final String subwayKey;
    private final String gbusKey;
    private final Duration timeout;
    private final LongSupplier clock;
    private final Map<String, Cached> cache = new ConcurrentHashMap<>();

    private record Cached(long expiresAt, Map<String, Object> value) {
    }

    /** 공급사가 막히거나 이상한 답을 줄 때. 메시지에는 열쇠·좌표를 넣지 않는다. */
    public static class ProviderException extends RuntimeException {
        public ProviderException(String code) {
            super(code);
        }
    }

    @Autowired
    public TransitService(
            WebClient.Builder webClientBuilder,
            @Value("${transit.kakao-rest-key:}") String kakaoKey,
            @Value("${transit.seoul-subway-key:}") String subwayKey,
            @Value("${transit.gyeonggi-bus-key:}") String gbusKey,
            @Value("${transit.timeout:5s}") Duration timeout) {
        this(webClientBuilder.build(), kakaoKey, subwayKey, gbusKey, timeout, System::currentTimeMillis);
    }

    TransitService(WebClient webClient, String kakaoKey, String subwayKey, String gbusKey,
                   Duration timeout, LongSupplier clock) {
        this.webClient = webClient;
        this.kakaoKey = kakaoKey == null ? "" : kakaoKey.trim();
        this.subwayKey = subwayKey == null ? "" : subwayKey.trim();
        this.gbusKey = gbusKey == null ? "" : gbusKey.trim();
        this.timeout = timeout;
        this.clock = clock;
    }

    /** 어떤 열쇠가 들어 있는지만 알려 준다(값은 내보내지 않는다). */
    public Map<String, Boolean> realSources() {
        Map<String, Boolean> out = new LinkedHashMap<>();
        out.put("place", !kakaoKey.isEmpty());
        out.put("subway", !subwayKey.isEmpty());
        out.put("bus", !gbusKey.isEmpty());
        return out;
    }

    /** 좌표 둘레의 전철역(1.5km)과 경기 버스 정류소. 같은 동네는 10분 동안 다시 묻지 않는다. */
    public Map<String, Object> nearby(double lat, double lng) {
        // 약 100m 칸으로 묶어 캐시한다. 원래 좌표는 캐시 열쇠에도 남기지 않는다.
        String key = "nearby:" + Math.round(lat * 1000) + ":" + Math.round(lng * 1000);
        return cached(key, NEARBY_TTL_MS, () -> {
            Map<String, Object> mode = new LinkedHashMap<>();
            Map<String, Object> out = new LinkedHashMap<>();
            if (kakaoKey.isEmpty()) {
                out.put("subway", mockSubway());
                mode.put("subway", "mock");
            } else {
                out.put("subway", nearbySubway(lat, lng));
                mode.put("subway", "kakao");
            }
            if (gbusKey.isEmpty()) {
                out.put("bus", mockBus());
                mode.put("bus", "mock");
            } else {
                try {
                    out.put("bus", nearbyGbus(lat, lng));
                    mode.put("bus", "gbus");
                } catch (RuntimeException e) {
                    // 버스 쪽이 막혀도 전철 목록은 돌려준다.
                    out.put("bus", List.of());
                    mode.put("bus", "error");
                }
            }
            out.put("mode", mode);
            return out;
        });
    }

    /** 한 역(type=subway, id=역 이름) 또는 정류소(type=gbus, id=정류소 번호)에 지금 오는 차 3대. */
    public Map<String, Object> arrivals(String type, String id, int walk) {
        String key = "arrivals:" + type + ":" + id;
        Map<String, Object> raw = cached(key, ARRIVALS_TTL_MS, () -> {
            long now = clock.getAsLong();
            List<TransitRules.Row> rows;
            String mode;
            if ("subway".equals(type)) {
                if (subwayKey.isEmpty()) {
                    rows = TransitRules.mockRows("subway", now);
                    mode = "mock";
                } else {
                    URI uri = UriComponentsBuilder.fromUriString(SUBWAY)
                            .pathSegment(subwayKey, "json", "realtimeStationArrival", "0", "20", id)
                            .encode(StandardCharsets.UTF_8).build().toUri();
                    rows = TransitRules.normalizeSubway(getJson(uri, null));
                    mode = "real";
                }
            } else {
                if (gbusKey.isEmpty()) {
                    rows = TransitRules.mockRows("gbus", now);
                    mode = "mock";
                } else {
                    URI uri = UriComponentsBuilder.fromUriString(GBUS + "busarrivalservice/v2/getBusArrivalListv2")
                            .queryParam("serviceKey", gbusKey).queryParam("stationId", id).queryParam("format", "json")
                            .encode(StandardCharsets.UTF_8).build().toUri();
                    rows = TransitRules.normalizeGbus(getJson(uri, null));
                    mode = "real";
                }
            }
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("rows", rows);
            out.put("mode", mode);
            out.put("at", now);
            return out;
        });
        @SuppressWarnings("unchecked")
        List<TransitRules.Row> rows = (List<TransitRules.Row>) raw.get("rows");
        // 캐시된 차 시간은 지난 초만큼 줄여서 보여 준다.
        long elapsedSec = Math.max(0, (clock.getAsLong() - (long) raw.get("at")) / 1000);
        List<TransitRules.Row> aged = rows.stream().map(r -> r.etaSec() == null || elapsedSec == 0 ? r
                : new TransitRules.Row(r.kind(), r.key(), r.name(), r.line(), r.toward(),
                Math.max(0, r.etaSec() - elapsedSec), r.away(), r.seats())).toList();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rows", TransitRules.present(aged, walk, 3));
        out.put("mode", raw.get("mode"));
        out.put("at", clock.getAsLong());
        return out;
    }

    private List<Map<String, Object>> nearbySubway(double lat, double lng) {
        URI uri = UriComponentsBuilder.fromUriString(KAKAO_CATEGORY)
                .queryParam("category_group_code", "SW8").queryParam("x", lng).queryParam("y", lat)
                .queryParam("radius", 1500).queryParam("sort", "distance").queryParam("size", 10)
                .encode(StandardCharsets.UTF_8).build().toUri();
        Map<String, Object> json = getJson(uri, "KakaoAK " + kakaoKey);
        Map<String, Map<String, Object>> seen = new LinkedHashMap<>();
        Object documents = json.get("documents");
        if (documents instanceof List<?> list) {
            for (Object d : list) {
                if (!(d instanceof Map<?, ?> doc)) continue;
                String placeName = TransitRules.clean(doc.get("place_name"));
                String station = TransitRules.stationName(placeName);
                if (station.isEmpty()) continue;
                String[] parts = placeName.split(" ");
                String line = parts.length > 1 ? String.join(" ", java.util.Arrays.copyOfRange(parts, 1, parts.length)) : "";
                double dist = parseDouble(doc.get("distance"));
                Map<String, Object> cur = seen.get(station);
                if (cur != null) {
                    @SuppressWarnings("unchecked")
                    List<String> lines = (List<String>) cur.get("lines");
                    if (!line.isEmpty() && !lines.contains(line)) lines.add(line);
                } else {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("station", station);
                    item.put("lines", new ArrayList<>(line.isEmpty() ? List.of() : List.of(line)));
                    item.put("dist", Math.round(dist));
                    item.put("walk", TransitRules.walkMin(dist));
                    seen.put(station, item);
                }
            }
        }
        return seen.values().stream().limit(5).toList();
    }

    private List<Map<String, Object>> nearbyGbus(double lat, double lng) {
        URI uri = UriComponentsBuilder.fromUriString(GBUS + "busstationservice/v2/getBusStationAroundListv2")
                .queryParam("serviceKey", gbusKey).queryParam("x", lng).queryParam("y", lat).queryParam("format", "json")
                .encode(StandardCharsets.UTF_8).build().toUri();
        Map<String, Object> json = getJson(uri, null);
        Object items = json.get("response") instanceof Map<?, ?> r && r.get("msgBody") instanceof Map<?, ?> b
                ? b.get("busStationAroundList") : null;
        List<Map<?, ?>> list = new ArrayList<>();
        if (items instanceof List<?> l) {
            for (Object o : l) if (o instanceof Map<?, ?> m) list.add(m);
        } else if (items instanceof Map<?, ?> m) {
            list.add(m);
        }
        return list.stream().map(s -> {
                    double dist = parseDouble(s.get("distance"));
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("id", TransitRules.clean(s.get("stationId")));
                    item.put("name", TransitRules.clean(s.get("stationName")));
                    item.put("no", TransitRules.clean(s.get("mobileNo")));
                    item.put("dist", Math.round(dist));
                    item.put("walk", TransitRules.walkMin(dist));
                    return item;
                })
                .filter(s -> String.valueOf(s.get("id")).matches("\\d{1,12}") && !String.valueOf(s.get("name")).isEmpty())
                .sorted(java.util.Comparator.comparingLong(s -> (long) s.get("dist")))
                .limit(6).toList();
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> getJson(URI uri, String authorization) {
        try {
            WebClient.RequestHeadersSpec<?> spec = webClient.get().uri(uri).accept(MediaType.APPLICATION_JSON);
            if (authorization != null) spec = spec.header("Authorization", authorization);
            Map<String, Object> body = spec.retrieve().bodyToMono(Map.class).timeout(timeout).block();
            if (body == null) throw new ProviderException("provider_error");
            return body;
        } catch (ProviderException e) {
            throw e;
        } catch (RuntimeException e) {
            // 열쇠가 승인 전이면 JSON 대신 XML 이 와서 여기로 온다. 원인 글에는 주소(열쇠 포함)가 섞일 수 있어 버린다.
            throw new ProviderException("provider_error");
        }
    }

    private Map<String, Object> cached(String key, long ttlMs, Supplier<Map<String, Object>> load) {
        long now = clock.getAsLong();
        Cached hit = cache.get(key);
        if (hit != null && hit.expiresAt() > now) return hit.value();
        Map<String, Object> value = load.get();
        if (cache.size() >= CACHE_MAX) cache.clear();
        cache.put(key, new Cached(now + ttlMs, value));
        return value;
    }

    private static double parseDouble(Object value) {
        try {
            return value == null ? Double.NaN : Double.parseDouble(String.valueOf(value));
        } catch (NumberFormatException e) {
            return Double.NaN;
        }
    }

    private static List<Map<String, Object>> mockSubway() {
        return List.of(
                Map.of("station", "가상역 가", "lines", List.of("가상선"), "dist", 330, "walk", 5),
                Map.of("station", "가상역 나", "lines", List.of("가상선"), "dist", 870, "walk", 13));
    }

    private static List<Map<String, Object>> mockBus() {
        return List.of(
                Map.of("id", "900001", "name", "가상 정류장 A", "no", "00001", "dist", 210, "walk", 3),
                Map.of("id", "900002", "name", "가상 정류장 B", "no", "00002", "dist", 400, "walk", 6));
    }
}
