package com.domain.kride.domain.transit.controller;

import com.domain.kride.domain.transit.service.TransitRules;
import com.domain.kride.domain.transit.service.TransitService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 도착 카드 창구. 코스 장소 좌표 → 근처 역·정류장(nearby) → 지금 오는 차(arrivals).
 * 로그인 없이 쓴다. 좌표·역 이름은 로그에 남기지 않는다.
 */
@RestController
@RequestMapping("/api/transit")
@Tag(name = "도착 카드", description = "코스 장소 근처 역·정류장과 지금 오는 차 (열쇠가 없으면 가상 정보)")
public class TransitController {

    private static final Logger log = LoggerFactory.getLogger(TransitController.class);
    private static final Pattern STATION = Pattern.compile("^[가-힣A-Za-z0-9() .·-]{1,20}$");
    private static final Pattern STOP = Pattern.compile("^\\d{1,12}$");

    private final TransitService transitService;

    public TransitController(TransitService transitService) {
        this.transitService = transitService;
    }

    @Operation(summary = "열쇠 상태", description = "어느 공급사가 실제 정보이고 어느 쪽이 가상 정보인지 알려 준다.")
    @GetMapping("/health")
    public Map<String, Object> health() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("real", transitService.realSources());
        return out;
    }

    @Operation(summary = "근처 역·정류장", description = "좌표 둘레 1.5km 전철역과 경기 버스 정류소, 걷는 분(1분 67m).")
    @GetMapping("/nearby")
    public ResponseEntity<Map<String, Object>> nearby(@RequestParam(required = false) Double lat,
                                                      @RequestParam(required = false) Double lng) {
        if (lat == null || lng == null || !TransitRules.inKorea(lat, lng)) {
            return ResponseEntity.badRequest().body(Map.of("error", "out_of_range"));
        }
        try {
            return ResponseEntity.ok(transitService.nearby(lat, lng));
        } catch (TransitService.ProviderException e) {
            log.warn("transit_nearby_failed code={}", e.getMessage());
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("error", e.getMessage()));
        }
    }

    @Operation(summary = "지금 오는 차", description = "type=subway&station=역이름 또는 type=gbus&stop=정류소번호. walk=걷는 분.")
    @GetMapping("/arrivals")
    public ResponseEntity<Map<String, Object>> arrivals(@RequestParam(required = false) String type,
                                                        @RequestParam(required = false) String station,
                                                        @RequestParam(required = false) String stop,
                                                        @RequestParam(required = false, defaultValue = "0") int walk) {
        int walkMin = Math.max(0, Math.min(60, walk));
        String id;
        if ("subway".equals(type)) {
            id = station == null ? "" : station.trim();
            if (!STATION.matcher(id).matches()) return ResponseEntity.badRequest().body(Map.of("error", "bad_station"));
        } else if ("gbus".equals(type)) {
            id = stop == null ? "" : stop.trim();
            if (!STOP.matcher(id).matches()) return ResponseEntity.badRequest().body(Map.of("error", "bad_stop"));
        } else {
            return ResponseEntity.badRequest().body(Map.of("error", "bad_type"));
        }
        try {
            return ResponseEntity.ok(transitService.arrivals(type, id, walkMin));
        } catch (TransitService.ProviderException e) {
            log.warn("transit_arrivals_failed type={} code={}", type, e.getMessage());
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("error", e.getMessage()));
        }
    }
}
