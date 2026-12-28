package com.domain.kride.domain.user.service;

import com.domain.kride.domain.token.domain.RefreshTokenRepository;
import com.domain.kride.domain.user.domain.User;
import com.domain.kride.domain.user.domain.UserRepository;
import com.domain.kride.global.security.PasswordUtil;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Properties;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@SuppressWarnings("unchecked")
class PasswordResetServiceTest {
    private final Map<String, String> store = new HashMap<>();
    private UserRepository users;
    private RefreshTokenRepository refreshTokens;
    private JavaMailSender mail;
    private PasswordResetService service;
    private User mina;

    @BeforeEach
    void setUp() {
        users = mock(UserRepository.class);
        refreshTokens = mock(RefreshTokenRepository.class);
        mail = mock(JavaMailSender.class);
        when(mail.createMimeMessage()).thenAnswer(i -> new MimeMessage(Session.getInstance(new Properties())));

        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        ValueOperations<String, String> ops = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(ops);
        when(ops.get(anyString())).thenAnswer(i -> store.get(i.<String>getArgument(0)));
        when(ops.getAndDelete(anyString())).thenAnswer(i -> store.remove(i.<String>getArgument(0)));
        doAnswer(i -> store.put(i.getArgument(0), i.getArgument(1))).when(ops).set(anyString(), anyString(), any(Duration.class));
        when(ops.setIfAbsent(anyString(), anyString(), any(Duration.class)))
                .thenAnswer(i -> store.putIfAbsent(i.getArgument(0), i.getArgument(1)) == null);
        when(ops.increment(anyString())).thenAnswer(i -> {
            String k = i.getArgument(0);
            long next = Long.parseLong(store.getOrDefault(k, "0")) + 1;
            store.put(k, String.valueOf(next));
            return next;
        });
        when(redis.delete(anyString())).thenAnswer(i -> store.remove(i.<String>getArgument(0)) != null);

        service = new PasswordResetService(users, refreshTokens, redis, mail);
        ReflectionTestUtils.setField(service, "webUrl", "https://k-ride.example");
        ReflectionTestUtils.setField(service, "fromEmail", "noreply@example.com");

        mina = User.builder().email("mina@example.com").socialType("N").delYn("N").verifyYn("Y")
                .hashedPassword(PasswordUtil.sha256("oldpass123")).build();
        ReflectionTestUtils.setField(mina, "userSqno", 7L);
        when(users.findByEmail("mina@example.com")).thenReturn(Optional.of(mina));
        when(users.findByUserSqno(7L)).thenReturn(Optional.of(mina));
    }

    private String sentToken() throws Exception {
        org.mockito.ArgumentCaptor<MimeMessage> cap = org.mockito.ArgumentCaptor.forClass(MimeMessage.class);
        verify(mail, timeout(2000)).send(cap.capture());
        MimeMessage m = cap.getValue();
        String body = String.valueOf(m.getContent());
        Matcher matcher = Pattern.compile("RESET_PASSWORD_PAGE\\?token=([A-Za-z0-9_-]+)").matcher(body);
        assertThat(matcher.find()).as(body).isTrue();
        return matcher.group(1);
    }

    @Test
    void unknownEmailGetsSameAnswerAndNoMail() {
        assertThat(service.requestReset("nobody@example.com", "1.1.1.1")).isEqualTo(PasswordResetService.RequestResult.ACCEPTED);
        verify(mail, after(200).never()).send(any(MimeMessage.class));
    }

    @Test
    void fullResetFlowChangesPasswordOnceAndLogsOutEverywhere() throws Exception {
        assertThat(service.requestReset(" mina@example.com ", "1.1.1.1")).isEqualTo(PasswordResetService.RequestResult.ACCEPTED);
        String token = sentToken();
        assertThat(store.keySet()).noneMatch(k -> k.contains(token));

        assertThat(service.validate(token)).contains("mi**@example.com");

        assertThatThrownBy(() -> service.confirm(token, "short", "short")).isInstanceOf(IllegalArgumentException.class);
        assertThat(service.validate(token)).isPresent();

        assertThat(service.confirm(token, "newpass456", "newpass456")).isEqualTo(PasswordResetService.ConfirmResult.CHANGED);
        assertThat(PasswordUtil.isBcrypt(mina.getHashedPassword())).isTrue();
        assertThat(PasswordUtil.matches("newpass456", mina.getHashedPassword())).isTrue();
        assertThat(mina.getPassword()).isNull();
        verify(refreshTokens).deleteById("7");
        verify(refreshTokens).deleteById("7:app");

        assertThat(service.confirm(token, "another789", "another789")).isEqualTo(PasswordResetService.ConfirmResult.EXPIRED);
        assertThat(service.validate(token)).isEmpty();
    }

    @Test
    void secondRequestWithinAMinuteSendsNothingMore() throws Exception {
        service.requestReset("mina@example.com", "1.1.1.1");
        sentToken();
        service.requestReset("mina@example.com", "1.1.1.1");
        verify(mail, after(200).times(1)).send(any(MimeMessage.class));
    }

    @Test
    void kakaoAccountGetsGuideMailButNoToken() {
        User kakao = User.builder().email("k@example.com").socialType("K").delYn("N").hashedPassword("").build();
        when(users.findByEmail("k@example.com")).thenReturn(Optional.of(kakao));
        service.requestReset("k@example.com", "1.1.1.1");
        verify(mail, timeout(2000)).send(any(MimeMessage.class));
        assertThat(store.keySet()).noneMatch(k -> k.startsWith("pwreset:token:"));
    }

    @Test
    void tooManyRequestsFromOneIp() {
        for (int i = 0; i < PasswordResetService.IP_PER_HOUR; i++) {
            assertThat(service.requestReset("x" + i + "@example.com", "9.9.9.9")).isEqualTo(PasswordResetService.RequestResult.ACCEPTED);
        }
        assertThat(service.requestReset("y@example.com", "9.9.9.9")).isEqualTo(PasswordResetService.RequestResult.TOO_MANY);
    }

    @Test
    void masksEmail() {
        assertThat(PasswordResetService.maskEmail("ab@x.com")).isEqualTo("a**@x.com");
        assertThat(PasswordResetService.maskEmail("a@x.com")).isEqualTo("a**@x.com");
        assertThat(PasswordResetService.maskEmail("wevolmina@x.com")).isEqualTo("we*******@x.com");
    }
}
