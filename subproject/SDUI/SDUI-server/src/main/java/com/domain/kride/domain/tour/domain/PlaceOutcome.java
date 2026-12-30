package com.domain.kride.domain.tour.domain;

/** 한 장소에서 여행자들이 남긴 결과. 숫자는 서로 다른 사람 수이고, 3명이 안 되면 0이다. */
public record PlaceOutcome(String id, String contentId, int visited, int skipped, int closed) {}
