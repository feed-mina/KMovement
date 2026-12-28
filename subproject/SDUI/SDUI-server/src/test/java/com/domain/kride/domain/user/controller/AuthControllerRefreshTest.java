package com.domain.kride.domain.user.controller;

import com.domain.kride.domain.token.domain.RefreshToken;
import com.domain.kride.domain.token.domain.RefreshTokenRepository;
import com.domain.kride.domain.token.domain.TokenResponse;
import com.domain.kride.domain.user.domain.User;
import com.domain.kride.domain.user.domain.UserRepository;
import com.domain.kride.domain.user.service.AuthService;
import com.domain.kride.global.security.CustomUserDetails;
import com.domain.kride.global.security.JwtUtil;
import io.jsonwebtoken.Claims;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("AuthController refresh token")
class AuthControllerRefreshTest {

    @Mock private AuthService authService;
    @Mock private JwtUtil jwtUtil;
    @Mock private RefreshTokenRepository refreshTokenRepository;
    @Mock private UserRepository userRepository;
    @Mock private Claims claims;

    private AuthController controller;

    @BeforeEach
    void setUp() {
        controller = new AuthController(
                authService,
                jwtUtil,
                refreshTokenRepository,
                userRepository
        );
    }

    @Test
    @DisplayName("valid refresh token rotates access and refresh cookies")
    void refreshRotatesBothCookies() {
        User user = User.builder()
                .userSqno(42L)
                .userId("kakao-user")
                .email("kakao@example.com")
                .role("ROLE_USER")
                .build();
        RefreshToken savedToken = new RefreshToken(
                user.getUserSqno(),
                false,
                user.getEmail(),
                "old-refresh-token",
                60L * 60 * 24 * 7
        );
        TokenResponse rotatedTokens = TokenResponse.builder()
                .accessToken("new-access-token")
                .refreshToken("new-refresh-token")
                .userSqno(user.getUserSqno())
                .email(user.getEmail())
                .role(user.getRole())
                .build();

        when(jwtUtil.validateToken("old-refresh-token")).thenReturn(claims);
        when(claims.getSubject()).thenReturn(user.getEmail());
        when(userRepository.findByEmail(user.getEmail())).thenReturn(Optional.of(user));
        when(refreshTokenRepository.findById("42")).thenReturn(Optional.of(savedToken));
        when(jwtUtil.generateTokens(user, false)).thenReturn(rotatedTokens);

        ResponseEntity<?> response = controller.refresh("old-refresh-token", null, "web");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getHeaders().get(HttpHeaders.SET_COOKIE))
                .anyMatch(cookie -> cookie.startsWith("accessToken=new-access-token"))
                .anyMatch(cookie -> cookie.startsWith("refreshToken=new-refresh-token"));
        assertThat(response.getBody()).isEqualTo(Map.of("message", "세션 갱신 성공"));
        verify(jwtUtil).generateTokens(user, false);
    }

    private final User mina = User.builder()
            .userSqno(42L).userId("mina").email("mina@example.com").role("ROLE_USER").build();
    private final TokenResponse rotated = TokenResponse.builder()
            .accessToken("new-access").refreshToken("new-refresh").userSqno(42L).email("mina@example.com").build();

    private void savedToken(String token, boolean app) {
        when(jwtUtil.validateToken(token)).thenReturn(claims);
        when(claims.getSubject()).thenReturn(mina.getEmail());
        when(claims.get("client", String.class)).thenReturn(app ? RefreshToken.APP_CLIENT : null);
        when(userRepository.findByEmail(mina.getEmail())).thenReturn(Optional.of(mina));
        when(refreshTokenRepository.findById(RefreshToken.idFor(42L, app)))
                .thenReturn(Optional.of(new RefreshToken(42L, app, mina.getEmail(), token, 60L)));
    }

    @Test
    @DisplayName("앱 토큰은 앱 자리에서만 갱신하고, 남은 쿠키보다 헤더를 먼저 본다")
    void appRefreshUsesItsOwnSlotAndPrefersHeader() {
        savedToken("app-refresh", true);
        when(jwtUtil.generateTokens(mina, true)).thenReturn(rotated);

        ResponseEntity<?> response = controller.refresh("leftover-cookie", "app-refresh", "app");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isEqualTo(rotated);
        verify(refreshTokenRepository, never()).deleteById(anyString());
    }

    @Test
    @DisplayName("자리를 나누기 전에 앱이 받은 토큰은 첫 갱신 때 앱 자리로 옮긴다")
    void oldAppTokenMovesToAppSlot() {
        savedToken("old-app-refresh", false);
        when(jwtUtil.generateTokens(mina, true)).thenReturn(rotated);

        assertThat(controller.refresh(null, "old-app-refresh", "app").getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(refreshTokenRepository).deleteById("42");
    }

    @Test
    @DisplayName("저장된 것과 다른 토큰은 401")
    void replacedTokenIsRefused() {
        savedToken("replaced", true);
        when(refreshTokenRepository.findById("42:app"))
                .thenReturn(Optional.of(new RefreshToken(42L, true, mina.getEmail(), "saved", 60L)));

        assertThat(controller.refresh(null, "replaced", "app").getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(jwtUtil, never()).generateTokens(any(), anyBoolean());
    }

    @Test
    @DisplayName("저장소에 못 닿으면 401 이 아니라 503 — 앱이 로그아웃하지 않게")
    void storageFailureIsNotALogout() {
        when(jwtUtil.validateToken("app-refresh")).thenReturn(claims);
        when(claims.getSubject()).thenReturn(mina.getEmail());
        when(userRepository.findByEmail(mina.getEmail())).thenReturn(Optional.of(mina));
        when(refreshTokenRepository.findById(anyString())).thenThrow(new QueryTimeoutException("redis"));

        assertThat(controller.refresh(null, "app-refresh", "app").getStatusCode())
                .isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
    }

    @Test
    @DisplayName("로그아웃은 누른 쪽만 끊는다")
    void logoutEndsOnlyTheSameClient() {
        CustomUserDetails details = new CustomUserDetails(mina);
        controller.logout(details, "app", new MockHttpServletResponse());
        verify(refreshTokenRepository).deleteById("42:app");
        verify(refreshTokenRepository, never()).deleteById("42");
        controller.logout(details, "web", new MockHttpServletResponse());
        verify(refreshTokenRepository).deleteById("42");
    }
}
