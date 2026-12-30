package com.domain.kride.domain.google.controller;

import com.domain.kride.domain.google.domain.GoogleOAuthTokenRepository;
import com.domain.kride.domain.google.service.GoogleOAuthService;
import com.domain.kride.domain.user.domain.User;
import com.domain.kride.global.security.CustomUserDetails;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.http.HttpStatus;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.util.UriComponentsBuilder;

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@DisplayName("구글 캘린더 연결: 시작한 본인만 마칠 수 있다")
class GoogleOAuthControllerTest {

    private final Map<String, String> redis = new HashMap<>();
    private GoogleOAuthService service;
    private GoogleOAuthController controller;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        ValueOperations<String, String> values = mock(ValueOperations.class);
        doAnswer(call -> redis.put(call.getArgument(0), call.getArgument(1)))
                .when(values).set(anyString(), anyString(), any(Duration.class));
        when(values.getAndDelete(anyString())).thenAnswer(call -> redis.remove(call.<String>getArgument(0)));
        StringRedisTemplate template = mock(StringRedisTemplate.class);
        when(template.opsForValue()).thenReturn(values);

        service = spy(new GoogleOAuthService(
                mock(GoogleOAuthTokenRepository.class), template, WebClient.builder()));
        doNothing().when(service).exchangeCode(anyString(), anyLong());
        controller = new GoogleOAuthController(service);
    }

    private CustomUserDetails member(long userSqno) {
        return new CustomUserDetails(User.builder()
                .userSqno(userSqno).email("m" + userSqno + "@example.com").role("ROLE_USER").build());
    }

    private String startAs(long userSqno) {
        String url = controller.getAuthUrl(member(userSqno)).getBody().get("authUrl");
        return UriComponentsBuilder.fromUriString(url).build().getQueryParams().getFirst("state");
    }

    @Test
    @DisplayName("state 에 회원 번호가 드러나지 않고 매번 다르다")
    void stateIsRandom() {
        String first = startAs(42L);
        assertThat(first).isNotEqualTo("42").isNotEqualTo(startAs(42L));
    }

    @Test
    @DisplayName("본인이 마치면 연결되고, 같은 state 는 다시 쓸 수 없다")
    void ownerConnectsOnce() {
        String state = startAs(42L);
        assertThat(controller.callback("code", state, member(42L)).getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(service).exchangeCode("code", 42L);
        assertThat(controller.callback("code", state, member(42L)).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        verify(service, times(1)).exchangeCode(anyString(), anyLong());
    }

    @Test
    @DisplayName("다른 회원의 state, 회원 번호를 적은 state, 로그인 없음은 모두 거절한다")
    void othersAreRejected() {
        String state = startAs(42L);
        assertThat(controller.callback("code", state, null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(controller.callback("code", state, member(7L)).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(controller.callback("code", "42", member(7L)).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        verify(service, never()).exchangeCode(anyString(), anyLong());
    }
}
