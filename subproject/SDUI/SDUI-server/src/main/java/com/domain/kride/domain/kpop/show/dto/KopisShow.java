package com.domain.kride.domain.kpop.show.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

/**
 * KOPIS(공연예술통합전산망)가 준 공연 하나. 받은 글자를 그대로 담고 뜻은 KopisRules 가 읽는다.
 * 포스터 주소는 담지 않는다. 날짜는 YYYY-MM-DD 로 바꿔 담는다.
 * title~state 는 목록에, venueId~sellers 는 자세한 값에, address~lng 는 공연장 자료에 있다.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
@JsonIgnoreProperties(ignoreUnknown = true)
public record KopisShow(
        String id, String title, String from, String to, String venue, String area, String state,
        String venueId, String cast, String age, String priceText, String guide, String runtime, String company,
        String updatedAt, List<Seller> sellers,
        String address, Double lat, Double lng) {

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Seller(String name, String url) {
    }

    /** 공연장 주소와 좌표. */
    public record Place(String address, Double lat, Double lng) {
    }

    public KopisShow withPlace(Place place) {
        return new KopisShow(id, title, from, to, venue, area, state, venueId, cast, age, priceText, guide, runtime, company,
                updatedAt, sellers, place.address(), place.lat(), place.lng());
    }

    /** 자세한 값을 다시 받아도 공연장이 그대로면 전에 받은 주소와 좌표를 이어 쓴다. */
    public KopisShow keepPlace(KopisShow before) {
        return address != null || before.address == null || !java.util.Objects.equals(venueId, before.venueId) ? this
                : withPlace(new Place(before.address, before.lat, before.lng));
    }

    /** 목록에서 새로 받은 값만 바꾸고 자세한 값은 그대로 둔다. */
    public KopisShow withList(KopisShow listed) {
        return new KopisShow(id, listed.title, listed.from, listed.to, listed.venue, listed.area, listed.state,
                venueId, cast, age, priceText, guide, runtime, company, updatedAt, sellers, address, lat, lng);
    }

    /** 목록 값이 같은지. 공연예정·공연중은 날이 지나면 저절로 바뀌므로 견주지 않는다. */
    public boolean sameList(KopisShow other) {
        return java.util.Objects.equals(title, other.title) && java.util.Objects.equals(from, other.from)
                && java.util.Objects.equals(to, other.to) && java.util.Objects.equals(venue, other.venue)
                && java.util.Objects.equals(area, other.area);
    }
}
