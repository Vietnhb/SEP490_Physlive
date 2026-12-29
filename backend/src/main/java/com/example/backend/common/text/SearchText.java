package com.example.backend.common.text;

import java.text.Normalizer;
import java.util.Locale;

/** Text as a search compares it, without its Vietnamese accents: the Java side of the database function vn_fold. */
public final class SearchText {
    private SearchText() { }

    /** "Đỗ Phương Đạt" becomes "do phuong dat". */
    public static String fold(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("\\p{M}+", "").toLowerCase(Locale.ROOT).replace('đ', 'd');
    }
}
