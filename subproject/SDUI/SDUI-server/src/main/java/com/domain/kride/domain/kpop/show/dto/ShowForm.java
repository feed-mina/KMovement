package com.domain.kride.domain.kpop.show.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.List;

/**
 * 공연 하나의 공개할 값. 관리자 화면의 입력칸이자 event 표에 적을 값이고, 지금 공개된 값과 KOPIS 값도 이 모양으로 견준다.
 * 모르는 값은 null 이다. 날짜는 YYYY-MM-DD, 시각은 HH:mm(한국).
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record ShowForm(
        Long artistId, String title, String titleEn, String kind,
        String actKo, String actEn, String actNote,
        String region, String venue, String venueAddress, Double venueLat, Double venueLng,
        Integer priceMin, Integer priceMax, String priceText, String ageLimit,
        String ticketSeller, String ticketUrl, String ticketUrlGlobal, List<SaleOpen> saleOpens,
        String sourceKind, String officialUrl, String checkedOn, List<Round> rounds) {

    /** 예매 열리는 때. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record SaleOpen(String label, String date, String time) {
    }

    /** 공연 한 회. eventId 는 이미 공개 표에 있는 줄의 번호이고 새 회차면 null. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Round(Long eventId, String date, String time) {
    }

    public ShowForm {
        saleOpens = saleOpens == null ? List.of() : List.copyOf(saleOpens);
        rounds = rounds == null ? List.of() : List.copyOf(rounds);
    }
}
