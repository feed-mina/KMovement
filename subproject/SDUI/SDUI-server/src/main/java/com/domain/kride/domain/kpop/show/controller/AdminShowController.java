package com.domain.kride.domain.kpop.show.controller;

import com.domain.kride.domain.kpop.show.dto.ShowForm;
import com.domain.kride.domain.kpop.show.service.ShowIntakeService;
import com.domain.kride.domain.kpop.show.service.ShowReviewService;
import com.domain.kride.global.common.response.ApiResponse;
import com.domain.kride.global.security.CustomUserDetails;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 관리자 화면 "공연 확인"(/admin/shows) API. /api/admin/** 는 SecurityConfig 가 관리자에게만 연다.
 * 승인한 공연만 공개 표에 적히고, KOPIS 에서 받은 것 자체는 공개하지 않는다.
 */
@RestController
@RequestMapping("/api/admin/shows")
@RequiredArgsConstructor
public class AdminShowController {

    private final ShowReviewService review;
    private final ShowIntakeService intake;

    public record PublishRequest(String version, ShowForm form) {
    }

    public record KeepRequest(String version) {
    }

    public record MergeRequest(Long into) {
    }

    public record AliasRequest(Long artistId, String kind, String act, String name, boolean weak) {
    }

    @ModelAttribute
    void privateResponse(jakarta.servlet.http.HttpServletResponse response) {
        response.setHeader("Cache-Control", "private, no-store");
    }

    @ExceptionHandler(IllegalArgumentException.class)
    ResponseEntity<?> bad(IllegalArgumentException e) {
        return ResponseEntity.badRequest().body(ApiResponse.error(e.getMessage()));
    }

    @ExceptionHandler(ShowReviewService.ShowConflictException.class)
    ResponseEntity<?> conflict(ShowReviewService.ShowConflictException e) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ApiResponse.error(e.getMessage()));
    }

    private static Long actor(CustomUserDetails principal) {
        return principal == null ? null : principal.getUserSqno();
    }

    /** 확인을 기다리는 공연 전부와 마지막으로 받은 때. */
    @GetMapping
    public ApiResponse<?> overview() {
        return ApiResponse.success(review.overview());
    }

    @GetMapping("/run")
    public ApiResponse<?> run() {
        return ApiResponse.success(review.latestRun());
    }

    @GetMapping("/find")
    public ApiResponse<?> find(@RequestParam(defaultValue = "") String q) {
        return ApiResponse.success(review.find(q));
    }

    /** 지금 받아 오기. 몇 분 걸리므로 시작만 하고 바로 답한다. */
    @PostMapping("/fetch")
    public ResponseEntity<?> fetch(@AuthenticationPrincipal CustomUserDetails principal) {
        if (!intake.start("MANUAL", actor(principal))) throw new ShowReviewService.ShowConflictException("이미 받는 중이에요. 잠시 뒤에 다시 봐 주세요.");
        return ResponseEntity.accepted().body(ApiResponse.success(review.latestRun()));
    }

    @PostMapping("/{id}/publish")
    public ApiResponse<?> publish(@PathVariable long id, @RequestBody PublishRequest request, @AuthenticationPrincipal CustomUserDetails principal) {
        review.publish(id, request.version(), request.form(), actor(principal));
        return ApiResponse.success(null);
    }

    @PostMapping("/{id}/keep")
    public ApiResponse<?> keep(@PathVariable long id, @RequestBody KeepRequest request, @AuthenticationPrincipal CustomUserDetails principal) {
        review.keep(id, request.version(), actor(principal));
        return ApiResponse.success(null);
    }

    @PostMapping("/{id}/reject")
    public ApiResponse<?> reject(@PathVariable long id, @AuthenticationPrincipal CustomUserDetails principal) {
        review.reject(id, actor(principal));
        return ApiResponse.success(null);
    }

    @PostMapping("/{id}/merge")
    public ApiResponse<?> merge(@PathVariable long id, @RequestBody MergeRequest request, @AuthenticationPrincipal CustomUserDetails principal) {
        if (request.into() == null) throw new IllegalArgumentException("어느 공연과 묶을지 골라 주세요.");
        review.merge(id, request.into(), actor(principal));
        return ApiResponse.success(null);
    }

    @PostMapping("/{id}/hide")
    public ApiResponse<?> hide(@PathVariable long id, @AuthenticationPrincipal CustomUserDetails principal) {
        review.hide(id, actor(principal));
        return ApiResponse.success(null);
    }

    @PostMapping("/{id}/show")
    public ApiResponse<?> show(@PathVariable long id, @AuthenticationPrincipal CustomUserDetails principal) {
        review.show(id, actor(principal));
        return ApiResponse.success(null);
    }

    @PostMapping("/{id}/restore")
    public ApiResponse<?> restore(@PathVariable long id, @AuthenticationPrincipal CustomUserDetails principal) {
        review.restore(id, actor(principal));
        return ApiResponse.success(null);
    }

    @GetMapping("/aliases")
    public ApiResponse<?> aliases() {
        return ApiResponse.success(review.aliases());
    }

    @PostMapping("/aliases")
    public ApiResponse<?> addAlias(@RequestBody AliasRequest request, @AuthenticationPrincipal CustomUserDetails principal) {
        if (request.artistId() == null) throw new IllegalArgumentException("아티스트를 골라 주세요.");
        review.addAlias(request.artistId(), request.kind(), request.act(), request.name(), request.weak(), actor(principal));
        return ApiResponse.success(null);
    }

    @DeleteMapping("/aliases/{aliasId}")
    public ApiResponse<?> deleteAlias(@PathVariable long aliasId, @AuthenticationPrincipal CustomUserDetails principal) {
        review.deleteAlias(aliasId, actor(principal));
        return ApiResponse.success(null);
    }
}
