package com.example.backend.config;

import java.net.URI;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** Runtime configuration for Jev schema classification. */
@ConfigurationProperties(prefix = "physlive.ai.jev")
public record JevProperties(
        String apiKey,
        URI baseUrl,
        String model,
        Duration timeout,
        double minimumConfidence,
        double minimumMargin,
        int maximumQueryCharacters,
        int maximumPromptCharacters) {

    public JevProperties {
        apiKey = apiKey == null ? "" : apiKey.trim();
        model = model == null ? "" : model.trim();
        if (apiKey.isBlank() || model.isBlank()) {
            throw new IllegalArgumentException("JEV API key and model must be configured in the environment");
        }
        requireSecureUrl(baseUrl);
        if (timeout == null || timeout.isZero() || timeout.isNegative()) {
            throw new IllegalArgumentException("Jev timeout must be positive");
        }
        if (!betweenZeroAndOne(minimumConfidence) || !betweenZeroAndOne(minimumMargin)) {
            throw new IllegalArgumentException("Jev confidence thresholds must be in [0, 1]");
        }
        if (maximumQueryCharacters < 1 || maximumQueryCharacters > 100_000) {
            throw new IllegalArgumentException("Jev maximum query characters must be in [1, 100000]");
        }
        if (maximumPromptCharacters < 1_000 || maximumPromptCharacters > 100_000) {
            throw new IllegalArgumentException("Jev maximum prompt characters must be in [1000, 100000]");
        }
    }

    /** HTTPS everywhere; plain HTTP only for a stand-in served on this machine (local development and research runs). */
    private static void requireSecureUrl(java.net.URI baseUrl) {
        boolean loopback = baseUrl != null && "http".equalsIgnoreCase(baseUrl.getScheme())
                && java.util.Set.of("localhost", "127.0.0.1", "[::1]").contains(String.valueOf(baseUrl.getHost()));
        if (baseUrl == null || !("https".equalsIgnoreCase(baseUrl.getScheme()) || loopback)) {
            throw new IllegalArgumentException("Jev base URL must be an HTTPS URL");
        }
    }

    private static boolean betweenZeroAndOne(double value) {
        return Double.isFinite(value) && value >= 0 && value <= 1;
    }
}
