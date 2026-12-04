package com.example.backend.system.simulation.service;

import com.example.backend.system.physics.service.FreeModel;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/**
 * Applies the reviewers' "no law needed" decisions to one checked run: a quantity whose gap was dismissed is no longer
 * counted as unchecked, and a law whose refusal was dismissed (the law is too narrow for this case) no longer flags
 * the run. The status is then worked out again exactly as the checker does.
 */
final class ReviewerWaivers {
    static final String WAIVED = "WAIVED";

    private ReviewerWaivers() { }

    /** Returns true when the validation changed. */
    static boolean apply(ObjectNode validation, JsonNode spec, String schemaId, Set<String> dismissed) {
        if (dismissed == null || dismissed.isEmpty() || validation == null) return false;
        Map<String, JsonNode> quantities = new HashMap<>();
        spec.path("model").path("quantities").forEach(q -> quantities.put(q.path("id").asText(), q));
        boolean changed = false;
        ArrayNode left = validation.arrayNode();
        ArrayNode waivedQuantities = validation.arrayNode();
        for (JsonNode id : validation.path("uncheckedQuantities")) {
            JsonNode quantity = quantities.get(id.asText());
            if (quantity != null && dismissed.contains(GapKeys.unchecked(quantity, schemaId))) waivedQuantities.add(id);
            else left.add(id);
        }
        if (!waivedQuantities.isEmpty()) {
            validation.set("uncheckedQuantities", left);
            validation.set("waivedQuantities", waivedQuantities);
            changed = true;
        }
        int failed = 0;
        int passed = 0;
        for (JsonNode check : validation.path("lawChecks")) {
            String status = check.path("status").asText();
            if ("FAILED".equals(status) && dismissed.contains(GapKeys.violation(check.path("law").asText()))) {
                ObjectNode waived = (ObjectNode) check;
                waived.put("status", WAIVED);
                waived.put("waivedNote", "Kiểm duyệt viên xác nhận định luật này không áp dụng cho trường hợp như thế này.");
                dropFlags(validation, check.path("title").asText());
                changed = true;
            } else if ("FAILED".equals(status)) failed++;
            else if ("PASSED".equals(status)) passed++;
        }
        if (!changed) return false;
        boolean solved = !"NOT_CONVERGED".equals(validation.path("numericalStatus").asText());
        String[] outcome = FreeModel.outcome(failed > 0 || !solved, passed, validation.path("uncheckedQuantities").size());
        validation.put("status", outcome[0]);
        validation.put("verificationScope", outcome[1] + ". Đã áp dụng quyết định của kiểm duyệt viên");
        return true;
    }

    private static void dropFlags(ObjectNode validation, String title) {
        if (title.isBlank() || !validation.path("flags").isArray()) return;
        ArrayNode kept = validation.arrayNode();
        validation.path("flags").forEach(flag -> { if (!flag.asText().startsWith(title)) kept.add(flag); });
        validation.set("flags", kept);
    }
}
