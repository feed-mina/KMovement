package com.domain.kride.domain.tour.travelops.service;

import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.*;
import com.domain.kride.domain.tour.travelops.repository.PromotionRepository;
import com.domain.kride.domain.tour.travelops.repository.TravelAdRepository;
import com.domain.kride.domain.tour.travelops.repository.TravelPlaceRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * 여행 운영·광고(V131) 규칙. 입력 검사는 여기서 하고, SQL 은 저장소 클래스에만 둔다.
 * 잘못된 입력은 IllegalArgumentException → 400 (GlobalExceptionHandler).
 */
@Service
public class TravelOpsService {
    static final int MAX_SAVED_PLACES = 200;
    static final int MAX_TRIP_STOPS = 40;
    static final Set<String> PLACEMENTS = Set.of("MAIN_TOP_BANNER", "MAIN_POPUP", "EXPLORE_LIST", "POI_DETAIL_BOTTOM", "COURSE_NEAR");
    static final Set<String> AD_TYPES = Set.of("COURSE", "BANNER", "POPUP");
    static final Set<String> AD_STATUS = Set.of("PENDING", "ACTIVE", "PAUSED", "REJECTED");
    static final Set<String> BOOKING = Set.of("STAY", "TOUR", "TRANSPORT");
    static final Set<String> STOP_STATUS = Set.of("PLANNED", "VISITED", "SKIPPED", "REPLACED");
    static final Set<String> STOP_REASON = Set.of("rain", "waiting", "closed", "other");
    /** 샘플 신청 처리 순서: 신청 → 승인 → 발송. 신청·승인 단계에서는 반려 가능. */
    static final Map<String, List<String>> SAMPLE_FLOW = Map.of(
            "APPROVED", List.of("REQUESTED"),
            "SHIPPED", List.of("APPROVED"),
            "REJECTED", List.of("REQUESTED", "APPROVED"));

    private final TravelPlaceRepository places;
    private final TravelAdRepository ads;
    private final PromotionRepository promotions;

    public TravelOpsService(TravelPlaceRepository places, TravelAdRepository ads, PromotionRepository promotions) {
        this.places = places;
        this.ads = ads;
        this.promotions = promotions;
    }

    // ── 저장 장소 ──
    @Transactional(readOnly = true)
    public List<SavedPlace> savedPlaces(long user) { return places.savedPlaces(user); }

    @Transactional
    public List<SavedPlace> savePlace(long user, SavedPlace place) {
        SavedPlace clean = cleanPlace(place);
        places.lockSavedPlaces(user);
        if (places.countSavedPlaces(user) >= MAX_SAVED_PLACES && places.savedPlaces(user).stream().noneMatch(p -> p.id().equals(clean.id()))) {
            throw new IllegalArgumentException("저장 장소는 " + MAX_SAVED_PLACES + "곳까지 저장할 수 있어요.");
        }
        places.upsertSavedPlace(user, clean);
        return places.savedPlaces(user);
    }

    /** 로그인 전에 브라우저에 모아 둔 장소를 계정으로 옮긴다. 잘못된 줄은 건너뛴다. */
    @Transactional
    public List<SavedPlace> importPlaces(long user, SavedPlaceImport body) {
        List<SavedPlace> incoming = body == null || body.places() == null ? List.of() : body.places();
        places.lockSavedPlaces(user);
        int room = MAX_SAVED_PLACES - places.countSavedPlaces(user);
        for (SavedPlace p : incoming.stream().limit(MAX_SAVED_PLACES).toList()) {
            SavedPlace clean;
            try { clean = cleanPlace(p); } catch (IllegalArgumentException skip) { continue; }
            boolean exists = places.savedPlaces(user).stream().anyMatch(s -> s.id().equals(clean.id()));
            if (!exists && room <= 0) continue;
            places.upsertSavedPlace(user, clean);
            if (!exists) room--;
        }
        return places.savedPlaces(user);
    }

    @Transactional
    public List<SavedPlace> removePlace(long user, String key) {
        places.lockSavedPlaces(user);
        places.deleteSavedPlace(user, text(key, "placeKey", 120));
        return places.savedPlaces(user);
    }

    private SavedPlace cleanPlace(SavedPlace p) {
        if (p == null) throw new IllegalArgumentException("place is required");
        coords(p.lat(), p.lng());
        return new SavedPlace(text(p.id(), "id", 120), text(p.title(), "title", 200), optional(p.addr(), 300),
                p.lat(), p.lng(), optional(p.areaCode(), 10), optional(p.contentTypeId(), 20), null);
    }

    // ── 광고 ──
    @Transactional(readOnly = true)
    public Optional<LiveAd> liveAd(String placement) { return ads.liveAd(oneOf(placement, PLACEMENTS, "placement")); }

    @Transactional(readOnly = true)
    public List<AdminAd> adminAds() { return ads.adminAds(); }

    @Transactional
    public long createAd(AdRequest r, long admin) {
        AdRequest clean = cleanAd(r);
        if (clean.advertiser() == null) throw new IllegalArgumentException("advertiser is required");
        return ads.insertAd(clean, status(r.status()), admin);
    }

    @Transactional
    public void updateAd(long slotId, AdRequest r) {
        if (ads.updateAd(slotId, cleanAd(r), status(r.status())) == 0) throw new IllegalArgumentException("Ad not found");
    }

    @Transactional
    public void deleteAd(long slotId) {
        if (ads.softDeleteAd(slotId) == 0) throw new IllegalArgumentException("Ad not found");
    }

    private AdRequest cleanAd(AdRequest r) {
        if (r == null) throw new IllegalArgumentException("ad is required");
        if (r.startsAt() != null && r.endsAt() != null && r.startsAt().isAfter(r.endsAt())) {
            throw new IllegalArgumentException("startsAt must be before endsAt");
        }
        int priority = r.priority() == null ? 0 : r.priority();
        if (priority < 0 || priority > 100) throw new IllegalArgumentException("priority must be 0~100");
        return new AdRequest(text(r.title(), "title", 120), oneOf(r.adType(), AD_TYPES, "adType"),
                oneOf(r.placement(), PLACEMENTS, "placement"), optional(r.body(), 300), optional(r.cta(), 40),
                link(r.href(), true), link(r.imageUrl(), false), optional(r.advertiser(), 120), priority,
                r.startsAt(), r.endsAt(), r.status());
    }

    private String status(String s) { return s == null || s.isBlank() ? "PAUSED" : oneOf(s.toUpperCase(), AD_STATUS, "status"); }

    // ── 예약 이동 ──
    @Transactional
    public void recordBookingClick(BookingClickRequest r, Long user) {
        if (r == null) throw new IllegalArgumentException("body is required");
        ads.insertBookingClick(new BookingClickRequest(text(r.placeKey(), "placeKey", 120),
                oneOf(r.category() == null ? null : r.category().toUpperCase(), BOOKING, "category"),
                text(r.source(), "source", 40), r.slotId(), optional(r.sessionKey(), 100)), user);
    }

    @Transactional(readOnly = true)
    public BookingStats bookingStats(Long owner) { return ads.bookingStats(owner); }

    // ── 쿠폰·샘플 ──
    @Transactional(readOnly = true)
    public List<Promotion> livePromotions() { return promotions.livePromotions(); }

    @Transactional(readOnly = true)
    public List<Promotion> allPromotions() { return promotions.allPromotions(); }

    /**
     * 받기: 받은 기록을 먼저 넣고(같은 사람 두 번 금지), 수량을 1 뺀다. 수량이 없으면 기록까지 되돌린다.
     * 쿠폰은 바로 ISSUED, 샘플은 REQUESTED(관리자 승인 필요).
     */
    @Transactional
    public Claim claim(long promotionId, long user) {
        Promotion p = promotions.find(promotionId).orElseThrow(() -> new IllegalArgumentException("Promotion not found"));
        if (promotions.claimOf(promotionId, user).isPresent()) throw conflict("이미 받은 혜택이에요.");
        String first = "COUPON".equals(p.kind()) ? "ISSUED" : "REQUESTED";
        if (promotions.insertClaim(promotionId, user, first) == 0) throw conflict("이미 받은 혜택이에요.");
        if (!promotions.takeOne(promotionId)) throw conflict("수량이 모두 나갔어요.");
        return promotions.claimOf(promotionId, user).orElseThrow();
    }

    @Transactional(readOnly = true)
    public List<Claim> myClaims(long user) { return promotions.claimsOf(user); }

    @Transactional
    public Claim markUsed(long promotionId, long user) {
        if (promotions.markUsed(promotionId, user) == 0) throw new IllegalArgumentException("사용 처리할 쿠폰이 없어요.");
        return promotions.claimOf(promotionId, user).orElseThrow();
    }

    @Transactional
    public long createPromotion(PromotionRequest r, long admin) {
        return promotions.insert(cleanPromotion(r), promotionStatus(r.status()), admin);
    }

    @Transactional
    public void updatePromotion(long id, PromotionRequest r) {
        if (promotions.update(id, cleanPromotion(r), promotionStatus(r.status())) == 0) {
            throw new IllegalArgumentException("Promotion not found, or total is below the number already given");
        }
    }

    @Transactional
    public void deletePromotion(long id) {
        if (promotions.softDelete(id) == 0) throw new IllegalArgumentException("Promotion not found");
    }

    @Transactional(readOnly = true)
    public List<AdminClaim> adminClaims(String status) {
        return promotions.adminClaims(status == null || status.isBlank() ? null : status.toUpperCase());
    }

    @Transactional
    public void moveClaim(long claimId, String status, long admin) {
        String to = status == null ? "" : status.toUpperCase();
        List<String> from = SAMPLE_FLOW.get(to);
        if (from == null) throw new IllegalArgumentException("Unsupported claim status");
        String kind = promotions.claimKind(claimId).orElseThrow(() -> new IllegalArgumentException("Claim not found"));
        if (!"SAMPLE".equals(kind)) throw new IllegalArgumentException("쿠폰은 관리자 처리 대상이 아니에요.");
        if (promotions.moveClaim(claimId, from, to, admin) == 0) throw conflict("지금 상태에서는 바꿀 수 없어요.");
        if ("REJECTED".equals(to)) promotions.giveBack(claimId);
    }

    private PromotionRequest cleanPromotion(PromotionRequest r) {
        if (r == null) throw new IllegalArgumentException("promotion is required");
        if (r.startsAt() == null || r.endsAt() == null || r.startsAt().isAfter(r.endsAt())) {
            throw new IllegalArgumentException("startsAt/endsAt are required and startsAt must be on or before endsAt");
        }
        if (r.totalQty() == null || r.totalQty() < 1 || r.totalQty() > 100_000) throw new IllegalArgumentException("totalQty must be 1~100000");
        return new PromotionRequest(oneOf(r.kind() == null ? null : r.kind().toUpperCase(), Set.of("COUPON", "SAMPLE"), "kind"),
                text(r.title(), "title", 120), text(r.partnerName(), "partnerName", 120), text(r.benefit(), "benefit", 40),
                optional(r.howToUse(), 300), r.startsAt(), r.endsAt(), r.totalQty(), r.status());
    }

    private String promotionStatus(String s) {
        return s == null || s.isBlank() ? "PAUSED" : oneOf(s.toUpperCase(), Set.of("ACTIVE", "PAUSED"), "status");
    }

    // ── 여행 기록 ──
    @Transactional(readOnly = true)
    public List<Trip> trips(long user) { return places.trips(user); }

    @Transactional
    public Trip createTrip(long user, Trip trip) {
        return createTrip(user, trip, null);
    }

    @Transactional
    public Trip createTrip(long user, Trip trip, String clientKey) {
        Trip clean = cleanTrip(trip, true);
        String key = clientKey == null ? null : validClientKey(clientKey);
        places.lockSavedPlaces(user);
        if (key != null && places.tripKeyDeleted(user, key)) throw conflict("이미 삭제한 여행이에요.");
        Optional<Long> existing = key == null ? Optional.empty() : places.tripIdByClientKey(user, key);
        long id;
        if (existing.isPresent()) {
            id = existing.get();
            // A retry may carry a newer local edit. Keep the stable server ID.
            places.updateTrip(id, clean);
        } else {
            id = places.insertTrip(user, clean, key);
        }
        return places.tripById(user, id).orElseThrow();
    }

    @Transactional
    public Trip updateTrip(long user, long tripId, Trip trip) {
        places.lockSavedPlaces(user);
        if (!places.ownsTrip(user, tripId)) throw new IllegalArgumentException("Trip not found");
        places.updateTrip(tripId, cleanTrip(trip, false));
        return places.tripById(user, tripId).orElseThrow();
    }

    @Transactional
    public void deleteTrip(long user, long tripId) {
        places.lockSavedPlaces(user);
        if (!places.ownsTrip(user, tripId)) throw new IllegalArgumentException("Trip not found");
        places.cancelTripId(user, tripId);
    }

    /** Retryable DELETE: no information about another account's trip is returned. */
    @Transactional
    public void cancelTrip(long user, Long tripId, String clientKey) {
        if ((tripId == null) == (clientKey == null)) throw new IllegalArgumentException("Exactly one tripId or clientKey is required");
        places.lockSavedPlaces(user);
        if (tripId != null) {
            if (tripId <= 0) throw new IllegalArgumentException("Invalid tripId");
            places.cancelTripId(user, tripId);
        } else {
            places.cancelTripKey(user, validClientKey(clientKey));
        }
    }

    private static String validClientKey(String key) {
        if (key == null || key.length() > 120 || !key.matches("trip-[a-z0-9]+-[a-z0-9]+")) throw new IllegalArgumentException("Invalid client trip key");
        return key;
    }

    private Trip cleanTrip(Trip t, boolean create) {
        if (t == null) throw new IllegalArgumentException("trip is required");
        LocalDate date = t.travelDate();
        if (date == null) throw new IllegalArgumentException("travelDate is required");
        List<TripStop> stops = t.stops() == null ? List.of() : t.stops();
        if (stops.isEmpty() || stops.size() > MAX_TRIP_STOPS) throw new IllegalArgumentException("stops must be 1~" + MAX_TRIP_STOPS);
        String source = t.source() == null ? "saved" : oneOf(t.source(), Set.of("saved", "route"), "source");
        List<TripStop> clean = stops.stream().map(s -> {
            if (s == null) throw new IllegalArgumentException("stop is required");
            coords(s.lat(), s.lng());
            String time = optional(s.plannedTime(), 5);
            if (time != null && !time.matches("\\d{2}:\\d{2}")) throw new IllegalArgumentException("plannedTime must be HH:mm");
            return new TripStop(text(s.id(), "stop.id", 120), text(s.title(), "stop.title", 200), optional(s.addr(), 300),
                    s.lat(), s.lng(), optional(s.areaCode(), 10),
                    s.status() == null ? "PLANNED" : oneOf(s.status(), STOP_STATUS, "stop.status"),
                    optional(s.memo(), 200), optional(s.replacedBy(), 200),
                    s.reason() == null ? null : oneOf(s.reason(), STOP_REASON, "stop.reason"), time);
        }).toList();
        return new Trip(null, text(t.title(), "title", 120), date, source, null, clean);
    }

    // ── 공통 검사 ──
    private static void coords(double lat, double lng) {
        if (Double.isNaN(lat) || Double.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180 || (lat == 0 && lng == 0)) {
            throw new IllegalArgumentException("lat/lng out of range");
        }
    }

    private static String text(String v, String field, int max) {
        if (v == null || v.isBlank()) throw new IllegalArgumentException(field + " is required");
        String t = v.trim();
        if (t.length() > max) throw new IllegalArgumentException(field + " is too long");
        return t;
    }

    private static String optional(String v, int max) {
        if (v == null || v.isBlank()) return null;
        String t = v.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }

    private static String oneOf(String v, Set<String> allowed, String field) {
        if (v == null || !allowed.contains(v)) throw new IllegalArgumentException(field + " must be one of " + allowed);
        return v;
    }

    /** 광고 링크: https 또는 우리 사이트 안 경로(/...)만. javascript: 같은 것은 막는다. */
    static String link(String v, boolean required) {
        if (v == null || v.isBlank()) {
            if (required) throw new IllegalArgumentException("href is required");
            return null;
        }
        String t = v.trim();
        if (t.length() > 500) throw new IllegalArgumentException("link is too long");
        if (t.startsWith("/") && !t.startsWith("//")) return t;
        try {
            URI uri = URI.create(t);
            if ("https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null) return t;
        } catch (IllegalArgumentException ignored) { /* 아래에서 거절 */ }
        throw new IllegalArgumentException("link must be https:// or a site path");
    }

    /** 409: 이미 받음·수량 마감·처리 순서 어긋남. 던지면 같은 거래 안의 받은 기록도 되돌려진다. */
    static ResponseStatusException conflict(String message) { return new ResponseStatusException(HttpStatus.CONFLICT, message); }
}
