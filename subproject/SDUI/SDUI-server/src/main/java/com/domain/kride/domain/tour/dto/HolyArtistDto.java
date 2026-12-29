package com.domain.kride.domain.tour.dto;

/** 성지가 있는 아티스트 한 줄 — 코스 만들기의 아티스트 선택지. */
public record HolyArtistDto(Long artistId, String name, Long poiCount, Long regionCount) {
}
