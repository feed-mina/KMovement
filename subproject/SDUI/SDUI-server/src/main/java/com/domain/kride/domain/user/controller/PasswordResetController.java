package com.domain.kride.domain.user.controller;

import com.domain.kride.domain.user.service.PasswordResetService;
import com.domain.kride.domain.user.service.PasswordResetService.ConfirmResult;
import com.domain.kride.domain.user.service.PasswordResetService.RequestResult;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** 비밀번호 재설정(계정 찾기). 세 API 모두 로그인 없이 부른다. */
@RestController
@RequestMapping("/api/auth/password-reset")
@Tag(name = "Password reset", description = "비밀번호를 잊었을 때 메일 링크로 재설정")
public class PasswordResetController {
    static final String SENT_MESSAGE = "가입된 이메일이라면 재설정 링크를 보냈어요.";

    private final PasswordResetService passwordResetService;

    public PasswordResetController(PasswordResetService passwordResetService) {
        this.passwordResetService = passwordResetService;
    }

    public record ResetRequest(String email) {}

    public record ResetConfirm(String token, String newPassword, String checkNewPassword) {}

    @Operation(summary = "재설정 링크 요청", description = "가입 여부와 상관없이 같은 답(202)을 돌려준다.")
    @PostMapping("/request")
    public ResponseEntity<?> request(@RequestBody(required = false) ResetRequest body, HttpServletRequest http) {
        RequestResult result = passwordResetService.requestReset(body == null ? null : body.email(), http.getRemoteAddr());
        if (result == RequestResult.TOO_MANY) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .body(Map.of("message", "잠시 뒤 다시 시도해 주세요."));
        }
        return ResponseEntity.accepted().body(Map.of("message", SENT_MESSAGE));
    }

    @Operation(summary = "재설정 링크 확인", description = "살아 있으면 200 + 가린 이메일, 아니면 410")
    @GetMapping("/validate")
    public ResponseEntity<?> validate(@RequestParam(value = "token", required = false) String token) {
        return passwordResetService.validate(token)
                .<ResponseEntity<?>>map(masked -> ResponseEntity.ok(Map.of("maskedEmail", masked)))
                .orElseGet(() -> ResponseEntity.status(HttpStatus.GONE)
                        .body(Map.of("message", "링크가 만료됐어요. 다시 받아 주세요.")));
    }

    @Operation(summary = "새 비밀번호 저장", description = "204 성공, 400 규칙 위반, 410 만료")
    @PostMapping("/confirm")
    public ResponseEntity<?> confirm(@RequestBody(required = false) ResetConfirm body) {
        if (body == null) {
            return ResponseEntity.status(HttpStatus.GONE).body(Map.of("message", "링크가 만료됐어요. 다시 받아 주세요."));
        }
        try {
            ConfirmResult result = passwordResetService.confirm(body.token(), body.newPassword(), body.checkNewPassword());
            if (result == ConfirmResult.EXPIRED) {
                return ResponseEntity.status(HttpStatus.GONE).body(Map.of("message", "링크가 만료됐어요. 다시 받아 주세요."));
            }
            return ResponseEntity.noContent().build();
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }
}
