package com.example.backend.system.reviewer.service;

import com.example.backend.base.crud.model.enums.LifecycleStatus;
import com.example.backend.exception.ApiException;
import com.example.backend.system.physics.dto.SchemaContracts;
import com.example.backend.system.physics.model.entity.SchemaVersion;
import com.example.backend.system.physics.repository.SchemaVersionRepository;
import com.example.backend.system.physics.service.SchemaDefinitionService;
import com.example.backend.system.physics.service.SchemaService;
import com.example.backend.system.reviewer.model.entity.LawGap;
import com.example.backend.system.reviewer.repository.LawGapRepository;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class ReviewerVersionService {
    private static final String KEY_ROLES = "roles";
    private final SchemaService schemaService;
    private final SchemaDefinitionService schemaDefinitions;
    private final SchemaVersionRepository schemaVersions;
    private final LawGapRepository lawGaps;
    private ApplicationEventPublisher events;

    /** Saved runs are checked again when a topic version is approved or retired; absent in plain unit tests. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void setEvents(ApplicationEventPublisher events) {
        this.events = events;
    }

    public record DryRunGapMatch(UUID id, String kind, String label, int occurrences, boolean covered) { }
    public record DryRunResult(boolean valid, List<String> errors, int openGapsTotal, int coveredCount, List<DryRunGapMatch> gaps) { }

    @Transactional(readOnly = true)
    public List<SchemaVersion> schemas() {
        return schemaService.list(false);
    }

    @Transactional(readOnly = true)
    public List<SchemaContracts.Response> schemaResponses() {
        return schemaService.listResponsesWithActors(false);
    }

    @Transactional(readOnly = true)
    public List<SchemaContracts.Summary> schemaSummaries() {
        return schemaService.listSummaries();
    }

    @Transactional(readOnly = true)
    public List<SchemaContracts.Audit> schemaHistory(UUID id) {
        return schemaService.history(id);
    }

    @Transactional(readOnly = true)
    public List<SchemaContracts.FamilyAudit> allHistory() {
        return schemaService.allHistory();
    }

    @Transactional(readOnly = true)
    public List<SchemaContracts.FamilyAudit> familyHistory(String schemaId) {
        return schemaService.familyHistory(schemaId);
    }

    public SchemaVersion updateSchema(UUID id, SchemaContracts.Request request) {
        return schemaService.updateDraft(id, request);
    }

    public void deleteSchema(UUID id) {
        schemaService.deleteDraft(id);
    }

    public SchemaVersion schemaLifecycle(UUID id, LifecycleStatus status) {
        SchemaVersion changed = schemaService.changeVersionLifecycle(id, status);
        // the laws saved runs are checked against have changed: check them again
        if (events != null && (status == LifecycleStatus.APPROVED || status == LifecycleStatus.RETIRED))
            events.publishEvent(new com.example.backend.system.simulation.service.CatalogueDecision(
                    "Chủ đề " + changed.getName() + " " + changed.getVersion() + (status == LifecycleStatus.APPROVED ? " được duyệt" : " ngừng dùng")));
        return changed;
    }

    /** Dry-run a topic draft: validate schema/laws and check coverage against OPEN law gaps for this topic. */
    @Transactional(readOnly = true)
    public DryRunResult dryRun(SchemaContracts.Request request) {
        List<String> errors = validationErrors(request);
        JsonNode cat = request.definition() == null ? null : request.definition().path("lawCatalogue");
        Catalogue draft = draftCatalogue(cat);

        // Compare against currently APPROVED version (if any) so AMBIGUOUS/VIOLATION gaps are only marked covered
        // when the offending law was actually refined (or removed/replaced), not merely left untouched.
        String targetSchema = request.schemaId() == null ? "" : request.schemaId().trim().toLowerCase(Locale.ROOT);
        String targetTopic = request.topic() == null ? "" : request.topic().trim().toLowerCase(Locale.ROOT);
        Catalogue approved = approvedCatalogue(targetSchema);

        List<LawGap> openForTopic = lawGaps.findTop300ByStatusOrderByOccurrencesDescUpdatedAtDesc("OPEN").stream()
                .filter(gap -> (gap.getSchemaId() != null && gap.getSchemaId().trim().equalsIgnoreCase(targetSchema))
                        || (gap.getTopic() != null && gap.getTopic().trim().equalsIgnoreCase(targetTopic)))
                .toList();

        List<DryRunGapMatch> matches = new ArrayList<>();
        int coveredCount = 0;
        for (LawGap gap : openForTopic) {
            boolean covered = isCovered(gap, draft, approved);
            if (covered) coveredCount++;
            matches.add(new DryRunGapMatch(gap.getId(), gap.getKind(),
                    "UNCHECKED".equals(gap.getKind()) && gap.getRole() != null ? gap.getRole() : gap.getLabel(),
                    gap.getOccurrences(), covered));
        }

        return new DryRunResult(errors.isEmpty(), errors, openForTopic.size(), coveredCount, matches);
    }

    /** A catalogue's roles (by key), the roles its laws use, and its laws by id; all keys trimmed and lower-cased. */
    private record Catalogue(Map<String, JsonNode> roles, Set<String> referencedRoles, Map<String, JsonNode> lawsById) { }

    private List<String> validationErrors(SchemaContracts.Request request) {
        List<String> errors = new ArrayList<>();
        try {
            schemaDefinitions.validateTopicPackForAuthoring(request.definition(), request.schemaId());
            schemaDefinitions.validateDefinition(request.definition(), request.schemaId(), request.version(), request.topic());
        } catch (ApiException | IllegalArgumentException ex) {
            errors.add(ex.getMessage());
        }
        return errors;
    }

    private static Catalogue draftCatalogue(JsonNode cat) {
        Map<String, JsonNode> definedRoles = new HashMap<>();
        if (cat != null && cat.path(KEY_ROLES).isObject()) {
            cat.path(KEY_ROLES).fields().forEachRemaining(entry ->
                    definedRoles.put(entry.getKey().trim().toLowerCase(Locale.ROOT), entry.getValue()));
        }
        Set<String> referencedRoles = new HashSet<>();
        Map<String, JsonNode> draftLawsById = new HashMap<>();
        if (cat != null && cat.path("laws").isArray()) {
            cat.path("laws").forEach(law -> {
                String lawId = law.path("id").asText("").trim().toLowerCase(Locale.ROOT);
                if (!lawId.isBlank()) draftLawsById.put(lawId, law);
                collectRoles(law, referencedRoles);
            });
        }
        return new Catalogue(definedRoles, referencedRoles, draftLawsById);
    }

    /** The approved version's role keys and laws (only those are read from it); empty without an approved version. */
    private Catalogue approvedCatalogue(String targetSchema) {
        Map<String, JsonNode> approvedLawsById = new HashMap<>();
        Map<String, JsonNode> approvedRoles = new HashMap<>();
        if (!targetSchema.isBlank()) {
            schemaVersions.findTopBySchemaIdIgnoreCaseAndLifecycleStatusOrderByCreatedAtDesc(targetSchema, LifecycleStatus.APPROVED)
                    .map(SchemaVersion::getDefinition)
                    .map(def -> def.path("lawCatalogue"))
                    .ifPresent(approvedCat -> readApproved(approvedCat, approvedRoles, approvedLawsById));
        }
        return new Catalogue(approvedRoles, Set.of(), approvedLawsById);
    }

    private static void readApproved(JsonNode approvedCat, Map<String, JsonNode> roles, Map<String, JsonNode> lawsById) {
        if (approvedCat.path(KEY_ROLES).isObject()) {
            approvedCat.path(KEY_ROLES).fieldNames().forEachRemaining(n -> roles.put(n.trim().toLowerCase(Locale.ROOT), approvedCat.path(KEY_ROLES).path(n)));
        }
        if (approvedCat.path("laws").isArray()) {
            approvedCat.path("laws").forEach(law -> {
                String lawId = law.path("id").asText("").trim().toLowerCase(Locale.ROOT);
                if (!lawId.isBlank()) lawsById.put(lawId, law);
            });
        }
    }

    /** Whether the draft answers the gap: a role now used, a new role for the quantity, or the offending law refined. */
    private static boolean isCovered(LawGap gap, Catalogue draft, Catalogue approved) {
        if ("UNCHECKED".equals(gap.getKind()) && gap.getRole() != null) {
            return draft.referencedRoles().contains(gap.getRole().trim().toLowerCase(Locale.ROOT));
        }
        if ("NO_ROLE".equals(gap.getKind())) {
            return matchesNewOrUnitRole(gap, draft.roles(), approved.roles().keySet(), draft.referencedRoles());
        }
        if ("AMBIGUOUS".equals(gap.getKind()) || "VIOLATION".equals(gap.getKind())) return lawRefined(gap, draft, approved);
        return false;
    }

    private static boolean lawRefined(LawGap gap, Catalogue draft, Catalogue approved) {
        String gapLawId = extractLawId(gap);
        if (gapLawId.isBlank()) return false;
        JsonNode draftLaw = draft.lawsById().get(gapLawId);
        JsonNode approvedLaw = approved.lawsById().get(gapLawId);
        if (draftLaw == null) return false;
        // Law must actually differ from the approved version that triggered the gap.
        if (approvedLaw != null) return !draftLaw.equals(approvedLaw);
        // No approved baseline: require explicit disambiguation clause (where/scope).
        return "AMBIGUOUS".equals(gap.getKind()) && hasDisambiguationClause(draftLaw);
    }

    private static String extractLawId(LawGap gap) {
        String key = gap.getGapKey() == null ? "" : gap.getGapKey().trim();
        int sep = key.indexOf('|');
        if (sep >= 0 && sep + 1 < key.length()) {
            return key.substring(sep + 1).trim().toLowerCase(Locale.ROOT);
        }
        return gap.getLabel() == null ? "" : gap.getLabel().trim().toLowerCase(Locale.ROOT);
    }

    private static boolean hasDisambiguationClause(JsonNode law) {
        if (law == null || !law.isObject()) return false;
        if (law.hasNonNull("where") || law.hasNonNull("scope")) return true;
        var fields = law.fields();
        while (fields.hasNext()) {
            var entry = fields.next();
            JsonNode val = entry.getValue();
            if (val != null && (val.isObject() || val.isArray()) && containsKey(val, "where", "scope")) {
                return true;
            }
        }
        return false;
    }

    private static boolean containsKey(JsonNode node, String k1, String k2) {
        if (node == null || node.isNull()) return false;
        if (node.isObject() && (node.hasNonNull(k1) || node.hasNonNull(k2))) return true;
        if (!node.isObject() && !node.isArray()) return false;
        // an object's values and an array's items alike
        for (JsonNode child : node) {
            if (containsKey(child, k1, k2)) return true;
        }
        return false;
    }

    private static boolean matchesNewOrUnitRole(LawGap gap, Map<String, JsonNode> definedRoles,
                                                Set<String> approvedRoleKeys, Set<String> referencedRoles) {
        String gapUnit = gap.getUnit() == null ? "" : gap.getUnit().trim().toLowerCase(Locale.ROOT);
        String gapLabel = gap.getLabel() == null ? "" : gap.getLabel().trim().toLowerCase(Locale.ROOT);
        for (var entry : definedRoles.entrySet()) {
            String roleKey = entry.getKey();
            if (!referencedRoles.contains(roleKey)) continue;
            JsonNode roleDef = entry.getValue();
            boolean isNewRole = !approvedRoleKeys.isEmpty() && !approvedRoleKeys.contains(roleKey);
            // a catalogue role is usually just its description ("lực căng dây (of)"): its label is the text before the
            // bracket and it declares no unit; an object role may carry both
            String roleUnit = roleDef.path("unit").asText("").trim().toLowerCase(Locale.ROOT);
            String roleLabel = roleLabel(roleDef);
            boolean unitMatch = !gapUnit.isBlank() && !roleUnit.isBlank() && gapUnit.equals(roleUnit);
            boolean labelMatch = !gapLabel.isBlank() && !roleLabel.isBlank()
                    && (roleLabel.contains(gapLabel) || gapLabel.contains(roleLabel));
            // a new role a law now uses answers the gap unless its declared unit says it is another quantity
            if ((isNewRole && (gapUnit.isBlank() || roleUnit.isBlank() || unitMatch || labelMatch)) || labelMatch) {
                return true;
            }
        }
        return false;
    }

    private static String roleLabel(JsonNode roleDef) {
        String text = roleDef.isTextual() ? roleDef.asText("") : roleDef.path("label").asText("");
        int bracket = text.indexOf(" (");
        return (bracket >= 0 ? text.substring(0, bracket) : text).trim().toLowerCase(Locale.ROOT);
    }

    private static void collectRoles(JsonNode node, Set<String> out) {
        if (node == null || node.isNull()) return;
        if (node.isObject()) {
            node.fields().forEachRemaining(entry -> {
                if ("role".equals(entry.getKey()) && entry.getValue().isTextual()) {
                    out.add(entry.getValue().asText().trim().toLowerCase());
                } else {
                    collectRoles(entry.getValue(), out);
                }
            });
        } else if (node.isArray()) {
            node.forEach(item -> collectRoles(item, out));
        }
    }
}
