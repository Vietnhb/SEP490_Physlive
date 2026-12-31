package com.example.backend.system.physics.service;

import com.example.backend.base.crud.model.enums.LifecycleStatus;
import com.example.backend.exception.ApiException;
import com.example.backend.exception.SchemaCompilationException;
import com.example.backend.system.curriculum.model.entity.Topic;
import com.example.backend.system.curriculum.repository.TopicRepository;
import com.example.backend.system.physics.model.entity.SchemaVersion;
import com.example.backend.system.physics.repository.SchemaVersionRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.math.BigDecimal;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

/** Access and integrity boundary for reviewer-managed topic definitions. */
@Service
public class SchemaDefinitionService {
    private final SchemaVersionRepository schemas;
    private final TopicRepository topics;
    private final ObjectMapper json;
    /** The approved schemas as of a change mark; reloaded only when the mark moves (their definitions are large). */
    private final java.util.concurrent.atomic.AtomicReference<Approved> approved = new java.util.concurrent.atomic.AtomicReference<>();

    private record Approved(String mark, List<SchemaVersion> schemas) { }

    public SchemaDefinitionService(SchemaVersionRepository schemas, TopicRepository topics, ObjectMapper json) {
        this.schemas = schemas;
        this.topics = topics;
        this.json = json;
    }

    @Transactional(readOnly = true)
    /**
     * A mark that changes whenever the approved schemas could have changed (a schema version or a topic added or
     * changed), cheap enough to read on every request: what is built from the approved schemas can be kept until it moves.
     */
    public String approvedFingerprint() {
        return changeMark();
    }

    private String changeMark() {
        var s = schemas.changeMark();
        var t = topics.changeMark();
        return (s == null ? "-" : s.getCount() + "@" + s.getUpdated() + "#" + s.getRevision()) + "|" + (t == null ? "-" : t.getCount() + "@" + t.getUpdated());
    }

    /** The current approved version of each enabled topic's schemas, kept between calls until the change mark moves. */
    public List<SchemaVersion> approvedSchemas() {
        String mark = changeMark();
        Approved now = approved.get();
        if (now != null && now.mark().equals(mark)) return now.schemas();
        List<SchemaVersion> loaded = loadApprovedSchemas();
        approved.set(new Approved(mark, loaded));
        return loaded;
    }

    private List<SchemaVersion> loadApprovedSchemas() {
        List<String> enabledTopics = topics.findByEnabledTrueOrderBySortOrderAsc().stream().map(Topic::getCode).toList();
        if (enabledTopics.isEmpty()) return List.of();
        Map<String, SchemaVersion> latest = schemas
                .findAllByLifecycleStatusAndTopicInOrderByTopicAscSchemaIdAscCreatedAtDesc(
                        LifecycleStatus.APPROVED, enabledTopics).stream()
                .collect(java.util.stream.Collectors.toMap(s -> s.getSchemaId().toLowerCase(), s -> s,
                        SchemaVersionOrdering::newer));
        return List.copyOf(new java.util.TreeMap<>(latest).values());
    }

    @Transactional(readOnly = true)
    public SchemaVersion requireCurrentApproved(String schemaId, String version) {
        // the current approved versions are already held; only a version outside them needs a (light) look at the table
        SchemaVersion schema = approvedSchemas().stream()
                .filter(s -> s.getSchemaId().equalsIgnoreCase(schemaId) && s.getVersion().equals(version))
                .findFirst()
                .orElse(null);
        if (schema == null) {
            if (!schemas.existsBySchemaIdAndVersion(schemaId, version))
                throw ApiException.conflict("Mô hình đã chọn không còn được phê duyệt: " + schemaId + "@" + version);
            throw ApiException.conflict("Phiên bản mô hình đã chọn không còn hiện hành hoặc đã bị vô hiệu hóa");
        }
        validateDefinition(schema.getDefinition(), schema.getSchemaId(), schema.getVersion(), schema.getTopic());
        return schema;
    }

    /**
     * The exact version a saved plan was verified against, for solving that plan again (a slider moved on a saved or
     * assigned simulation): the current approved version, or a version since replaced (RETIRED) that is still on
     * record. Drafts and rejected versions never qualify, and new plans still need the current version.
     */
    @Transactional(readOnly = true)
    public SchemaVersion requireRecordedVersion(String schemaId, String version) {
        try {
            return requireCurrentApproved(schemaId, version);
        } catch (ApiException notCurrent) {
            SchemaVersion schema = schemas.findFirstBySchemaIdAndVersion(schemaId, version)
                    .filter(found -> found.getLifecycleStatus() == LifecycleStatus.RETIRED)
                    .orElseThrow(() -> notCurrent);
            validateDefinition(schema.getDefinition(), schema.getSchemaId(), schema.getVersion(), schema.getTopic());
            return schema;
        }
    }

    public void validateDefinition(JsonNode definition, String schemaId) {
        validateDefinition(definition, schemaId, "unspecified", "unspecified");
    }

    public void validateDefinition(JsonNode definition, String schemaId, String version, String topic) {
        if (!StringUtils.hasText(schemaId) || !StringUtils.hasText(version) || !StringUtils.hasText(topic)
                || definition == null || !definition.isObject()) {
            throw new SchemaCompilationException("Topic definition and schema identity are required");
        }
        JsonNode metaVersion = definition.path("metaSchemaVersion");
        if (metaVersion.isTextual() && !metaVersion.asText().isBlank()
                && !metaVersion.asText().matches("\\d+\\.\\d+")) {
            throw new SchemaCompilationException("Topic definition metaSchemaVersion must use MAJOR.MINOR format");
        }
    }

    public void validateTopicPackForAuthoring(JsonNode definition, String schemaId) {
        if (definition == null || !definition.isObject()) throw ApiException.badRequest("Nội dung chủ đề không đúng cấu trúc.");
        validateDefinition(definition, schemaId);
        requireKnownLawRoles(definition);
    }

    /**
     * A law bound to a role no catalogue declares can never match a quantity, so it would be published and never
     * apply. The roles are one vocabulary shared by every topic: the draft's own roles and those of the approved
     * topics. Checked only while authoring; saved simulations are solved again without it.
     */
    private void requireKnownLawRoles(JsonNode definition) {
        JsonNode catalogue = definition.path("lawCatalogue");
        if (!catalogue.path("laws").isArray()) return;
        java.util.Set<String> known = new java.util.HashSet<>();
        catalogue.path("roles").fieldNames().forEachRemaining(known::add);
        for (SchemaVersion schema : approvedSchemas())
            if (schema.getDefinition() != null)
                schema.getDefinition().path("lawCatalogue").path("roles").fieldNames().forEachRemaining(known::add);
        List<String> unknown = new ArrayList<>();
        for (JsonNode law : catalogue.path("laws"))
            law.path("bind").fields().forEachRemaining(bound -> {
                String role = bound.getValue().path("role").asText("").trim();
                if (!role.isEmpty() && !known.contains(role))
                    unknown.add(law.path("id").asText("?") + " (" + bound.getKey() + " → " + role + ")");
            });
        if (!unknown.isEmpty())
            throw ApiException.unprocessable("Định luật dùng vai trò chưa có trong danh mục: " + String.join(", ", unknown)
                    + ". Hãy khai báo vai trò này trong phần đại lượng của chủ đề trước.");
    }


    /**
     * The laws of a definition that cannot check anything yet, each with what it lacks. A draft may hold some; an
     * approved topic may not, since teachers' simulations are checked against it. Two laws under one id count too:
     * only the first would ever be used.
     */
    @Transactional(readOnly = true)
    public List<String> unfinishedLaws(JsonNode definition) {
        JsonNode catalogue = definition == null ? com.fasterxml.jackson.databind.node.MissingNode.getInstance() : definition.path("lawCatalogue");
        java.util.Set<String> constants = new java.util.HashSet<>();
        catalogue.path("constants").fieldNames().forEachRemaining(constants::add);
        for (SchemaVersion schema : approvedSchemas())
            if (schema.getDefinition() != null)
                schema.getDefinition().path("lawCatalogue").path("constants").fieldNames().forEachRemaining(constants::add);
        List<String> unfinished = new ArrayList<>();
        java.util.Set<String> ids = new java.util.HashSet<>();
        for (JsonNode law : catalogue.path("laws")) {
            List<String> missing = new ArrayList<>(LawWriting.missing(law, constants));
            if (!ids.add(law.path("id").asText(""))) missing.add("trùng mã với định luật khác");
            String title = law.path("title").asText("").trim();
            if (!missing.isEmpty()) unfinished.add("“" + (title.isEmpty() ? "Định luật chưa đặt tên" : title) + "”: " + String.join("; ", missing));
        }
        return unfinished;
    }

    public String compiledChecksum(JsonNode definition) { return checksum(definition); }

    private String checksum(JsonNode definition) {
        try {
            byte[] canonical = json.writeValueAsBytes(canonicalize(definition));
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(canonical));
        } catch (Exception exception) { throw new IllegalStateException("Cannot checksum topic definition", exception); }
    }

    private JsonNode canonicalize(JsonNode node) {
        if (node == null || node.isNull()) return JsonNodeFactory.instance.nullNode();
        if (node.isObject()) {
            ObjectNode result = JsonNodeFactory.instance.objectNode();
            List<String> names = new ArrayList<>(); node.fieldNames().forEachRemaining(names::add);
            names.sort(String::compareTo);
            for (String name : names) result.set(name, canonicalize(node.get(name)));
            return result;
        }
        if (node.isArray()) {
            ArrayNode result = JsonNodeFactory.instance.arrayNode();
            for (JsonNode value : node) result.add(canonicalize(value));
            return result;
        }
        if (node.isNumber()) {
            BigDecimal value = node.decimalValue().stripTrailingZeros();
            if (value.scale() < 0) value = value.setScale(0);
            return JsonNodeFactory.instance.numberNode(value);
        }
        return node.deepCopy();
    }
}
