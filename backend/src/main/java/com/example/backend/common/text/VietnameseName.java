package com.example.backend.common.text;

import java.util.Comparator;

/** The order of a Vietnamese class list: by given name (the last word), then by the whole name. */
public final class VietnameseName {
    /** The same order in SQL, for the full name column of a query. */
    public static final String SQL_ORDER = "vn_fold(regexp_replace(btrim(coalesce(u.full_name, '')), '^.*\\s', '')), vn_fold(coalesce(u.full_name, ''))";
    public static final Comparator<String> BY_GIVEN_NAME = Comparator.comparing(VietnameseName::given)
            .thenComparing(name -> name == null ? "" : SearchText.fold(name));

    private VietnameseName() { }

    private static String given(String name) {
        String folded = name == null ? "" : SearchText.fold(name).trim();
        return folded.substring(folded.lastIndexOf(' ') + 1);
    }
}
