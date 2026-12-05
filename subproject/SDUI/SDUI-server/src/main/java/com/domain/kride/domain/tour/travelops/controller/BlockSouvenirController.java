package com.domain.kride.domain.tour.travelops.controller;

import com.domain.kride.domain.tour.travelops.dto.BlockSouvenirDtos.BlockSouvenir;
import com.domain.kride.domain.tour.travelops.dto.BlockSouvenirDtos.BlockSouvenirImport;
import com.domain.kride.domain.tour.travelops.service.BlockSouvenirService;
import com.domain.kride.global.common.response.ApiResponse;
import com.domain.kride.global.security.CustomUserDetails;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

/** 블록 기념품 API. /api/v1/travel/me/** 아래라 로그인이 필요하다(SecurityConfig). */
@RestController
@RequestMapping("/api/v1/travel/me/block-souvenirs")
public class BlockSouvenirController {
    private final BlockSouvenirService service;

    public BlockSouvenirController(BlockSouvenirService service) { this.service = service; }

    /** TravelOpsController 와 같은 규칙: 화면이 보고 있는 계정과 로그인 계정이 다르면 409. */
    private static long owner(CustomUserDetails user, String expectedAccount) {
        if (user == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Login required.");
        if (expectedAccount != null && !expectedAccount.equals(String.valueOf(user.getUserSqno()))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Travel account changed.");
        }
        return user.getUserSqno();
    }

    private static <T> ResponseEntity<ApiResponse<T>> privateBody(T body) {
        return ResponseEntity.ok().header("Cache-Control", "private, no-store").body(ApiResponse.success(body));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<BlockSouvenir>>> list(@AuthenticationPrincipal CustomUserDetails user,
            @RequestHeader(value = "X-Kride-Travel-Account", required = false) String expectedAccount) {
        return privateBody(service.list(owner(user, expectedAccount)));
    }

    @PostMapping("/import")
    public ResponseEntity<ApiResponse<List<BlockSouvenir>>> importAll(@RequestBody BlockSouvenirImport body,
            @AuthenticationPrincipal CustomUserDetails user,
            @RequestHeader(value = "X-Kride-Travel-Account", required = false) String expectedAccount) {
        return privateBody(service.importAll(owner(user, expectedAccount), body));
    }
}
