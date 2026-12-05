package com.example.backend.system.account.service;

import com.example.backend.config.GoogleLoginProperties;
import com.example.backend.config.SecurityProperties;
import com.example.backend.exception.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;
import org.springframework.stereotype.Service;

/**
 * Google accounts, as the project's Supabase Auth vouches for them. The browser signs in with Google at Supabase and
 * comes back with a Supabase access token; this asks Supabase who that token belongs to, then ends that Supabase
 * session at once, so the token cannot be used again. PhysLive keeps issuing its own token afterwards.
 */
@Service
public class GoogleIdentityService {
    /** The page of the web app Supabase sends the browser back to. */
    public static final String CALLBACK_PATH = "/auth/google";
    private static final String GOOGLE = "google";

    private final GoogleLoginProperties config;
    private final SecurityProperties security;
    private final ObjectMapper json;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5))
            .followRedirects(HttpClient.Redirect.NEVER).build();

    public GoogleIdentityService(GoogleLoginProperties config, SecurityProperties security, ObjectMapper json) {
        this.config = config;
        this.security = security;
        this.json = json;
    }

    /** A Google account: its stable id at Google, and its address when Google confirmed it. */
    public record GoogleAccount(String subject, String email, boolean emailVerified) { }

    public boolean available() { return config.configured(); }

    /** Where to send the browser to sign in with Google; it comes back to the callback page of an allowed web origin. */
    public String authorizeUrl(String origin) {
        requireAvailable();
        String trimmed = origin == null ? "" : origin.trim().replaceAll("/+$", "");
        if (!security.allowedOrigins().contains(trimmed))
            throw ApiException.badRequest("Địa chỉ quay lại sau khi đăng nhập Google không hợp lệ.");
        return config.supabaseUrl() + "/auth/v1/authorize?provider=google&prompt=select_account&redirect_to="
                + URLEncoder.encode(trimmed + CALLBACK_PATH, StandardCharsets.UTF_8);
    }

    /** The Google account behind a Supabase access token; the Supabase session is closed whatever happens next. */
    public GoogleAccount verify(String accessToken) {
        requireAvailable();
        if (accessToken == null || accessToken.isBlank() || accessToken.length() > 8192)
            throw ApiException.badRequest("Phiên đăng nhập Google không hợp lệ.");
        JsonNode user;
        try {
            user = call("GET", "/auth/v1/user", accessToken);
        } finally {
            signOut(accessToken);
        }
        JsonNode identity = null;
        for (JsonNode candidate : user.path("identities"))
            if (GOOGLE.equals(candidate.path("provider").asText())) identity = candidate;
        if (identity == null) throw ApiException.unauthorized("Phiên đăng nhập này không đến từ Google.");
        JsonNode data = identity.path("identity_data");
        String subject = data.path("sub").asText(data.path("provider_id").asText(identity.path("id").asText("")));
        String email = data.path("email").asText(user.path("email").asText("")).trim().toLowerCase(Locale.ROOT);
        boolean verified = data.path("email_verified").asBoolean(false) || !user.path("email_confirmed_at").isMissingNode()
                && !user.path("email_confirmed_at").isNull() && email.equals(user.path("email").asText("").toLowerCase(Locale.ROOT));
        if (subject.isBlank()) throw ApiException.unauthorized("Không đọc được tài khoản Google.");
        return new GoogleAccount(subject, email.isBlank() ? null : email, verified && !email.isBlank());
    }

    private JsonNode call(String method, String path, String accessToken) {
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(config.supabaseUrl() + path)).timeout(Duration.ofSeconds(10))
                    .header("apikey", config.publishableKey()).header("Authorization", "Bearer " + accessToken)
                    .method(method, HttpRequest.BodyPublishers.noBody()).build();
            HttpResponse<byte[]> response = http.send(request, HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() == 401 || response.statusCode() == 403)
                throw ApiException.unauthorized("Phiên đăng nhập Google đã hết hạn. Vui lòng thử lại.");
            if (response.statusCode() < 200 || response.statusCode() >= 300 || response.body().length > 200_000)
                throw ApiException.upstream("Dịch vụ đăng nhập Google chưa phản hồi được. Vui lòng thử lại.");
            return json.readTree(response.body());
        } catch (ApiException e) {
            throw e;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw ApiException.upstream("Dịch vụ đăng nhập Google chưa phản hồi được. Vui lòng thử lại.");
        } catch (Exception e) {
            throw ApiException.upstream("Dịch vụ đăng nhập Google chưa phản hồi được. Vui lòng thử lại.");
        }
    }

    /** Best effort: a failure here leaves a Supabase session that simply expires on its own. */
    private void signOut(String accessToken) {
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(config.supabaseUrl() + "/auth/v1/logout?scope=local"))
                    .timeout(Duration.ofSeconds(5)).header("apikey", config.publishableKey())
                    .header("Authorization", "Bearer " + accessToken).POST(HttpRequest.BodyPublishers.noBody()).build();
            http.send(request, HttpResponse.BodyHandlers.discarding());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (Exception ignored) {
            // the session ends by itself when the token expires
        }
    }

    private void requireAvailable() {
        if (!config.configured()) throw ApiException.unavailable("Đăng nhập bằng Google chưa được bật.");
    }
}
