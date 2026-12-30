package com.domain.kride.domain.google.service;

import com.domain.kride.domain.google.domain.GoogleOAuthToken;
import com.domain.kride.domain.google.domain.GoogleOAuthTokenRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.util.UriComponentsBuilder;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
public class GoogleOAuthService {

    private static final Logger log = LoggerFactory.getLogger(GoogleOAuthService.class);
    private static final String REDIS_KEY_PREFIX = "GOOGLE_TOKEN:";
    private static final String STATE_KEY_PREFIX = "GOOGLE_OAUTH_STATE:";
    private static final Duration STATE_TTL = Duration.ofMinutes(10);
    private static final String AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
    private static final String TOKEN_URL = "https://oauth2.googleapis.com/token";

    @Value("${google.oauth.client-id:}")
    private String clientId;

    @Value("${google.oauth.client-secret:}")
    private String clientSecret;

    @Value("${google.oauth.redirect-uri:}")
    private String redirectUri;

    private final GoogleOAuthTokenRepository tokenRepository;
    private final StringRedisTemplate redisTemplate;
    private final WebClient webClient;

    public GoogleOAuthService(GoogleOAuthTokenRepository tokenRepository,
                              StringRedisTemplate redisTemplate,
                              WebClient.Builder webClientBuilder) {
        this.tokenRepository = tokenRepository;
        this.redisTemplate = redisTemplate;
        this.webClient = webClientBuilder.build();
    }

    /** state 는 추측할 수 없는 일회용 값이다. 누가 시작한 연결인지는 서버(Redis)에만 적어 둔다. */
    public String buildAuthorizationUrl(Long userSqno) {
        String state = UUID.randomUUID().toString();
        redisTemplate.opsForValue().set(STATE_KEY_PREFIX + state, userSqno.toString(), STATE_TTL);
        return UriComponentsBuilder.fromHttpUrl(AUTH_URL)
                .queryParam("client_id", clientId)
                .queryParam("redirect_uri", redirectUri)
                .queryParam("response_type", "code")
                .queryParam("scope", "https://www.googleapis.com/auth/calendar.events")
                .queryParam("access_type", "offline")
                .queryParam("prompt", "consent")
                .queryParam("state", state)
                .build()
                .toUriString();
    }

    /** state 를 한 번만 쓰고 지운다. 연결을 시작한 회원과 지금 로그인한 회원이 같을 때만 true. */
    public boolean consumeState(String state, Long userSqno) {
        if (state == null || state.isBlank() || userSqno == null) return false;
        String owner = redisTemplate.opsForValue().getAndDelete(STATE_KEY_PREFIX + state);
        return userSqno.toString().equals(owner);
    }

    @Transactional
    public void exchangeCode(String code, Long userSqno) {
        Map<?, ?> response = webClient.post()
                .uri(TOKEN_URL)
                .header("Content-Type", "application/x-www-form-urlencoded")
                .bodyValue("code=" + code
                        + "&client_id=" + clientId
                        + "&client_secret=" + clientSecret
                        + "&redirect_uri=" + redirectUri
                        + "&grant_type=authorization_code")
                .retrieve()
                .bodyToMono(Map.class)
                .block();

        if (response == null || !response.containsKey("access_token")) {
            throw new RuntimeException("Google OAuth 토큰 교환 실패");
        }

        String accessToken = (String) response.get("access_token");
        String refreshToken = (String) response.get("refresh_token");
        int expiresIn = (int) response.get("expires_in");
        OffsetDateTime expiry = OffsetDateTime.now().plusSeconds(expiresIn);

        GoogleOAuthToken token = tokenRepository.findByUserSqno(userSqno)
                .orElse(new GoogleOAuthToken());
        token.setUserSqno(userSqno);
        token.setAccessToken(accessToken);
        token.setRefreshToken(refreshToken);
        token.setTokenExpiry(expiry);
        tokenRepository.save(token);

        cacheAccessToken(userSqno, accessToken, expiresIn);
    }

    public String getValidAccessToken(Long userSqno) {
        String cached = redisTemplate.opsForValue().get(REDIS_KEY_PREFIX + userSqno);
        if (cached != null) return cached;

        GoogleOAuthToken token = tokenRepository.findByUserSqno(userSqno)
                .orElseThrow(() -> new RuntimeException("구글 캘린더 미연결"));

        if (OffsetDateTime.now().isAfter(token.getTokenExpiry().minusMinutes(5))) {
            return refreshAccessToken(userSqno, token);
        }

        long ttlSeconds = Duration.between(OffsetDateTime.now(), token.getTokenExpiry()).getSeconds() - 300;
        cacheAccessToken(userSqno, token.getAccessToken(), (int) Math.max(ttlSeconds, 60));
        return token.getAccessToken();
    }

    @Transactional
    public String refreshAccessToken(Long userSqno, GoogleOAuthToken token) {
        Map<?, ?> response = webClient.post()
                .uri(TOKEN_URL)
                .header("Content-Type", "application/x-www-form-urlencoded")
                .bodyValue("refresh_token=" + token.getRefreshToken()
                        + "&client_id=" + clientId
                        + "&client_secret=" + clientSecret
                        + "&grant_type=refresh_token")
                .retrieve()
                .bodyToMono(Map.class)
                .block();

        if (response == null || !response.containsKey("access_token")) {
            throw new RuntimeException("Google 토큰 갱신 실패");
        }

        String newAccessToken = (String) response.get("access_token");
        int expiresIn = (int) response.get("expires_in");
        token.setAccessToken(newAccessToken);
        token.setTokenExpiry(OffsetDateTime.now().plusSeconds(expiresIn));
        tokenRepository.save(token);

        cacheAccessToken(userSqno, newAccessToken, expiresIn);
        return newAccessToken;
    }

    @Transactional
    public void revokeToken(Long userSqno) {
        redisTemplate.delete(REDIS_KEY_PREFIX + userSqno);
        tokenRepository.deleteByUserSqno(userSqno);
    }

    public boolean isConnected(Long userSqno) {
        if (clientId == null || clientId.isBlank()) return false;
        return tokenRepository.findByUserSqno(userSqno).isPresent();
    }

    private void cacheAccessToken(Long userSqno, String accessToken, int expiresIn) {
        int ttl = Math.max(expiresIn - 300, 60);
        redisTemplate.opsForValue().set(REDIS_KEY_PREFIX + userSqno, accessToken, Duration.ofSeconds(ttl));
    }
}
