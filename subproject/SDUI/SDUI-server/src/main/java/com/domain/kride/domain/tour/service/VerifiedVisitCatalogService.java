package com.domain.kride.domain.tour.service;

import com.domain.kride.domain.tour.domain.PlaceOutcome;
import com.domain.kride.domain.tour.domain.VerifiedVisitCatalogJdbcRepository;
import com.fasterxml.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
public class VerifiedVisitCatalogService {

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
        return repository.findPlaceOutcomes();
    }
}
