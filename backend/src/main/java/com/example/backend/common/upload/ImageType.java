package com.example.backend.common.upload;

/** What an uploaded picture is, read from its first bytes: the name and the type sent with a file can say anything. */
public final class ImageType {
    private ImageType() { }

    /** The media type of a PNG, JPEG, WebP or GIF picture; null when the bytes are none of them. */
    public static String of(byte[] b) {
        if (b == null) return null;
        if (starts(b, 0, 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n')) return "image/png";
        if (starts(b, 0, 0xff, 0xd8, 0xff)) return "image/jpeg";
        if (starts(b, 0, 'R', 'I', 'F', 'F') && starts(b, 8, 'W', 'E', 'B', 'P')) return "image/webp";
        if (starts(b, 0, 'G', 'I', 'F', '8')) return "image/gif";
        return null;
    }

    private static boolean starts(byte[] b, int from, int... expected) {
        if (b.length < from + expected.length) return false;
        for (int i = 0; i < expected.length; i++)
            if ((b[from + i] & 0xff) != expected[i]) return false;
        return true;
    }
}
