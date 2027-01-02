package com.example.backend.system.simulation.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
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
    /**
     * Stored results kept in memory. A run is hundreds of kilobytes, and every student who opens an assigned simulation or
     * moves its slider needs it; read from the database each time, one lesson moved a hundred megabytes. A stored run
     * never changes, except when its laws are checked again, which moves its updatedAt.
     */
    private final ComputeResultCache storedResults = new ComputeResultCache(32L << 20);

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
        return runs.findLatestHead(simulation.getId()).map(SimulationRunRepository.RunHead::getId).orElse(null);
    }

    private JsonNode storedResult(SimulationRunRepository.RunHead run) {
        String key = run.getId() + "@" + run.getUpdatedAt();
        byte[] kept = storedResults.get(key);
        try {
            if (kept != null) return json.readTree(kept);
            JsonNode result = runs.findById(run.getId()).map(SimulationRun::getResult).orElse(null);
            if (ai != null && result instanceof ObjectNode stored) result = ai.withFormulas(stored);
            if (result != null) storedResults.put(key, json.writeValueAsBytes(result));
            return result;
        } catch (java.io.IOException unreadable) {
            throw new java.io.UncheckedIOException(unreadable);
        }
    }

    public UUID runIdAtOrBefore(Simulation simulation, Instant timestamp) {
        if (timestamp == null) return latestRunId(simulation);
        return runs.findFirstBySimulationIdAndCreatedAtLessThanEqualOrderByCreatedAtDesc(simulation.getId(), timestamp)
                .map(SimulationRun::getId).orElseGet(() -> latestRunId(simulation));
    }

    @Transactional(readOnly = true)
    public SimulationResponse replay(Simulation simulation, UUID runId) {
        if (runId == null) return latestResponse(simulation);
        var run = runs.findHead(runId)
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy lượt chạy mô phỏng đã giao"));
        if (!simulation.getId().equals(run.getSimulationId()))
            throw ApiException.forbidden("Lượt chạy mô phỏng đã giao chưa sẵn sàng");
        JsonNode result = storedResult(run);
        JsonNode drawn = withLatestDrawing(simulation.getId(), run.getId(), result);
        return response(simulation, run, drawn == null ? result : drawn);
    }

    /**
     * A pinned run keeps its numbers, but a drawing the author redrew later for the same signed plan (only the
     * picture changed) is shown with them: the pinned result with the newest visual program of that plan. Null when
     * there is nothing newer to show.
     */
    private JsonNode withLatestDrawing(UUID simulationId, UUID pinnedRun, JsonNode result) {
        if (result == null || !result.path("planSignature").isTextual()) return null;
        var latest = runs.findLatestHead(simulationId).orElse(null);
        if (latest == null || latest.getId().equals(pinnedRun)) return null;
        JsonNode newer = storedResult(latest);
        if (newer == null) return null;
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
        JsonNode result = runs.findLatestHead(simulation.getId()).map(this::storedResult).orElse(null);
        if (result == null || !result.path("simulationSpec").path("visualProgram").isObject())
            throw ApiException.notFound("Mô phỏng này chưa có cảnh minh họa đã lưu.");
        ObjectNode opened = result.deepCopy();
        if (ai != null) ai.signStored(opened);
        return opened;
    }

    /** The run a reader or a reviewer of a shared simulation sees after moving a slider: solved from the stored plan, never saved. */
    @Transactional(readOnly = true)
    public ObjectNode recomputeShared(UUID id, Map<String, Double> parameters) {
        return solved(adjust(getSharedGenerated(id), parameters));
    }

    private ObjectNode solved(ObjectNode adjusted) {
        ObjectNode run = json.createObjectNode();
        run.set("solverTimeline", adjusted.path("simulationSpec").path("solverTimeline"));
        run.set("validation", adjusted.path("validation"));
        run.set("presentation", adjusted.path("presentation"));
        return run;
    }

    /**
     * The same for the simulation a complaint is about: the saved one, else the unsaved one its sender attached. That
     * one came from a browser, so it is solved only while its signature still holds.
     */
    @Transactional(readOnly = true)
    public ObjectNode recomputeForComplaint(UUID complaintId, Map<String, Double> parameters) {
        if (!access.canHandleComplaints(currentUser.requireCurrentUser())) throw ApiException.forbidden("Chỉ người kiểm duyệt được thử mô phỏng của khiếu nại.");
        var complaint = supportItems.findById(complaintId).filter(item -> item.getKind() == SupportKind.COMPLAINT)
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy khiếu nại."));
        if (complaint.getSimulationId() != null) return recomputeShared(complaint.getSimulationId(), parameters);
        JsonNode attached = complaint.getSimulationSnapshot();
        if (attached == null || !attached.path("simulationSpec").isObject()) throw ApiException.notFound("Khiếu nại này không kèm mô phỏng.");
        ai.requireSigned(attached);
        return solved(adjust(attached, parameters));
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
        return item.getSimulation() != null && item.isActive();
    }

    /** Recomputes a temporary learner preview from the immutable signed plan; the saved run is never changed. */
    public SimulationResponse previewAdjustment(Simulation simulation, UUID baseRunId, Map<String, Double> requestedParams) {
        SimulationRun run = baseRunId == null
                ? runs.findFirstWithSimulationBySimulationIdOrderByCreatedAtDesc(simulation.getId())
                        .orElseThrow(() -> ApiException.notFound("Không tìm thấy lượt chạy mô phỏng"))
                : runs.findForAdjustment(baseRunId)
                        .orElseThrow(() -> ApiException.notFound("Không tìm thấy lượt chạy mô phỏng"));
        if (run.getSimulation() == null || !simulation.getId().equals(run.getSimulation().getId()))
            throw ApiException.forbidden("Lượt chạy không thuộc mô phỏng đã giao");

        ObjectNode adjusted = adjust(run.getResult(), requestedParams);
        boolean passed = !"FLAGGED".equalsIgnoreCase(adjusted.path("validation").path("status").asText());
        return response(simulation, run.getId(), adjusted, passed, "Parameter preview");
    }

    /** A copy of a stored run solved again with other values of its own parameters, each within its limits. */
    private ObjectNode adjust(JsonNode stored, Map<String, Double> requestedParams) {
        if (ai == null) throw ApiException.gone("Bộ giải tham số chưa sẵn sàng");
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
        return adjusted;
    }

    private SimulationResponse latestResponse(Simulation simulation) {
        return runs.findLatestHead(simulation.getId())
                .map(run -> response(simulation, run, storedResult(run)))
                .orElseGet(() -> response(simulation, null, null));
    }

    private SimulationResponse response(Simulation simulation, SimulationRunRepository.RunHead run, JsonNode result) {
        return response(simulation, run == null ? null : run.getId(), result == null ? json.createObjectNode() : result,
                run != null && run.getValidationPassed(), run == null ? "No persisted simulation run" : "Stored simulation replay");
    }

    private SimulationResponse response(Simulation simulation, UUID runId, JsonNode result,
            boolean passed, String message) {
        JsonNode validationNode = result.path("validation");
        ValidationResponse validation = new ValidationResponse(runId, passed,
                simulation.getSchemaId(), validationNode.path("tolerance").asDouble(0),
                validationNode.path("errors").findValuesAsText("message"), 0);
        JsonNode end = result.path("resolvedEnd");
        ResolvedEnd resolved = end.isObject() ? new ResolvedEnd(end.path("time").asDouble(0),
                end.path("reason").asText("stored"), end.path("conditionReached").asBoolean(false)) : null;
        return new SimulationResponse(simulation.getId(), runId,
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
}
