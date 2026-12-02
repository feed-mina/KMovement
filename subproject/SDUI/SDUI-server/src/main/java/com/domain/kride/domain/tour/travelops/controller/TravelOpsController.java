package com.domain.kride.domain.tour.travelops.controller;

import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.*;
import com.domain.kride.domain.tour.travelops.service.TravelOpsService;
import com.domain.kride.global.common.response.ApiResponse;
import com.domain.kride.global.security.CustomUserDetails;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

/** 사용자 쪽 여행 운영 API. /api/v1/travel/me/** 는 로그인 필요, 광고·혜택 목록·예약 이동 기록은 공개. */
@RestController
@RequestMapping("/api/v1/travel")
public class TravelOpsController {
    private final TravelOpsService service;

    public TravelOpsController(TravelOpsService service) { this.service = service; }

    private static long owner(CustomUserDetails user, String expectedAccount) {
        if (user == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Login required.");
        if (expectedAccount != null && !expectedAccount.equals(String.valueOf(user.getUserSqno())) && !expectedAccount.equals(user.getUserId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Travel account changed.");
        }
        return user.getUserSqno();
    }

    private static <T> ResponseEntity<ApiResponse<T>> privateBody(T body) {
        return ResponseEntity.ok().header("Cache-Control", "private, no-store").body(ApiResponse.success(body));
    }

    // Compatibility handshake: old servers must not receive private queued writes.
    @GetMapping("/me/sync-status")
    public ResponseEntity<ApiResponse<Map<String, Object>>> syncStatus(@AuthenticationPrincipal CustomUserDetails user,
            @RequestHeader(value = "X-Kride-Travel-Account", required = false) String expectedAccount) {
        return privateBody(Map.of("account", String.valueOf(owner(user, expectedAccount)), "protocol", 2));
    }

    // 저장 장소
    @GetMapping("/me/saved-places")
    public ResponseEntity<ApiResponse<List<SavedPlace>>> savedPlaces(@AuthenticationPrincipal CustomUserDetails user, @RequestHeader(value = "X-Kride-Travel-Account", required = false) String expectedAccount) {
        return privateBody(service.savedPlaces(owner(user, expectedAccount)));
    }

    @PutMapping("/me/saved-places")
    public ResponseEntity<ApiResponse<List<SavedPlace>>> savePlace(@RequestBody SavedPlace place, @AuthenticationPrincipal CustomUserDetails user, @RequestHeader(value = "X-Kride-Travel-Account", required = false) String expectedAccount) {
        return privateBody(service.savePlace(owner(user, expectedAccount), place));
    }

    @PostMapping("/me/saved-places/import")
    public ResponseEntity<ApiResponse<List<SavedPlace>>> importPlaces(@RequestBody SavedPlaceImport body, @AuthenticationPrincipal CustomUserDetails user, @RequestHeader(value = "X-Kride-Travel-Account", required = false) String expectedAccount) {
        return privateBody(service.importPlaces(owner(user, expectedAccount), body));
    }

    @DeleteMapping("/me/saved-places")
    public ResponseEntity<ApiResponse<List<SavedPlace>>> removePlace(@RequestParam String placeKey, @AuthenticationPrincipal CustomUserDetails user, @RequestHeader(value = "X-Kride-Travel-Account", required = false) String expectedAccount) {
        return privateBody(service.removePlace(owner(user, expectedAccount), placeKey));
    }

    // 광고 (공개)
    @GetMapping("/ads")
    public ResponseEntity<ApiResponse<LiveAd>> liveAd(@RequestParam String placement) {
        return ResponseEntity.ok().header("Cache-Control", "public, max-age=60").body(ApiResponse.success(service.liveAd(placement).orElse(null)));
    }

    // 예약 이동 기록 (공개, 로그인했으면 계정도 함께)
    @PostMapping("/booking-clicks")
    public ApiResponse<Void> bookingClick(@RequestBody BookingClickRequest body, @AuthenticationPrincipal CustomUserDetails user) {
        service.recordBookingClick(body, user == null ? null : user.getUserSqno());
        return ApiResponse.success(null);
    }

    // 쿠폰·샘플
    @GetMapping("/promotions")
    public ResponseEntity<ApiResponse<List<Promotion>>> promotions() {
        return ResponseEntity.ok().header("Cache-Control", "no-store").body(ApiResponse.success(service.livePromotions()));
    }

    @PostMapping("/promotions/{id}/claim")
    public ResponseEntity<ApiResponse<Claim>> claim(@PathVariable long id, @AuthenticationPrincipal CustomUserDetails user, @RequestHeader(value = "X-Kride-Travel-Account", required = false) String expectedAccount) {
        return privateBody(service.claim(id, owner(user, expectedAccount)));
    }

    @PostMapping("/me/promotion-claims/{promotionId}/use")
    public ResponseEntity<ApiResponse<Claim>> markUsed(@PathVariable long promotionId, @AuthenticationPrincipal CustomUserDetails user, @RequestHeader(value = "X-Kride-Travel-Account", required = false) String expectedAccount) {
        return privateBody(service.markUsed(promotionId, owner(user, expectedAccount)));
    }

    @GetMapping("/me/promotion-claims")
    public ResponseEntity<ApiResponse<List<Claim>>> myClaims(@AuthenticationPrincipal CustomUserDetails user, @RequestHeader(value = "X-Kride-Travel-Account", required = false) String expectedAccount) {
        return privateBody(service.myClaims(owner(user, expectedAccount)));
    }

    // 여행 기록
    @GetMapping("/me/trips")
    public ResponseEntity<ApiResponse<List<Trip>>> trips(@AuthenticationPrincipal CustomUserDetails user, @RequestHeader(value = "X-Kride-Travel-Account", required = false) String expectedAccount) {
        return privateBody(service.trips(owner(user, expectedAccount)));
    }

    @PostMapping("/me/trips")
    public ResponseEntity<ApiResponse<Trip>> createTrip(@RequestBody Trip trip, @AuthenticationPrincipal CustomUserDetails user, @RequestHeader(value = "X-Kride-Travel-Account", required = false) String expectedAccount,
            @RequestHeader(value = "X-Kride-Travel-Trip-Key", required = false) String clientKey) {
        return privateBody(service.createTrip(owner(user, expectedAccount), trip, clientKey));
    }

    @PutMapping("/me/trips/{tripId}")
    public ResponseEntity<ApiResponse<Trip>> updateTrip(@PathVariable long tripId, @RequestBody Trip trip, @AuthenticationPrincipal CustomUserDetails user, @RequestHeader(value = "X-Kride-Travel-Account", required = false) String expectedAccount) {
        return privateBody(service.updateTrip(owner(user, expectedAccount), tripId, trip));
    }

    @DeleteMapping("/me/trips")
    public ResponseEntity<ApiResponse<Map<String, Object>>> cancelTrip(@RequestParam(required = false) Long tripId,
            @RequestParam(required = false) String clientKey, @AuthenticationPrincipal CustomUserDetails user,
            @RequestHeader(value = "X-Kride-Travel-Account", required = false) String expectedAccount) {
        service.cancelTrip(owner(user, expectedAccount), tripId, clientKey);
        return privateBody(Map.of("deleted", true));
    }

    @DeleteMapping("/me/trips/{tripId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> deleteTrip(@PathVariable long tripId, @AuthenticationPrincipal CustomUserDetails user, @RequestHeader(value = "X-Kride-Travel-Account", required = false) String expectedAccount) {
        service.deleteTrip(owner(user, expectedAccount), tripId);
        return privateBody(Map.of("deleted", tripId));
    }
}
