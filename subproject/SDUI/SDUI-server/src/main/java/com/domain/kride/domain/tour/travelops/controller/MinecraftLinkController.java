package com.domain.kride.domain.tour.travelops.controller;

import com.domain.kride.domain.tour.travelops.dto.MinecraftLinkDtos.GameBlocks;
import com.domain.kride.domain.tour.travelops.dto.MinecraftLinkDtos.GameLinkRequest;
import com.domain.kride.domain.tour.travelops.dto.MinecraftLinkDtos.GameLinkResult;
import com.domain.kride.domain.tour.travelops.dto.MinecraftLinkDtos.LinkStatus;
import com.domain.kride.domain.tour.travelops.service.MinecraftLinkService;
import com.domain.kride.global.common.response.ApiResponse;
import com.domain.kride.global.security.CustomUserDetails;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * 마인크래프트 연결(V136) API.
 * /api/v1/travel/me/minecraft-link/** 는 로그인한 사람이 웹에서 쓴다(SecurityConfig).
 * /api/v1/game/minecraft/** 는 게임 서버만 쓴다: 로그인 대신 X-Kride-Game-Token 열쇠를 여기서 직접 확인한다.
 */
@RestController
public class MinecraftLinkController {
    private final MinecraftLinkService service;

    public MinecraftLinkController(MinecraftLinkService service) { this.service = service; }

    private static long owner(CustomUserDetails user) {
        if (user == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Login required.");
        return user.getUserSqno();
    }

    private static <T> ResponseEntity<ApiResponse<T>> privateBody(T body) {
        return ResponseEntity.ok().header("Cache-Control", "private, no-store").body(ApiResponse.success(body));
    }

    @GetMapping("/api/v1/travel/me/minecraft-link")
    public ResponseEntity<ApiResponse<LinkStatus>> status(@AuthenticationPrincipal CustomUserDetails user) {
        return privateBody(service.status(owner(user)));
    }

    @PostMapping("/api/v1/travel/me/minecraft-link/code")
    public ResponseEntity<ApiResponse<LinkStatus>> issueCode(@AuthenticationPrincipal CustomUserDetails user) {
        return privateBody(service.issueCode(owner(user)));
    }

    @DeleteMapping("/api/v1/travel/me/minecraft-link")
    public ResponseEntity<ApiResponse<LinkStatus>> unlink(@AuthenticationPrincipal CustomUserDetails user) {
        return privateBody(service.unlink(owner(user)));
    }

    @PostMapping("/api/v1/game/minecraft/link")
    public ResponseEntity<ApiResponse<GameLinkResult>> link(@RequestHeader(value = "X-Kride-Game-Token", required = false) String token,
            @RequestBody GameLinkRequest body) {
        service.requireGameServer(token);
        return privateBody(service.link(body));
    }

    @GetMapping("/api/v1/game/minecraft/players/{playerUuid}/blocks")
    public ResponseEntity<ApiResponse<GameBlocks>> blocks(@RequestHeader(value = "X-Kride-Game-Token", required = false) String token,
            @PathVariable String playerUuid) {
        service.requireGameServer(token);
        return privateBody(service.blocks(playerUuid));
    }
}
