package com.example.backend.security;

import com.example.backend.exception.ApiException;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * Stops password guessing: after ten wrong passwords for one account from one address, that address waits. The address
 * is part of the key so a stranger cannot lock someone out, and the account is so one student's slips do not stop the
 * class behind the same school connection.
 */
@Component
public class SignInAttempts {
    private static final int ALLOWED = 10;
    private static final Duration WAIT = Duration.ofMinutes(15);
    private static final int KEPT = 20_000;

    private record Count(int tries, Instant until) { }

    private final Map<String, Count> counts = new ConcurrentHashMap<>();

    /** Runs one sign-in. It counts from the start, so guesses sent all at once are stopped like guesses sent in turn. */
    public <T> T guard(String email, String address, Supplier<T> signIn) {
        String key = (email == null ? "" : email.trim().toLowerCase(Locale.ROOT)) + "|" + address;
        Instant now = Instant.now();
        if (counts.size() > KEPT) counts.values().removeIf(count -> count.until().isBefore(now));
        Count count = counts.compute(key, (ignored, last) -> last == null || last.until().isBefore(now)
                ? new Count(1, now.plus(WAIT)) : new Count(last.tries() + 1, last.until()));
        if (count.tries() > ALLOWED) {
            long minutes = Math.max(1, Duration.between(now, count.until()).plusSeconds(59).toMinutes());
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "Bạn đã nhập sai mật khẩu quá nhiều lần. Vui lòng thử lại sau " + minutes + " phút.");
        }
        try {
            T result = signIn.get();
            counts.remove(key);
            return result;
        } catch (ApiException refused) {
            // only a wrong password counts; a locked account or a busy server says nothing about guessing
            if (refused.getStatus() != HttpStatus.UNAUTHORIZED)
                counts.computeIfPresent(key, (ignored, last) -> last.tries() <= 1 ? null : new Count(last.tries() - 1, last.until()));
            throw refused;
        }
    }
}
