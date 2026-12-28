package com.domain.kride.domain.user.service;

import com.domain.kride.domain.token.domain.RefreshToken;
import com.domain.kride.domain.token.domain.RefreshTokenRepository;
import com.domain.kride.domain.user.domain.User;
import com.domain.kride.domain.user.domain.UserRepository;
import com.domain.kride.global.security.PasswordUtil;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.HtmlUtils;
import org.springframework.web.util.UriComponentsBuilder;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 비밀번호를 잊은 사람에게 메일로 30분짜리 1회용 재설정 링크를 보내고,
 * 그 링크로 새 비밀번호를 저장한다.
 *
 * <p>열쇠(토큰) 원문은 메일에만 담고 Redis 에는 SHA-256 값만 둔다.
 * 가입 여부를 캐 볼 수 없도록 요청 API 는 언제나 같은 답을 돌려주고, 메일은 따로 보낸다.</p>
 */
@Service
public class PasswordResetService {
    private static final Logger log = LoggerFactory.getLogger(PasswordResetService.class);

    static final Duration TOKEN_TTL = Duration.ofMinutes(30);
    static final int EMAIL_PER_HOUR = 5;
    static final int IP_PER_HOUR = 20;
    static final int MAX_CONFIRM_FAILS = 5;

    private static final String TOKEN_KEY = "pwreset:token:";
    private static final String USER_KEY = "pwreset:user:";
    private static final String FAIL_KEY = "pwreset:fail:";
    private static final String RL_EMAIL_MIN = "pwreset:rl:email-min:";
    private static final String RL_EMAIL_HOUR = "pwreset:rl:email-hour:";
    private static final String RL_IP_HOUR = "pwreset:rl:ip-hour:";

    private final SecureRandom random = new SecureRandom();
    private final ExecutorService mailExecutor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "password-reset-mail");
        t.setDaemon(true);
        return t;
    });

    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final StringRedisTemplate redis;
    private final JavaMailSender mailSender;

    @Value("${app.url.web}")
    private String webUrl;

    @Value("${spring.mail.username}")
    private String fromEmail;

    public PasswordResetService(UserRepository userRepository,
                                RefreshTokenRepository refreshTokenRepository,
                                StringRedisTemplate redis,
                                JavaMailSender mailSender) {
        this.userRepository = userRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.redis = redis;
        this.mailSender = mailSender;
    }

    public enum RequestResult { ACCEPTED, TOO_MANY }

    public enum ConfirmResult { CHANGED, EXPIRED }

    /** 재설정 링크 요청. 가입 여부와 상관없이 ACCEPTED(같은 답)를 돌려준다. IP 가 너무 많이 부르면 TOO_MANY. */
    public RequestResult requestReset(String rawEmail, String clientIp) {
        if (clientIp != null && overLimit(RL_IP_HOUR + clientIp, Duration.ofHours(1), IP_PER_HOUR)) {
            return RequestResult.TOO_MANY;
        }
        String email = normalize(rawEmail);
        if (email == null) {
            return RequestResult.ACCEPTED;
        }
        String emailKey = sha256Hex(email);
        // 같은 이메일: 1분에 1번, 1시간에 5번. 넘어도 답은 같고 메일만 안 보낸다.
        Boolean first = redis.opsForValue().setIfAbsent(RL_EMAIL_MIN + emailKey, "1", Duration.ofMinutes(1));
        if (!Boolean.TRUE.equals(first)) {
            return RequestResult.ACCEPTED;
        }
        if (overLimit(RL_EMAIL_HOUR + emailKey, Duration.ofHours(1), EMAIL_PER_HOUR)) {
            return RequestResult.ACCEPTED;
        }

        Optional<User> found = userRepository.findByEmail(email);
        if (found.isEmpty() || "Y".equalsIgnoreCase(found.get().getDelYn())) {
            return RequestResult.ACCEPTED;
        }
        User user = found.get();
        String socialType = user.getSocialType() == null ? "N" : user.getSocialType().toUpperCase(Locale.ROOT);

        if (!"N".equals(socialType)) {
            if (!email.endsWith("@noemail.kakao")) {
                sendLater(email, "[K-Ride] 카카오 계정 로그인 안내", socialAccountMail());
            }
            return RequestResult.ACCEPTED;
        }

        String rawToken = newToken();
        String tokenHash = sha256Hex(rawToken);
        String previous = redis.opsForValue().get(USER_KEY + user.getUserSqno());
        if (previous != null) {
            redis.delete(TOKEN_KEY + previous);
        }
        redis.opsForValue().set(TOKEN_KEY + tokenHash, String.valueOf(user.getUserSqno()), TOKEN_TTL);
        redis.opsForValue().set(USER_KEY + user.getUserSqno(), tokenHash, TOKEN_TTL);

        String link = UriComponentsBuilder.fromHttpUrl(webUrl)
                .path("/view/RESET_PASSWORD_PAGE")
                .queryParam("token", rawToken)
                .build()
                .toUriString();
        sendLater(email, "[K-Ride] 비밀번호 재설정 안내", resetMail(link));
        log.info("비밀번호 재설정 링크 발급 userSqno={}", user.getUserSqno());
        return RequestResult.ACCEPTED;
    }

    /** 링크가 살아 있으면 가린 이메일을 돌려준다(열쇠는 쓰지 않음). */
    public Optional<String> validate(String rawToken) {
        Optional<User> user = findUserByToken(rawToken, false);
        return user.map(u -> maskEmail(u.getEmail()));
    }

    /**
     * 새 비밀번호 저장. 규칙 위반은 IllegalArgumentException(열쇠는 그대로 둠),
     * 열쇠가 없거나 만료됐으면 EXPIRED.
     */
    @Transactional
    public ConfirmResult confirm(String rawToken, String newPassword, String checkPassword) {
        if (rawToken == null || rawToken.isBlank()) {
            return ConfirmResult.EXPIRED;
        }
        String tokenHash = sha256Hex(rawToken);
        if (redis.opsForValue().get(TOKEN_KEY + tokenHash) == null) {
            return ConfirmResult.EXPIRED;
        }
        String problem = PasswordUtil.validateNewPassword(newPassword);
        if (problem == null && checkPassword != null && !checkPassword.equals(newPassword)) {
            problem = "새 비밀번호 두 칸이 서로 달라요.";
        }
        if (problem != null) {
            Long fails = redis.opsForValue().increment(FAIL_KEY + tokenHash);
            redis.expire(FAIL_KEY + tokenHash, TOKEN_TTL);
            if (fails != null && fails >= MAX_CONFIRM_FAILS) {
                redis.delete(TOKEN_KEY + tokenHash);
            }
            throw new IllegalArgumentException(problem);
        }

        Optional<User> found = findUserByToken(rawToken, true);
        if (found.isEmpty()) {
            return ConfirmResult.EXPIRED;
        }
        User user = found.get();
        user.setHashedPassword(PasswordUtil.hash(newPassword));
        user.setPassword(null);
        user.setUpdatedAt(LocalDateTime.now());
        userRepository.save(user);

        redis.delete(USER_KEY + user.getUserSqno());
        redis.delete(FAIL_KEY + tokenHash);
        // 다른 기기 로그인은 모두 끊는다(웹과 앱의 리프레시 토큰 삭제).
        refreshTokenRepository.deleteById(RefreshToken.idFor(user.getUserSqno(), false));
        refreshTokenRepository.deleteById(RefreshToken.idFor(user.getUserSqno(), true));
        log.info("비밀번호 재설정 완료 userSqno={}", user.getUserSqno());
        return ConfirmResult.CHANGED;
    }

    private Optional<User> findUserByToken(String rawToken, boolean consume) {
        if (rawToken == null || rawToken.isBlank() || rawToken.length() > 200) {
            return Optional.empty();
        }
        String key = TOKEN_KEY + sha256Hex(rawToken);
        String userSqno = consume ? redis.opsForValue().getAndDelete(key) : redis.opsForValue().get(key);
        if (userSqno == null) {
            return Optional.empty();
        }
        try {
            return userRepository.findByUserSqno(Long.valueOf(userSqno))
                    .filter(u -> !"Y".equalsIgnoreCase(u.getDelYn()));
        } catch (NumberFormatException e) {
            return Optional.empty();
        }
    }

    private boolean overLimit(String key, Duration window, int limit) {
        Long count = redis.opsForValue().increment(key);
        if (count != null && count == 1L) {
            redis.expire(key, window);
        }
        return count != null && count > limit;
    }

    private void sendLater(String to, String subject, String html) {
        mailExecutor.execute(() -> {
            try {
                MimeMessage message = mailSender.createMimeMessage();
                MimeMessageHelper helper = new MimeMessageHelper(message, "utf-8");
                helper.setTo(to);
                helper.setFrom(fromEmail);
                helper.setSubject(subject);
                helper.setText(html, true);
                mailSender.send(message);
            } catch (Exception e) {
                log.error("비밀번호 재설정 메일 발송 실패: {}", e.getClass().getSimpleName());
            }
        });
    }

    static String resetMail(String link) {
        String safe = HtmlUtils.htmlEscape(link);
        return "<div style='padding:24px;font-family:Arial,sans-serif;max-width:480px'>"
                + "<h2 style='margin:0 0 12px'>비밀번호 재설정 안내</h2>"
                + "<p>안녕하세요. K-Ride 비밀번호 재설정을 요청하셨어요.</p>"
                + "<p><a href='" + safe + "' style='display:inline-block;padding:12px 20px;background:#b4232d;color:#fff;"
                + "text-decoration:none;border-radius:10px;font-weight:bold'>새 비밀번호 만들기</a></p>"
                + "<p style='font-size:13px;color:#64748b'>이 링크는 30분 뒤 사라지고 한 번만 쓸 수 있어요.<br>"
                + "직접 요청하지 않았다면 이 메일은 무시해도 돼요. 비밀번호는 바뀌지 않아요.</p>"
                + "</div>";
    }

    static String socialAccountMail() {
        return "<div style='padding:24px;font-family:Arial,sans-serif;max-width:480px'>"
                + "<h2 style='margin:0 0 12px'>카카오로 가입한 계정이에요</h2>"
                + "<p>이 이메일은 카카오 로그인으로 가입돼 있어서 따로 비밀번호가 없어요.</p>"
                + "<p>로그인 화면에서 <b>카카오로 시작하기</b>를 눌러 주세요.</p>"
                + "<p style='font-size:13px;color:#64748b'>직접 요청하지 않았다면 이 메일은 무시해도 돼요.</p>"
                + "</div>";
    }

    static String maskEmail(String email) {
        if (email == null) return "";
        int at = email.indexOf('@');
        if (at <= 0) return "***";
        String local = email.substring(0, at);
        String shown = local.length() <= 2 ? local.substring(0, 1) : local.substring(0, 2);
        return shown + "*".repeat(Math.max(2, local.length() - shown.length())) + email.substring(at);
    }

    private static String normalize(String email) {
        if (email == null) return null;
        String trimmed = email.trim();
        if (trimmed.isEmpty() || trimmed.length() > 254 || !trimmed.contains("@")) return null;
        return trimmed;
    }

    private String newToken() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static String sha256Hex(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
