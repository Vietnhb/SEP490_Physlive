package com.example.backend.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Sign in with Google, through the Google provider of the project's Supabase Auth. */
@ConfigurationProperties(prefix = "physlive.google-login")
public record GoogleLoginProperties(boolean enabled, String supabaseUrl, String publishableKey) {
    public GoogleLoginProperties {
        supabaseUrl = supabaseUrl == null ? "" : supabaseUrl.trim().replaceAll("/+$", "");
        publishableKey = publishableKey == null ? "" : publishableKey.trim();
    }

    public boolean configured() {
        return enabled && supabaseUrl.startsWith("https://") && !publishableKey.isBlank();
    }
}
