package com.example.backend.system.reviewer.controller;

import com.example.backend.base.crud.model.enums.LifecycleStatus;
import com.example.backend.exception.ApiException;
import com.example.backend.system.physics.dto.SchemaContracts;
import com.example.backend.system.physics.model.entity.SchemaVersion;
import com.example.backend.system.reviewer.service.ReviewerVersionService;
import com.example.backend.system.simulation.service.AIService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/reviewer")
@RequiredArgsConstructor
public class ReviewerVersionsController {
    private final ReviewerVersionService service;
    private final AIService aiService;
    private final ObjectMapper json;

    public record SandboxUnderstandRequest(
            String schemaId,
            String version,
            String name,
            String topic,
            JsonNode definition,
            String description
    ) { }

    public record SandboxGenerateRequest(
            String schemaId,
            String version,
            String name,
            String topic,
            JsonNode definition,
            JsonNode plan
    ) { }

    public record SandboxComputeRequest(
            String schemaId,
            String version,
            String name,
            String topic,
            JsonNode definition,
            JsonNode simulation,
            JsonNode parameters
    ) { }

    @GetMapping("/schemas")
    public List<SchemaContracts.Response> schemas() {
        return service.schemaResponses();
    }

    @GetMapping("/schemas/summary")
    public List<SchemaContracts.Summary> schemaSummaries() {
        return service.schemaSummaries();
    }

    @GetMapping("/schemas/history")
    public List<SchemaContracts.FamilyAudit> allHistory() {
        return service.allHistory();
    }

    @GetMapping("/schemas/{schemaId}/history")
    public List<SchemaContracts.FamilyAudit> familyHistory(@PathVariable String schemaId) {
        return service.familyHistory(schemaId);
    }

    @GetMapping("/schema-versions/{id}/history")
    public List<SchemaContracts.Audit> schemaHistory(@PathVariable UUID id) {
        return service.schemaHistory(id);
    }

    @PutMapping("/schema-versions/{id}")
    public SchemaContracts.Response updateSchema(@PathVariable UUID id, @Valid @RequestBody SchemaContracts.Request request) {
        return SchemaContracts.Response.from(service.updateSchema(id, request));
    }

    @DeleteMapping("/schema-versions/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteSchema(@PathVariable UUID id) {
        service.deleteSchema(id);
    }

    @PutMapping("/schema-versions/{id}/lifecycle")
    public SchemaContracts.Response schemaLifecycle(@PathVariable UUID id, @RequestParam LifecycleStatus status) {
        return SchemaContracts.Response.from(service.schemaLifecycle(id, status));
    }

    @PostMapping("/schema-versions/dry-run")
    public ReviewerVersionService.DryRunResult dryRun(@Valid @RequestBody SchemaContracts.Request request) {
        return service.dryRun(request);
    }

    @PostMapping("/schema-versions/sandbox/understand")
    public ObjectNode sandboxUnderstand(@RequestBody SandboxUnderstandRequest request) {
        if (request == null) throw ApiException.badRequest("Thiếu dữ liệu thử nghiệm chủ đề");
        SchemaVersion pinned = buildTransientSchema(request.schemaId(), request.version(), request.name(), request.topic(), request.definition());
        return aiService.sandboxUnderstand(pinned, request.description());
    }

    @PostMapping("/schema-versions/sandbox/generate")
    public ObjectNode sandboxGenerate(@RequestBody SandboxGenerateRequest request) {
        if (request == null || request.plan() == null || !request.plan().isObject())
            throw ApiException.badRequest("Thiếu kế hoạch mô phỏng đã phân tích để dựng thử");
        SchemaVersion pinned = buildTransientSchema(request.schemaId(), request.version(), request.name(), request.topic(), request.definition());
        return aiService.sandboxGenerate(pinned, request.plan());
    }

    @PostMapping("/schema-versions/sandbox/compute")
    public ObjectNode sandboxCompute(@RequestBody SandboxComputeRequest request) {
        if (request == null || request.simulation() == null || !request.simulation().isObject())
            throw ApiException.badRequest("Thiếu dữ liệu mô phỏng để tính lại thông số");
        SchemaVersion pinned = buildTransientSchema(request.schemaId(), request.version(), request.name(), request.topic(), request.definition());
        return aiService.sandboxCompute(pinned, request.simulation(), request.parameters());
    }

    private SchemaVersion buildTransientSchema(String schemaId, String version, String name, String topic, JsonNode definition) {
        String sid = schemaId == null ? "" : schemaId.trim();
        String ver = version == null || version.isBlank() ? "draft" : version.trim();
        String top = topic == null || topic.isBlank() ? sid.toUpperCase() : topic.trim();
        String displayName = name == null || name.isBlank() ? sid : name.trim();
        if (sid.isEmpty()) throw ApiException.badRequest("Vui lòng nhập Mã chủ đề trước khi thử tạo mô phỏng");
        JsonNode def = definition != null && definition.isObject() ? definition : json.createObjectNode();
        SchemaVersion pinned = new SchemaVersion();
        pinned.setSchemaId(sid);
        pinned.setVersion(ver);
        pinned.setName(displayName);
        pinned.setTopic(top);
        pinned.setDefinition(def);
        pinned.setLifecycleStatus(LifecycleStatus.DRAFT);
        return pinned;
    }
}
