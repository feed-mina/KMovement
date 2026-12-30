package com.domain.kride.domain.tour.service;

import com.domain.kride.domain.tour.domain.PlaceOutcome;
import com.domain.kride.domain.tour.domain.VerifiedVisitCatalogJdbcRepository;
import com.fasterxml.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class VerifiedVisitCatalogService {

    /** "기록을 추천에 쓴다"는 안내가 웹에 처음 나온 때. 그 전에 남긴 여행 기록은 세지 않는다(2026-12-30 결정). */
    static final OffsetDateTime OUTCOMES_SINCE = OffsetDateTime.parse("2026-12-30T23:18:00+09:00");

    private final VerifiedVisitCatalogJdbcRepository repository;

    @Transactional(readOnly = true)
    public List<JsonNode> catalog() {
        return repository.findAllPayloads();
    }

    @Transactional(readOnly = true)
    public List<JsonNode> pendingCatalog() {
        return repository.findPendingPayloads();
    }

    @Transactional(readOnly = true)
    public List<PlaceOutcome> outcomes() {
        return repository.findPlaceOutcomes(OUTCOMES_SINCE);
    }
}
