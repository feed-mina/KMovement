package com.domain.kride.global.security;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

public class PasswordUtil {
    private static final Logger log = LoggerFactory.getLogger(PasswordUtil.class);
    private static final BCryptPasswordEncoder BCRYPT = new BCryptPasswordEncoder();
    /** BCrypt 는 72바이트 뒤를 버리므로 그보다 긴 비밀번호는 받지 않는다. */
    public static final int MAX_PASSWORD_BYTES = 72;

    /** 새로 저장하는 모든 비밀번호는 BCrypt(소금 포함)로 만든다. */
    public static String hash(String rawPassword) {
        return BCRYPT.encode(rawPassword);
    }

    /** BCrypt 값인지(새 방식) 확인한다. 아니면 예전 소금 없는 SHA-256 값이다. */
    public static boolean isBcrypt(String stored) {
        return stored != null && stored.startsWith("$2");
    }

    /**
     * 저장된 값이 BCrypt 면 BCrypt 로, 예전 SHA-256 이면 SHA-256 으로 비교한다.
     * 빈 값(카카오 가입자 등)은 언제나 불일치.
     */
    public static boolean matches(String rawPassword, String stored) {
        if (rawPassword == null || stored == null || stored.isBlank()) return false;
        if (isBcrypt(stored)) return BCRYPT.matches(rawPassword, stored);
        return MessageDigest.isEqual(
                sha256(rawPassword).getBytes(java.nio.charset.StandardCharsets.UTF_8),
                stored.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    /** 새 비밀번호 규칙: 8자 이상, 영문과 숫자 포함, 72바이트 이하. 어기면 사람이 읽을 문구를 돌려준다. */
    public static String validateNewPassword(String rawPassword) {
        if (rawPassword == null || rawPassword.length() < 8) return "비밀번호는 8자 이상이어야 해요.";
        if (rawPassword.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES) {
            return "비밀번호가 너무 길어요.";
        }
        if (!rawPassword.matches(".*[A-Za-z].*") || !rawPassword.matches(".*\\d.*")) {
            return "비밀번호에 영문과 숫자를 함께 넣어 주세요.";
        }
        return null;
    }

    public static String sha256(String password) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(password.getBytes());
            StringBuilder hexString = new StringBuilder();
            for (byte b : hash) {
                String hex = Integer.toHexString(0xff & b);
                if (hex.length() == 1) hexString.append('0');
                hexString.append(hex);
            }
            return hexString.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new RuntimeException(e);
        }
    }

    public static String hasPassword(String password) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(password.getBytes());
            StringBuilder hexString = new StringBuilder();
            for (byte b : hash) {
                String hex = Integer.toHexString(0xff & b);
                if (hex.length() == 1) hexString.append('0');
                hexString.append(hex);
            }
            return hexString.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new RuntimeException(e);
        }
    }


    public static void PasswordCheck(String[] args) {
        BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

        // 원래 비밀번호와 암호화된 비밀번호
        String rawPassword = "mypassword";
        String encryptedPassword = encoder.encode(rawPassword);

        // 사용자가 입력한 비밀번호
        String userInput = "mypassword";

        // 비밀번호가 맞는지 확인하기
        boolean isMatch = encoder.matches(userInput, encryptedPassword);

        if (isMatch) {
            log.debug("비밀번호가 일치합니다.");
        } else {
            log.debug("비밀번호가 일치하지 않습니다.");
        }
    }


    public static void PasswordEncryption(String[] args) {

        // 1. BCryptPasswordEncoder 생성하기
        BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

        // 2. 암호화할 비밀번호
        String rawPassword = "mypassword";

        // 3. 비밀번호 암호화하기
        String encryptedPassword = encoder.encode(rawPassword);

        // 결과 출력 (민감정보 로깅 제거)
    }
}

