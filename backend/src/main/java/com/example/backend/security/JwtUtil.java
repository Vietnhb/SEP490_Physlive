package com.example.backend.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Date;
import javax.crypto.SecretKey;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

@Component
@Slf4j
public class JwtUtil {

    private static final int MINIMUM_SECRET_BYTES = 32;
    private static final String PASSWORD_MARK = "pwd";
    private static final SecureRandom FALLBACK_RANDOM = new SecureRandom();

    private final SecretKey secretKey;
    private final long expiration;

    public JwtUtil(
            @Value("${jwt.secret}") String configuredSecret,
            @Value("${jwt.expiration}") long expiration,
            Environment environment) {
        this.expiration = expiration;
        this.secretKey = resolveSecretKey(configuredSecret, environment);
    }

    /** The token also carries a mark of the password it was given for: changing the password ends every earlier sign-in. */
    public String generateToken(String email, String role, String storedPassword) {

        Date now = new Date();
        Date expiryDate = new Date(now.getTime() + expiration);

        return Jwts.builder()
                .subject(email)
                .claim("role", role)
                .claim(PASSWORD_MARK, mark(storedPassword))
                .issuedAt(now)
                .expiration(expiryDate)
                .signWith(secretKey)
                .compact();
    }

    /** Whether the account's password has changed since this token was given. */
    public boolean outdated(Claims claims, String storedPassword) {
        Object mark = claims.get(PASSWORD_MARK);
        return mark != null && !mark.equals(mark(storedPassword));
    }

    private String mark(String storedPassword) {
        try {
            var mac = javax.crypto.Mac.getInstance("HmacSHA256");
            mac.init(new javax.crypto.spec.SecretKeySpec(secretKey.getEncoded(), "HmacSHA256"));
            byte[] digest = mac.doFinal(String.valueOf(storedPassword).getBytes(StandardCharsets.UTF_8));
            return java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(java.util.Arrays.copyOf(digest, 12));
        } catch (java.security.GeneralSecurityException unavailable) {
            throw new IllegalStateException("Cannot mark a sign-in token", unavailable);
        }
    }

    public Claims extractClaims(String token) {
        return Jwts.parser()
                .verifyWith(secretKey)
                .build()
                .parseSignedClaims(token)
                .getPayload();

    }

    private SecretKey resolveSecretKey(String configuredSecret, Environment environment) {
        if (StringUtils.hasText(configuredSecret)) {
            byte[] bytes = configuredSecret.getBytes(StandardCharsets.UTF_8);
            if (bytes.length < MINIMUM_SECRET_BYTES) {
                throw new IllegalStateException("JWT_SECRET must contain at least 32 UTF-8 bytes.");
            }
            return Keys.hmacShaKeyFor(bytes);
        }

        if (environment.acceptsProfiles(Profiles.of("prod", "production"))) {
            throw new IllegalStateException("JWT_SECRET is required in production.");
        }

        byte[] generatedSecret = new byte[MINIMUM_SECRET_BYTES];
        FALLBACK_RANDOM.nextBytes(generatedSecret);
        log.warn("JWT_SECRET is not configured; using an ephemeral development key for this process.");
        return Keys.hmacShaKeyFor(generatedSecret);
    }
}
