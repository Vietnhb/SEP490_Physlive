package com.example.backend.system.account.service;

import com.example.backend.exception.ApiException;
import java.util.regex.Pattern;

/**
 * An avatar is a small picture uploaded from the device and stored in the user row as a data URL. The row is read on
 * every request, so the size is kept small, and links to other sites are refused: they leak who views the page and can
 * point anywhere.
 */
public final class AvatarPolicy {
    /** Characters of the stored data URL: a 256px avatar from the web or mobile app is about 15–40 thousand. */
    public static final int MAX_LENGTH = 100_000;
    private static final Pattern DATA_URL = Pattern.compile("data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}");

    private AvatarPolicy() { }

    /** The avatar to store, or null to remove it. */
    public static String normalize(String avatarUrl) {
        if (avatarUrl == null || avatarUrl.isBlank()) return null;
        String value = avatarUrl.trim();
        if (!DATA_URL.matcher(value).matches())
            throw ApiException.badRequest("Ảnh đại diện phải được tải lên từ thiết bị (JPG, PNG hoặc WebP).");
        if (value.length() > MAX_LENGTH)
            throw ApiException.badRequest("Ảnh đại diện quá lớn. Vui lòng chọn ảnh khác.");
        return value;
    }
}
