package com.domain.kride.global.config;

import com.domain.kride.domain.token.domain.RefreshTokenRepository;
import com.domain.kride.domain.user.domain.UserRepository;
import com.domain.kride.global.common.util.MockAuthFilter;
import jakarta.servlet.DispatcherType;
import com.domain.kride.global.security.JwtAuthenticationFilter;
import com.domain.kride.global.security.JwtUtil;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

@Configuration
@EnableWebSecurity

public class SecurityConfig {

    private final JwtUtil jwtUtil;

    @Value("${kride.legacy.websocket.enabled:false}")
    private boolean legacyWebSocketEnabled;
    private final RefreshTokenRepository refreshTokenRepository;
    @Autowired
    private CustomUserDetailsService customUserDetailsService;

    @Autowired
    private JwtAuthenticationFilter jwtAuthenticationFilter;

    @Autowired(required = false)
    private MockAuthFilter mockAuthFilter; // 테스트 프로필일 때만 주입됨

    @Autowired
    public SecurityConfig(JwtUtil jwtUtil, RefreshTokenRepository refreshTokenRepository) {
        this.jwtUtil = jwtUtil;
        this.refreshTokenRepository = refreshTokenRepository;
    }

    // 비밀번호 암호화 설정
    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public AuthenticationManager authManager(AuthenticationConfiguration authenticationConfiguration) throws Exception {
        return authenticationConfiguration.getAuthenticationManager();
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http, JwtUtil jwtUtil, UserRepository userRepository)
            throws Exception {
        // 1. JWT 필터 객체 생성 [cite: 2026-02-18]
        // JwtAuthenticationFilter jwtFilter = new JwtAuthenticationFilter(jwtUtil,
        // refreshTokenRepository, userRepository);

        http
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .csrf(csrf -> csrf.disable())
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(DispatcherType.ASYNC, DispatcherType.FORWARD, DispatcherType.ERROR)
                        .permitAll()
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        // Hostinger G1 플랫폼 게이트: 기능 API를 열기 전 health만 공개한다.
                        .requestMatchers(HttpMethod.GET, "/actuator/health", "/actuator/health/**").permitAll()
                        // Swagger UI
                        .requestMatchers("/swagger-ui/**", "/swagger-ui.html",
                                "/v3/api-docs/**", "/swagger-resources/**", "/webjars/**").permitAll()
                        // PUBLIC — 인증 불필요
                        .requestMatchers(
                                "/api/auth/login", "/api/auth/register", "/api/auth/check-user-id",
                                "/api/auth/signup", "/api/auth/signUp",
                                "/api/auth/me", "/api/auth/refresh", "/api/auth/logout",
                                "/api/auth/verify-code", "/api/auth/resend-code",
                                "/api/auth/confirm-email", "/api/auth/check-verification",
                                "/api/auth/password-reset/**",
                                "/api/ai/stt", "/api/ai/guest/**", "/api/ai/interview/resume/upload",
                                "/api/ai/interview/resume/view")
                        .permitAll()


                        .requestMatchers("/api/kakao/**").permitAll()
                        .requestMatchers("/api/google/callback").permitAll()
                        .requestMatchers("/api/google/**").authenticated()
                        // 테마 토큰 수정은 관리자 전용 (permitAll보다 먼저 매칭되어야 함)
                        .requestMatchers(HttpMethod.PUT, "/api/ui/theme/**").hasRole("ADMIN")
                        .requestMatchers("/api/ui/**").permitAll()
                        .requestMatchers("/api/timer/**").permitAll()
                        .requestMatchers("/api/goalTime/**").permitAll() // 컨트롤러 레벨에서 인증 처리
                        .requestMatchers("/api/execute/**").permitAll() // SDUI 데이터 조회 (공개 화면 포함)
                        // AUTHENTICATED — 로그인 필수
                        .requestMatchers("/api/auth/editPassword", "/api/auth/non-user", "/api/auth/update-profile")
                        .authenticated()
                        .requestMatchers("/api/content/**").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/v1/b2b/slots/*/events").permitAll()
                        .requestMatchers("/api/partner/**").hasAnyRole("PARTNER", "ADMIN")
                        // ADMIN ONLY
                        .requestMatchers("/api/admin/**").hasRole("ADMIN")
                        // AI API (인증 필요)
                        .requestMatchers(HttpMethod.POST, "/api/ai/**").authenticated()
                        .requestMatchers(HttpMethod.POST, "/api/ai/v2/**").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/ai/v2/tts").authenticated()
                        // 멤버십 API (인증 필요)
                        .requestMatchers("/api/v1/user-memberships/**").authenticated()
                        .requestMatchers("/api/v1/celery/**").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/memberships").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/memberships/**").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/memberships/**").hasRole("ADMIN")
                        // ── [추가] 커뮤니티 ──
                        .requestMatchers(HttpMethod.GET, "/api/v1/community/**").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/community/**").authenticated()
                        .requestMatchers(HttpMethod.PATCH, "/api/v1/community/**").authenticated()
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/community/**").authenticated()
                        // ── [추가] 주소 검색 (회원가입은 비로그인 상태라 공개) ──
                        .requestMatchers(HttpMethod.GET, "/api/v1/address/search").permitAll()
                        // ── [추가] 관광 POI (공개 조회) — Epic #74 Dev-2 ──
                        .requestMatchers(HttpMethod.GET, "/api/v1/tour/**").permitAll()
                        // ── [추가] 도착 카드: 코스 장소 근처 역·지금 오는 차 (공개 조회, 열쇠 없으면 가상 정보) ──
                        .requestMatchers(HttpMethod.GET, "/api/transit/**").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/tour/holy/submissions").authenticated()
                        // ── [추가] 여행 운영·광고 (V131): 광고·혜택 목록·예약 이동 기록은 공개, 나머지는 로그인 ──
                        .requestMatchers(HttpMethod.GET, "/api/v1/travel/ads", "/api/v1/travel/promotions").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/travel/booking-clicks").permitAll()
                        .requestMatchers("/api/v1/travel/me/**").authenticated()
                        // 마인크래프트 게임 서버 전용: 로그인 대신 컨트롤러가 X-Kride-Game-Token 열쇠를 확인한다 (MinecraftLinkController)
                        .requestMatchers("/api/v1/game/minecraft/**").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/travel/promotions/*/claim").authenticated()
                        .requestMatchers(HttpMethod.GET,
                                "/api/v1/kpop/artists", "/api/v1/kpop/artists/*",
                                "/api/v1/kpop/event-feed", "/api/v1/kpop/events", "/api/v1/kpop/events/*",
                                "/api/v1/kpop/product-candidates", "/api/v1/kpop/product-candidates/*").permitAll()
                        .requestMatchers("/api/v1/kpop/**").authenticated()
                        // ── [추가] KRIDE ──
                        .requestMatchers("/api/v1/kride/chat/**").authenticated()
                        .requestMatchers("/api/kride/**").permitAll()
                        // 이전 프로젝트 STOMP 연결 창구: kride.legacy.websocket.enabled=true 일 때만 열고,
                        // 연결 인증은 StompHandler가 CONNECT 프레임의 JWT로 검사한다.
                        .requestMatchers("/ws-stomp/**")
                        .access((authentication, context) -> new AuthorizationDecision(legacyWebSocketEnabled))
                        // DEFAULT — 명시되지 않은 모든 요청 차단
                        .anyRequest().denyAll())
                .exceptionHandling(exception ->
                        exception.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
                .formLogin(f -> f.disable())
                .logout(l -> l.disable());

        http.addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);
        if (mockAuthFilter != null) {
            http.addFilterBefore(mockAuthFilter, JwtAuthenticationFilter.class);
        }

        return http.build();
    }

    /** 브라우저 요청을 받을 출처. WebSocket(STOMP)도 같은 목록을 쓴다. 옛 EC2(http) 주소는 2026-11-15 제거. */
    public static final List<String> ALLOWED_ORIGINS = List.of(
            "https://yerin.duckdns.org",
            "https://kmovement.srv1869569.hstgr.cloud",
            "http://localhost:3000",
            "http://localhost:8080");

    // CORS 설정
    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOrigins(ALLOWED_ORIGINS);
        configuration.setAllowedHeaders(List.of("*"));
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowCredentials(true); // 쿠키 허용
        configuration.setMaxAge(10800L); // preflight 캐시 3 * 60 (분) * 60(초)
        configuration.setExposedHeaders(List.of("Authorization", "Authorization-Refresh")); // 앱 개발 - Authorization 헤더
                                                                                            // 추가
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

}
