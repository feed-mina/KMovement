package com.domain.kride.domain.tour.dto;

import com.domain.kride.domain.tour.domain.TourPoi;

/**
 * 성지(HOLY) POI 응답 DTO — 프론트 TourPoi 인터페이스(services/tourApi.ts)와 필드 정합.
 * Epic #74 · Dev-4(#96-A).
 */
public record HolyPoiDto(
        String contentId,
        String contentTypeId,
        String title,
        String addr,
        Double mapX,
        Double mapY,
        String firstImage,
        String imageSourceUrl,
        String imageCredit,
        String tel,
        String areaCode,
        String sigunguCode,
        String artist,
        String fandomInfo,
        String recommendReason,
        String sourceUrl,
        /** 'PENDING' = 근거 검수 대기(화면 '확인 필요'), 'UNOFFICIAL' = 팬 자료로만 확인(화면 '비공식'). null = 표시 없음. */
        String verificationStatus,
        /** 유효한 확정(VERIFIED) 근거가 하나라도 있으면 true. null = 조회하지 못했거나 보지 않음. verificationStatus 가 null 인 것만으로는 확인된 장소라고 할 수 없다. */
        Boolean verified
) {
    public static final String PENDING = "PENDING";
    public static final String UNOFFICIAL = "UNOFFICIAL";

    public static HolyPoiDto from(TourPoi p) {
        return from(p, (String) null);
    }

    public static HolyPoiDto from(TourPoi p, boolean evidencePending) {
        return from(p, evidencePending ? PENDING : null);
    }

    public static HolyPoiDto from(TourPoi p, String verificationStatus) {
        return from(p, verificationStatus, null);
    }

    public static HolyPoiDto from(TourPoi p, String verificationStatus, Boolean verified) {
        return new HolyPoiDto(
                p.getContentId(),
                p.getContentTypeId(),
                p.getTitle(),
                p.getAddr(),
                p.getMapX(),
                p.getMapY(),
                p.getFirstImage(),
                p.getImageSourceUrl(),
                p.getImageCredit(),
                p.getTel(),
                p.getAreaCode(),
                p.getSigunguCode(),
                p.getArtist(),
                p.getFandomInfo(),
                p.getRecommendReason(),
                p.getSourceUrl(),
                verificationStatus,
                verified
        );
    }
}
