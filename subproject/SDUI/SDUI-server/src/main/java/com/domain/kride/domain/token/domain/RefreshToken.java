package com.domain.kride.domain.token.domain;

import lombok.Getter;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.redis.core.RedisHash;
import org.springframework.data.redis.core.TimeToLive;
@Getter
@NoArgsConstructor(access = lombok.AccessLevel.PROTECTED)
@RedisHash(value = "refreshToken") // 시간을 여기서 정하지 말고 필드로 관리하자
public class RefreshToken {

    /** 안드로이드 앱이 받은 토큰임을 적어 두는 표시. JWT 의 "client" 클레임 값이기도 하다. */
    public static final String APP_CLIENT = "app";

    @Id
    private String id; // Redis의 Key가 됨 (웹 refreshToken:1, 앱 refreshToken:1:app)

    private Long userSqno;
    private String email;
    private String refreshToken;

    @TimeToLive
    private Long expiration; // 초(second) 단위로 저장하면 Redis가 자동으로 관리해줘

    public RefreshToken(Long userSqno, boolean app, String email, String refreshToken, Long expiration) {
        this.id = idFor(userSqno, app);
        this.userSqno = userSqno;
        this.email = email;
        this.refreshToken = refreshToken;
        this.expiration = expiration;
    }

    /**
     * 웹과 앱의 갱신 토큰을 따로 둔다. 한 자리만 쓰면 웹에서 로그인하거나 웹 토큰이 갱신될 때마다
     * 앱의 토큰이 무효가 되어 앱이 로그아웃된다. 웹 자리는 예전 키(사용자 번호)를 그대로 쓴다.
     */
    public static String idFor(Long userSqno, boolean app) {
        return app ? userSqno + ":" + APP_CLIENT : String.valueOf(userSqno);
    }

    /** X-Platform 머리말이 앱을 뜻하는지. */
    public static boolean isAppPlatform(String platform) {
        return "app".equalsIgnoreCase(platform) || "mobile".equalsIgnoreCase(platform);
    }
}
