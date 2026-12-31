package com.example.backend.system.physics.service;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/** Whether a law of a catalogue is written to its end: {@link LawChecks} can only work out one that is. */
final class LawWriting {
    private static final Set<String> OF_ONE = Set.of("ddt", "sum", "neg", "abs", "sqrt", "sin", "cos", "exp", "log");

    private LawWriting() { }

    /** What is still missing, in words for its author; empty for a finished law. */
    static List<String> missing(JsonNode law, Set<String> constants) {
        List<String> found = new ArrayList<>();
        if (law.path("title").asText("").isBlank()) found.add("chưa có tên");
        String formula = formulaFault(law, constants);
        if (formula != null) found.add(formula);
        law.path("bind").fields().forEachRemaining(variable -> {
            if (variable.getValue().path("role").asText("").isBlank()) found.add("chưa nói " + variable.getKey() + " là đại lượng nào");
        });
        return found;
    }

    /** Why the relation of the law cannot be worked out, or null when it can. */
    static String formulaFault(JsonNode law, Set<String> constants) {
        JsonNode sides = law.path(law.has("equal") ? "equal" : "atMost");
        if (!sides.isArray() || sides.size() != 2) return "chưa có công thức";
        String fault = fault(sides.get(0), law.path("bind"), constants);
        if (fault == null) fault = fault(sides.get(1), law.path("bind"), constants);
        return fault == null && law.has("when") ? fault(law.path("when"), law.path("bind"), constants) : fault;
    }

    private static String fault(JsonNode part, JsonNode bind, Set<String> constants) {
        if (part.isNumber()) return null;
        if (part.isTextual()) {
            String name = part.asText();
            return bind.has(name) || name.equals("t") || constants.contains(name) ? null : "công thức dùng kí hiệu chưa khai báo “" + name + "”";
        }
        String operation = part.path(0).asText("");
        int terms = LawChecks.TWO_SIDED.contains(operation) ? 2 : 1;
        if (terms == 1 && !OF_ONE.contains(operation)) return "công thức chưa đúng cú pháp";
        if (part.size() != terms + 1) return "công thức chưa đúng cú pháp";
        for (int i = 1; i < part.size(); i++) {
            String inside = fault(part.get(i), bind, constants);
            if (inside != null) return inside;
        }
        return null;
    }
}
