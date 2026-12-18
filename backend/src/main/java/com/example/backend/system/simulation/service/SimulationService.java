package com.example.backend.system.simulation.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.model.enums.RoleName;
import com.example.backend.system.account.service.AccountAccessService;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.library.model.entity.LibraryItem;
import com.example.backend.system.library.model.enums.LibraryModerationStatus;
import com.example.backend.system.library.model.enums.Visibility;
import com.example.backend.system.library.repository.LibraryItemRepository;
import com.example.backend.system.support.model.enums.SupportKind;
import com.example.backend.system.support.repository.SupportItemRepository;
import com.example.backend.system.simulation.dto.ResolvedEnd;
import com.example.backend.system.simulation.dto.SimulationResponse;
import com.example.backend.system.simulation.dto.SimulationSummaryResponse;
import com.example.backend.system.simulation.dto.ValidationResponse;
import com.example.backend.system.simulation.model.entity.Simulation;
import com.example.backend.system.simulation.model.entity.SimulationRun;
import com.example.backend.system.simulation.repository.SimulationRepository;
import com.example.backend.system.simulation.repository.SimulationRunRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Read/replay access for persisted simulations; creation and physical execution use the schema-driven simulation runtime. */
@Service
public class SimulationService {
    private final SimulationRepository simulations;
    private final SimulationRunRepository runs;
    private final LibraryItemRepository library;
    private final CurrentUserService currentUser;
    private final ObjectMapper json;
    private final AccountAccessService access;
    private final SupportItemRepository supportItems;
    private final AIService ai;

    @org.springframework.beans.factory.annotation.Autowired
    public SimulationService(SimulationRepository simulations, SimulationRunRepository runs,
            LibraryItemRepository library, CurrentUserService currentUser, ObjectMapper json,
            AccountAccessService access, SupportItemRepository supportItems, AIService ai) {
        this.simulations = simulations;
        this.runs = runs;
        this.library = library;
        this.currentUser = currentUser;
        this.json = json;
        this.access = access;
        this.supportItems = supportItems;
        this.ai = ai;
    }

    public SimulationService(SimulationRepository simulations, SimulationRunRepository runs,
            LibraryItemRepository library, CurrentUserService currentUser, ObjectMapper json,
            AccountAccessService access, SupportItemRepository supportItems) {
        this(simulations, runs, library, currentUser, json, access, supportItems, null);
    }

    public SimulationService(SimulationRepository simulations, SimulationRunRepository runs,
            LibraryItemRepository library, CurrentUserService currentUser, ObjectMapper json, AccountAccessService access) {
        this(simulations, runs, library, currentUser, json, access, null, null);
    }

    @Transactional(readOnly = true)
    public SimulationResponse get(UUID id) {
        User user = currentUser.requireCurrentUser();
        Simulation simulation = simulations.findByIdAndOwnerId(id, user.getId())
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy mô phỏng"));
        return latestResponse(simulation);
    }

    public UUID latestRunId(Simulation simulation) {
        return runs.findFirstBySimulationIdOrderByCreatedAtDesc(simulation.getId())
                .map(SimulationRun::getId).orElse(null);
    }

    public UUID runIdAtOrBefore(Simulation simulation, Instant timestamp) {
        if (timestamp == null) return latestRunId(simulation);
        return runs.findFirstBySimulationIdAndCreatedAtLessThanEqualOrderByCreatedAtDesc(simulation.getId(), timestamp)
                .map(SimulationRun::getId).orElseGet(() -> latestRunId(simulation));
    }

    @Transactional(readOnly = true)
    public SimulationResponse replay(Simulation simulation, UUID runId) {
        if (runId == null) return latestResponse(simulation);
        SimulationRun run = runs.findById(runId)
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy lượt chạy mô phỏng đã giao"));
        if (run.getSimulation() == null || !simulation.getId().equals(run.getSimulation().getId()))
            throw ApiException.forbidden("Lượt chạy mô phỏng đã giao chưa sẵn sàng");
        SimulationResponse pinned = response(simulation, run);
        JsonNode drawn = withLatestDrawing(simulation, run);
        if (drawn == null) return pinned;
        return new SimulationResponse(pinned.simulationId(), pinned.simulationRunId(), pinned.specificationId(), pinned.schemaId(),
                pinned.success(), pinned.validationPassed(), pinned.time(), pinned.positions(), pinned.velocities(),
                pinned.accelerations(), pinned.values(), pinned.scalarOutputs(), pinned.scalarFields(), pinned.adjustableParams(),
                pinned.visualization(), pinned.validation(), drawn, pinned.resolvedEnd(), pinned.computationTimeMs(), pinned.message());
    }

    /**
     * A pinned run keeps its numbers, but a drawing the author redrew later for the same signed plan (only the
     * picture changed) is shown with them: the pinned result with the newest visual program of that plan. Null when
     * there is nothing newer to show.
     */
    private JsonNode withLatestDrawing(Simulation simulation, SimulationRun pinned) {
        JsonNode result = pinned.getResult();
        if (result == null || !result.path("planSignature").isTextual()) return null;
        SimulationRun latest = runs.findFirstBySimulationIdOrderByCreatedAtDesc(simulation.getId()).orElse(null);
        if (latest == null || latest.getId().equals(pinned.getId()) || latest.getResult() == null) return null;
        JsonNode newer = latest.getResult();
        JsonNode program = newer.path("simulationSpec").path("visualProgram");
        if (!result.path("planSignature").equals(newer.path("planSignature")) || !program.isObject()
                || program.equals(result.path("simulationSpec").path("visualProgram"))) return null;
        com.fasterxml.jackson.databind.node.ObjectNode copy = result.deepCopy();
        com.fasterxml.jackson.databind.node.ObjectNode spec = (com.fasterxml.jackson.databind.node.ObjectNode) copy.path("simulationSpec");
        spec.set("visualProgram", program.deepCopy());
        JsonNode design = newer.path("simulationSpec").get("visualDesign");
        if (design == null) spec.remove("visualDesign"); else spec.set("visualDesign", design.deepCopy());
        if (copy.has("code")) copy.put("code", program.path("code").asText(""));
        return copy;
    }

    @Transactional(readOnly = true)
    public SimulationResponse getShared(UUID id) {
        return latestResponse(sharedSimulation(id));
    }

    /**
     * The scene exactly as its author built it (illustration, timeline, parameters), for viewers of a
     * shared item. Access is the same as {@link #getShared}; older saves without a scene answer 404.
     */
    @Transactional(readOnly = true)
    public JsonNode getSharedGenerated(UUID id) {
        Simulation simulation = sharedSimulation(id);
        JsonNode result = runs.findFirstBySimulationIdOrderByCreatedAtDesc(simulation.getId())
                .map(SimulationRun::getResult).orElse(null);
        if (result == null || !result.path("simulationSpec").path("visualProgram").isObject())
            throw ApiException.notFound("Mô phỏng này chưa có cảnh minh họa đã lưu.");
        return result.deepCopy();
    }

    private Simulation sharedSimulation(UUID id) {
        User user = currentUser.currentUserOrNull();
        LibraryItem reviewItem = null;
        if (access.canReviewPublic(user)) {
            reviewItem = library.findBySimulationIdAndVisibilityOrderByCreatedAtDesc(id, Visibility.PUBLIC).stream()
                    .filter(this::canPreviewModerationItem).findFirst().orElse(null);
        } else if (access.isDepartmentHead(user) && user.getSchool() != null) {
            reviewItem = library.findBySimulationIdAndSchoolSharedTrueOrderByCreatedAtDesc(id).stream()
                    .filter(this::canPreviewModerationItem)
                    .filter(item -> item.getOwner() != null && item.getOwner().getSchool() != null
                            && user.getSchool().getId().equals(item.getOwner().getSchool().getId())
                            && (item.getSharedInstitutionId() == null || item.getSharedInstitutionId().isBlank()
                                || user.getInstitutionId().equals(item.getSharedInstitutionId())))
                    .findFirst().orElse(null);
        }
        if (reviewItem != null)
            return reviewItem.getSimulation();
        if (access.canHandleComplaints(user)
                && supportItems != null && supportItems.existsByKindAndSimulationId(SupportKind.COMPLAINT, id)) {
            return simulations.findById(id).orElseThrow(() -> ApiException.notFound("Không tìm thấy mô phỏng đính kèm khiếu nại"));
        }
        LibraryItem item = library.findVisiblePublishedSimulation(id,
                Set.of(LibraryModerationStatus.APPROVED, LibraryModerationStatus.FEATURED), user == null ? null : user.getInstitutionId())
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy mô phỏng chia sẻ"));
        return item.getSimulation();
    }

    private boolean canPreviewModerationItem(LibraryItem item) {
        return item.getSimulation() != null && (item.isActive() || item.getModerationStatus() == LibraryModerationStatus.REMOVED);
    }

    @Transactional(readOnly = true)
    public List<SimulationResponse> history() {
        User user = currentUser.requireCurrentUser();
        return simulations.findByOwnerIdOrderByCreatedAtDesc(user.getId()).stream().map(this::latestResponse).toList();
    }

    @Transactional(readOnly = true)
    public List<SimulationSummaryResponse> recent() {
        User user = currentUser.requireCurrentUser();
        return simulations.findSummariesByOwnerId(user.getId(), PageRequest.of(0, 6)).stream()
                .map(row -> new SimulationSummaryResponse(row.getSimulationId(), row.getSpecificationId(),
                        firstText(row.getEditableText(), row.getOriginalText(), row.getSchemaId()), row.getSchemaId(),
                        row.getStatus(), row.getCreatedAt())).toList();
    }

    /** Recomputes a temporary learner preview from the immutable signed plan; the saved run is never changed. */
    public SimulationResponse previewAdjustment(Simulation simulation, UUID baseRunId, Map<String, Double> requestedParams) {
        if (ai == null) throw ApiException.gone("Bộ giải tham số chưa sẵn sàng");
        SimulationRun run = baseRunId == null
                ? runs.findFirstWithSimulationBySimulationIdOrderByCreatedAtDesc(simulation.getId())
                        .orElseThrow(() -> ApiException.notFound("Không tìm thấy lượt chạy mô phỏng"))
                : runs.findForAdjustment(baseRunId)
                        .orElseThrow(() -> ApiException.notFound("Không tìm thấy lượt chạy mô phỏng"));
        if (run.getSimulation() == null || !simulation.getId().equals(run.getSimulation().getId()))
            throw ApiException.forbidden("Lượt chạy không thuộc mô phỏng đã giao");

        JsonNode stored = run.getResult();
        if (!(stored instanceof ObjectNode snapshot) || !snapshot.path("simulationSpec").isObject())
            throw ApiException.badRequest("Mô phỏng này không hỗ trợ thay đổi tham số");

        Map<String, JsonNode> definitions = parameterDefinitions(snapshot);
        if (definitions.isEmpty()) throw ApiException.badRequest("Mô phỏng này không có tham số để thay đổi");
        ObjectNode values = json.createObjectNode();
        Map<String, Double> current = adjustableParameters(snapshot);
        definitions.forEach((key, definition) -> {
            double value = current.getOrDefault(key, definition.path("value").asDouble(Double.NaN));
            if (Double.isFinite(value)) values.put(key, value);
        });
        requestedParams.forEach((key, value) -> {
            JsonNode definition = definitions.get(key);
            if (definition == null) throw ApiException.badRequest("Tham số không thuộc mô phỏng: " + key);
            if (value == null || !Double.isFinite(value)) throw ApiException.badRequest("Giá trị tham số không hợp lệ: " + key);
            double min = definition.path("min").asDouble(Double.NEGATIVE_INFINITY);
            double max = definition.path("max").asDouble(Double.POSITIVE_INFINITY);
            if (value < min || value > max)
                throw ApiException.badRequest("Giá trị tham số " + key + " phải nằm trong khoảng " + min + " đến " + max);
            values.put(key, value);
        });

        ObjectNode computed = ai.computeStored(snapshot, values);
        ObjectNode adjusted = snapshot.deepCopy();
        adjusted.set("savedParameters", values.deepCopy());
        adjusted.set("validation", computed.path("validation").deepCopy());
        adjusted.set("presentation", computed.path("presentation").deepCopy());
        ((ObjectNode) adjusted.path("simulationSpec")).set("solverTimeline",
                computed.path("solverTimeline").deepCopy());
        boolean passed = !"FLAGGED".equalsIgnoreCase(computed.path("validation").path("status").asText());
        return response(simulation, run, adjusted, passed, "Parameter preview");
    }

    private SimulationResponse latestResponse(Simulation simulation) {
        return runs.findFirstBySimulationIdOrderByCreatedAtDesc(simulation.getId())
                .map(run -> response(simulation, run))
                .orElseGet(() -> response(simulation, null));
    }

    private SimulationResponse response(Simulation simulation, SimulationRun run) {
        JsonNode result = run == null || run.getResult() == null ? json.createObjectNode() : run.getResult();
        return response(simulation, run, result, run != null && run.isValidationPassed(),
                run == null ? "No persisted simulation run" : "Stored simulation replay");
    }

    private SimulationResponse response(Simulation simulation, SimulationRun run, JsonNode result,
            boolean passed, String message) {
        JsonNode validationNode = result.path("validation");
        ValidationResponse validation = new ValidationResponse(run == null ? null : run.getId(), passed,
                simulation.getSchemaId(), validationNode.path("tolerance").asDouble(0), List.of(),
                validationNode.path("errors").findValuesAsText("message"), 0);
        JsonNode end = result.path("resolvedEnd");
        ResolvedEnd resolved = end.isObject() ? new ResolvedEnd(end.path("time").asDouble(0),
                end.path("reason").asText("stored"), end.path("conditionReached").asBoolean(false)) : null;
        return new SimulationResponse(simulation.getId(), run == null ? null : run.getId(),
                simulation.getSpecification().getId(), simulation.getSchemaId(), passed, passed,
                doubles(result.path("time")), series(result.path("positions")), series(result.path("velocities")),
                series(result.path("accelerations")), series(result.path("values")), doublesMap(result.path("scalarOutputs")),
                nodeMap(result.path("scalarFields")), adjustableParameters(result),
                visualization(result), validation, result, resolved, 0, message);
    }

    private Map<String, JsonNode> parameterDefinitions(JsonNode result) {
        JsonNode parameters = result.path("parameters");
        if (!parameters.isArray()) parameters = result.path("simulationSpec").path("parameters");
        if (!parameters.isArray()) return Map.of();
        LinkedHashMap<String, JsonNode> definitions = new LinkedHashMap<>();
        parameters.forEach(parameter -> {
            String key = parameter.path("name").asText(parameter.path("key").asText("")).trim();
            if (!key.isEmpty()) definitions.put(key, parameter);
        });
        return definitions;
    }

    private Map<String, Double> adjustableParameters(JsonNode result) {
        Map<String, Double> saved = doublesMap(result.path("savedParameters"));
        if (!saved.isEmpty()) return saved;
        Map<String, Double> legacy = doublesMap(result.path("parameters"));
        if (!legacy.isEmpty()) return legacy;
        LinkedHashMap<String, Double> defaults = new LinkedHashMap<>();
        parameterDefinitions(result).forEach((key, definition) -> {
            double value = definition.path("value").asDouble(Double.NaN);
            if (Double.isFinite(value)) defaults.put(key, value);
        });
        return Map.copyOf(defaults);
    }

    private JsonNode visualization(JsonNode result) {
        ObjectNode view = result.path("visualization").isObject()
                ? ((ObjectNode) result.path("visualization")).deepCopy() : json.createObjectNode();
        if (!view.has("scene")) view.put("scene", "");
        if (!view.path("series").isArray()) view.set("series", json.createArrayNode());
        if (view.path("controls").isArray() && !view.path("controls").isEmpty()) return view;

        ArrayNode controls = json.createArrayNode();
        parameterDefinitions(result).forEach((key, definition) -> {
            double min = definition.path("min").asDouble(Double.NaN);
            double max = definition.path("max").asDouble(Double.NaN);
            if (!Double.isFinite(min) || !Double.isFinite(max) || max <= min) return;
            double step = definition.path("step").asDouble((max - min) / 100d);
            if (!Double.isFinite(step) || step <= 0) step = (max - min) / 100d;
            ObjectNode control = controls.addObject();
            control.put("key", key);
            control.put("label", definition.path("label").asText(key));
            control.put("symbol", definition.path("symbol").asText(key));
            control.put("unit", definition.path("unit").asText(""));
            control.put("min", min);
            control.put("max", max);
            control.put("step", step);
        });
        view.set("controls", controls);
        return view;
    }

    private List<Double> doubles(JsonNode node) {
        if (!node.isArray()) return List.of();
        java.util.ArrayList<Double> values = new java.util.ArrayList<>();
        node.forEach(value -> { if (value.isNumber() && Double.isFinite(value.asDouble())) values.add(value.asDouble()); });
        return List.copyOf(values);
    }

    private Map<String, List<Double>> series(JsonNode node) {
        if (!node.isObject()) return Map.of();
        java.util.LinkedHashMap<String, List<Double>> result = new java.util.LinkedHashMap<>();
        node.fields().forEachRemaining(entry -> result.put(entry.getKey(), doubles(entry.getValue())));
        return Map.copyOf(result);
    }

    private Map<String, Double> doublesMap(JsonNode node) {
        if (!node.isObject()) return Map.of();
        java.util.LinkedHashMap<String, Double> result = new java.util.LinkedHashMap<>();
        node.fields().forEachRemaining(entry -> { if (entry.getValue().isNumber()) result.put(entry.getKey(), entry.getValue().asDouble()); });
        return Map.copyOf(result);
    }

    private Map<String, JsonNode> nodeMap(JsonNode node) {
        if (!node.isObject()) return Map.of();
        java.util.LinkedHashMap<String, JsonNode> result = new java.util.LinkedHashMap<>();
        node.fields().forEachRemaining(entry -> result.put(entry.getKey(), entry.getValue().deepCopy()));
        return Map.copyOf(result);
    }

    private String firstText(String... values) {
        for (String value : values) if (value != null && !value.isBlank()) return value.trim();
        return "Simulation";
    }
}
