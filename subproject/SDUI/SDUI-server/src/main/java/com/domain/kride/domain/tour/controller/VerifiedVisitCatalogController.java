package com.domain.kride.domain.tour.controller;

import com.domain.kride.domain.tour.service.VerifiedVisitCatalogService;
import com.domain.kride.global.common.response.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import jakarta.servlet.http.HttpServletResponse;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/v1/tour/recommendation-catalog")
public class VerifiedVisitCatalogController {
    private final VerifiedVisitCatalogService catalogService;

    @GetMapping
    public ApiResponse<?> catalog(HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-store");
        return ApiResponse.success(catalogService.catalog());
    }

    /** 확인 전(PENDING) 방문시간 장소. AI 서버는 사용자가 동의했을 때만 후보로 쓴다. */
    @GetMapping("/pending")
    public ApiResponse<?> pending(HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-store");
        return ApiResponse.success(catalogService.pendingCatalog());
    }

    /** 여행 기록에서 센 장소별 결과(다녀옴·건너뜀·문 닫힘). 서로 다른 3명 이상일 때만 숫자가 나온다. */
    @GetMapping("/outcomes")
    public ApiResponse<?> outcomes(HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-store");
        return ApiResponse.success(catalogService.outcomes());
    }
}
