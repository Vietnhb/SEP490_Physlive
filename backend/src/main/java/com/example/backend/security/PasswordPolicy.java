package com.example.backend.security;

import com.example.backend.exception.ApiException;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;
import org.springframework.security.crypto.password.PasswordEncoder;

/** Reject inputs BCrypt cannot encode in full instead of truncating or returning an encoder error. */
public final class PasswordPolicy {
    private static final Pattern UPPERCASE = Pattern.compile("\\p{Lu}");
    private static final Pattern DIGIT = Pattern.compile("\\p{Nd}");
    // combining marks are excluded so a decomposed Vietnamese letter does not count as a special character
    private static final Pattern SPECIAL = Pattern.compile("[^\\p{L}\\p{M}\\p{N}\\s]");

    private PasswordPolicy() { }

    public static boolean matches(String raw, String stored, PasswordEncoder encoder) {
        if (raw == null || stored == null) return false;
        return stored.startsWith("$2") ? encoder.matches(raw, stored) : raw.equals(stored);
    }

    public static void requireValid(String password) {
        if (password == null || password.isBlank() || password.length() < 8 || password.length() > 120)
            throw ApiException.badRequest("Mật khẩu phải có từ 8 đến 120 ký tự.");
        requireEncodable(password);
    }

    /** For a password a person chooses for themselves; accounts issued by a school or an admin keep {@link #requireValid}. */
    public static void requireStrong(String password) {
        requireValid(password);
        if (!UPPERCASE.matcher(password).find() || !DIGIT.matcher(password).find() || !SPECIAL.matcher(password).find())
            throw ApiException.badRequest("Mật khẩu phải có ít nhất 8 ký tự, gồm 1 chữ in hoa, 1 chữ số và 1 ký tự đặc biệt.");
    }

    public static void requireEncodable(String password) {
        if (password == null || password.getBytes(StandardCharsets.UTF_8).length > 72)
            throw ApiException.badRequest("Mật khẩu vượt quá giới hạn 72 byte UTF-8. Vui lòng dùng mật khẩu ngắn hơn.");
    }
}
