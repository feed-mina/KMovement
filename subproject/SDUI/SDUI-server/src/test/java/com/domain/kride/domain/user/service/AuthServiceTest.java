package com.domain.kride.domain.user.service;

import com.domain.kride.domain.user.domain.User;
import com.domain.kride.domain.user.domain.UserRepository;
import com.domain.kride.domain.user.dto.PasswordDto;
import com.domain.kride.global.security.PasswordUtil;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest(properties = {
        "jwt.secret=test_secret_key_must_be_at_least_32_bytes_long_for_security",
        "jwt.expiration=3600000",
        "jwt.refresh-token.expiration=86400000"
})
@ActiveProfiles("test")
@Transactional
@DisplayName("AuthService 단위 테스트")
class AuthServiceTest {

    @Autowired
    private AuthService authService;

    @Autowired
    private UserRepository userRepository;

    private User testUser;
    private final String ORIGINAL_PASSWORD = "password123";
    private final String NEW_PASSWORD = "newPassword456";

    @BeforeEach
    void setUp() {
        // 테스트용 사용자 생성
        String hashedPassword = PasswordUtil.sha256(ORIGINAL_PASSWORD);

        testUser = User.builder()
                .userId("testuser")
                .email("test@example.com")
                .hashedPassword(hashedPassword)
                .role("ROLE_USER")
                .phone("010-1234-5678")
                .delYn("N")
                .verifyYn("Y")
                .socialType("N")
                .build();

        testUser = userRepository.save(testUser);
    }

    private PasswordDto dto(String current, String next) {
        PasswordDto passwordDto = new PasswordDto();
        passwordDto.setCurrentPassword(current);
        passwordDto.setNewPassword(next);
        passwordDto.setCheckNewPassword(next);
        return passwordDto;
    }

    @Test
    @DisplayName("editPassword: 현재 비밀번호가 맞으면 BCrypt 로 바뀌고 원문은 저장하지 않는다")
    void editPassword_shouldSucceedWithCorrectCurrentPassword() {
        authService.editPassword(testUser.getUserSqno(), dto(ORIGINAL_PASSWORD, NEW_PASSWORD));

        User updatedUser = userRepository.findByEmail("test@example.com").orElseThrow();
        assertThat(PasswordUtil.isBcrypt(updatedUser.getHashedPassword())).isTrue();
        assertThat(PasswordUtil.matches(NEW_PASSWORD, updatedUser.getHashedPassword())).isTrue();
        assertThat(updatedUser.getPassword()).isNull();
        assertThat(updatedUser.getUpdatedAt()).isNotNull();
    }

    @Test
    @DisplayName("editPassword: 현재 비밀번호가 틀리면 예외, 비밀번호 그대로")
    void editPassword_shouldFailWithIncorrectCurrentPassword() {
        assertThatThrownBy(() -> authService.editPassword(testUser.getUserSqno(), dto("wrongPassword1", NEW_PASSWORD)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("현재 비밀번호가 일치하지 않습니다");

        User unchangedUser = userRepository.findByEmail("test@example.com").orElseThrow();
        assertThat(unchangedUser.getHashedPassword()).isEqualTo(PasswordUtil.sha256(ORIGINAL_PASSWORD));
    }

    @Test
    @DisplayName("editPassword: 로그인 정보의 사용자가 없으면 예외")
    void editPassword_shouldFailWithNonExistentUser() {
        assertThatThrownBy(() -> authService.editPassword(999_999L, dto(ORIGINAL_PASSWORD, NEW_PASSWORD)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("editPassword: 현재 비밀번호를 비우면 바꾸지 않는다 (예전엔 검사 없이 바뀌던 구멍)")
    void editPassword_shouldRejectMissingCurrentPassword() {
        assertThatThrownBy(() -> authService.editPassword(testUser.getUserSqno(), dto(null, NEW_PASSWORD)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> authService.editPassword(testUser.getUserSqno(), dto("", NEW_PASSWORD)))
                .isInstanceOf(IllegalArgumentException.class);

        User unchangedUser = userRepository.findByEmail("test@example.com").orElseThrow();
        assertThat(unchangedUser.getHashedPassword()).isEqualTo(PasswordUtil.sha256(ORIGINAL_PASSWORD));
    }

    @Test
    @DisplayName("isUserVerified: 인증된 사용자는 true 반환")
    void isUserVerified_shouldReturnTrueForVerifiedUser() {
        // Given
        String email = "test@example.com";

        // When
        boolean isVerified = authService.isUserVerified(email);

        // Then
        assertThat(isVerified).isTrue();
    }

    @Test
    @DisplayName("isUserVerified: 미인증 사용자는 false 반환")
    void isUserVerified_shouldReturnFalseForUnverifiedUser() {
        // Given
        User unverifiedUser = User.builder()
                .userId("unverified")
                .email("unverified@example.com")
                .hashedPassword(PasswordUtil.sha256("password"))
                .role("ROLE_USER")
                .phone("010-9999-8888")
                .delYn("N")
                .verifyYn("N") // 미인증
                .build();
        userRepository.save(unverifiedUser);

        // When
        boolean isVerified = authService.isUserVerified("unverified@example.com");

        // Then
        assertThat(isVerified).isFalse();
    }

    @Test
    @DisplayName("isUserVerified: 존재하지 않는 사용자는 false 반환")
    void isUserVerified_shouldReturnFalseForNonExistentUser() {
        // When
        boolean isVerified = authService.isUserVerified("nonexistent@example.com");

        // Then
        assertThat(isVerified).isFalse();
    }
}
