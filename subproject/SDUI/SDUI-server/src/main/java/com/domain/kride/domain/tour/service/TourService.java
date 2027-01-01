package com.domain.kride.domain.tour.service;

import com.domain.kride.domain.tour.client.TourApiClient;
import com.domain.kride.domain.tour.domain.HolyContentRepository;
import com.domain.kride.domain.tour.domain.TourPoi;
import com.domain.kride.domain.tour.domain.TourPoiRepository;
import com.domain.kride.domain.tour.dto.HolyContentOptionDto;
import com.domain.kride.domain.tour.dto.HolyPoiDto;
import com.domain.kride.domain.tour.dto.HolyReviewItemDto;
import com.domain.kride.domain.tour.dto.TourPoiDto;
import com.domain.kride.domain.tour.dto.TourRegionDto;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 관광 POI 서비스 — TourAPI 조회 오케스트레이션 + 성지(tour_poi) 조회.
 * Epic #74 · Dev-2(#76) · Dev-4(#96-A).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class TourService {

    private final TourApiClient tourApiClient;
    private final TourPoiRepository tourPoiRepository;
    private final HolyContentRepository holyContentRepository;
    private final com.domain.kride.domain.tour.domain.HolyReviewAuditRepository holyReviewAuditRepository;

    /** 맛집(음식점, contentTypeId=39) 조회 편의 메서드. */
    public static final String CONTENT_TYPE_RESTAURANT = "39";

    /** 성지 목록에서 제외할 공공 데이터 소스. */
    public static final String SOURCE_TOURAPI = "TOURAPI";

    /** 검수 통과 상태. */
    public static final String REVIEW_APPROVED = "APPROVED";

    private static final long REGION_CACHE_TTL_MILLIS = 10 * 60 * 1000L;
    private final Map<String, RegionCacheEntry> regionCache = new ConcurrentHashMap<>();

    /** 성지 목록 응답 상한 — 전국 시드(V90) 이후 지역당 수천 행이 될 수 있다. */
    static final int HOLY_MAX_RESULTS = 300;

    /**
     * TourAPI 표준 시/도 코드. TOUR_API_KEY 미설정·장애 시에도 지역 탐색이
     * 서울로 쪼그라들지 않도록 서버가 전국 목록을 보장한다
     * (scripts/build_holy_poi_seed.py 의 SIDO_TO_AREA 매핑과 동일 코드 체계).
     */
    static final List<TourRegionDto> NATIONWIDE_AREAS = List.of(
            new TourRegionDto("1", "서울"), new TourRegionDto("2", "인천"),
            new TourRegionDto("3", "대전"), new TourRegionDto("4", "대구"),
            new TourRegionDto("5", "광주"), new TourRegionDto("6", "부산"),
            new TourRegionDto("7", "울산"), new TourRegionDto("8", "세종"),
            new TourRegionDto("31", "경기"), new TourRegionDto("32", "강원"),
            new TourRegionDto("33", "충북"), new TourRegionDto("34", "충남"),
            new TourRegionDto("35", "경북"), new TourRegionDto("36", "경남"),
            new TourRegionDto("37", "전북"), new TourRegionDto("38", "전남"),
            new TourRegionDto("39", "제주"));

    private record RegionCacheEntry(List<TourRegionDto> regions, long cachedAt) {
        boolean isFresh(long now) {
            return now - cachedAt < REGION_CACHE_TTL_MILLIS;
        }
    }

    public List<TourPoiDto> getPois(String areaCode, String sigunguCode, String contentTypeId,
                                    String arrange, int numOfRows, int pageNo) {
        int rows = numOfRows <= 0 ? 20 : Math.min(numOfRows, 100);
        int page = pageNo <= 0 ? 1 : pageNo;
        log.info("[TourService] POI 조회 - area={}, sigungu={}, type={}, arrange={}, rows={}, page={}",
                areaCode, sigunguCode, contentTypeId, arrange, rows, page);
        return tourApiClient.areaBasedList(areaCode, sigunguCode, contentTypeId, arrange, rows, page);
    }

    public List<TourPoiDto> getRestaurants(String areaCode, String sigunguCode, String arrange,
                                           int numOfRows, int pageNo) {
        return getPois(areaCode, sigunguCode, CONTENT_TYPE_RESTAURANT, arrange, numOfRows, pageNo);
    }

    /**
     * 성지(HOLY) POI 목록 — tour_poi에서 공공(TOURAPI) 제외 + 검수 승인(APPROVED)분만.
     * 데이터 파이프라인 1차: 시드(V76) 서빙. 후속: LLM 정제 투입분(PENDING)은 검수 후 노출.
     */
    public List<HolyPoiDto> getHolyPois() {
        return getHolyPois(null, null, null, null);
    }

    public List<HolyPoiDto> getHolyPois(String areaCode, String sigunguCode) {
        return getHolyPois(areaCode, sigunguCode, null, null);
    }

    public List<HolyPoiDto> getHolyPois(String areaCode, String sigunguCode, String sigunguName) {
        return getHolyPois(areaCode, sigunguCode, sigunguName, null);
    }

    public List<HolyPoiDto> getHolyPois(String areaCode, String sigunguCode, String sigunguName, Long contentSqno) {
        return getHolyPois(areaCode, sigunguCode, sigunguName, contentSqno, null);
    }

    /** kind='FOOD' → 식당·카페 촬영지(HOLY_FOOD, '성지 맛집' 칩)만. 그 외/미지정은 전체. */
    public List<HolyPoiDto> getHolyPois(String areaCode, String sigunguCode, String sigunguName,
                                        Long contentSqno, String kind) {
        List<TourPoi> rows = tourPoiRepository
                .findHolyPoisByRegion(SOURCE_TOURAPI, REVIEW_APPROVED, areaCode, sigunguCode,
                        sigunguName, contentSqno, kind, PageRequest.of(0, HOLY_MAX_RESULTS));
        java.util.Map<Long, String> badges = evidenceBadges(rows, contentSqno);
        java.util.Set<Long> verified = verifiedPois(rows);
        List<HolyPoiDto> pois = rows.stream()
                .map(p -> HolyPoiDto.from(p, p.getPoiSqno() == null ? null : badges.get(p.getPoiSqno()),
                        verified == null || p.getPoiSqno() == null ? null : verified.contains(p.getPoiSqno())))
                .toList();
        log.info("[TourService] 성지 POI 조회 - area={}, sigungu={}, sigunguName={}, content={}, kind={}, {}건",
                areaCode, sigunguCode, sigunguName, contentSqno, kind, pois.size());
        return pois;
    }

    /** 아티스트에 이어진 성지 — 확정·비공식·확인 필요 순. areaCode 가 없으면 전국. */
    public List<HolyPoiDto> getHolyPoisByArtist(String areaCode, Long artistId) {
        String area = areaCode == null ? "" : areaCode.trim();
        List<TourPoi> rows = tourPoiRepository
                .findHolyPoisByArtist(SOURCE_TOURAPI, REVIEW_APPROVED, area, artistId, HOLY_MAX_RESULTS);
        java.util.Map<Long, String> badges = badgeMap(rows, ids -> tourPoiRepository.findEvidenceBadgesForArtist(ids, artistId));
        List<HolyPoiDto> pois = rows.stream()
                .map(p -> HolyPoiDto.from(p, p.getPoiSqno() == null ? null : badges.get(p.getPoiSqno())))
                .toList();
        log.info("[TourService] 아티스트 성지 조회 - area={}, artist={}, {}건", area, artistId, pois.size());
        return pois;
    }

    /** 성지가 있는 공개 아티스트 목록(명단 순서). */
    public List<com.domain.kride.domain.tour.dto.HolyArtistDto> getHolyArtists() {
        return tourPoiRepository.findHolyArtists(SOURCE_TOURAPI, REVIEW_APPROVED).stream()
                .filter(row -> row != null && row.length >= 4 && row[0] != null && row[1] != null)
                .map(row -> new com.domain.kride.domain.tour.dto.HolyArtistDto(
                        ((Number) row[0]).longValue(), row[1].toString(),
                        row[2] == null ? 0L : ((Number) row[2]).longValue(),
                        row[3] == null ? 0L : ((Number) row[3]).longValue()))
                .toList();
    }

    /**
     * 근거 조회가 실패해도 성지 목록은 그대로 보여준다(표시만 빠진다).
     * 작품/아티스트 화면(contentSqno)이면 그 아티스트의 근거만 본다.
     */
    private java.util.Map<Long, String> evidenceBadges(List<TourPoi> rows, Long contentSqno) {
        return badgeMap(rows, ids -> contentSqno == null
                ? tourPoiRepository.findEvidenceBadges(ids)
                : tourPoiRepository.findEvidenceBadgesForContent(ids, contentSqno));
    }

    /** 확정 근거가 있는 장소 번호. 조회가 실패하면 null(모름)이고 목록은 그대로 보여준다. */
    private java.util.Set<Long> verifiedPois(List<TourPoi> rows) {
        List<Long> ids = rows.stream().map(TourPoi::getPoiSqno).filter(java.util.Objects::nonNull).toList();
        if (ids.isEmpty()) return java.util.Set.of();
        try {
            List<Number> found = tourPoiRepository.findVerifiedPoiSqnos(ids);
            return found == null ? java.util.Set.of()
                    : found.stream().map(Number::longValue).collect(java.util.stream.Collectors.toSet());
        } catch (RuntimeException e) {
            log.warn("[TourService] 확정 근거 조회 실패 - 표시 없이 진행: {}", e.getMessage());
            return null;
        }
    }

    private java.util.Map<Long, String> badgeMap(List<TourPoi> rows,
                                                 java.util.function.Function<List<Long>, List<Object[]>> query) {
        List<Long> ids = rows.stream().map(TourPoi::getPoiSqno).filter(java.util.Objects::nonNull).toList();
        if (ids.isEmpty()) return java.util.Map.of();
        try {
            List<Object[]> found = query.apply(ids);
            java.util.Map<Long, String> out = new java.util.HashMap<>();
            if (found == null) return out;
            for (Object[] row : found) {
                if (row == null || row.length < 2 || row[0] == null || row[1] == null) continue;
                String status = row[1].toString();
                if (HolyPoiDto.PENDING.equals(status) || HolyPoiDto.UNOFFICIAL.equals(status)) {
                    out.put(((Number) row[0]).longValue(), status);
                }
            }
            return out;
        } catch (RuntimeException e) {
            log.warn("[TourService] 근거 검수 상태 조회 실패 - 표시 없이 진행: {}", e.getMessage());
            return java.util.Map.of();
        }
    }

    /** 작품/아티스트 필터 선택지 검색 — 성지 수 내림차순, 상한 1~50(기본 20). */
    public List<HolyContentOptionDto> searchHolyContents(String q, String category, int limit) {
        int rows = Math.min(Math.max(limit, 1), 50);
        String query = q == null ? "" : q.trim();
        String cleanCategory = category == null ? "" : category.trim();
        return holyContentRepository
                .searchOptions(query, cleanCategory, PageRequest.of(0, rows))
                .stream()
                .map(HolyContentOptionDto::from)
                .toList();
    }

    /**
     * TourAPI 지역 코드를 짧은 TTL로 캐시한다. 갱신 실패 시 마지막 성공값을 반환한다.
     */
    public List<TourRegionDto> getAreas(String areaCode) {
        String normalizedAreaCode = areaCode == null ? "" : areaCode.trim();
        String cacheKey = normalizedAreaCode.isEmpty() ? "areas" : "districts:" + normalizedAreaCode;
        long now = System.currentTimeMillis();
        RegionCacheEntry cached = regionCache.get(cacheKey);
        if (cached != null && cached.isFresh(now)) return cached.regions();

        boolean provinceRequest = normalizedAreaCode.isEmpty();
        try {
            List<TourRegionDto> regions = List.copyOf(tourApiClient.areaCodes(normalizedAreaCode));
            if (!regions.isEmpty()) {
                regionCache.put(cacheKey, new RegionCacheEntry(regions, now));
                return regions;
            }
            if (cached != null) return cached.regions();
            return provinceRequest ? NATIONWIDE_AREAS : List.of();
        } catch (RuntimeException error) {
            if (cached != null) {
                log.warn("[TourService] 지역 코드 갱신 실패, 마지막 성공 캐시 사용 - key={}", cacheKey, error);
                return cached.regions();
            }
            // 시/도 목록만은 TourAPI 없이도 보장한다 — 키 미설정/장애 시 프론트가
            // 서울 폴백으로 쪼그라들어 전국 성지 데이터를 탐색할 수 없었다.
            if (provinceRequest) {
                log.warn("[TourService] 지역 코드 조회 실패, 전국 시/도 상수로 폴백", error);
                return NATIONWIDE_AREAS;
            }
            // 시·군·구는 폴백할 상수가 없어 그대로 올린다. 여기서 남기지 않으면
            // 화면에는 "시·군·구 목록을 불러오지 못했어요"만 뜨고 이유는 로그에 없다.
            log.error("[TourService] 시·군·구 조회 실패 - areaCode={}", normalizedAreaCode, error);
            throw error;
        }
    }

    /** 검수 대기(PENDING) 성지 목록 — 어드민 검수 큐. Dev-4 2차. */
    public List<HolyReviewItemDto> getPendingHolyPois() {
        return tourPoiRepository
                .findBySourceNotAndReviewStatusOrderByPoiSqnoAsc(SOURCE_TOURAPI, "PENDING")
                .stream()
                .map(HolyReviewItemDto::from)
                .toList();
    }

    /**
     * 성지 검수 처리 — APPROVE/REJECT. 공공(TOURAPI) 행은 검수 대상이 아니다.
     *
     * @throws IllegalArgumentException poiSqno 없음 / 잘못된 action / TOURAPI 행
     */
    @Transactional
    public HolyReviewItemDto reviewHolyPoi(Long poiSqno, String action, String reviewer, String reason) {
        String cleanReviewer = required(reviewer, "reviewer", 60);
        TourPoi poi = tourPoiRepository.findForReview(poiSqno)
                .orElseThrow(() -> new IllegalArgumentException("존재하지 않는 POI: " + poiSqno));
        if (SOURCE_TOURAPI.equals(poi.getSource())) {
            throw new IllegalArgumentException("공공(TOURAPI) POI는 검수 대상이 아닙니다: " + poiSqno);
        }
        if (!"PENDING".equals(poi.getReviewStatus())) {
            throw new IllegalArgumentException("PENDING 상태의 POI만 검수할 수 있습니다: " + poiSqno);
        }
        String status = switch (action == null ? "" : action.toUpperCase()) {
            case "APPROVE" -> "APPROVED";
            case "REJECT" -> "REJECTED";
            default -> throw new IllegalArgumentException("action은 APPROVE 또는 REJECT여야 합니다: " + action);
        };
        String cleanReason = "REJECTED".equals(status) ? required(reason, "reason", 500) : optional(reason, 500);
        poi.setReviewStatus(status);
        poi.setReviewReason(cleanReason);
        poi.setReviewedBy(cleanReviewer);
        poi.setReviewedAt(LocalDateTime.now());
        TourPoi saved = tourPoiRepository.save(poi);
        holyReviewAuditRepository.save(new com.domain.kride.domain.tour.domain.HolyReviewAudit(
                poiSqno,status,cleanReviewer,cleanReason,poi.getReviewedAt()));
        log.info("[TourService] 성지 검수 - poiSqno={}, status={}, reviewer={}", poiSqno, status, reviewer);
        return HolyReviewItemDto.from(saved);
    }

    @Transactional
    public HolyReviewItemDto submitHolyPoi(String title, String addr, Double mapX, Double mapY,
                                            String artist, String recommendReason, String sourceUrl,
                                            Long submitterSqno) {
        String cleanTitle = required(title, "title", 255);
        if (submitterSqno == null) throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.UNAUTHORIZED);
        String cleanSourceUrl = requiredHttpUrl(sourceUrl);
        if (mapX == null || mapY == null || !Double.isFinite(mapX) || !Double.isFinite(mapY)
                || mapX < 124 || mapX > 132 || mapY < 33 || mapY > 39) {
            throw new IllegalArgumentException("Coordinates must be within South Korea");
        }
        if (tourPoiRepository.findFirstBySourceUrlAndReviewStatus(cleanSourceUrl, "PENDING").isPresent()
                || tourPoiRepository.existsBySourceAndSourceUrlAndReviewStatusIn("UGC", cleanSourceUrl, List.of("PENDING", "APPROVED")))
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT, "This source URL is already pending or approved");
        TourPoi poi = new TourPoi();
        poi.setSource("UGC");
        poi.setContentId("ugc-" + java.util.UUID.randomUUID());
        poi.setContentTypeId("HOLY");
        poi.setTitle(cleanTitle);
        poi.setAddr(required(addr, "addr", 500));
        poi.setAreaCode(submissionAreaCode(poi.getAddr()));
        poi.setMapX(mapX);
        poi.setMapY(mapY);
        poi.setArtist(optional(artist, 120));
        poi.setRecommendReason(required(recommendReason, "recommendReason", 500));
        poi.setSourceUrl(cleanSourceUrl);
        poi.setReviewStatus("PENDING");
        poi.setSubmittedBy(submitterSqno);
        return HolyReviewItemDto.from(tourPoiRepository.saveAndFlush(poi));
    }

    @Transactional(readOnly = true)
    public List<com.domain.kride.domain.tour.domain.HolyReviewAudit> getHolyReviewAudit(Long poiSqno) {
        return holyReviewAuditRepository.findByPoiSqnoOrderByAuditIdAsc(poiSqno);
    }

    private String submissionAreaCode(String address) {
        Map<String,String> fullNames = Map.ofEntries(
                Map.entry("충청북", "33"), Map.entry("충청남", "34"),
                Map.entry("전라북", "37"), Map.entry("전북", "37"), Map.entry("전라남", "38"),
                Map.entry("경상북", "35"), Map.entry("경상남", "36"));
        for (var entry : fullNames.entrySet()) if (address.startsWith(entry.getKey())) return entry.getValue();
        for (var area : NATIONWIDE_AREAS) if (address.startsWith(area.name())) return area.code();
        throw new IllegalArgumentException("addr must start with a Korean province or metropolitan city name");
    }

    /**
     * 사진 보강 1회 실행 결과.
     *
     * @param lastPoiSqno 이번에 검사한 마지막 행. 다음 실행의 {@code after} 로 넘기면 이어서 진행한다.
     *                    검사한 행이 없으면 넘겨받은 {@code after} 를 그대로 돌려준다.
     */
    public record HolyImageBackfillResult(int scanned, int filled, int skippedNoCandidate, int failed, long lastPoiSqno) {}

    /** TourAPI 사진의 출처 표시. 상세 화면 캡션은 출처 이름과 링크가 둘 다 있을 때만 그린다. */
    static final String TOURAPI_IMAGE_CREDIT = "한국관광공사 TourAPI";
    static final String TOURAPI_IMAGE_SOURCE_URL = "https://api.visitkorea.or.kr/";

    /** 반경 검색 기본값(m). 좌표 정밀도 편차와 건물 규모를 감안한 값. */
    static final int BACKFILL_RADIUS_METERS = 300;
    private static final int BACKFILL_CANDIDATES = 20;

    /**
     * 사진 없는 성지에 TourAPI 대표 이미지를 채운다.
     *
     * <p>전국 시드 9,017곳 중 대표 이미지가 있는 곳은 127곳뿐이라 목록이 자리표시자로 채워진다.
     * 성지 시드는 TourAPI content_id 를 갖고 있지 않으므로 좌표 반경으로 후보를 좁힌 뒤
     * 이름이 충분히 일치할 때만 사진을 옮긴다 — 옆 가게 사진이 붙는 편이 빈 카드보다 나쁘다.</p>
     *
     * <p>한 번에 전부 돌리지 않고 {@code limit} 만큼만 처리한다. TourAPI 는 POI 당 1회 호출이라
     * 일일 쿼터를 넘기기 쉽다. 운영에서는 나눠 여러 번 실행한다.
     * 매번 결과의 {@code lastPoiSqno} 를 다음 {@code afterPoiSqno} 로 넘겨야 앞으로 나아간다.</p>
     */
    @Transactional
    public HolyImageBackfillResult backfillHolyImages(int limit, int radiusMeters, long afterPoiSqno) {
        int size = Math.max(1, Math.min(limit, 500));
        int radius = Math.max(50, Math.min(radiusMeters, 20000));
        List<TourPoi> targets = tourPoiRepository
                .findHolyPoisMissingImage(SOURCE_TOURAPI, REVIEW_APPROVED, Math.max(0L, afterPoiSqno), PageRequest.of(0, size));
        long lastPoiSqno = targets.isEmpty() ? Math.max(0L, afterPoiSqno) : targets.get(targets.size() - 1).getPoiSqno();

        int filled = 0;
        int skipped = 0;
        int failed = 0;

        for (TourPoi poi : targets) {
            try {
                List<TourPoiDto> candidates = tourApiClient
                        .locationBasedList(poi.getMapX(), poi.getMapY(), radius, BACKFILL_CANDIDATES);
                TourPoiDto match = bestImageMatch(poi.getTitle(), candidates);
                if (match == null) {
                    skipped += 1;
                    continue;
                }
                poi.setFirstImage(match.firstImage());
                // 상세 화면 캡션은 출처 이름과 링크가 둘 다 있어야 그려진다.
                poi.setImageCredit(TOURAPI_IMAGE_CREDIT);
                poi.setImageSourceUrl(TOURAPI_IMAGE_SOURCE_URL);
                poi.setUpdatedAt(LocalDateTime.now());
                filled += 1;
            } catch (RuntimeException e) {
                // 한 건 실패로 배치 전체를 멈추지 않는다. 남은 건은 다음 실행에서 다시 잡힌다.
                failed += 1;
                log.warn("성지 사진 보강 실패 poiSqno={} title={}", poi.getPoiSqno(), poi.getTitle(), e);
            }
        }

        log.info("성지 사진 보강 완료 scanned={} filled={} skipped={} failed={} lastPoiSqno={}",
                targets.size(), filled, skipped, failed, lastPoiSqno);
        return new HolyImageBackfillResult(targets.size(), filled, skipped, failed, lastPoiSqno);
    }

    /** 반경 후보 중 이미지가 있고 이름이 가장 잘 맞는 하나. 기준 미달이면 null. */
    static TourPoiDto bestImageMatch(String title, List<TourPoiDto> candidates) {
        if (title == null || candidates == null) return null;
        TourPoiDto best = null;
        double bestScore = 0d;
        for (TourPoiDto candidate : candidates) {
            String image = candidate.firstImage();
            if (image == null || image.isBlank()) continue;
            double score = PoiTitleMatcher.similarity(title, candidate.title());
            if (score > bestScore) {
                bestScore = score;
                best = candidate;
            }
        }
        return bestScore >= PoiTitleMatcher.MIN_SIMILARITY ? best : null;
    }

    private String required(String value, String field, int max) {
        if (value == null || value.isBlank()) throw new IllegalArgumentException(field + " is required");
        String clean = value.trim();
        if (clean.length() > max) throw new IllegalArgumentException(field + " is too long");
        return clean;
    }
    private String optional(String value, int max) {
        if (value == null || value.isBlank()) return null;
        String clean = value.trim();
        if (clean.length() > max) throw new IllegalArgumentException("value is too long");
        return clean;
    }

    private String requiredHttpUrl(String value) {
        String clean = required(value, "sourceUrl", 1000);
        try {
            URI uri = URI.create(clean);
            String scheme = uri.getScheme();
            if (!("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme))
                    || uri.getHost() == null || uri.getHost().isBlank()) {
                throw new IllegalArgumentException("sourceUrl must be a valid http(s) URL with a host");
            }
            return clean;
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("sourceUrl must be a valid http(s) URL with a host");
        }
    }
}
