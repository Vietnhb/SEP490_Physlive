package com.example.backend.system.reviewer.controller;

import com.example.backend.base.crud.model.enums.LifecycleStatus;
import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.physics.model.entity.SchemaVersion;
import com.example.backend.system.physics.repository.SchemaVersionRepository;
import com.example.backend.system.reviewer.model.entity.ReviewerSandboxSimulation;
import com.example.backend.system.reviewer.repository.ReviewerSandboxSimulationRepository;
import com.example.backend.system.simulation.service.AIService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Personal sandbox simulation library for each reviewer (never shared with teacher library). */
@RestController
@RequestMapping("/api/reviewer/sandbox-simulations")
@RequiredArgsConstructor
public class ReviewerSandboxSimulationController {
    private final ReviewerSandboxSimulationRepository repository;
    private final SchemaVersionRepository schemaVersions;
    private final AIService aiService;
    private final ObjectMapper json;
    private final CurrentUserService currentUser;

    public record SaveRequest(
            String schemaId,
            String schemaVersion,
            String topicName,
            String title,
            String description,
            String validationStatus,
            Long tokensUsed,
            JsonNode payload
    ) { }

    public record SummaryResponse(
            UUID id,
            String schemaId,
            String schemaVersion,
            String schemaStatus,
            String topicName,
            String title,
            String description,
            String validationStatus,
            long tokensUsed,
            Instant createdAt
    ) {
        static SummaryResponse from(ReviewerSandboxSimulation s, String schemaStatus) {
            return new SummaryResponse(
                    s.getId(),
                    s.getSchemaId(),
                    s.getSchemaVersion(),
                    schemaStatus,
                    s.getTopicName(),
                    s.getTitle(),
                    s.getDescription(),
                    s.getValidationStatus(),
                    s.getTokensUsed(),
                    s.getCreatedAt()
            );
        }
    }

    public record DetailResponse(
            UUID id,
            String schemaId,
            String schemaVersion,
            String schemaStatus,
            String topicName,
            String title,
            String description,
            String validationStatus,
            long tokensUsed,
            Instant createdAt,
            JsonNode payload
    ) {
        static DetailResponse from(ReviewerSandboxSimulation s, String schemaStatus) {
            return new DetailResponse(
                    s.getId(),
                    s.getSchemaId(),
                    s.getSchemaVersion(),
                    schemaStatus,
                    s.getTopicName(),
                    s.getTitle(),
                    s.getDescription(),
                    s.getValidationStatus(),
                    s.getTokensUsed(),
                    s.getCreatedAt(),
                    s.getPayload()
            );
        }
    }

    @GetMapping
    @Transactional(readOnly = true)
    public List<SummaryResponse> list(@RequestParam(required = false) String schemaId) {
        User user = requireUser();
        List<ReviewerSandboxSimulation> rows = schemaId == null || schemaId.isBlank()
                ? repository.findAllByUserId(user.getId())
                : repository.findAllByUserIdAndSchemaId(user.getId(), schemaId.trim());
        java.util.Map<String, String> statusMap = loadSchemaStatusMap();
        return rows.stream().map(r -> SummaryResponse.from(r, resolveStatus(r, statusMap))).toList();
    }

    @GetMapping("/{id}")
    @Transactional(readOnly = true)
    public DetailResponse get(@PathVariable UUID id) {
        ReviewerSandboxSimulation entity = requireOwned(id);
        return DetailResponse.from(entity, resolveStatus(entity, loadSchemaStatusMap()));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public SummaryResponse save(@RequestBody SaveRequest request) {
        User user = requireUser();
        if (request == null || request.payload() == null || !request.payload().isObject()) {
            throw ApiException.badRequest("Thiếu dữ liệu mô phỏng để lưu");
        }
        String sid = request.schemaId() == null ? "" : request.schemaId().trim();
        if (sid.isEmpty()) throw ApiException.badRequest("Thiếu mã chủ đề");
        String desc = request.description() == null ? "" : request.description().trim();
        if (desc.isEmpty()) throw ApiException.badRequest("Thiếu mô tả đề bài");
        String title = request.title() == null || request.title().isBlank()
                ? (desc.length() > 80 ? desc.substring(0, 80) + "…" : desc)
                : request.title().trim();

        ReviewerSandboxSimulation entity = new ReviewerSandboxSimulation();
        entity.setUser(user);
        entity.setSchemaId(sid);
        entity.setSchemaVersion(request.schemaVersion() == null || request.schemaVersion().isBlank()
                ? "draft" : request.schemaVersion().trim());
        entity.setTopicName(request.topicName() == null ? sid : request.topicName().trim());
        entity.setTitle(title.length() > 255 ? title.substring(0, 255) : title);
        entity.setDescription(desc);
        entity.setValidationStatus(request.validationStatus());
        entity.setTokensUsed(request.tokensUsed() == null ? 0L : Math.max(0L, request.tokensUsed()));
        entity.setPayload(request.payload());
        ReviewerSandboxSimulation saved = repository.save(entity);
        return SummaryResponse.from(saved, resolveStatus(saved, loadSchemaStatusMap()));
    }

    private java.util.Map<String, String> loadSchemaStatusMap() {
        java.util.Map<String, String> map = new java.util.HashMap<>();
        for (SchemaVersion sv : schemaVersions.findAll()) {
            if (sv.getSchemaId() == null || sv.getVersion() == null || sv.getLifecycleStatus() == null) continue;
            String key = sv.getSchemaId().toLowerCase(java.util.Locale.ROOT) + "@" + sv.getVersion().trim().toLowerCase(java.util.Locale.ROOT);
            map.put(key, sv.getLifecycleStatus().name());
        }
        return map;
    }

    private static String resolveStatus(ReviewerSandboxSimulation sim, java.util.Map<String, String> statusMap) {
        String sid = sim.getSchemaId();
        String ver = sim.getSchemaVersion();
        if (sid == null || sid.isBlank() || ver == null || ver.isBlank()) return null;
        String key = sid.toLowerCase(java.util.Locale.ROOT) + "@" + ver.trim().toLowerCase(java.util.Locale.ROOT);
        return statusMap.getOrDefault(key, "draft".equalsIgnoreCase(ver.trim()) ? "UNSAVED_DRAFT" : "DELETED");
    }

    @PostMapping("/{id}/compute")
    @Transactional(readOnly = true)
    public ObjectNode compute(@PathVariable UUID id, @RequestBody(required = false) JsonNode parameters) {
        ReviewerSandboxSimulation entity = requireOwned(id);
        SchemaVersion schema = schemaVersions.findFirstBySchemaIdAndVersion(entity.getSchemaId(), entity.getSchemaVersion())
                .or(() -> schemaVersions.findTopBySchemaIdIgnoreCaseOrderByCreatedAtDesc(entity.getSchemaId()))
                .orElseGet(() -> {
                    SchemaVersion fallback = new SchemaVersion();
                    fallback.setSchemaId(entity.getSchemaId());
                    fallback.setVersion(entity.getSchemaVersion());
                    fallback.setName(entity.getTopicName() != null ? entity.getTopicName() : entity.getSchemaId());
                    fallback.setTopic(entity.getSchemaId().toUpperCase());
                    fallback.setDefinition(json.createObjectNode());
                    fallback.setLifecycleStatus(LifecycleStatus.DRAFT);
                    return fallback;
                });
        return aiService.sandboxCompute(schema, entity.getPayload(), parameters);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void delete(@PathVariable UUID id) {
        ReviewerSandboxSimulation entity = requireOwned(id);
        repository.delete(entity);
    }

    private User requireUser() {
        User user = currentUser.currentUserOrNull();
        if (user == null) throw ApiException.unauthorized("Vui lòng đăng nhập lại");
        return user;
    }

    private ReviewerSandboxSimulation requireOwned(UUID id) {
        User user = requireUser();
        ReviewerSandboxSimulation entity = repository.findById(id)
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy mô phỏng thử nghiệm này"));
        if (!entity.getUser().getId().equals(user.getId())) {
            throw ApiException.forbidden("Bạn không có quyền truy cập mô phỏng thử nghiệm này");
        }
        return entity;
    }
}
