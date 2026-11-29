package com.domain.kride.global.security;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class PasswordUtilTest {
    @Test
    void newHashesAreSaltedBcrypt() {
        String a = PasswordUtil.hash("password123");
        String b = PasswordUtil.hash("password123");
        assertThat(PasswordUtil.isBcrypt(a)).isTrue();
        assertThat(a).isNotEqualTo(b);
        assertThat(PasswordUtil.matches("password123", a)).isTrue();
        assertThat(PasswordUtil.matches("password124", a)).isFalse();
    }

    @Test
    void legacySha256StillMatches() {
        String legacy = PasswordUtil.sha256("password123");
        assertThat(PasswordUtil.isBcrypt(legacy)).isFalse();
        assertThat(PasswordUtil.matches("password123", legacy)).isTrue();
        assertThat(PasswordUtil.matches("other", legacy)).isFalse();
    }

    @Test
    void blankStoredValueNeverMatches() {
        assertThat(PasswordUtil.matches("", "")).isFalse();
        assertThat(PasswordUtil.matches("x", null)).isFalse();
        assertThat(PasswordUtil.matches(null, PasswordUtil.hash("a1b2c3d4"))).isFalse();
    }

    @Test
    void newPasswordRules() {
        assertThat(PasswordUtil.validateNewPassword("short1")).isNotNull();
        assertThat(PasswordUtil.validateNewPassword("onlyletters")).isNotNull();
        assertThat(PasswordUtil.validateNewPassword("12345678")).isNotNull();
        assertThat(PasswordUtil.validateNewPassword("a".repeat(80) + "1")).isNotNull();
        assertThat(PasswordUtil.validateNewPassword("kride2026")).isNull();
    }
}
