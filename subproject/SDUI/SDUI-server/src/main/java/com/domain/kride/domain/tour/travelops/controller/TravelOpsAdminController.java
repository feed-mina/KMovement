package com.domain.kride.domain.tour.travelops.controller;

import com.domain.kride.domain.tour.travelops.dto.TravelOpsDtos.*;
import com.domain.kride.domain.tour.travelops.service.TravelOpsService;
import com.domain.kride.global.common.response.ApiResponse;
import com.domain.kride.global.security.CustomUserDetails;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** 관리자(/api/admin/**, ADMIN)·파트너(/api/partner/**, PARTNER·ADMIN) 쪽. 권한은 SecurityConfig 가 막는다. */
@RestController
public class TravelOpsAdminController {
    private final TravelOpsService service;

    public TravelOpsAdminController(TravelOpsService service) { this.service = service; }

    @GetMapping("/api/admin/travel/ads")
    public ApiResponse<List<AdminAd>> ads() { return ApiResponse.success(service.adminAds()); }

    @PostMapping("/api/admin/travel/ads")
    public ApiResponse<Long> createAd(@RequestBody AdRequest body, @AuthenticationPrincipal CustomUserDetails user) {
        return ApiResponse.success(service.createAd(body, user.getUserSqno()));
    }

    @PutMapping("/api/admin/travel/ads/{slotId}")
    public ApiResponse<Void> updateAd(@PathVariable long slotId, @RequestBody AdRequest body) {
        service.updateAd(slotId, body);
        return ApiResponse.success(null);
    }

    @DeleteMapping("/api/admin/travel/ads/{slotId}")
    public ApiResponse<Void> deleteAd(@PathVariable long slotId) {
        service.deleteAd(slotId);
        return ApiResponse.success(null);
    }

    @GetMapping("/api/admin/travel/booking-stats")
    public ApiResponse<BookingStats> adminBookingStats() { return ApiResponse.success(service.bookingStats(null)); }

    @GetMapping("/api/partner/travel/booking-stats")
    public ApiResponse<BookingStats> partnerBookingStats(@AuthenticationPrincipal CustomUserDetails user) {
        return ApiResponse.success(service.bookingStats(user.getUserSqno()));
    }

    @GetMapping("/api/admin/travel/promotions")
    public ApiResponse<List<Promotion>> promotions() { return ApiResponse.success(service.allPromotions()); }

    @PostMapping("/api/admin/travel/promotions")
    public ApiResponse<Long> createPromotion(@RequestBody PromotionRequest body, @AuthenticationPrincipal CustomUserDetails user) {
        return ApiResponse.success(service.createPromotion(body, user.getUserSqno()));
    }

    @PutMapping("/api/admin/travel/promotions/{id}")
    public ApiResponse<Void> updatePromotion(@PathVariable long id, @RequestBody PromotionRequest body) {
        service.updatePromotion(id, body);
        return ApiResponse.success(null);
    }

    @DeleteMapping("/api/admin/travel/promotions/{id}")
    public ApiResponse<Void> deletePromotion(@PathVariable long id) {
        service.deletePromotion(id);
        return ApiResponse.success(null);
    }

    @GetMapping("/api/admin/travel/promotion-claims")
    public ApiResponse<List<AdminClaim>> claims(@RequestParam(required = false) String status) {
        return ApiResponse.success(service.adminClaims(status));
    }

    @PostMapping("/api/admin/travel/promotion-claims/{claimId}/status")
    public ApiResponse<Void> moveClaim(@PathVariable long claimId, @RequestBody StatusRequest body,
                                       @AuthenticationPrincipal CustomUserDetails user) {
        service.moveClaim(claimId, body == null ? null : body.status(), user.getUserSqno());
        return ApiResponse.success(null);
    }
}
