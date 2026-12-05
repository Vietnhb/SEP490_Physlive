package com.example.backend.system.simulation.service;

import com.fasterxml.jackson.databind.JsonNode;

/** One name for each kind of law gap, shared by the reviewers' list and by the runs a reviewer's decision applies to. */
public final class GapKeys {
    private GapKeys() { }

    /** A quantity no law checked: a named role is one gap wherever it is met; a quantity no role fitted is told apart by topic and unit. */
    public static String unchecked(JsonNode quantity, String schemaId) {
        String role = quantity.path("role").asText("other");
        String unit = quantity.path("unit").asText("");
        return named(quantity) ? "UNCHECKED|" + role + "|" + unit : "NO_ROLE|" + schemaId + "|" + unit;
    }

    public static boolean named(JsonNode quantity) {
        return !quantity.path("role").asText("other").equals("other");
    }

    /** A law that could not tell which quantity was meant. */
    public static String ambiguous(String law) {
        return "AMBIGUOUS|" + law;
    }

    /** A law that still refused the model after the repair loop. */
    public static String violation(String law) {
        return "VIOLATION|" + law;
    }
}
