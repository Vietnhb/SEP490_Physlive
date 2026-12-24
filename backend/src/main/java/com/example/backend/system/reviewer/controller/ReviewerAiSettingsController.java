package com.example.backend.system.reviewer.controller;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.reviewer.model.entity.ReviewerAiSetting;
import com.example.backend.system.reviewer.repository.ReviewerAiSettingRepository;
import com.example.backend.system.reviewer.service.ReviewerApiKeyCipher;
import java.net.URI;
import java.util.Locale;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Personal BYOK API key and model settings for a reviewer's sandbox simulations (API keys encrypted at rest with AES-256-GCM). */
@RestController
@RequestMapping("/api/reviewer/ai-settings")
@RequiredArgsConstructor
public class ReviewerAiSettingsController {
    private static final Set<String> ALLOWED_PROVIDERS = Set.of("gemini", "anthropic", "openai_compatible", "openrouter");
    private final ReviewerAiSettingRepository repository;
    private final CurrentUserService currentUser;
    private final ReviewerApiKeyCipher cipher;

    public record SettingsResponse(
            boolean configured,
            String provider,
            String baseUrl,
            String maskedApiKey,
            String textModel,
            String visualModel
    ) { }

    public record SaveSettingsRequest(
            String provider,
            String baseUrl,
            String apiKey,
            String textModel,
            String visualModel
    ) { }

    @GetMapping
    @Transactional(readOnly = true)
    public SettingsResponse get() {
        User user = requireUser();
        return repository.findByUserId(user.getId())
                .map(s -> new SettingsResponse(
                        true,
                        s.getProvider(),
                        s.getBaseUrl(),
                        maskKey(cipher.decrypt(s.getApiKey())),
                        s.getTextModel(),
                        s.getVisualModel()))
                .orElse(new SettingsResponse(false, "gemini", "https://generativelanguage.googleapis.com/v1beta/models", "", "", ""));
    }

    @PutMapping
    @Transactional
    public SettingsResponse save(@RequestBody SaveSettingsRequest request) {
        User user = requireUser();
        if (request == null) throw ApiException.badRequest("Thiếu thông tin cấu hình AI");
        String provider = request.provider() == null ? "gemini" : request.provider().trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_PROVIDERS.contains(provider)) {
            throw ApiException.badRequest("Nhà cung cấp AI không hợp lệ (chỉ hỗ trợ: gemini, anthropic, openai_compatible, openrouter)");
        }
        String baseUrl = request.baseUrl() == null ? "" : request.baseUrl().trim();
        validateUrl(baseUrl);
        String textModel = request.textModel() == null ? "" : request.textModel().trim();
        String visualModel = request.visualModel() == null ? "" : request.visualModel().trim();
        if (textModel.isEmpty() || visualModel.isEmpty()) {
            throw ApiException.badRequest("Vui lòng nhập đầy đủ tên model đọc đề và model dựng mô phỏng");
        }
        validateModelsSuitable(textModel, "Model đọc đề / OCR");
        validateModelsSuitable(visualModel, "Model dựng mô phỏng");

        ReviewerAiSetting entity = repository.findByUserId(user.getId()).orElseGet(() -> {
            ReviewerAiSetting created = new ReviewerAiSetting();
            created.setUser(user);
            return created;
        });

        String rawKey = request.apiKey() == null ? "" : request.apiKey().trim();
        if (!rawKey.isEmpty()) {
            entity.setApiKey(cipher.encrypt(rawKey));
        } else if (entity.getApiKey() == null || entity.getApiKey().isBlank()) {
            throw ApiException.badRequest("Vui lòng nhập API key cá nhân");
        } else {
            // Re-encrypt legacy plaintext key on next save
            entity.setApiKey(cipher.encrypt(cipher.decrypt(entity.getApiKey())));
        }

        entity.setProvider(provider);
        entity.setBaseUrl(baseUrl);
        entity.setTextModel(textModel);
        entity.setVisualModel(visualModel);
        ReviewerAiSetting saved = repository.save(entity);
        return new SettingsResponse(true, saved.getProvider(), saved.getBaseUrl(), maskKey(cipher.decrypt(saved.getApiKey())), saved.getTextModel(), saved.getVisualModel());
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void clear() {
        User user = requireUser();
        repository.findByUserId(user.getId()).ifPresent(repository::delete);
    }

    private User requireUser() {
        User user = currentUser.currentUserOrNull();
        if (user == null) throw ApiException.unauthorized("Vui lòng đăng nhập lại");
        return user;
    }

    private static void validateModelsSuitable(String modelSpec, String fieldLabel) {
        for (String part : modelSpec.split(",")) {
            String m = part.trim();
            if (m.isEmpty()) continue;
            String lower = m.toLowerCase(Locale.ROOT);
            if (lower.contains("-tts") || lower.contains("lyria") || lower.contains("transcribe") || lower.contains("whisper")) {
                throw ApiException.badRequest(fieldLabel + " (“" + m + "”) là model chuyên âm thanh/giọng nói, không phù hợp để phân tích đề hoặc dựng mô phỏng vật lý.");
            }
            if (lower.contains("-image") || lower.contains("nano-banana") || lower.contains("imagen") || lower.contains("dall-e")) {
                throw ApiException.badRequest(fieldLabel + " (“" + m + "”) là model chuyên sinh ảnh, không phù hợp để phân tích đề hoặc dựng code mô phỏng vật lý.");
            }
            if (lower.contains("embedding") || lower.contains("veo") || lower.contains("moderation")) {
                throw ApiException.badRequest(fieldLabel + " (“" + m + "”) không hỗ trợ sinh JSON/mã mô phỏng vật lý. Vui lòng chọn model văn bản/đa phương thức phù hợp.");
            }
        }
    }

    private static void validateUrl(String url) {
        if (url.isEmpty()) throw ApiException.badRequest("Vui lòng nhập Base URL của nhà cung cấp AI");
        try {
            URI uri = URI.create(url);
            if (uri.getHost() == null || !Set.of("http", "https").contains(uri.getScheme())) {
                throw ApiException.badRequest("Base URL phải là địa chỉ HTTP/HTTPS hợp lệ");
            }
        } catch (IllegalArgumentException ex) {
            throw ApiException.badRequest("Base URL không hợp lệ");
        }
    }

    private static String maskKey(String key) {
        if (key == null || key.length() <= 8) return "••••••••";
        return key.substring(0, 4) + "••••" + key.substring(key.length() - 4);
    }
}
