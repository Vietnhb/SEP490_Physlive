package com.example.backend.system.account.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Google accounts linked to PhysLive accounts, so either can be used to sign in. */
@Service
@RequiredArgsConstructor
public class IdentityLinkService {
    static final String GOOGLE = "google";
    private static final String ME = "me";

    private final NamedParameterJdbcTemplate jdbc;
    private final CurrentUserService currentUser;
    private final GoogleIdentityService google;

    public record Link(String provider, String email, Instant linkedAt, Instant lastUsedAt) { }
    public record Links(boolean googleAvailable, List<Link> links) { }
    public record TokenRequest(String accessToken) { }

    /** The PhysLive account a Google account is linked to. */
    Optional<Integer> owner(String subject) {
        return jdbc.queryForList("SELECT user_id FROM user_identities WHERE provider=:provider AND subject=:subject",
                Map.of("provider", GOOGLE, "subject", subject), Integer.class).stream().findFirst();
    }

    /** Links a Google account to an account that has none yet; refused when it is already another account's. */
    void link(Integer userId, GoogleIdentityService.GoogleAccount account) {
        Optional<Integer> holder = owner(account.subject());
        if (holder.isPresent()) {
            if (holder.get().equals(userId)) return;
            throw ApiException.conflict("Tài khoản Google này đã liên kết với một tài khoản PhysLive khác.");
        }
        try {
            jdbc.update("INSERT INTO user_identities(provider,subject,user_id,email) VALUES(:provider,:subject,:me,:email)",
                    new java.util.HashMap<>(Map.of("provider", GOOGLE, "subject", account.subject(), ME, userId,
                            "email", account.email() == null ? "" : account.email())));
        } catch (DuplicateKeyException e) {
            throw ApiException.conflict("Tài khoản PhysLive này đã liên kết một tài khoản Google khác. Hủy liên kết cũ trước.");
        }
    }

    void used(String subject) {
        jdbc.update("UPDATE user_identities SET last_used_at=now() WHERE provider=:provider AND subject=:subject",
                Map.of("provider", GOOGLE, "subject", subject));
    }

    @Transactional(readOnly = true)
    public Links mine() {
        User user = currentUser.requireCurrentUser();
        return new Links(google.available(), jdbc.query(
                "SELECT provider,email,linked_at,last_used_at FROM user_identities WHERE user_id=:me ORDER BY provider",
                Map.of(ME, user.getId()), (r, i) -> new Link(r.getString("provider"), r.getString("email"),
                        r.getTimestamp("linked_at").toInstant(),
                        r.getTimestamp("last_used_at") == null ? null : r.getTimestamp("last_used_at").toInstant())));
    }

    @Transactional
    public Links linkGoogle(TokenRequest request) {
        User user = currentUser.requireCurrentUser();
        link(user.getId(), google.verify(request == null ? null : request.accessToken()));
        return mine();
    }

    @Transactional
    public Links unlinkGoogle() {
        User user = currentUser.requireCurrentUser();
        jdbc.update("DELETE FROM user_identities WHERE user_id=:me AND provider=:provider", Map.of(ME, user.getId(), "provider", GOOGLE));
        return mine();
    }
}
