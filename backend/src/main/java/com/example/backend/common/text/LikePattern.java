package com.example.backend.common.text;

/** What a person typed into a search box as the pattern of a "like … escape '!'": their % and _ are characters like any other. */
public final class LikePattern {
    private LikePattern() { }

    public static String containing(String text) {
        return "%" + text.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
    }
}
