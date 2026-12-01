package com.domain.kride.domain.tour.travelops.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** 여행 운영·광고(V131) 요청·응답 모양. 웹 lib/travel·lib/ads 타입과 이름을 맞춘다. */
public final class TravelOpsDtos {
    private TravelOpsDtos() {}

    /** 저장 장소 한 곳. id = 탐색 카드 contentId. */
    public record SavedPlace(String id, String title, String addr, double lat, double lng,
                             String areaCode, String contentTypeId, LocalDateTime savedAt) {}

    public record SavedPlaceImport(List<SavedPlace> places) {}

    /** 자리에 지금 켜진 광고 1개 (공개). */
    public record LiveAd(long slotId, String placement, String adType, String title, String body, String cta,
                         String href, String imageUrl, String advertiser, int priority,
                         LocalDateTime startsAt, LocalDateTime endsAt) {}

    /** 관리자 광고 목록 한 줄. */
    public record AdminAd(long slotId, String title, String status, String adType, String placement, String body,
                          String cta, String href, String imageUrl, String advertiser, int priority,
                          LocalDateTime startsAt, LocalDateTime endsAt, long impressions, long clicks) {}

    public record AdRequest(String title, String adType, String placement, String body, String cta,
                            String href, String imageUrl, String advertiser, Integer priority,
                            LocalDateTime startsAt, LocalDateTime endsAt, String status) {}

    public record BookingClickRequest(String placeKey, String category, String source, Long slotId, String sessionKey) {}

    public record BookingStats(long total, long stay, long tour, long transport, long converted) {}

    public record Promotion(long id, String kind, String title, String partnerName, String benefit, String howToUse,
                            LocalDate startsAt, LocalDate endsAt, int totalQty, int remainingQty, String status) {}

    public record PromotionRequest(String kind, String title, String partnerName, String benefit, String howToUse,
                                   LocalDate startsAt, LocalDate endsAt, Integer totalQty, String status) {}

    public record Claim(long claimId, long promotionId, String status, LocalDateTime claimedAt, LocalDateTime processedAt) {}

    public record AdminClaim(long claimId, long promotionId, String promotionTitle, String kind, long userSqno,
                             String status, LocalDateTime claimedAt, LocalDateTime processedAt) {}

    public record StatusRequest(String status) {}

    public record TripStop(String id, String title, String addr, double lat, double lng, String areaCode,
                           String status, String memo, String replacedBy, String reason, String plannedTime) {}

    public record Trip(Long id, String title, LocalDate travelDate, String source, LocalDateTime createdAt,
                       List<TripStop> stops) {}
}
