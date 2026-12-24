package com.example.backend.system.simulation.service;

import com.example.backend.config.AIProperties;
import com.example.backend.config.JevProperties;
import com.example.backend.config.UploadProperties;
import com.example.backend.exception.ApiException;
import com.example.backend.integration.ai.AIClient;
import com.example.backend.system.library.dto.LibraryItemResponse;
import com.example.backend.system.physics.model.entity.SchemaVersion;
import com.example.backend.system.physics.service.FreeModel;
import com.example.backend.system.physics.service.LawChecks;
import com.example.backend.system.physics.service.SchemaDefinitionService;
import com.example.backend.system.physics.service.SchemaEquationRuntime;
import com.example.backend.system.simulation.dto.SimulationRequests;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import static com.example.backend.system.physics.model.SpecKeys.CAPABILITIES;
import static com.example.backend.system.physics.model.SpecKeys.CAPABILITY_ID;
import static com.example.backend.system.physics.model.SpecKeys.CONTENTS;
import static com.example.backend.system.physics.model.SpecKeys.CURRICULUM;
import static com.example.backend.system.physics.model.SpecKeys.DESCRIPTION;
import static com.example.backend.system.physics.model.SpecKeys.DURATION_PARAMETER;
import static com.example.backend.system.physics.model.SpecKeys.DURATION_SECONDS;
import static com.example.backend.system.physics.model.SpecKeys.EXPLANATION;
import static com.example.backend.system.physics.model.SpecKeys.FRAMES;
import static com.example.backend.system.physics.model.SpecKeys.HELD;
import static com.example.backend.system.physics.model.SpecKeys.GRADE;
import static com.example.backend.system.physics.model.SpecKeys.LABEL;
import static com.example.backend.system.physics.model.SpecKeys.LAW_CATALOGUE;
import static com.example.backend.system.physics.model.SpecKeys.MESSAGE;
import static com.example.backend.system.physics.model.SpecKeys.MODEL;
import static com.example.backend.system.physics.model.SpecKeys.OBJECTS;
import static com.example.backend.system.physics.model.SpecKeys.OBSERVABLES;
import static com.example.backend.system.physics.model.SpecKeys.PARAMETERS;
import static com.example.backend.system.physics.model.SpecKeys.PARTICIPANT_ID;
import static com.example.backend.system.physics.model.SpecKeys.PARTICIPANT_LABEL;
import static com.example.backend.system.physics.model.SpecKeys.PLAN_SIGNATURE;
import static com.example.backend.system.physics.model.SpecKeys.PRESENTATION;
import static com.example.backend.system.physics.model.SpecKeys.QUANTITIES;
import static com.example.backend.system.physics.model.SpecKeys.RELATED_SCHEMAS;
import static com.example.backend.system.physics.model.SpecKeys.RENDER_DIAGNOSTICS;
import static com.example.backend.system.physics.model.SpecKeys.SCHEMA_ID;
import static com.example.backend.system.physics.model.SpecKeys.SCHEMA_VERSION;
import static com.example.backend.system.physics.model.SpecKeys.SESSION_ID;
import static com.example.backend.system.physics.model.SpecKeys.SIMULATION_SPEC;
import static com.example.backend.system.physics.model.SpecKeys.SOLVER_FIELD_META;
import static com.example.backend.system.physics.model.SpecKeys.SOLVER_TIMELINE;
import static com.example.backend.system.physics.model.SpecKeys.STAGE;
import static com.example.backend.system.physics.model.SpecKeys.STATUS;
import static com.example.backend.system.physics.model.SpecKeys.TITLE;
import static com.example.backend.system.physics.model.SpecKeys.TOPIC;
import static com.example.backend.system.physics.model.SpecKeys.TOPIC_VERSION;
import static com.example.backend.system.physics.model.SpecKeys.VALIDATION;
import static com.example.backend.system.physics.model.SpecKeys.VALUE;
import static com.example.backend.system.physics.model.SpecKeys.VALUES;
import static com.example.backend.system.physics.model.SpecKeys.VISUAL_PROGRAM;

@Service
public class AIService {
    private static final String KEY_CONSTANTS = "constants";
    private static final String INITIAL = "initial";
    private static final String KEY_OTHER = "other";
    private static final String EXPLAIN_STAGE = "EXPLAIN";
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(AIService.class);
    /** The reviewers' list of what the law catalogues are missing; absent where no such list is kept. */
    private final LawGapSink gaps;
    /** Solved results by request; absent where nothing is kept. */
    private final ComputeResultCache resultCache;
    /** The merged law catalogue and the approved topic versions, kept while the approved schemas stay the same. */
    private record Approved(String mark, ObjectNode catalogue, java.util.concurrent.ConcurrentHashMap<String, SchemaVersion> versions) {}
    private final java.util.concurrent.atomic.AtomicReference<Approved> approved = new java.util.concurrent.atomic.AtomicReference<>();
    private static final String NO_MATCH = "NO_MATCH";
    /** How many times a model the solver or a law refuses goes back to its author before the best one stands. */
    private static final int MAX_MODEL_REPAIRS = 2;
    private final SchemaDefinitionService schemas;
    private final SchemaEquationRuntime equations;
    private final FreeModel models;
    private final GeneratedSimulationStorage storage;
    private static final int ROUTING_SUMMARY_MAX = 1400;
    private final JevProperties jev;
    private final ObjectMapper json;
    private final AIClient client;
    private final AIProperties ai;
    private final UploadProperties upload;
    private final byte[] signingKey;
    private final int maxProgramCharacters;
    private final ThreadLocal<ObjectNode> pinnedCatalogue = new ThreadLocal<>();
    private final ThreadLocal<AIClient> pinnedClient = new ThreadLocal<>();
    private com.example.backend.system.school.service.AiQuotaService quotaService;
    private com.example.backend.system.reviewer.repository.ReviewerAiSettingRepository reviewerAiSettings;
    private com.example.backend.system.account.service.CurrentUserService currentUserService;
    private com.example.backend.system.reviewer.service.ReviewerApiKeyCipher reviewerApiKeyCipher;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setQuotaService(com.example.backend.system.school.service.AiQuotaService quotaService) {
        this.quotaService = quotaService;
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setReviewerAiSettings(
            com.example.backend.system.reviewer.repository.ReviewerAiSettingRepository reviewerAiSettings,
            com.example.backend.system.account.service.CurrentUserService currentUserService,
            com.example.backend.system.reviewer.service.ReviewerApiKeyCipher reviewerApiKeyCipher) {
        this.reviewerAiSettings = reviewerAiSettings;
        this.currentUserService = currentUserService;
        this.reviewerApiKeyCipher = reviewerApiKeyCipher;
    }

    private AIClient activeClient() {
        AIClient custom = pinnedClient.get();
        return custom != null ? custom : client;
    }

    private record ByokResolution(AIClient client, AIProperties props) { }

    private ByokResolution requireReviewerByok() {
        ByokResolution byok = resolveReviewerByok();
        if (byok == null) {
            throw ApiException.badRequest("Bạn chưa cấu hình API Key cá nhân cho Sandbox. Vui lòng vào mục “Token AI nội bộ” để nhập API Key và Model trước khi thử tạo mô phỏng.");
        }
        return byok;
    }

    private ByokResolution resolveReviewerByok() {
        if (reviewerAiSettings == null || currentUserService == null) return null;
        var user = currentUserService.currentUserOrNull();
        if (user == null) return null;
        var settingOpt = reviewerAiSettings.findByUserId(user.getId());
        if (settingOpt.isEmpty()) return null;
        var s = settingOpt.get();
        String rawKey = reviewerApiKeyCipher != null ? reviewerApiKeyCipher.decrypt(s.getApiKey()) : s.getApiKey();
        if (rawKey == null || rawKey.isBlank()) return null;
        try {
            java.net.URI base = java.net.URI.create(s.getBaseUrl().trim());
            AIProperties.Provider p = new AIProperties.Provider(
                    rawKey.trim(),
                    base,
                    s.getTextModel().trim(),
                    s.getTextModel().trim(),
                    ai.provider().ocrPromptResource(),
                    ai.provider().connectTimeout(),
                    ai.provider().readTimeout(),
                    ai.provider().understandingTemperature());
            AIProperties.Visual v = new AIProperties.Visual(
                    rawKey.trim(),
                    s.getProvider(),
                    base,
                    s.getVisualModel().trim(),
                    ai.visual().temperature(),
                    ai.visual().readTimeout(),
                    ai.visual().strictStructuredOutput(),
                    ai.visual().supportsResponseFormat(),
                    ai.visual().maxCompletionTokens(),
                    ai.visual().reasoningEffort());
            AIProperties customProps = new AIProperties(p, v);
            AIClient custom = new AIClient(customProps, jev, json);
            if (quotaService != null) custom.setUsageMeter(quotaService);
            return new ByokResolution(custom, customProps);
        } catch (IllegalArgumentException ex) {
            throw ApiException.badRequest("Cấu hình API Key / Model cá nhân không hợp lệ: " + ex.getMessage());
        }
    }

    private static String inferProviderName(java.net.URI baseUrl, String visualProvider) {
        if (visualProvider != null && !visualProvider.isBlank()) {
            String vp = visualProvider.trim().toLowerCase(java.util.Locale.ROOT);
            if (vp.startsWith("gemini")) return "gemini";
            if (vp.equals("anthropic") || vp.equals("openrouter")) return vp;
        }
        String host = baseUrl == null || baseUrl.getHost() == null ? "" : baseUrl.getHost().toLowerCase(java.util.Locale.ROOT);
        if (host.contains("googleapis.com")) return "gemini";
        if (host.contains("anthropic.com")) return "anthropic";
        if (host.contains("openrouter.ai")) return "openrouter";
        if (host.contains("groq.com")) return "groq";
        return "openai_compatible";
    }

    public AIService(SchemaDefinitionService schemas, SchemaEquationRuntime equations,
            GeneratedSimulationStorage storage, JevProperties jev, ObjectMapper json,
            AIProperties ai, AIClient client, UploadProperties upload, @Value("${jwt.secret}") String signingKey,
            @Value("${physlive.simulation.runtime.max-program-part-characters}") int maxProgramCharacters,
            org.springframework.beans.factory.ObjectProvider<LawGapSink> gaps,
            org.springframework.beans.factory.ObjectProvider<ComputeResultCache> resultCache) {
        this.schemas = schemas;
        this.gaps = gaps.getIfAvailable();
        this.resultCache = resultCache.getIfAvailable();
        this.equations = equations;
        this.models = new FreeModel(json, equations);
        this.storage = storage;
        this.jev = jev;
        this.json = json;
        this.ai = ai;
        this.upload = upload;
        this.signingKey = signingKey.getBytes(StandardCharsets.UTF_8);
        this.maxProgramCharacters = maxProgramCharacters;
        this.client = client;
    }

    public JsonNode understandText(String description, String sessionId, String recognizedText, String correctedText) {
        if (sessionId != null && !sessionId.isBlank()) {
            String confirmedText = correctedText == null || correctedText.isBlank() ? recognizedText : correctedText;
            if (confirmedText == null || confirmedText.isBlank()) {
                throw ApiException.badRequest("Vui lòng xác nhận nội dung nhận dạng từ ảnh");
            }
            return understand(confirmedText, sessionId);
        }
        if (description == null || description.isBlank()) {
            throw ApiException.badRequest("Vui lòng nhập mô tả mô phỏng");
        }
        return understand(description, UUID.randomUUID().toString());
    }

    /** The backend interprets a correction; the client submits the prior contract and raw user input. */
    public JsonNode revise(JsonNode intent, String text) {
        if (EXPLAIN_STAGE.equals(intent.path(STAGE).asText())) requireSignedPlan(intent);
        String description = intent.path(DESCRIPTION).asText("");
        String question = intent.path("question").asText("");
        String revised = "CLARIFY".equals(intent.path(STAGE).asText()) && !question.isBlank()
                ? description + "\n\nCâu hỏi đã hỏi người dùng: " + question + "\nNgười dùng trả lời: " + text
                : description + "\n\nYêu cầu bổ sung/chỉnh sửa của người dùng: " + text;
        return understandText(revised, null, null, null);
    }

    /** Runtime reports are diagnostics, never a new physics-validation result or a client-selected repair policy. */
    public void reportRenderDiagnostic(JsonNode simulation, String message, JsonNode runtime) {
        requireSignedPlan(simulation);
        String code = simulation.path(SIMULATION_SPEC).path(VISUAL_PROGRAM).path("code").asText("");
        if (code.length() > maxProgramCharacters) throw ApiException.badRequest("Mã trình bày vượt quá giới hạn");
        ObjectNode diagnostic = json.createObjectNode();
        diagnostic.put("event", "SIMULATION_RENDER_FAILURE");
        diagnostic.put(SESSION_ID, simulation.path(SESSION_ID).asText());
        diagnostic.put(SCHEMA_ID, simulation.path(SCHEMA_ID).asText());
        diagnostic.put(SCHEMA_VERSION, simulation.path(SCHEMA_VERSION).asText());
        diagnostic.put(PLAN_SIGNATURE, simulation.path(PLAN_SIGNATURE).asText());
        diagnostic.put("sourceChecksum", schemas.compiledChecksum(json.createObjectNode().put("code", code)));
        diagnostic.put(MESSAGE, message);
        // A client-reported snapshot is diagnostic evidence, not an approved plan or solver result.
        if (runtime != null && runtime.isObject()) {
            diagnostic.set("reportedParameters", runtime.path(PARAMETERS));
            if (runtime.path("timeline").isObject())
                diagnostic.put("reportedTimelineChecksum", schemas.compiledChecksum(runtime.path("timeline")));
        }
        log.warn("{}", diagnostic);
    }

    public ObjectNode generate(JsonNode request) {
        requireSignedPlan(request);
        // redrawing a saved plan keeps the topic version it was verified with, even after a newer one was approved;
        // a new simulation is always planned on the current version
        SchemaVersion schema = request.has(RENDER_DIAGNOSTICS)
                ? schemas.requireRecordedVersion(request.path(SCHEMA_ID).asText(), request.path(SCHEMA_VERSION).asText())
                : selectedSchema(request);
        return generateForSchema(request, schema);
    }

    private static java.util.List<String> parseModelChain(String spec) {
        java.util.List<String> models = new java.util.ArrayList<>();
        if (spec != null) {
            for (String part : spec.split(",")) {
                String trimmed = part.trim();
                if (!trimmed.isEmpty()) models.add(trimmed);
            }
        }
        return models;
    }

    private ByokResolution buildSingleModelByok(ByokResolution base, String textModel, String visualModel) {
        AIProperties bp = base.props();
        AIProperties.Provider p = new AIProperties.Provider(
                bp.provider().apiKey(),
                bp.provider().baseUrl(),
                textModel,
                textModel,
                bp.provider().ocrPromptResource(),
                bp.provider().connectTimeout(),
                bp.provider().readTimeout(),
                bp.provider().understandingTemperature());
        int visualMaxTokens = "gemini".equalsIgnoreCase(bp.visual().provider())
                ? Math.max(bp.visual().maxCompletionTokens(), 65536)
                : bp.visual().maxCompletionTokens();
        AIProperties.Visual v = new AIProperties.Visual(
                bp.visual().apiKey(),
                bp.visual().provider(),
                bp.visual().baseUrl(),
                visualModel,
                bp.visual().temperature(),
                bp.visual().readTimeout(),
                bp.visual().strictStructuredOutput(),
                bp.visual().supportsResponseFormat(),
                visualMaxTokens,
                bp.visual().reasoningEffort());
        AIProperties singleProps = new AIProperties(p, v);
        AIClient singleClient = new AIClient(singleProps, jev, json);
        if (quotaService != null) singleClient.setUsageMeter(quotaService);
        return new ByokResolution(singleClient, singleProps);
    }

    private static boolean shouldFallbackSandboxModel(ApiException ex) {
        String msg = String.valueOf(ex.getMessage());
        if (msg.contains("HTTP 401") || msg.contains("HTTP 403")) return false;
        return msg.contains("HTTP 404") || msg.contains("HTTP 400") || msg.contains("HTTP 429")
                || msg.contains("HTTP 500") || msg.contains("HTTP 502")
                || msg.contains("HTTP 503") || msg.contains("HTTP 504")
                || msg.contains("Không thể hoàn tất yêu cầu AI")
                || msg.contains("Dữ liệu cảnh minh họa của AI không hợp lệ")
                || msg.contains("Cảnh minh họa AI chưa được tạo đầy đủ")
                || (msg.contains("Kết quả phân tích") && msg.contains("không hợp lệ"));
    }

    /** Reviewer sandbox: analyze a description strictly within a single pinned topic (draft or approved), without routing or recording production law gaps. */
    public ObjectNode sandboxUnderstand(SchemaVersion pinned, String description) {
        if (description == null || description.isBlank()) {
            throw ApiException.badRequest("Vui lòng nhập mô tả mô phỏng để thử nghiệm");
        }
        if (description.length() > jev.maximumQueryCharacters()) {
            throw ApiException.badRequest("Mô tả mô phỏng vượt quá giới hạn độ dài");
        }
        String sessionId = UUID.randomUUID().toString();
        ByokResolution baseByok = requireReviewerByok();
        java.util.List<String> models = parseModelChain(baseByok.props().provider().textModel());
        String visualPrimary = parseModelChain(baseByok.props().visual().model()).stream().findFirst().orElse(baseByok.props().visual().model());
        String providerName = inferProviderName(baseByok.props().provider().baseUrl(), baseByok.props().visual().provider());

        ApiException lastError = null;
        java.util.List<String> attemptReasons = new java.util.ArrayList<>();
        for (int i = 0; i < models.size(); i++) {
            String candidateModel = models.get(i);
            ByokResolution single = buildSingleModelByok(baseByok, candidateModel, visualPrimary);
            pinnedCatalogue.set(singleTopicCatalogue(pinned));
            pinnedClient.set(single.client());
            if (quotaService != null) {
                quotaService.beginInternalScope(pinned.getSchemaId(), pinned.getVersion(), "SANDBOX_", providerName, candidateModel);
            }
            try {
                JsonNode answer0 = askModel(description, pinned, null);
                ObjectNode response = answer0.deepCopy();
                if (!response.hasNonNull(STAGE))
                    response.set(STAGE, response.path(STATUS).deepCopy());
                response.put(SESSION_ID, sessionId);
                response.put(SCHEMA_ID, pinned.getSchemaId());
                response.put(TOPIC, pinned.getTopic());
                response.put(SCHEMA_VERSION, pinned.getVersion());
                response.put(DESCRIPTION, description);
                response.put("sandbox", true);
                response.put("usedModel", candidateModel);
                if (!EXPLAIN_STAGE.equals(stageOf(response))) {
                    return attachSandboxUsage(response);
                }
                if (!response.path(SIMULATION_SPEC).isObject())
                    throw ApiException.upstream("Kết quả phân tích mô phỏng của AI không hợp lệ");
                ObjectNode computed = settleModel(description, pinned, response);
                ObjectNode spec = (ObjectNode) response.path(SIMULATION_SPEC);
                spec.put(SCHEMA_ID, pinned.getSchemaId());
                spec.put(TOPIC, pinned.getTopic());
                spec.put(TOPIC_VERSION, pinned.getVersion());
                String status = computed.path(VALIDATION).path(STATUS).asText();
                String coverage = switch (status) {
                    case FreeModel.VERIFIED -> "COMPLETE";
                    case FreeModel.ILLUSTRATIVE -> "NONE";
                    default -> "PARTIAL";
                };
                spec.put("physicsCoverage", coverage);
                ((ObjectNode) computed.path(VALIDATION)).put(TOPIC_VERSION, pinned.getVersion());
                response.set(VALIDATION, computed.path(VALIDATION));
                response.put(PLAN_SIGNATURE, signPlan(response, true));
                response.set("formulas", this.models.formulas(spec));
                return attachSandboxUsage(response);
            } catch (ApiException ex) {
                attemptReasons.add(candidateModel + ": " + shortSandboxReason(ex));
                lastError = translateSandboxAiError(ex, candidateModel, "phân tích đề");
                if (i + 1 < models.size() && shouldFallbackSandboxModel(ex)) {
                    log.warn("Sandbox understand model {} failed ({}); falling back to {}", candidateModel, ex.getMessage(), models.get(i + 1));
                    continue;
                }
                if (attemptReasons.size() > 1) {
                    throw ApiException.upstream("Đã thử lần lượt từ trái sang phải nhưng tất cả model đọc đề đều lỗi: "
                            + String.join(" → ", attemptReasons) + ". Hãy thử lại hoặc kiểm tra lại danh sách model trong mục “Token AI nội bộ”.");
                }
                throw lastError;
            } catch (RuntimeException ex) {
                log.warn("Sandbox understand unexpected failure on model {}: {}", candidateModel, ex.toString());
                attemptReasons.add(candidateModel + ": lỗi xử lý nội bộ");
                lastError = ApiException.upstream("Model “" + candidateModel + "” gặp lỗi khi phân tích đề. Hãy thử lại hoặc đổi model khác trong mục “Token AI nội bộ”.");
                if (i + 1 < models.size()) continue;
                if (attemptReasons.size() > 1) {
                    throw ApiException.upstream("Đã thử lần lượt từ trái sang phải nhưng tất cả model đọc đề đều lỗi: "
                            + String.join(" → ", attemptReasons) + ".");
                }
                throw lastError;
            } finally {
                pinnedCatalogue.remove();
                pinnedClient.remove();
                if (quotaService != null) {
                    quotaService.endInternalScope();
                }
            }
        }
        throw lastError != null ? lastError : ApiException.badRequest("Chưa cấu hình model đọc đề");
    }

    /** Reviewer sandbox: generate a preview simulation strictly within a single pinned topic (draft or approved). */
    public ObjectNode sandboxGenerate(SchemaVersion pinned, JsonNode request) {
        requireSignedPlan(request);
        ByokResolution baseByok = requireReviewerByok();
        java.util.List<String> models = parseModelChain(baseByok.props().visual().model());
        String textPrimary = parseModelChain(baseByok.props().provider().textModel()).stream().findFirst().orElse(baseByok.props().provider().textModel());
        String providerName = inferProviderName(baseByok.props().visual().baseUrl(), baseByok.props().visual().provider());

        ApiException lastError = null;
        java.util.List<String> attemptReasons = new java.util.ArrayList<>();
        for (int i = 0; i < models.size(); i++) {
            String candidateModel = models.get(i);
            ByokResolution single = buildSingleModelByok(baseByok, textPrimary, candidateModel);
            pinnedCatalogue.set(singleTopicCatalogue(pinned));
            pinnedClient.set(single.client());
            if (quotaService != null) {
                quotaService.beginInternalScope(pinned.getSchemaId(), pinned.getVersion(), "SANDBOX_", providerName, candidateModel);
            }
            try {
                ObjectNode response = generateForSchema(request, pinned);
                response.put("sandbox", true);
                response.put("usedModel", candidateModel);
                return attachSandboxUsage(response);
            } catch (ApiException ex) {
                attemptReasons.add(candidateModel + ": " + shortSandboxReason(ex));
                lastError = translateSandboxAiError(ex, candidateModel, "dựng mô phỏng");
                if (i + 1 < models.size() && shouldFallbackSandboxModel(ex)) {
                    log.warn("Sandbox generate model {} failed ({}); falling back to {}", candidateModel, ex.getMessage(), models.get(i + 1));
                    continue;
                }
                if (attemptReasons.size() > 1) {
                    throw ApiException.upstream("Đã thử lần lượt từ trái sang phải nhưng tất cả model dựng mô phỏng đều lỗi: "
                            + String.join(" → ", attemptReasons) + ". Hãy thử lại hoặc kiểm tra lại danh sách model trong mục “Token AI nội bộ”.");
                }
                throw lastError;
            } catch (RuntimeException ex) {
                log.warn("Sandbox generate unexpected failure on model {}: {}", candidateModel, ex.toString());
                attemptReasons.add(candidateModel + ": lỗi xử lý nội bộ");
                lastError = ApiException.upstream("Model “" + candidateModel + "” gặp lỗi khi dựng mô phỏng. Hãy thử lại hoặc đổi model khác trong mục “Token AI nội bộ”.");
                if (i + 1 < models.size()) continue;
                if (attemptReasons.size() > 1) {
                    throw ApiException.upstream("Đã thử lần lượt từ trái sang phải nhưng tất cả model dựng mô phỏng đều lỗi: "
                            + String.join(" → ", attemptReasons) + ".");
                }
                throw lastError;
            } finally {
                pinnedCatalogue.remove();
                pinnedClient.remove();
                if (quotaService != null) {
                    quotaService.endInternalScope();
                }
            }
        }
        throw lastError != null ? lastError : ApiException.badRequest("Chưa cấu hình model dựng mô phỏng");
    }

    private static final String TOPIC_EXTRACT_PROMPT = """
            You are a Vietnamese high-school physics curriculum expert assisting a reviewer in authoring a PhysLive topic pack.
            Given source material (notes, textbook excerpt, syllabus, or OCR text) and optionally the current topic state,
            extract ONLY NEW or complementary physics topic metadata, objects, quantities, roles, laws, and limitations.
            Do NOT repeat items that already exist in currentState.
            Return ONLY a valid JSON object matching this exact structure (omit or leave arrays empty if not mentioned):
            {
              "name": "Vietnamese topic name (only if currentState.name is empty)",
              "topic": "UPPER_SNAKE_CASE group (only if currentState.topic is empty)",
              "grade": "10 or 11 or 12 (only if clear from source and currentState.grade is empty)",
              "description": "Concise Vietnamese summary of phenomena in this topic (only if currentState.description is empty)",
              "objectTypes": [
                { "label": "Vietnamese display name", "description": "Short examples", "type": "snake_case_code" }
              ],
              "quantityDefinitions": [
                { "label": "Vietnamese name", "symbol": "v0", "allowedUnits": ["m/s", "km/h"], "description": "Short Vietnamese meaning", "key": "snake_case_key" }
              ],
              "roles": {
                "snake_case_role": "Vietnamese description (of, axis)"
              },
              "laws": [
                {
                  "id": "snake_case_law_id",
                  "title": "Vietnamese law title",
                  "curriculum": "Lesson or section name in Vietnamese",
                  "scope": ["of"],
                  "formula": "Plain ASCII algebraic equation using =, +, -, *, /, ^, sqrt(), sin(), cos(), abs() e.g. F = m * a",
                  "bind": {
                    "F": { "role": "force" },
                    "m": { "role": "mass" },
                    "a": { "role": "acceleration" }
                  }
                }
              ],
              "limitations": ["Vietnamese limitation line"]
            }
            Rules:
            - "roles" is the topic's "Danh mục đại lượng của chủ đề" (the canonical quantity catalogue used for law verification and shown in the topic's quantity list).
            - Whenever the source material or user request mentions/adds a physics quantity (e.g. "quãng đường đi được", "tốc độ trung bình", "chu kì", ...) that does NOT already exist with that exact physical meaning in currentState.roles, ALWAYS add a new entry in "roles" with a clear snake_case key and Vietnamese description (e.g. "path_length": "quãng đường đi được của vật, luôn không âm (of)"), AND bind the law symbol to that new role instead of reusing an unrelated existing role (for example, do NOT reuse "distance" — distance between two interacting bodies — for "quãng đường đi được").
            - Every symbol used in a law's "formula" MUST be declared in its "bind" map (except pure numeric constants).
            - Every role referenced in "bind" MUST either already exist in currentState.roles with the same meaning OR be declared in "roles".
            - Use plain ASCII identifiers for "type", "key", "id", "role", and "formula" symbols.
            - Keep descriptions concise and accurate to Vietnamese THPT Physics curriculum.
            """;

    private static final String TOPIC_BATCH_EXTRACT_PROMPT = """
            You are a Vietnamese high-school physics curriculum expert assisting a reviewer in creating PhysLive topic packs from a book, textbook chapter, or document.
            Analyze the source material and extract ALL distinct physics topics/chapters found in it (1 topic if the material covers 1 topic, or multiple topics if it covers multiple chapters/lessons).
            Return ONLY a valid JSON object matching this exact structure:
            {
              "topics": [
                {
                  "name": "Vietnamese topic name (e.g. Động học, Dao động điều hòa)",
                  "topic": "UPPER_SNAKE_CASE group (e.g. KINEMATICS, OSCILLATIONS)",
                  "grade": "10 or 11 or 12 (if clear from source, else empty string)",
                  "description": "Concise Vietnamese summary of phenomena in this topic",
                  "objectTypes": [
                    { "label": "Vietnamese display name", "description": "Short examples", "type": "snake_case_code" }
                  ],
                  "quantityDefinitions": [
                    { "label": "Vietnamese name", "symbol": "v0", "allowedUnits": ["m/s", "km/h"], "description": "Short Vietnamese meaning", "key": "snake_case_key" }
                  ],
                  "roles": {
                    "snake_case_role": "Vietnamese description (of, axis)"
                  },
                  "laws": [
                    {
                      "id": "snake_case_law_id",
                      "title": "Vietnamese law title",
                      "curriculum": "Lesson or section name in Vietnamese",
                      "scope": ["of"],
                      "formula": "Plain ASCII algebraic equation using =, +, -, *, /, ^, sqrt(), sin(), cos(), abs() e.g. F = m * a",
                      "bind": {
                        "F": { "role": "force" },
                        "m": { "role": "mass" },
                        "a": { "role": "acceleration" }
                      }
                    }
                  ],
                  "limitations": ["Vietnamese limitation line"]
                }
              ]
            }
            Rules:
            - "roles" is each topic's "Danh mục đại lượng của chủ đề". Declare every physics quantity used in the topic's laws in "roles" with clear Vietnamese descriptions.
            - Every symbol used in a law's "formula" MUST be declared in its "bind" map (except pure numeric constants).
            - Use plain ASCII identifiers for "type", "key", "id", "role", and "formula" symbols.
            - Keep descriptions concise and accurate to Vietnamese THPT Physics curriculum.
            """;

    /** Reviewer AI assistant: extract topic metadata, objects, quantities, roles, and laws from uploaded file/text using personal BYOK key. */
    public ObjectNode sandboxExtractTopic(
            String schemaId, String schemaVersion, String documentText,
            byte[] imageBytes, String imageMediaType, JsonNode currentState) {
        return sandboxExtractTopic(schemaId, schemaVersion, documentText, imageBytes, imageMediaType, currentState, false);
    }

    public ObjectNode sandboxExtractTopic(
            String schemaId, String schemaVersion, String documentText,
            byte[] imageBytes, String imageMediaType, JsonNode currentState, boolean multiTopic) {
        boolean hasText = documentText != null && !documentText.isBlank();
        boolean hasImage = imageBytes != null && imageBytes.length > 0;
        if (!hasText && !hasImage) {
            throw ApiException.badRequest("Vui lòng tải lên tệp tài liệu/ảnh hoặc nhập nội dung vật lý để AI trích xuất.");
        }
        ByokResolution baseByok = requireReviewerByok();
        java.util.List<String> models = parseModelChain(baseByok.props().provider().textModel());
        String visualPrimary = parseModelChain(baseByok.props().visual().model()).stream().findFirst().orElse(baseByok.props().visual().model());
        String providerName = inferProviderName(baseByok.props().provider().baseUrl(), baseByok.props().visual().provider());
        String sid = schemaId == null || schemaId.isBlank() ? "draft_topic" : schemaId.trim();
        String ver = schemaVersion == null || schemaVersion.isBlank() ? "draft" : schemaVersion.trim();

        ApiException lastError = null;
        java.util.List<String> attemptReasons = new java.util.ArrayList<>();
        for (int i = 0; i < models.size(); i++) {
            String candidateModel = models.get(i);
            ByokResolution single = buildSingleModelByok(baseByok, candidateModel, visualPrimary);
            pinnedClient.set(single.client());
            if (quotaService != null) {
                quotaService.beginInternalScope(sid, ver, "SANDBOX_EXTRACT_", providerName, candidateModel);
            }
            try {
                StringBuilder combined = new StringBuilder();
                if (hasText) combined.append(documentText.trim());
                if (hasImage) {
                    JsonNode ocr = activeClient().transcribe(imageBytes, imageMediaType,
                            "Trích xuất toàn bộ nội dung kiến thức vật lý, đại lượng, đơn vị, đối tượng và công thức định luật từ ảnh này.",
                            () -> "Transcribe all Vietnamese physics text, quantities, units, and formulas from the image accurately. Return JSON: {\"text\": \"...\"}");
                    String ocrText = ocr.path("text").asText("").trim();
                    if (!ocrText.isEmpty()) {
                        if (!combined.isEmpty()) combined.append("\n\n--- Nội dung đọc từ ảnh ---\n");
                        combined.append(ocrText);
                    }
                }
                String source = combined.toString().trim();
                if (source.isEmpty()) {
                    throw ApiException.badRequest("Không đọc được nội dung văn bản từ tệp/ảnh đã tải lên.");
                }
                if (source.length() > 30000) {
                    source = source.substring(0, 30000);
                }
                ObjectNode input = json.createObjectNode();
                input.put("sourceContent", source);
                if (currentState != null && currentState.isObject()) {
                    input.set("currentState", currentState);
                }
                JsonNode extracted = activeClient().text(input, () -> multiTopic ? TOPIC_BATCH_EXTRACT_PROMPT : TOPIC_EXTRACT_PROMPT);
                if (extracted == null || !extracted.isObject()) {
                    throw ApiException.upstream("Kết quả phân tích tài liệu của AI không hợp lệ");
                }
                ObjectNode response = json.createObjectNode();
                response.set("extracted", extracted);
                response.put("usedModel", candidateModel);
                return attachSandboxUsage(response);
            } catch (ApiException ex) {
                attemptReasons.add(candidateModel + ": " + shortSandboxReason(ex));
                lastError = translateSandboxAiError(ex, candidateModel, "trích xuất tài liệu");
                if (i + 1 < models.size() && shouldFallbackSandboxModel(ex)) {
                    log.warn("Sandbox extract model {} failed ({}); falling back to {}", candidateModel, ex.getMessage(), models.get(i + 1));
                    continue;
                }
                if (attemptReasons.size() > 1) {
                    throw ApiException.upstream("Đã thử lần lượt từ trái sang phải nhưng tất cả model trích xuất đều lỗi: "
                            + String.join(" → ", attemptReasons) + ".");
                }
                throw lastError;
            } catch (RuntimeException ex) {
                log.warn("Sandbox extract unexpected failure on model {}: {}", candidateModel, ex.toString());
                attemptReasons.add(candidateModel + ": lỗi xử lý nội bộ");
                lastError = ApiException.upstream("Model “" + candidateModel + "” gặp lỗi khi trích xuất tài liệu. Hãy thử lại hoặc đổi model khác.");
                if (i + 1 < models.size()) continue;
                throw lastError;
            } finally {
                pinnedClient.remove();
                if (quotaService != null) {
                    quotaService.endInternalScope();
                }
            }
        }
        throw lastError != null ? lastError : ApiException.badRequest("Chưa cấu hình model đọc đề");
    }

    private static String shortSandboxReason(ApiException ex) {
        String msg = String.valueOf(ex.getMessage());
        if (msg.contains("HTTP 503")) return "quá tải (503)";
        if (msg.contains("HTTP 429")) return "hết lượt gọi (429)";
        if (msg.contains("HTTP 404")) return "không tồn tại (404)";
        if (msg.contains("HTTP 401") || msg.contains("HTTP 403")) return "sai API key/quyền (401/403)";
        if (msg.contains("HTTP 400")) return "không hỗ trợ (400)";
        if (msg.contains("Dữ liệu cảnh minh họa của AI không hợp lệ")) return "JSON mô phỏng không hợp lệ";
        if (msg.contains("Cảnh minh họa AI chưa được tạo đầy đủ")) return "bị cắt giữa chừng (MAX_TOKENS)";
        if (msg.contains("Không thể hoàn tất yêu cầu AI")) return "timeout/lỗi mạng";
        return msg;
    }

    private static ApiException translateSandboxAiError(ApiException ex, String model, String stepLabel) {
        String msg = String.valueOf(ex.getMessage());
        String primaryModel = model == null ? "" : model.split(",")[0].trim();
        if (msg.contains("HTTP 404")) {
            return ApiException.badRequest("Model “" + primaryModel + "” không tồn tại hoặc không hỗ trợ " + stepLabel + " trên nhà cung cấp đã chọn. Vui lòng vào mục “Token AI nội bộ” để đổi sang model phù hợp.");
        }
        if (msg.contains("HTTP 401") || msg.contains("HTTP 403")) {
            return ApiException.badRequest("API Key cá nhân không hợp lệ, đã hết hạn hoặc không có quyền dùng model “" + primaryModel + "”. Vui lòng kiểm tra lại API Key trong mục “Token AI nội bộ”.");
        }
        if (msg.contains("HTTP 400")) {
            return ApiException.badRequest("Model “" + primaryModel + "” không phù hợp với yêu cầu " + stepLabel + " (HTTP 400). Vui lòng đổi sang model văn bản/đa phương thức khác trong mục “Token AI nội bộ”.");
        }
        if (msg.contains("HTTP 429")) {
            return ApiException.unavailable("API Key cá nhân đã vượt giới hạn lượt gọi (HTTP 429) với model “" + primaryModel + "”. Hãy đợi ít phút hoặc cấu hình thêm model dự phòng cách nhau bằng dấu phẩy.");
        }
        if (msg.contains("HTTP 503")) {
            return ApiException.unavailable("Model “" + primaryModel + "” đang tạm quá tải trên máy chủ nhà cung cấp (HTTP 503). Hãy thử lại sau hoặc thêm model dự phòng trong mục “Token AI nội bộ”.");
        }
        if (msg.contains("Dữ liệu cảnh minh họa của AI không hợp lệ")) {
            return ApiException.upstream("AI đã đọc được đề nhưng ở bước dựng đồ họa, model “" + primaryModel + "” trả về JSON không đúng cấu trúc mô phỏng (hoặc bị cắt giữa chừng). Hãy bấm “Dựng mô phỏng” thử lại, hoặc đổi sang model khác trong mục “Token AI nội bộ”.");
        }
        if (msg.contains("Kết quả phân tích") && msg.contains("không hợp lệ")) {
            return ApiException.upstream("Model “" + primaryModel + "” trả về kết quả phân tích đề không đúng định dạng JSON yêu cầu. Hãy bấm “Tiếp tục” thử lại hoặc đổi Model đọc đề trong mục “Token AI nội bộ”.");
        }
        if (msg.contains("Cảnh minh họa AI chưa được tạo đầy đủ")) {
            return ApiException.upstream("Model “" + primaryModel + "” dựng mô phỏng bị cắt giữa chừng do hết giới hạn token đầu ra. Hãy rút gọn đề bài hoặc thử lại.");
        }
        return ex;
    }

    /** Reviewer sandbox: recompute physics timeline & validation for adjusted slider values within a single pinned topic (zero AI calls). */
    public ObjectNode sandboxCompute(SchemaVersion pinned, JsonNode simulationRequest, JsonNode sliderParameters) {
        pinnedCatalogue.set(singleTopicCatalogue(pinned));
        try {
            JsonNode sliders = sliderParameters != null && sliderParameters.isObject() ? sliderParameters : json.createObjectNode();
            ObjectNode reqCopy = simulationRequest.deepCopy();
            ObjectNode spec = reqCopy.path(SIMULATION_SPEC).isObject() ? (ObjectNode) reqCopy.path(SIMULATION_SPEC) : null;
            if (spec != null) {
                if (!spec.hasNonNull(DURATION_PARAMETER)) {
                    double baseDuration = spec.path(DURATION_SECONDS).asDouble(0);
                    if (baseDuration <= 0) {
                        baseDuration = spec.path(SOLVER_TIMELINE).path(DURATION_SECONDS).asDouble(0);
                    }
                    if (baseDuration > 0) {
                        for (JsonNode p : spec.path(PARAMETERS)) {
                            String pName = p.path("name").asText("");
                            String unit = p.path("unit").asText("");
                            if (pName.isEmpty() || !equations.sameQuantity(unit, "s")) continue;
                            double defaultSec = equations.convert(p.path(VALUE).asDouble(0), unit, "s");
                            if (Math.abs(defaultSec - baseDuration) <= Math.max(1.0, baseDuration * 0.01)) {
                                spec.put(DURATION_PARAMETER, pName);
                                break;
                            }
                        }
                    }
                }
                String durParam = spec.path(DURATION_PARAMETER).asText("");
                // Validate and selectively widen parameter bounds for reviewer manual inputs:
                // - Duration parameter must be strictly > 0.
                // - Non-negative physical parameters (min >= 0) cannot be widened below 0.
                // - Upper bound (max) is widened freely for stress-testing, within physical limits.
                for (JsonNode p : spec.path(PARAMETERS)) {
                    if (!(p instanceof ObjectNode pNode)) continue;
                    String pName = pNode.path("name").asText("");
                    if (pName.isEmpty() || !sliders.has(pName)) continue;
                    double sliderVal = sliders.path(pName).asDouble(Double.NaN);
                    String pLabel = pNode.path(LABEL).asText(pName);
                    String pUnit = pNode.path("unit").asText("");
                    String unitSuffix = pUnit.isBlank() ? "" : " " + pUnit;
                    if (!Double.isFinite(sliderVal)) {
                        throw ApiException.unprocessable("Giá trị của “" + pLabel + "” không hợp lệ.");
                    }
                    if (!durParam.isEmpty() && durParam.equals(pName) && sliderVal <= 0) {
                        throw ApiException.unprocessable("“" + pLabel + "” phải lớn hơn 0" + unitSuffix + ".");
                    }
                    double origMin = pNode.has("min") ? pNode.path("min").asDouble(-Double.MAX_VALUE) : -Double.MAX_VALUE;
                    if (origMin >= 0 && sliderVal < 0) {
                        throw ApiException.unprocessable("“" + pLabel + "” không được âm (tối thiểu " + origMin + unitSuffix + ").");
                    }
                    if (pNode.has("min") && sliderVal < origMin) {
                        pNode.put("min", sliderVal);
                    }
                    if (pNode.has("max") && sliderVal > pNode.path("max").asDouble()) {
                        pNode.put("max", sliderVal);
                    }
                }
            }
            ObjectNode computed = solve(reqCopy, pinned, sliders);
            JsonNode effectiveSpec = reqCopy.path(SIMULATION_SPEC);
            ObjectNode fieldMeta = written(effectiveSpec) ? models.fieldMeta(effectiveSpec) : solverFieldMeta(definition(reqCopy, pinned), effectiveSpec);
            ObjectNode result = json.createObjectNode();
            result.set(SOLVER_TIMELINE, computed.path(SOLVER_TIMELINE));
            result.set(VALIDATION, computed.path(VALIDATION));
            result.set(PRESENTATION, TeacherSimulationPresentation.create((ObjectNode) computed.path(SOLVER_TIMELINE), effectiveSpec, perMember(fieldMeta), sliders));
            return result;
        } finally {
            pinnedCatalogue.remove();
        }
    }

    private ObjectNode attachSandboxUsage(ObjectNode response) {
        if (quotaService != null) {
            var usage = quotaService.endInternalScope();
            ObjectNode u = response.putObject("sandboxUsage");
            u.put("tokens", usage.tokens());
            u.put("calls", usage.calls());
        }
        return response;
    }

    private ObjectNode singleTopicCatalogue(SchemaVersion schema) {
        java.util.List<JsonNode> one = new java.util.ArrayList<>();
        if (schema.getDefinition() != null && schema.getDefinition().path(LAW_CATALOGUE).isObject()) {
            one.add(schema.getDefinition().path(LAW_CATALOGUE));
        }
        return LawChecks.merge(json, one);
    }

    private ObjectNode generateForSchema(JsonNode request, SchemaVersion schema) {
        JsonNode brief = request.path(SIMULATION_SPEC);
        boolean written = written(brief);
        JsonNode definition = written ? context(schema) : definition(request, schema);
        ObjectNode computed = solve(request, schema, json.createObjectNode());
        ObjectNode fieldMeta = written ? models.fieldMeta(brief) : solverFieldMeta(definition, brief);
        ObjectNode input = completeVisualInput(json, request, definition, fieldMeta, computed);
        JsonNode diagnostics = request.path(RENDER_DIAGNOSTICS);
        if (!diagnostics.isMissingNode()) {
            if (!diagnostics.path("code").isTextual() || !diagnostics.path(MESSAGE).isTextual()
                    || diagnostics.path("code").asText().length() > 3 * maxProgramCharacters
                    || diagnostics.path(MESSAGE).asText().length() > 4000)
                throw ApiException.badRequest("Thông tin chẩn đoán hiển thị không hợp lệ");
            input.set(RENDER_DIAGNOSTICS, diagnostics);
        }
        JsonNode program = activeClient().visual(input, resource("prompts/simulation-visual-system.txt"),
                jsonResource("prompts/simulation-response-schema.json")).path(VISUAL_PROGRAM);
        asExpression(program);
        setPlaybackRate(program, computed.path(SOLVER_TIMELINE).path(DURATION_SECONDS).asDouble());
        // The LLM owns the presentation. The frontend executes its lifecycle without assembling or correcting a scene.
        requireVisualProgram(program, maxProgramCharacters);
        // A drawing that breaks a rule it was given goes back to its author once, with the rule named; what comes
        // back stands if it is a program at all, so this never keeps a teacher from a simulation.
        java.util.List<String> slips = drawingSlips(program.path("code").asText(), brief, computed.path(SOLVER_TIMELINE));
        if (!slips.isEmpty() && diagnostics.isMissingNode()) {
            log.info("VISUAL_REPAIR slips={}", slips);
            try {
                ObjectNode again = input.deepCopy();
                again.putObject(RENDER_DIAGNOSTICS).put("code", program.path("code").asText()).put(MESSAGE, String.join(" ", slips));
                JsonNode repaired = activeClient().visual(again, resource("prompts/simulation-visual-system.txt"),
                        jsonResource("prompts/simulation-response-schema.json")).path(VISUAL_PROGRAM);
                asExpression(repaired);
                setPlaybackRate(repaired, computed.path(SOLVER_TIMELINE).path(DURATION_SECONDS).asDouble());
                requireVisualProgram(repaired, maxProgramCharacters);
                if (drawingSlips(repaired.path("code").asText(), brief, computed.path(SOLVER_TIMELINE)).size() < slips.size())
                    program = repaired;
            } catch (RuntimeException unavailable) {
                log.warn("VISUAL_REPAIR_UNAVAILABLE {}", unavailable.getMessage());
            }
        }
        ObjectNode spec = (ObjectNode) brief.deepCopy();
        spec.remove("scene");
        spec.set(VISUAL_PROGRAM, program);
        spec.set(SOLVER_TIMELINE, computed.path(SOLVER_TIMELINE));
        spec.set(SOLVER_FIELD_META, fieldMeta);
        if (program.path("design").isObject())
            spec.set("visualDesign", program.path("design"));
        spec.put("runtimeKind", "SVG_PIXI");
        ObjectNode response = json.createObjectNode();
        response.put(SESSION_ID, request.path(SESSION_ID).asText(UUID.randomUUID().toString()));
        response.put(STAGE, "SIMULATION");
        response.put(SCHEMA_ID, schema.getSchemaId());
        response.put(SCHEMA_VERSION, schema.getVersion());
        response.put(DESCRIPTION, request.path(DESCRIPTION).asText());
        response.set(PLAN_SIGNATURE, request.path(PLAN_SIGNATURE));
        response.set(PARAMETERS, spec.path(PARAMETERS));
        response.set(SIMULATION_SPEC, spec);
        response.set(VALIDATION, computed.path(VALIDATION));
        response.set(PRESENTATION, TeacherSimulationPresentation.create((ObjectNode) computed.path(SOLVER_TIMELINE), spec, perMember(fieldMeta), null));
        return response;
    }

    private static final String LAW_CHECKS = "lawChecks";
    private static final String SCREEN_SECONDS = "screenSeconds";
    private static final java.util.regex.Pattern LEGACY_DRAWING = java.util.regex.Pattern.compile("\\.(beginFill|endFill|drawCircle|drawRect|drawRoundedRect|drawEllipse|drawPolygon|lineStyle)\\s*\\(");
    private static final java.util.regex.Pattern BUILT_KEY = java.util.regex.Pattern.compile("\\$\\{[^}]*\\}\\.|[\"'`]\\s*\\+[^;\\n]*\\+\\s*[\"'`]\\.");

    /** What a drawing program does against the rules it was given, said the way its author can act on. */
    static java.util.List<String> drawingSlips(String code, JsonNode plan, JsonNode timeline) {
        java.util.List<String> slips = new java.util.ArrayList<>();
        java.util.Set<String> legacy = new java.util.TreeSet<>();
        java.util.regex.Matcher old = LEGACY_DRAWING.matcher(code);
        while (old.find()) legacy.add(old.group(1));
        if (!legacy.isEmpty()) slips.add("The code uses PixiJS calls that PixiJS 8 does not draw with (" + String.join(", ", legacy)
                + "). Use only the PixiJS 8 forms: graphics.circle(x,y,r).fill({color}), graphics.rect(x,y,w,h).fill({color}), graphics.moveTo(x,y).lineTo(x,y).stroke({color,width}).");
        if (com.example.backend.common.text.CodeText.mathOfTime(code))
            slips.add("The code works out a motion from the time itself (a sine, cosine or exponential of t). Every physical state must be read from frame.fields or api.sample(); the drawing never computes physics. If a value you need is not among the backend fields, draw only what is there.");
        if (java.util.regex.Pattern.compile("\\)\\s*\\.alpha\\s*\\(").matcher(code).find())
            slips.add("The code calls .alpha(...) as a method in a drawing chain; alpha is not a method there. Give the transparency in the fill or stroke itself: .fill({color, alpha: 0.3}).");
        if (!BUILT_KEY.matcher(code).find()) {
            String unread = unreadObjectsSlip(code, plan, timeline);
            if (unread != null) slips.add(unread);
        }
        return slips;
    }

    /**
     * Whatever changes along the run has values of its own; a drawing that never reads them shows it with another's
     * motion. What stays as it is (a resistor, a track) may be drawn without reading anything.
     */
    private static String unreadObjectsSlip(String code, JsonNode plan, JsonNode timeline) {
        java.util.Set<String> changing = new java.util.LinkedHashSet<>();
        JsonNode start = timeline.path(FRAMES).path(0).path(VALUES);
        for (JsonNode frame : timeline.path(FRAMES)) frame.path(VALUES).fields().forEachRemaining(value -> {
            int dot = value.getKey().indexOf('.');
            if (dot > 0 && !value.getValue().equals(start.path(value.getKey()))) changing.add(value.getKey().substring(0, dot));
        });
        java.util.List<String> unread = new java.util.ArrayList<>();
        for (JsonNode object : plan.path(OBJECTS)) {
            String id = object.path("id").asText();
            if (changing.contains(id) && !code.contains(id + ".")) unread.add(id + " (" + object.path(LABEL).asText(id) + ")");
        }
        if (unread.isEmpty() || unread.size() >= Math.max(1, changing.size())) return null;
        return "The code never reads the backend values of " + String.join(", ", unread)
                + ": each object must be drawn from its own fields in frame.fields (keys begin with its id and a dot) and its own sliders, never from another object's values.";
    }

    /**
     * The page runs the program as one function expression. A program wrapped in a Markdown fence, or followed by a
     * semicolon, is the same program and would only fail to parse there.
     */
    static void asExpression(JsonNode program) {
        if (!(program instanceof ObjectNode holder) || !program.path("code").isTextual()) return;
        String code = program.path("code").asText().strip();
        if (code.startsWith("```")) code = com.example.backend.common.text.CodeText.withoutClosingFence(
                com.example.backend.common.text.CodeText.withoutOpeningFence(code, c -> c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z')).strip();
        if (code.startsWith("export default ")) code = code.substring("export default ".length()).strip();
        // the program is one function: what follows its last bracket is no part of it
        code = code.substring(0, Math.max(code.lastIndexOf('}'), code.lastIndexOf(')')) + 1);
        holder.put("code", code);
    }

    /**
     * The author says how long the run lasts on screen; the rate of play follows from how long it really lasts. A rate
     * asked for directly is a ratio of two times that may be twenty orders of magnitude apart (an α particle passing a nucleus), and comes back as 1.
     */
    static void setPlaybackRate(JsonNode program, double duration) {
        if (!(program instanceof ObjectNode holder)) return;
        double onScreen = program.path(SCREEN_SECONDS).asDouble(Double.NaN);
        holder.remove(SCREEN_SECONDS);
        if (onScreen > 0) holder.put("playbackRate", duration / onScreen); else holder.remove("playbackRate");
    }

    static void requireVisualProgram(JsonNode program, int maxCharacters) {
        if (!program.path("code").isTextual() || program.path("code").asText().isBlank())
            throw ApiException.upstream("Mô phỏng được tạo chưa có mã hình minh họa");
        if (program.path("code").asText().length() > maxCharacters)
            throw ApiException.upstream("Mã hình minh họa được tạo vượt quá giới hạn tài nguyên");
        double rate = program.path("playbackRate").asDouble(Double.NaN);
        if (!program.path("playbackRate").isNumber() || !Double.isFinite(rate) || rate < 1e-30 || rate > 1e30)
            throw ApiException.upstream("Tỉ lệ thời gian hiển thị không hợp lệ");
    }

    public ObjectNode compute(JsonNode request) {
        requireSignedPlan(request);
        return computePlan(request);
    }

    /**
     * Recomputes a plan loaded from PhysLive's immutable run storage. Client JSON must never be passed here:
     * persisted plans are trusted even when an older deployment key produced their signature.
     */
    ObjectNode computeStored(JsonNode storedPlan, ObjectNode parameters) {
        ObjectNode request = storedPlan.deepCopy();
        request.set(PARAMETERS, parameters.deepCopy());
        return computePlan(request);
    }

    private ObjectNode computePlan(JsonNode request) {
        Rules rules = rules();
        SchemaVersion schema = recordedSchema(request, rules.approved());
        String key = computeKey(request, schema, rules);
        byte[] kept = key == null ? null : resultCache.get(key);
        if (kept != null) {
            try { return (ObjectNode) json.readTree(kept); } catch (java.io.IOException ignored) { /* solved again below */ }
        }
        JsonNode spec = request.path(SIMULATION_SPEC);
        ObjectNode result;
        try { result = solve(request, schema, request.path(PARAMETERS), rules); }
        catch (ApiException refused) {
            // the plan was solved at its own values before it was signed; what the solver says is for whoever writes equations
            if (!written(spec) || refused.getStatus() != HttpStatus.UNPROCESSABLE_ENTITY) throw refused;
            log.info("No run at these slider values: {}", refused.getMessage());
            throw ApiException.unprocessable("Với các giá trị đang chọn, mô phỏng này không tính được. Hãy chọn giá trị khác.");
        }
        JsonNode fieldMeta = written(spec) ? models.fieldMeta(spec) : solverFieldMeta(definition(request, schema, true), spec);
        result.set(PRESENTATION, TeacherSimulationPresentation.create((ObjectNode) result.path(SOLVER_TIMELINE), spec, perMember(fieldMeta), request.path(PARAMETERS)));
        if (key != null) {
            try { resultCache.put(key, json.writeValueAsBytes(result)); } catch (java.io.IOException ignored) { /* not kept */ }
        }
        return result;
    }

    /**
     * What decides a solved result: the signed plan, the topic version, the slider values and the approved laws it is
     * checked against. Null when results are not kept.
     */
    private String computeKey(JsonNode request, SchemaVersion schema, Rules rules) {
        if (resultCache == null || rules.approved() == null) return null;
        java.util.TreeMap<String, String> sliders = new java.util.TreeMap<>();
        request.path(PARAMETERS).fields().forEachRemaining(entry -> sliders.put(entry.getKey(), entry.getValue().asText()));
        try {
            var digest = java.security.MessageDigest.getInstance("SHA-256");
            // a reviewer's "no law needed" decision changes the verdict as much as a new catalogue does
            String waived = String.join(",", new java.util.TreeSet<>(rules.waived()));
            for (String part : java.util.List.of(schema.getSchemaId() + "@" + schema.getVersion(), rules.approved().mark() + "|" + waived, request.path(PLAN_SIGNATURE).asText(),
                    request.path(SIMULATION_SPEC).toString(), sliders.toString())) {
                digest.update(part.getBytes(StandardCharsets.UTF_8));
                digest.update((byte) 0);
            }
            return java.util.HexFormat.of().formatHex(digest.digest());
        } catch (java.security.NoSuchAlgorithmException impossible) {
            return null;
        }
    }

    /**
     * What a run is checked against, looked up once for a whole computation: each look is several round trips to the
     * database, and a student moving a slider waited for the same answers again and again.
     */
    private record Rules(Approved approved, ObjectNode catalogue, java.util.Set<String> waived) {}

    private Rules rules() {
        ObjectNode pinned = pinnedCatalogue.get();
        if (pinned != null) return new Rules(null, pinned, java.util.Set.of());
        Approved now = current();
        return new Rules(now, now == null ? mergedCatalogue() : now.catalogue(), waived());
    }

    /** The gaps a reviewer decided need no law. */
    private java.util.Set<String> waived() { return gaps == null ? java.util.Set.of() : gaps.dismissedKeys(); }

    /** The version a saved plan was verified with, even after that version was replaced; kept apart from those new plans may use. */
    private SchemaVersion recordedSchema(JsonNode request, Approved now) {
        String id = request.path(SCHEMA_ID).asText();
        String version = request.path(SCHEMA_VERSION).asText();
        if (now == null) return schemas.requireRecordedVersion(id, version);
        return now.versions().computeIfAbsent("recorded:" + id + "@" + version, ignored -> schemas.requireRecordedVersion(id, version));
    }

    /** The approved schemas as they are now: rebuilt only when their change mark moves. Null where no mark is kept. */
    private Approved current() {
        String mark = schemas.approvedFingerprint();
        if (mark == null) return null;
        Approved now = approved.get();
        if (now == null || !now.mark().equals(mark)) {
            now = new Approved(mark, mergedCatalogue(), new java.util.concurrent.ConcurrentHashMap<>());
            approved.set(now);
        }
        return now;
    }

    /** The description of a group's quantity ("hat[i].x") once for each member ("hat[0].x", "hat[1].x"…), as the timeline names them. */
    private ObjectNode perMember(JsonNode fieldMeta) {
        ObjectNode all = json.createObjectNode();
        fieldMeta.fields().forEachRemaining(entry -> {
            int members = entry.getValue().path("members").asInt(0);
            if (members < 2 || !entry.getKey().contains("[i]")) { all.set(entry.getKey(), entry.getValue()); return; }
            for (int i = 0; i < members; i++) {
                ObjectNode one = (ObjectNode) entry.getValue().deepCopy();
                one.put(PARTICIPANT_ID, one.path(PARTICIPANT_ID).asText() + "[" + i + "]");
                one.put(PARTICIPANT_LABEL, one.path(PARTICIPANT_LABEL).asText() + " " + (i + 1));
                all.set(entry.getKey().replace("[i]", "[" + i + "]"), one);
            }
        });
        return all;
    }

    public LibraryItemResponse save(SimulationRequests.Save request) {
        requireSignedPlan(request.simulation());
        SchemaVersion schema = selectedSchema(request.simulation());
        return storage.save(request, schema, solve(request.simulation(), schema, request.parameters()));
    }

    public ObjectNode openSaved(UUID id) {
        ObjectNode opened = storage.open(id);
        JsonNode spec = opened.path(SIMULATION_SPEC);
        // runs saved before checks carried their formula get it from today's catalogue, so every saved run shows its evidence
        JsonNode checks = opened.path(VALIDATION).path(LAW_CHECKS);
        if (checks.isArray() && !checks.isEmpty() && !checks.get(0).has("relation"))
            LawChecks.explain(checks, catalogue(), spec.path(MODEL).path("quantities"));
        if (spec.path(SOLVER_TIMELINE).path(FRAMES).isArray() && !spec.path(SOLVER_TIMELINE).path(FRAMES).isEmpty())
            opened.set(PRESENTATION, TeacherSimulationPresentation.create((ObjectNode) spec.path(SOLVER_TIMELINE), spec,
                    perMember(spec.path(SOLVER_FIELD_META)), opened.path("savedParameters").isObject() ? opened.path("savedParameters") : null));
        return opened;
    }

    public void updateSavedVisual(UUID id, ObjectNode generated) {
        requireSignedPlan(generated);
        storage.updateVisual(id, generated);
    }

    /** Applies the reviewers' "no law needed" decisions to a checked run, so new and saved runs read the same way. */
    private static void waive(ObjectNode computed, JsonNode spec, String schemaId, java.util.Set<String> waived) {
        if (computed.path(VALIDATION).isObject())
            ReviewerWaivers.apply((ObjectNode) computed.path(VALIDATION), spec, schemaId, waived);
    }

    /** True for a plan whose physics was written for its description; false for a plan saved when plans bound library laws. */
    private static boolean written(JsonNode spec) {
        return spec.path(MODEL).isObject();
    }

    /** Computes a signed plan with the given slider values and checks the run against the laws of every approved topic. */
    private ObjectNode solve(JsonNode request, SchemaVersion schema, JsonNode sliders) {
        return solve(request, schema, sliders, rules());
    }

    private ObjectNode solve(JsonNode request, SchemaVersion schema, JsonNode sliders, Rules rules) {
        JsonNode spec = request.path(SIMULATION_SPEC);
        ObjectNode result = written(spec) ? models.compute(rules.catalogue(), spec, sliders)
                : equations.compute(definition(request, schema), spec, sliders);
        if (written(spec)) waive(result, spec, schema.getSchemaId(), rules.waived());
        ((ObjectNode) result.path(VALIDATION)).put(TOPIC_VERSION, schema.getVersion());
        return result;
    }

    /**
     * The laws a run is checked against: those of every approved topic together. A description is routed to one
     * topic for its curriculum context, but nothing it describes is outside the reach of another topic's laws.
     */
    private ObjectNode catalogue() {
        ObjectNode pinned = pinnedCatalogue.get();
        if (pinned != null) return pinned;
        Approved now = current();
        return now == null ? mergedCatalogue() : now.catalogue();
    }

    private ObjectNode mergedCatalogue() {
        java.util.List<JsonNode> all = new java.util.ArrayList<>();
        for (SchemaVersion schema : schemas.approvedSchemas())
            if (schema.getDefinition().path(LAW_CATALOGUE).isObject())
                all.add(schema.getDefinition().path(LAW_CATALOGUE));
        return LawChecks.merge(json, all);
    }

    /** What the drawing model is told about the topic of a written plan: its place in the curriculum, not a law library. */
    private JsonNode context(SchemaVersion schema) {
        ObjectNode context = json.createObjectNode().put("name", schema.getName());
        JsonNode definition = schema.getDefinition();
        for (String field : java.util.List.of(GRADE, DESCRIPTION, CURRICULUM))
            if (definition.has(field))
                context.set(field, definition.get(field));
        return context;
    }

    private SchemaVersion selectedSchema(JsonNode request) {
        String id = request.path(SCHEMA_ID).asText();
        String version = request.path(SCHEMA_VERSION).asText();
        Approved now = current();
        if (now == null) return schemas.requireCurrentApproved(id, version);
        return now.versions().computeIfAbsent(id + "@" + version, ignored -> schemas.requireCurrentApproved(id, version));
    }

    /**
     * Plans saved before models were written per description: the library laws such a plan binds, from its own
     * topic and every further topic it names (simulationSpec.relatedSchemas).
     */
    private JsonNode definition(JsonNode request, SchemaVersion schema) {
        return definition(request, schema, false);
    }

    private JsonNode definition(JsonNode request, SchemaVersion schema, boolean recorded) {
        JsonNode related = request.path(SIMULATION_SPEC).path(RELATED_SCHEMAS);
        if (!related.isArray() || related.isEmpty())
            return schema.getDefinition();
        java.util.List<JsonNode> more = new java.util.ArrayList<>();
        for (JsonNode entry : related)
            more.add((recorded
                    ? schemas.requireRecordedVersion(entry.path(SCHEMA_ID).asText(), entry.path(SCHEMA_VERSION).asText())
                    : schemas.requireCurrentApproved(entry.path(SCHEMA_ID).asText(), entry.path(SCHEMA_VERSION).asText()))
                    .getDefinition());
        return merged(schema.getDefinition(), more);
    }

    /** One definition holding the laws and vocabulary of several topics; what the first topic defines stands. */
    static JsonNode merged(JsonNode primary, java.util.List<JsonNode> more) {
        if (more.isEmpty())
            return primary;
        ObjectNode all = primary.deepCopy();
        Map<String, String> identity = Map.of(CAPABILITIES, CAPABILITY_ID, "quantityDefinitions", "key", "objectTypes",
                "type", "unitCatalog", "symbol", "laws", "id");
        identity.forEach((list, key) -> {
            ArrayNode target = all.withArray(list);
            java.util.Set<String> present = new java.util.HashSet<>();
            target.forEach(item -> present.add(item.path(key).asText()));
            for (JsonNode definition : more)
                for (JsonNode item : definition.path(list))
                    if (present.add(item.path(key).asText()))
                        target.add(item.deepCopy());
        });
        return all;
    }

    /**
     * The plan's signature. What the learner watches is part of the confirmed plan
     * (the renderer checks the stage against it); plans signed before it was
     * (version 1) carry a signature without it.
     */
    private String signPlan(JsonNode request, boolean watched) {
        ObjectNode contract = json.createObjectNode();
        JsonNode spec = request.path(SIMULATION_SPEC);
        // a written plan is its model; what the server derives from it for the page is not part of the contract
        for (String field : written(spec) ? java.util.List.of(DURATION_SECONDS, DURATION_PARAMETER, PARAMETERS, OBJECTS, MODEL)
                : java.util.List.of(DURATION_SECONDS, DURATION_PARAMETER, PARAMETERS, "physicsModels", "physicsCoverage"))
            contract.set(field, spec.path(field));
        if (watched && spec.has(OBSERVABLES))
            contract.set(OBSERVABLES, spec.get(OBSERVABLES));
        // the further topics whose laws the plan uses; a plan made from one topic signs as before
        if (spec.path(RELATED_SCHEMAS).isArray() && !spec.path(RELATED_SCHEMAS).isEmpty())
            contract.set(RELATED_SCHEMAS, spec.get(RELATED_SCHEMAS));
        String payload = "physlive-simulation-plan-v" + (watched ? 2 : 1) + "\n" + request.path(SCHEMA_ID).asText() + "\n"
                + request.path(SCHEMA_VERSION).asText() + "\n" + request.path(DESCRIPTION).asText() + "\n"
                + schemas.compiledChecksum(contract);
        try {
            javax.crypto.Mac mac = javax.crypto.Mac.getInstance("HmacSHA256");
            mac.init(new javax.crypto.spec.SecretKeySpec(signingKey, "HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding()
                    .encodeToString(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.GeneralSecurityException ex) {
            throw new IllegalStateException("Cannot sign simulation plan", ex);
        }
    }

    private void requireSignedPlan(JsonNode request) {
        byte[] actual = request.path(PLAN_SIGNATURE).asText().getBytes(StandardCharsets.UTF_8);
        if (!java.security.MessageDigest.isEqual(signPlan(request, true).getBytes(StandardCharsets.UTF_8), actual)
                && !java.security.MessageDigest.isEqual(signPlan(request, false).getBytes(StandardCharsets.UTF_8), actual))
            throw ApiException
                    .conflict("Kế hoạch mô phỏng đã thay đổi. Vui lòng gửi lại mô tả đã sửa để phân tích trước");
    }

    public ObjectNode understandImage(byte[] imageBytes, String mediaType, String text) {
        if (imageBytes == null || imageBytes.length == 0 || imageBytes.length > upload.maxImageBytes()) {
            throw ApiException.badRequest("Ảnh trống hoặc vượt quá giới hạn dung lượng");
        }
        if (mediaType == null || !upload.allowedImageTypes().contains(mediaType.toLowerCase(java.util.Locale.ROOT))) {
            throw ApiException.unsupportedMedia("Định dạng ảnh không được hỗ trợ");
        }
        if (text != null && text.length() > jev.maximumQueryCharacters()) {
            throw ApiException.badRequest("Nội dung mô tả kèm ảnh quá dài");
        }
        JsonNode transcription = client.transcribe(imageBytes, mediaType, text, () -> {
            try {
                return new DefaultResourceLoader().getResource(ai.provider().ocrPromptResource())
                        .getContentAsString(StandardCharsets.UTF_8);
            } catch (IOException ex) {
                throw ApiException.upstream("Kết quả nhận dạng ảnh không hợp lệ");
            }
        });
        String recognized = transcription.path("text").asText("").trim();
        ObjectNode result = json.createObjectNode();
        result.put(SESSION_ID, UUID.randomUUID().toString());
        result.put(STAGE, recognized.isEmpty() ? "RECOGNITION_FAILED" : "RECOGNITION");
        result.put("recognizedText", recognized);
        result.put("displayText", recognized);
        result.put("sourceMode", "IMAGE");
        result.putNull("confidence");
        if (recognized.isEmpty())
            result.put(MESSAGE, "Không nhận diện được nội dung rõ ràng từ ảnh.");
        return result;
    }

    private JsonNode understand(String description, String sessionId) {
        if (description.length() > jev.maximumQueryCharacters()) {
            throw ApiException.badRequest("Mô tả mô phỏng vượt quá giới hạn độ dài");
        }
        var approvedSchemas = schemas.approvedSchemas();
        if (approvedSchemas.isEmpty()) {
            throw ApiException.unprocessable("Chưa có mô hình chủ đề được phê duyệt");
        }
        Map<String, SchemaVersion> byId = new LinkedHashMap<>();
        ObjectNode criteria = json.createObjectNode();
        // Reserve room for the JSON envelope/instructions; never spend more than
        // ROUTING_SUMMARY_MAX characters per topic even when the limit would allow it.
        int schemaTextBudget = Math.clamp(
                (jev.maximumPromptCharacters() - description.length() - 2048) / (approvedSchemas.size() + 1) - 64L, 0, ROUTING_SUMMARY_MAX);
        if (schemaTextBudget == 0) {
            throw ApiException.unprocessable("Mô tả quá dài để phân tích và chọn mô hình. Vui lòng rút gọn nội dung");
        }
        approvedSchemas.forEach(schema -> {
            byId.put(schema.getSchemaId(), schema);
            criteria.put(schema.getSchemaId(), schemaDescription(schema, schemaTextBudget));
        });
        criteria.put(NO_MATCH, "The description has no suitable physical topic among the available schemas.");

        ObjectNode question = json.createObjectNode();
        question.put("type", "choice");
        question.put("instructions",
                "Choose the one approved physics topic schema that best covers the physical laws and relationships described. Choose NO_MATCH when none is suitable.");
        question.set("criteria", criteria);
        ObjectNode questions = json.createObjectNode();
        questions.set("topic_schema", question);
        JsonNode answer = client.route(description, questions).path("topic_schema");
        String selectedId = answer.path("choice").asText("");
        double confidence = answer.path("confidence").asDouble(0);
        double margin = margin(answer.path("probabilities"), selectedId);
        SchemaVersion selected = byId.get(selectedId);
        // Topic schemas follow the curriculum strands and deliberately share
        // capabilities
        // (e.g. free fall is taught in both kinematics and dynamics), so a narrow
        // margin between
        // two real topics is not ambiguity. Only a narrow margin against NO_MATCH is.
        boolean ambiguousWithNoMatch = margin < jev.minimumMargin()
                && NO_MATCH.equals(runnerUp(answer.path("probabilities"), selectedId));
        if (selectedId.isBlank() || NO_MATCH.equals(selectedId) || selected == null
                || confidence < jev.minimumConfidence() || ambiguousWithNoMatch) {
            ObjectNode clarify = json.createObjectNode();
            clarify.put(SESSION_ID, sessionId);
            clarify.put(DESCRIPTION, description);
            clarify.put(STAGE, "CLARIFY");
            clarify.put("question",
                    "Thư viện hiện chưa có chủ đề vật lý nào khớp với mô tả này: hiện tượng có thể chưa được hỗ trợ, hoặc mô tả chưa nêu rõ hiện tượng. Bạn có thể mô tả lại hiện tượng hoặc quy luật muốn mô phỏng không?");
            clarify.put("schemaConfidence", confidence);
            return clarify;
        }

        JsonNode answer0 = askModel(description, selected, null);
        ObjectNode response = answer0.deepCopy();
        if (!response.hasNonNull(STAGE))
            response.set(STAGE, response.path(STATUS).deepCopy());
        response.put(SESSION_ID, sessionId);
        response.put(SCHEMA_ID, selected.getSchemaId());
        response.put(TOPIC, selected.getTopic());
        response.put(SCHEMA_VERSION, selected.getVersion());
        response.put(DESCRIPTION, description);
        if (!EXPLAIN_STAGE.equals(stageOf(response)))
            return response;
        if (!response.path(SIMULATION_SPEC).isObject())
            throw ApiException.upstream("Kết quả phân tích mô phỏng của AI không hợp lệ");
        ObjectNode computed = settleModel(description, selected, response);
        // the reviewers' list counts every gap met; the teacher's label leaves out what a reviewer decided needs no law
        JsonNode raw = computed.path(VALIDATION).deepCopy();
        waive(computed, response.path(SIMULATION_SPEC), selected.getSchemaId(), waived());
        ObjectNode spec = (ObjectNode) response.path(SIMULATION_SPEC);
        spec.put(SCHEMA_ID, selected.getSchemaId());
        spec.put(TOPIC, selected.getTopic());
        spec.put(TOPIC_VERSION, selected.getVersion());
        String status = computed.path(VALIDATION).path(STATUS).asText();
        String coverage = switch (status) {
            case FreeModel.VERIFIED -> "COMPLETE";
            case FreeModel.ILLUSTRATIVE -> "NONE";
            default -> "PARTIAL";
        };
        spec.put("physicsCoverage", coverage);
        ((ObjectNode) computed.path(VALIDATION)).put(TOPIC_VERSION, selected.getVersion());
        // What no law could check goes on the reviewers' list, and the teacher is told that it did.
        boolean open = status.equals(FreeModel.FLAGGED) || !computed.path(VALIDATION).path("uncheckedQuantities").isEmpty();
        if (gaps != null && gaps.recordGaps(selected.getSchemaId(), selected.getTopic(), description, spec, raw) > 0 && open) {
            ObjectNode checked = (ObjectNode) computed.path(VALIDATION);
            String notice = status.equals(FreeModel.FLAGGED)
                    ? "Trường hợp này đã được gửi cho bộ phận biên soạn xem lại định luật liên quan; bạn có thể diễn đạt lại mô tả rồi thử lại."
                    : "Phần chưa có định luật đối chiếu đã được gửi cho bộ phận biên soạn để bổ sung; mô phỏng vẫn dùng được.";
            checked.put("reviewNotice", notice);
            checked.put("verificationScope", checked.path("verificationScope").asText() + ". " + notice);
        }
        response.set(VALIDATION, computed.path(VALIDATION));
        response.put(PLAN_SIGNATURE, signPlan(response, true));
        response.set("formulas", models.formulas(spec));
        return response;
    }

    /** One attempt at a model: what the solver computed, and what the solver or the laws object to. */
    private record Attempt(ObjectNode spec, ObjectNode computed, java.util.List<String> problems) {
        /** How many quantities no law reached: one objection names them all, so its count alone hides an improvement. */
        int unchecked() {
            return computed.path(VALIDATION).path("uncheckedQuantities").size();
        }
    }

    private Attempt attempt(ObjectNode spec) {
        java.util.List<String> problems = new java.util.ArrayList<>();
        try {
            normalizePlan(spec);
            models.tidy(spec, catalogue());
            models.project(spec);
            ObjectNode computed = models.compute(catalogue(), spec, json.createObjectNode());
            requireStarted(computed);
            if (computed.path(VALIDATION).path(STATUS).asText().equals(FreeModel.FLAGGED))
                computed.path(VALIDATION).path("flags").forEach(flag -> problems.add(flag.asText()));
            if (computed.path(VALIDATION).path(FreeModel.END_NOT_REACHED).asBoolean())
                problems.add("Điều kiện dừng (until) hoặc duration của mô hình không xảy ra với các giá trị đã cho, nên lần chạy bị cắt khi hết durationSeconds. "
                        + "Xem lại: chuyển động có thật sự tới đó không (lực cản phải mất đi khi vật dừng, không kéo vật chạy ngược lại), đại lượng có vượt qua giá trị đó không "
                        + "(một độ lớn chỉ chạm 0 rồi tăng lại thì không vượt qua 0, hãy dùng một giá trị nhỏ hoặc thành phần có dấu); tình huống không có điểm dừng thì bỏ điều kiện này.");
            reportIdleObjects(spec, problems);
            reportStillMotion(spec, computed, problems);
            reportUnevenKinds(spec, problems);
            reportUncheckedChange(spec, computed, catalogue(), problems);
            reportStaticDistanceWhileMoving(spec, computed, problems);
            return new Attempt(spec, computed, problems);
        } catch (ApiException error) {
            problems.add(String.valueOf(error.getMessage()));
            return new Attempt(spec, null, problems);
        }
    }

    /**
     * An end that has already come when the run begins freezes its object where it starts (pendulums let go from rest
     * that stop "when their speed has fallen to almost nothing"), and no law is asked of what has stopped: there is no
     * run to show.
     */
    private static void requireStarted(JsonNode computed) {
        computed.path(SOLVER_TIMELINE).path("phases").fields().forEachRemaining(phase -> {
            if (phase.getValue().path("end").isNumber() && phase.getValue().path("end").asDouble() == 0)
                throw ApiException.unprocessable("Điều kiện dừng (until) của " + phase.getKey() + " đã thoả ngay lúc bắt đầu nên nó đứng yên suốt lần chạy. "
                        + "Điều kiện dừng phải là điều chỉ xảy ra sau khi vật đã chuyển động; chuyển động không có điểm dừng thì bỏ điều kiện này");
        });
    }

    /**
     * Catches a distance worked out as a speed times a plain number (10 for "10 hours"): it stands still while its
     * object moves. A distance that is not made from a speed may well be constant (an orbit's radius), and one that is
     * back where it began (an oscillation) has changed on the way.
     */
    private static void reportStaticDistanceWhileMoving(ObjectNode spec, ObjectNode computed, java.util.List<String> problems) {
        JsonNode frames = computed.path(SOLVER_TIMELINE).path(FRAMES);
        if (frames.size() < 2) return;
        java.util.Set<String> speeds = new java.util.HashSet<>();
        java.util.Set<String> movingObjects = new java.util.HashSet<>();
        for (JsonNode list : java.util.List.of(spec.path(PARAMETERS), spec.path(MODEL).path(KEY_CONSTANTS), spec.path(MODEL).path(QUANTITIES))) {
            for (JsonNode item : list) {
                if (!java.util.Set.of("velocity", "speed").contains(item.path("role").asText())) continue;
                speeds.add(item.path("id").asText(item.path("name").asText()));
                if (list == spec.path(MODEL).path(QUANTITIES) && !stands(frames, FreeModel.key(item), 0.0)) movingObjects.add(item.path("of").asText());
            }
        }
        java.util.List<String> staticDist = new java.util.ArrayList<>();
        for (JsonNode q : spec.path(MODEL).path(QUANTITIES)) {
            if (!java.util.Set.of("distance", "displacement").contains(q.path("role").asText()) || !movingObjects.contains(q.path("of").asText())) continue;
            String key = FreeModel.key(q);
            JsonNode first = frames.get(0).path(VALUES).path(key);
            if (first.isNumber() && stands(frames, key, first.asDouble()) && !java.util.Collections.disjoint(FreeModel.readsOf(q), speeds)) {
                staticDist.add("«" + q.path(LABEL).asText(q.path("id").asText()) + "»");
            }
        }
        if (!staticDist.isEmpty()) {
            problems.add("Đại lượng quãng đường/độ dịch chuyển " + String.join(", ", staticDist)
                    + " đang là hằng số không đổi theo thời gian dù vật đang chuyển động (thường do nhân nhầm vận tốc SI với con số chưa đổi đơn vị như 10 giờ thay vì 36000 s). "
                    + "Hãy viết đại lượng này thay đổi theo thời gian t (hệ SI, tính bằng giây), ví dụ initial=0 và rate=abs(vận tốc) hoặc tích phân tốc độ theo t.");
        }
    }

    /** Whether a result has this value in every frame. */
    private static boolean stands(JsonNode frames, String key, double value) {
        for (JsonNode frame : frames) if (Math.abs(frame.path(VALUES).path(key).asDouble(value) - value) > 1e-9 * Math.abs(value)) return false;
        return true;
    }

    /**
     * A thing the learner can set but of which nothing is computed is a model left unfinished: the drawing would then
     * have to invent its motion. The author is told; the model stands if nothing better comes. A field or a medium,
     * whose settings the equations of other things read, has done its part.
     */
    private static void reportIdleObjects(ObjectNode spec, java.util.List<String> problems) {
        java.util.Set<String> computedFor = new java.util.LinkedHashSet<>();
        spec.path(MODEL).path(QUANTITIES).forEach(quantity -> computedFor.add(quantity.path("of").asText("")));
        java.util.Set<String> read = FreeModel.namesRead(spec);
        java.util.List<String> idle = new java.util.ArrayList<>();
        for (JsonNode object : spec.path(OBJECTS)) {
            String id = object.path("id").asText();
            boolean set = false;
            boolean used = false;
            for (JsonNode parameter : spec.path(PARAMETERS)) {
                boolean own = parameter.path("of").asText("").equals(id);
                set |= own;
                used |= own && read.contains(parameter.path("name").asText());
            }
            if (set && !used && !computedFor.contains(id)) idle.add(id + " (" + object.path(LABEL).asText(id) + ")");
        }
        if (!idle.isEmpty()) problems.add("Mô hình chưa tính đại lượng nào cho " + String.join(", ", idle)
                + ": mỗi đối tượng cần các đại lượng của riêng nó (of = id của nó), tính từ thanh trượt của chính nó — ít nhất là vị trí hoặc góc theo thời gian và những gì mô tả muốn xem. Phần vẽ chỉ được dùng số liệu đã tính ở đây, không tự tính chuyển động.");
    }

    /**
     * Something has a velocity and yet nothing in the run changes: its position was left out, and the learner would
     * watch a still picture.
     */
    private static void reportStillMotion(ObjectNode spec, ObjectNode computed, java.util.List<String> problems) {
        JsonNode frames = computed.path(SOLVER_TIMELINE).path(FRAMES);
        boolean still = frames.size() > 1;
        for (int i = 1; still && i < frames.size(); i++) still = sameAsFirst(frames, i);
        java.util.List<String> moving = new java.util.ArrayList<>();
        if (still) {
            for (JsonNode quantity : spec.path(MODEL).path(QUANTITIES)) {
                if (quantity.path("role").asText().equals("velocity") && Math.abs(frames.get(0).path(VALUES).path(FreeModel.key(quantity)).asDouble()) > 0) moving.add(quantity.path("id").asText());
            }
        }
        if (!moving.isEmpty()) problems.add("Mô hình có vận tốc khác không (" + String.join(", ", moving) + ") nhưng không đại lượng nào thay đổi theo thời gian, nên mô phỏng sẽ đứng yên. "
                + "Thêm toạ độ của vật chuyển động theo từng trục (role position, initial là vị trí đầu, rate là vận tốc trên trục đó) và chọn durationSeconds đủ để thấy vật đi được một quãng.");
    }

    /** Whether every value of a frame equals the first frame's value of the same name. */
    private static boolean sameAsFirst(JsonNode frames, int i) {
        var values = frames.get(i).path(VALUES).fields();
        boolean same = true;
        while (same && values.hasNext()) {
            var value = values.next();
            same = Math.abs(value.getValue().asDouble() - frames.get(0).path(VALUES).path(value.getKey()).asDouble()) <= 1e-12;
        }
        return same;
    }

    /**
     * Things of one kind (their names differ only by a number) are modelled alike: the same sliders for each, and for
     * each what the learner watches or sees move on any of them. One written in full and the others in part is a model
     * left unfinished; a side result worked out for one alone (the charge through the first resistor), or what the
     * others do to one of them (the force on the third charge), is not.
     */
    private static void reportUnevenKinds(ObjectNode spec, java.util.List<String> problems) {
        java.util.Set<String> watched = new java.util.HashSet<>();
        spec.path(OBSERVABLES).forEach(observable -> watched.add(observable.path("quantity").asText()));
        java.util.Map<String, java.util.List<JsonNode>> kinds = new java.util.LinkedHashMap<>();
        for (JsonNode object : spec.path(OBJECTS))
            kinds.computeIfAbsent(object.path(LABEL).asText(object.path("id").asText()).replaceAll("\\d", "").trim().toLowerCase(), kind -> new java.util.ArrayList<>()).add(object);
        for (java.util.List<JsonNode> sameName : kinds.values()) {
            java.util.List<JsonNode> alike = sameName.stream().filter(object -> !isRemainder(spec, object.path("id").asText(), sameName)).toList();
            if (alike.size() < 2) continue;
            int sliders = 0;
            java.util.Map<String, String> wanted = new java.util.LinkedHashMap<>();
            java.util.Set<String> mutual = betweenThem(spec, alike);
            for (JsonNode object : alike) {
                String id = object.path("id").asText();
                sliders = Math.max(sliders, ownSliders(spec, id, false));
                for (JsonNode quantity : spec.path(MODEL).path(QUANTITIES)) {
                    boolean shown = watched.contains(quantity.path("id").asText()) || PLACES.contains(quantity.path("role").asText());
                    if (shown && !chart(quantity) && quantity.path("of").asText("").equals(id) && !mutual.contains(sort(quantity))) wanted.putIfAbsent(sort(quantity), quantity.path(LABEL).asText(quantity.path("id").asText()));
                }
            }
            java.util.List<String> less = new java.util.ArrayList<>();
            for (JsonNode object : alike) {
                String id = object.path("id").asText();
                java.util.Map<String, String> missing = new java.util.LinkedHashMap<>(wanted);
                for (JsonNode quantity : spec.path(MODEL).path(QUANTITIES)) if (quantity.path("of").asText("").equals(id)) missing.remove(sort(quantity));
                java.util.List<String> lacks = new java.util.ArrayList<>();
                int own = ownSliders(spec, id, true);
                if (own + atRest(spec, id, alike) < sliders) lacks.add(own + "/" + sliders + " thanh trượt");
                if (!missing.isEmpty()) lacks.add("đại lượng như «" + String.join("», «", missing.values()) + "»");
                if (!lacks.isEmpty()) less.add(object.path(LABEL).asText(id) + " (" + String.join(", ", lacks) + ")");
            }
            if (!less.isEmpty()) problems.add("Các đối tượng cùng loại phải được viết như nhau, mỗi cái có đủ thanh trượt riêng và đủ đại lượng riêng. Còn thiếu ở: "
                    + String.join("; ", less) + ". Viết lại đầy đủ cho từng đối tượng, mỗi đại lượng tính từ thanh trượt của chính đối tượng đó.");
        }
    }

    /**
     * Whether a thing is what the others of its name leave over: the second piece of a grenade has the mass M - m_1,
     * worked out from the first one's own slider, and so has nothing of its own to set. A mere copy (l_2 = l_1) is not.
     */
    private static boolean isRemainder(ObjectNode spec, String id, java.util.List<JsonNode> alike) {
        for (JsonNode quantity : spec.path(MODEL).path(QUANTITIES)) {
            if (!quantity.path("of").asText("").equals(id) || !quantity.hasNonNull(VALUE) || quantity.path("role").asText(KEY_OTHER).equals(KEY_OTHER)) continue;
            for (JsonNode parameter : spec.path(PARAMETERS)) {
                String owner = parameter.path("of").asText("");
                boolean others = !owner.equals(id) && alike.stream().anyMatch(object -> object.path("id").asText().equals(owner));
                String name = parameter.path("name").asText();
                if (others && sort(parameter).equals(sort(quantity)) && !quantity.path(VALUE).asText().trim().equals(name) && FreeModel.readsOf(quantity).contains(name)) return true;
            }
        }
        return false;
    }

    /** A curve over something that is no place, direction or time (the loss against the voltage) is a chart made once, not a part of the thing. */
    private static boolean chart(JsonNode quantity) {
        for (JsonNode axis : quantity.path("along")) if (!EXTENTS.contains(axis.path("unit").asText())) return true;
        return false;
    }

    /** How many quantities of this thing start at zero where one of the things alike starts at a slider of its own: a cart said to stand still has no speed to set. */
    private static int atRest(ObjectNode spec, String id, java.util.List<JsonNode> alike) {
        int resting = 0;
        for (JsonNode quantity : spec.path(MODEL).path(QUANTITIES)) {
            JsonNode start = quantity.path(INITIAL);
            if (!quantity.path("of").asText("").equals(id) || start.isMissingNode() || !start.asText().matches("-?0+(\\.0*)?")) continue;
            if (alike.stream().anyMatch(other -> startsAtOwnSlider(spec, other.path("id").asText(), sort(quantity)))) resting++;
        }
        return resting;
    }

    private static boolean startsAtOwnSlider(ObjectNode spec, String id, String sort) {
        java.util.Set<String> own = new java.util.HashSet<>();
        for (JsonNode parameter : spec.path(PARAMETERS)) if (parameter.path("of").asText("").equals(id)) own.add(parameter.path("name").asText());
        for (JsonNode quantity : spec.path(MODEL).path(QUANTITIES)) {
            if (quantity.path("of").asText("").equals(id) && sort(quantity).equals(sort)
                    && !java.util.Collections.disjoint(namesIn(quantity.path(INITIAL)), own)) return true;
        }
        return false;
    }

    /** What some of the alike things have from others of them ("by" names one): asked about one alone, it is not missing on the rest. */
    private static java.util.Set<String> betweenThem(ObjectNode spec, java.util.List<JsonNode> alike) {
        java.util.Set<String> ids = new java.util.HashSet<>();
        alike.forEach(object -> ids.add(object.path("id").asText()));
        java.util.Set<String> mutual = new java.util.HashSet<>();
        for (JsonNode quantity : spec.path(MODEL).path(QUANTITIES))
            if (ids.contains(quantity.path("by").asText()) && ids.contains(quantity.path("of").asText())) mutual.add(sort(quantity));
        return mutual;
    }

    /** The units of a place, a direction and a time. */
    private static final java.util.Set<String> EXTENTS = java.util.Set.of("m", "rad", "s");
    /** Roles that say where a thing is: the drawing needs them of every thing it moves. */
    private static final java.util.Set<String> PLACES = java.util.Set.of("position", "displacement", "swing_angle", "angular_position");

    /** What a quantity is, whichever of the like things it belongs to: its role, or its name without the number. */
    private static String sort(JsonNode quantity) {
        String role = quantity.path("role").asText(KEY_OTHER);
        return role.equals(KEY_OTHER) ? quantity.path("id").asText().replaceAll("\\d", "") + " " + quantity.path("unit").asText()
                : role + " " + quantity.path("kind").asText("") + " " + quantity.path("axis").asText("");
    }

    /**
     * A model the laws cannot reach is a model left unfinished, not a verified one: a position with no velocity beside
     * it, a motion along one axis only. Two signs of it, both read from the catalogue and never from the kind of
     * situation: a quantity with a role that no law could check, while the catalogue has laws for that role that need
     * roles the model does not declare for the same object (the author is told which laws and which roles are missing);
     * and a law bound to nothing but settings, which compares fixed numbers and says nothing of the run.
     */
    private static void reportUncheckedChange(ObjectNode spec, ObjectNode computed, JsonNode catalogue, java.util.List<String> problems) {
        JsonNode model = spec.path(MODEL);
        reportIdleLaws(spec, model, computed, LawChecks.evolvingRoles(catalogue), problems);
        reportMissingPartners(spec, model, computed, catalogue, problems);
    }

    private static void reportIdleLaws(ObjectNode spec, JsonNode model, ObjectNode computed, java.util.Set<String> evolving, java.util.List<String> problems) {
        // a law bound only to settings tested numbers that never change: it holds trivially and says nothing of the run
        java.util.Set<String> computedIds = new java.util.HashSet<>();
        model.path(QUANTITIES).forEach(quantity -> computedIds.add(quantity.path("id").asText()));
        // settings of what changes in a run (a velocity, a charge): only these can have been meant as starting values
        java.util.Set<String> starting = new java.util.HashSet<>();
        for (JsonNode list : java.util.List.of(spec.path(PARAMETERS), model.path(KEY_CONSTANTS)))
            for (JsonNode setting : list) if (evolving.contains(setting.path("role").asText())) starting.add(setting.path("id").asText(setting.path("name").asText()));
        java.util.Set<String> idle = new java.util.LinkedHashSet<>();
        java.util.Set<String> repeated = new java.util.LinkedHashSet<>();
        for (JsonNode check : computed.path(VALIDATION).path(LAW_CHECKS)) {
            boolean touchesRun = false;
            java.util.List<String> used = new java.util.ArrayList<>();
            for (JsonNode id : check.path(QUANTITIES)) {
                used.add(id.asText());
                // a quantity of a group is checked per member, under its id and the member's number (x__3)
                touchesRun |= computedIds.contains(id.asText().replaceFirst("__\\d+$", ""));
            }
            // a bound on one setting (a resistance is not negative) is all that law has to say: nothing is missing
            if (touchesRun || used.size() < 2) continue;
            boolean unclear = check.path(STATUS).asText().equals("AMBIGUOUS");
            // numbers fixed by nature (the protons and nucleons of a nucleus) are compared once and for all
            if (!unclear && used.stream().noneMatch(starting::contains)) continue;
            (unclear ? repeated : idle).add("«" + check.path("title").asText(check.path("law").asText()) + "»" + (unclear ? ": " : " chỉ gắn với ") + String.join(", ", used));
        }
        if (!repeated.isEmpty()) problems.add("Có định luật không áp được vì không biết dùng giá trị nào trong nhiều thanh trượt, hằng số cùng role: "
                + String.join("; ", repeated) + ". Giá trị dùng chung chỉ khai báo một lần; giá trị riêng của từng vật thì ghi of.");
        if (!idle.isEmpty()) problems.add("Có định luật chỉ được đối chiếu với thanh trượt hoặc hằng số cố định, nên phép kiểm không nói gì về chuyển động: "
                + String.join("; ", idle) + ". Thanh trượt chỉ đặt giá trị ban đầu thì không mang role; đại lượng mà định luật nói tới phải là đại lượng tính theo thời gian trong quantities.");
    }

    /** For each unchecked quantity with a role, the laws about that role and what the model still lacks for them. */
    private static void reportMissingPartners(ObjectNode spec, JsonNode model, ObjectNode computed, JsonNode catalogue, java.util.List<String> problems) {
        java.util.List<JsonNode> everything = new java.util.ArrayList<>();
        spec.path(PARAMETERS).forEach(everything::add);
        model.path(KEY_CONSTANTS).forEach(everything::add);
        model.path(QUANTITIES).forEach(everything::add);
        java.util.Set<String> unchecked = new java.util.LinkedHashSet<>();
        computed.path(VALIDATION).path("uncheckedQuantities").forEach(id -> unchecked.add(id.asText()));
        // an object some law already reaches is checked physics with a detail left open: the teacher is told which, and
        // a whole new answer from the author is not worth that detail
        java.util.Set<String> reached = new java.util.HashSet<>();
        for (JsonNode check : computed.path(VALIDATION).path(LAW_CHECKS))
            if (check.path(STATUS).asText().equals("PASSED")) check.path(QUANTITIES).forEach(id -> reached.add(id.asText().replaceFirst("__\\d+$", "")));
        // what a checked quantity is equal to was checked with it (the speed of the blood its cells are carried at)
        for (JsonNode quantity : model.path(QUANTITIES))
            if (reached.contains(quantity.path("id").asText()) && quantity.path(VALUE).isTextual()) reached.add(quantity.path(VALUE).asText().trim());
        java.util.Set<String> reachedObjects = new java.util.HashSet<>();
        for (JsonNode quantity : model.path(QUANTITIES))
            if (reached.contains(quantity.path("id").asText())) reachedObjects.add(quantity.path("of").asText(""));
        java.util.Set<String> timed = writtenFromTime(model, unchecked);
        java.util.Set<String> settings = new java.util.HashSet<>();
        for (JsonNode list : java.util.List.of(spec.path(PARAMETERS), model.path(KEY_CONSTANTS))) list.forEach(setting -> settings.add(setting.path("id").asText(setting.path("name").asText())));
        reached.removeAll(settings);
        // what is wanted, and the quantities it is wanted for: forty nucleons lacking the same are told of once
        java.util.Map<String, java.util.List<String>> hints = new java.util.LinkedHashMap<>();
        for (JsonNode quantity : model.path(QUANTITIES)) {
            String id = quantity.path("id").asText();
            String role = quantity.path("role").asText(KEY_OTHER);
            if (!unchecked.contains(id) || role.equals(KEY_OTHER) || workedOutPlace(quantity, timed) || scattered(quantity) || chosen(quantity, settings) || takenFrom(quantity, reached, timed)) continue;
            String of = quantity.path("of").asText("");
            if (reachedObjects.contains(of) && !drivenPlace(quantity, timed)) continue;
            // what belongs to the object, and what belongs to none and so is shared by all
            java.util.List<JsonNode> present = everything.stream().filter(node -> !node.hasNonNull("of") || node.path("of").asText().equals(of)).toList();
            java.util.List<String> wanted = lawsWanting(quantity, present, unclearLaws(computed, of), catalogue);
            if (!wanted.isEmpty())
                hints.computeIfAbsent(String.join("; ", wanted), key -> new java.util.ArrayList<>())
                        .add(id + " (" + quantity.path(LABEL).asText(id) + ", role " + role + (of.isEmpty() ? "" : ", of " + of) + ")");
        }
        if (!hints.isEmpty()) problems.add("Không định luật nào kiểm được các đại lượng sau — " + hints.entrySet().stream().map(hint -> told(hint.getValue()) + ": " + hint.getKey()).collect(java.util.stream.Collectors.joining(" | "))
                + ". Trong ngoặc là thuộc tính đại lượng đó phải ghi (with), không được ghi (no) hoặc phải ghi đúng giá trị. Đại lượng còn thiếu thì khai báo cho cùng vật (cùng of, cùng axis), tính từ mô tả, để định luật có đủ hai vế; "
                + "với vật chuyển động, viết vị trí bằng initial + rate = vận tốc trên từng trục mà nó chuyển động, và vận tốc bằng initial + rate = gia tốc từ các lực.");
    }

    /** The first few of a list of quantities, and how many more there are. */
    private static String told(java.util.List<String> names) {
        int shown = Math.min(names.size(), 6);
        return String.join(", ", names.subList(0, shown)) + (names.size() > shown ? " và " + (names.size() - shown) + " đại lượng tương tự" : "");
    }

    /** Roles that only say where things are; a law needs more than a place. */
    private static final java.util.Set<String> GEOMETRY = java.util.Set.of("position", "distance");

    /** A place worked out from other quantities (a fixed wall, a bob from its angle, the gap between two balls): geometry of what is already modelled. */
    private static boolean workedOutPlace(JsonNode quantity, java.util.Set<String> timed) {
        return GEOMETRY.contains(quantity.path("role").asText()) && quantity.hasNonNull(VALUE) && !timed.contains(quantity.path("id").asText());
    }

    /** Where one of a crowd is drawn at random (a neutron flying off anywhere): a picture of chance, with no motion to check. */
    private static boolean scattered(JsonNode quantity) {
        return GEOMETRY.contains(quantity.path("role").asText()) && quantity.path(VALUE).toString().contains("random");
    }

    /** A value picked among what the teacher set (20 mV at first, then 0.1 V): given, like the sliders themselves. A velocity still has to carry something along. */
    private static boolean chosen(JsonNode quantity, java.util.Set<String> settings) {
        return !quantity.path("role").asText().equals("velocity") && quantity.path(VALUE).isArray() && picked(quantity.path(VALUE), settings);
    }

    private static boolean picked(JsonNode formula, java.util.Set<String> settings) {
        if (!formula.isArray()) return formula.isNumber() || settings.contains(formula.asText());
        String op = formula.path(0).asText();
        int first = op.equals("if") ? 2 : 1;
        boolean all = op.equals("if") || op.equals("min") || op.equals("max");
        for (int i = first; all && i < formula.size(); i++) all = picked(formula.get(i), settings);
        return all;
    }

    /**
     * A share or another reading of something a law has checked (the current of each cell from that of the battery), or
     * a place carried along by it (a train across the ground from its speed on the track): the physics behind it was tested.
     */
    private static boolean takenFrom(JsonNode quantity, java.util.Set<String> reached, java.util.Set<String> timed) {
        JsonNode formula = GEOMETRY.contains(quantity.path("role").asText()) && !quantity.hasNonNull(VALUE) ? quantity.path("rate") : quantity.path(VALUE);
        return !timed.contains(quantity.path("id").asText())
                && !java.util.Collections.disjoint(namesIn(formula), reached);
    }

    /** A motion written straight as a function of time, or grown at a rate that is no velocity: the laws of motion were skipped. */
    private static boolean drivenPlace(JsonNode quantity, java.util.Set<String> timed) {
        return "position".equals(quantity.path("role").asText()) && !workedOutPlace(quantity, timed);
    }

    /** The quantities whose formula uses the time, itself or through others no law has checked (phi = omega*t, x = A*cos(phi)); a formula is a text or a tree. */
    private static java.util.Set<String> writtenFromTime(JsonNode model, java.util.Set<String> unchecked) {
        java.util.Set<String> timed = new java.util.HashSet<>();
        boolean grown = true;
        while (grown) {
            grown = false;
            for (JsonNode quantity : model.path(QUANTITIES)) {
                java.util.Set<String> names = namesIn(quantity.path(VALUE));
                boolean through = names.contains("t") || names.stream().anyMatch(name -> timed.contains(name) && unchecked.contains(name));
                if (through) grown |= timed.add(quantity.path("id").asText());
            }
        }
        return timed;
    }

    /** Every name a formula reads, be it a text or a tree. */
    private static java.util.Set<String> namesIn(JsonNode formula) {
        return new java.util.HashSet<>(java.util.Arrays.asList(formula.toString().split("[^\\p{L}\\d_]+")));
    }

    /** The laws that found more than one quantity of a role on the object, each with those quantities. */
    private static java.util.Map<String, String> unclearLaws(ObjectNode computed, String of) {
        java.util.Map<String, String> unclear = new java.util.HashMap<>();
        for (JsonNode law : computed.path(VALIDATION).path("ambiguousLaws")) {
            java.util.List<String> several = new java.util.ArrayList<>();
            law.path(QUANTITIES).forEach(id -> several.add(id.asText()));
            if (law.path("scope").path("of").asText(of).equals(of)) unclear.put(law.path("law").asText(), String.join(", ", several));
        }
        return unclear;
    }

    /**
     * Up to three laws about the quantity, each with what keeps it from being checked: what is not declared, or is
     * declared with other attributes than the law asks for; first those that lack the least. An attribute too many
     * lacks nothing: the law is there as soon as it is dropped.
     */
    private static java.util.List<String> lawsWanting(JsonNode quantity, java.util.List<JsonNode> present, java.util.Map<String, String> unclear, JsonNode catalogue) {
        java.util.Map<String, Integer> wanted = new java.util.LinkedHashMap<>();
        for (JsonNode law : catalogue.path("laws")) {
            // a definition a model rarely needs (I = Δq/Δt) is checked where it is met, never asked for; nor is a law of
            // one situation asked for in another (that of an oscillating body for a point of a wave)
            if (!law.path("asked").asBoolean(true)) continue;
            String other = law.path("asked").path("unless").asText("");
            if (!other.isEmpty() && present.stream().anyMatch(node -> other.equals(node.path("role").asText()))) continue;
            java.util.List<JsonNode> variables = needed(law);
            if (variables.stream().noneMatch(variable -> standsFor(quantity, variable, true))) continue;
            java.util.Set<String> needs = new java.util.LinkedHashSet<>();
            long others = variables.stream().filter(variable -> !standsFor(quantity, variable, true)).count();
            int absent = 0;
            for (JsonNode variable : variables) {
                // a velocity along the slope is no partner of a position along x: what the law shares has to agree
                java.util.List<JsonNode> partners = present.stream().filter(node -> clash(law, variable, quantity, node).isEmpty()).toList();
                if (partners.stream().anyMatch(node -> standsFor(node, variable, false))) continue;
                String elsewhere = present.stream().filter(node -> standsFor(node, variable, false)).map(node -> clash(law, variable, quantity, node)).findFirst().orElse("");
                needs.add(asked(variable) + elsewhere);
                if (partners.stream().noneMatch(node -> standsFor(node, variable, true))) absent++;
            }
            // a law most of whose other quantities are missing speaks of something else (the current through a wire that is only stretched)
            if (absent > 1 && 2 * absent >= others || absent >= others && onlyIngredient(quantity, law)) continue;
            for (JsonNode shared : law.path("scope")) {
                boolean written = present.stream().anyMatch(node -> node.hasNonNull(shared.asText()) && variables.stream().anyMatch(variable -> standsFor(node, variable, true)));
                if (!written) needs.add("cùng ghi " + shared.asText());
            }
            String several = unclear.get(law.path("id").asText());
            String name = "«" + law.path("title").asText(law.path("id").asText()) + "» ";
            if (!needs.isEmpty()) wanted.put(name + "cần " + String.join(", ", needs), absent);
            else if (several != null) wanted.put(name + "không biết dùng đại lượng nào trong " + several + " vì cùng role, cùng vật: mỗi vật chỉ giữ một đại lượng cho role đó", 0);
        }
        return wanted.entrySet().stream().sorted(java.util.Map.Entry.comparingByValue()).limit(3).map(java.util.Map.Entry::getKey).toList();
    }

    /** The attributes a law wants the same on both that the two write differently, as the quantity has them; empty when they agree. */
    private static String clash(JsonNode law, JsonNode variable, JsonNode quantity, JsonNode node) {
        if (!variable.path("scope").asBoolean(true)) return "";
        StringBuilder differing = new StringBuilder();
        for (JsonNode shared : law.path("scope")) {
            String own = quantity.path(shared.asText()).asText("");
            String other = node.path(shared.asText()).asText("");
            if (!own.isEmpty() && !other.isEmpty() && !own.equals(other)) differing.append(" cùng ").append(shared.asText()).append(' ').append(own);
        }
        return differing.toString();
    }

    /** How many sliders belong to one thing: those that name it and, if asked for, those that name nothing but are read by its quantities alone. */
    private static int ownSliders(ObjectNode spec, String id, boolean unnamed) {
        int own = 0;
        for (JsonNode parameter : spec.path(PARAMETERS))
            if (parameter.path("of").asText("").equals(id) || unnamed && !parameter.hasNonNull("of") && readBy(spec, parameter.path("name").asText()).equals(java.util.Set.of(id))) own++;
        return own;
    }

    /** The things whose quantities read this name; "" stands for a quantity of none. */
    private static java.util.Set<String> readBy(ObjectNode spec, String name) {
        java.util.Set<String> readers = new java.util.HashSet<>();
        for (JsonNode quantity : spec.path(MODEL).path(QUANTITIES)) if (FreeModel.readsOf(quantity).contains(name)) readers.add(quantity.path("of").asText(""));
        return readers;
    }

    /**
     * Whether the law works something else out of this quantity (the rest energy of a mass) instead of saying what the
     * quantity is or how it changes: with that something not in the model, nothing is missing from it.
     */
    private static boolean onlyIngredient(JsonNode quantity, JsonNode law) {
        JsonNode defined = law.path("equal").path(0);
        boolean says = defined.isTextual() && standsFor(quantity, law.path("bind").path(defined.asText()), true);
        return !says && !law.path("equal").toString().contains("\"ddt\"");
    }

    /**
     * The author's model written again with the objections to the latest one in hand; empty where the author cannot
     * be reached or answers with something other than a model.
     */
    private java.util.Optional<JsonNode> correctedAnswer(String description, SchemaVersion selected, Attempt latest) {
        ObjectNode feedback = json.createObjectNode();
        feedback.put("error", String.join(" ", latest.problems()));
        ObjectNode previous = FreeModel.asWritten(latest.spec());
        previous.path("observables").forEach(watched -> ((ObjectNode) watched).remove(java.util.List.of("field", "object")));
        feedback.set("previousModel", previous);
        JsonNode retry;
        try {
            retry = askModel(description, selected, feedback);
        } catch (ApiException unavailable) {
            return java.util.Optional.empty();
        }
        boolean model = EXPLAIN_STAGE.equals(stageOf(retry)) && retry.path(SIMULATION_SPEC).isObject();
        return model ? java.util.Optional.of(retry) : java.util.Optional.empty();
    }

    /**
     * Solves and checks the model; while the solver cannot compute it or a law refuses it, the author gets the
     * reason and writes it again. The best model stands (computable before not, then fewer objections), so the
     * teacher is shown a model that breaks a law, with that law named, sooner than nothing.
     */
    private ObjectNode settleModel(String description, SchemaVersion selected, ObjectNode response) {
        JsonNode answerAsWritten = response.path(SIMULATION_SPEC).deepCopy();
        Attempts tries = repair(description, selected, response, attempt((ObjectNode) response.path(SIMULATION_SPEC)));
        if (tries.best().computed() == null) tries = writeAfresh(description, selected, response, tries);
        Attempt best = tries.best();
        if (best.computed() == null) {
            writeDiagnosis(description, answerAsWritten, tries.latest());
            throw ApiException.unprocessable(
                    "AI chưa viết được mô hình tính toán hợp lệ cho mô tả này sau nhiều lần thử. Mô tả của bạn không sai; hãy bấm thử lại, hoặc chia tình huống thành phần đơn giản hơn. (Chi tiết kỹ thuật: "
                            + String.join(" ", best.problems()) + ")");
        }
        return best.computed();
    }

    /** The best computable answer so far, and the answer read last. */
    private record Attempts(Attempt best, Attempt latest) { }

    /** Asks for corrections while problems remain; an answer is adopted when it computes and has fewer problems. */
    private Attempts repair(String description, SchemaVersion selected, ObjectNode response, Attempt first) {
        Attempt best = first;
        Attempt latest = first;
        java.util.List<String> told = java.util.List.of();
        for (int round = 0; round < MAX_MODEL_REPAIRS && !latest.problems().isEmpty(); round++) {
            // the same objections again: its author has no better answer, and another call would only cost
            if (latest.problems().equals(told)) break;
            told = latest.problems();
            log.info("MODEL_REPAIR round={} problems={}", round + 1, latest.problems());
            java.util.Optional<JsonNode> answer = correctedAnswer(description, selected, latest);
            if (answer.isEmpty())
                break;
            JsonNode retry = answer.get();
            latest = attempt((ObjectNode) retry.path(SIMULATION_SPEC).deepCopy());
            boolean better = latest.computed() != null
                    && (best.computed() == null || latest.problems().size() < best.problems().size()
                            || latest.problems().size() == best.problems().size() && latest.unchecked() < best.unchecked());
            if (better) {
                best = latest;
                adopt(response, latest, retry);
            }
        }
        return new Attempts(best, latest);
    }

    private static void adopt(ObjectNode response, Attempt attempt, JsonNode answer) {
        response.set(SIMULATION_SPEC, attempt.spec());
        for (String field : java.util.List.of(EXPLANATION, "defaults"))
            if (answer.has(field))
                response.set(field, answer.get(field));
    }

    /**
     * Corrections that go nowhere usually circle around the first broken answer: one answer written afresh,
     * without it, before the teacher is told anything.
     */
    private Attempts writeAfresh(String description, SchemaVersion selected, ObjectNode response, Attempts tries) {
        try {
            JsonNode fresh = askModel(description, selected, null);
            if (!EXPLAIN_STAGE.equals(stageOf(fresh)) || !fresh.path(SIMULATION_SPEC).isObject()) return tries;
            Attempt again = attempt((ObjectNode) fresh.path(SIMULATION_SPEC).deepCopy());
            if (again.computed() == null) return new Attempts(tries.best(), again);
            adopt(response, again, fresh);
            return new Attempts(again, tries.latest());
        } catch (RuntimeException unavailable) {
            // the message the caller gives stands
            return tries;
        }
    }

    /** What the author actually wrote, for whoever has to find out why no model could be computed. */
    private void writeDiagnosis(String description, JsonNode answerAsWritten, Attempt latest) {
        log.warn("MODEL_NOT_COMPUTABLE problems={} answer={}", latest.problems(), latest.spec());
        try {
            ObjectNode diagnosis = json.createObjectNode().put(DESCRIPTION, description).put("problems", String.join(" | ", latest.problems()));
            diagnosis.set("firstAnswer", answerAsWritten);
            diagnosis.set("lastAnswerAfterTidying", latest.spec());
            java.nio.file.Files.createDirectories(java.nio.file.Path.of("logs"));
            java.nio.file.Files.writeString(java.nio.file.Path.of("logs", "model-not-computable.json"), diagnosis.toPrettyString(), StandardCharsets.UTF_8);
        } catch (java.io.IOException | RuntimeException ignored) {
            // a diagnostic file that cannot be written changes nothing for the teacher
        }
    }

    /**
     * Resolves what the plan states twice (a parameter's value and its range; the
     * duration and its slider)
     * without guessing intent: the stated value wins.
     */
    private void normalizePlan(ObjectNode spec) {
        Map<String, ObjectNode> parameters = new LinkedHashMap<>();
        for (JsonNode parameter : spec.path(PARAMETERS))
            if (parameter instanceof ObjectNode p)
                parameters.put(p.path("name").asText(), p);
        ObjectNode control = parameters.get(spec.path(DURATION_PARAMETER).asText(""));
        String unit = control == null ? "" : control.path("unit").asText();
        if (control == null || !equations.sameQuantity(unit, "s"))
            spec.remove(DURATION_PARAMETER);
        else if (spec.path(DURATION_SECONDS).asDouble(0) > 0)
            control.put(VALUE, equations.convert(spec.path(DURATION_SECONDS).asDouble(), "s", unit));
        else
            spec.put(DURATION_SECONDS, equations.convert(control.path(VALUE).asDouble(), unit, "s"));
        parameters.values().forEach(AIService::widenToValue);
    }

    /** A slider's range is widened to take in its stated value. */
    private static void widenToValue(ObjectNode p) {
        double value = p.path(VALUE).asDouble(Double.NaN);
        if (!Double.isFinite(value))
            return;
        if (p.has("min") && p.path("min").asDouble() > value)
            p.put("min", value);
        if (p.has("max") && p.path("max").asDouble() < value)
            p.put("max", value);
    }

    private static String stageOf(JsonNode result) {
        return result.path(STAGE).asText(result.path(STATUS).asText());
    }

    private static JsonNode capabilityOf(JsonNode definition, String capabilityId) {
        for (JsonNode capability : definition.path(CAPABILITIES))
            if (capability.path(CAPABILITY_ID).asText().equals(capabilityId))
                return capability;
        return null;
    }

    /**
     * Asks for the model of a description. What is the same for every description stands in the instructions: the
     * roles of every approved topic (a quantity of any of them can be declared and will be checked) and how units may
     * be written. Then come the curriculum, laws and worked examples of the routed topic, and last the description:
     * a provider that caches reads back the first for any topic, and the second for a correction round.
     */
    private JsonNode askModel(String description, SchemaVersion selected, JsonNode planFeedback) {
        ObjectNode input = json.createObjectNode();
        JsonNode definition = selected.getDefinition();
        ObjectNode topic = input.putObject(TOPIC).put("name", selected.getName());
        for (String field : java.util.List.of(GRADE, DESCRIPTION))
            if (definition.has(field))
                topic.set(field, definition.get(field));
        JsonNode own = definition.path(LAW_CATALOGUE);
        if (own.path(CONTENTS).isArray())
            topic.set(CONTENTS, own.path(CONTENTS));
        ArrayNode laws = input.putArray("laws");
        own.path("laws").forEach(law -> laws.add(stated(law)));
        for (JsonNode capability : definition.path(CAPABILITIES)) {
            ObjectNode example = input.withArray("examples").addObject().put(TITLE, capability.path(TITLE).asText());
            example.set("equations", capability.path("equationSet").path("canonical"));
            example.set("assumptions", capability.path("assumptions"));
        }
        input.put(DESCRIPTION, description);
        input.put("siUnitRule",
                "All parameters and formulas in model.quantities are evaluated strictly in SI units (m, s, m/s, kg, N). "
                        + "Always reference parameter names or time t (in seconds); never hardcode unconverted numbers from non-SI units (e.g. 10 h is 36000 s, not 10). "
                        + "Use canonical roles from VOCABULARY instead of 'other' whenever one matches. "
                        + "Never create a duplicate quantity with role 'other' just to convert an already-computed SI quantity into another unit (e.g., do not add a separate km copy alongside the m quantity); compute each physical quantity once in SI units.");
        if (planFeedback != null)
            input.set("planFeedback", planFeedback);
        JsonNode result = activeClient().text(input, () -> resource("prompts/simulation-model-system.txt")
                + "\n" + jsonResource("prompts/simulation-model-response-schema.json") + "\n\nVOCABULARY\n" + vocabulary());
        if (result == null || !result.isObject() || !result.path(STATUS).isTextual())
            throw ApiException.upstream("Kết quả phân tích mô phỏng của AI không hợp lệ");
        return result;
    }

    /** What a model may be written with, whatever its topic. */
    private ObjectNode vocabulary() {
        ObjectNode all = catalogue();
        ObjectNode vocabulary = json.createObjectNode();
        for (String part : java.util.List.of("axes", "roles", "kinds", "forceKinds", KEY_CONSTANTS))
            if (all.has(part))
                vocabulary.set(part, all.get(part));
        ObjectNode units = vocabulary.putObject("units");
        equations.unitSpellings().forEach((unit, spellings) -> spellings.forEach(units.withArray(unit)::add));
        return vocabulary;
    }

    /**
     * A law as whoever writes a model has to know it: what it says, the roles it relates, and what the quantities with
     * those roles must have in common. Only its title would leave the author to guess which of the roles it means.
     */
    private ObjectNode stated(JsonNode law) {
        ObjectNode stated = json.createObjectNode().put("law", law.path(TITLE).asText());
        ArrayNode roles = stated.putArray("roles");
        needed(law).forEach(variable -> roles.add(asked(variable)));
        stated.set("same", law.path("scope"));
        return stated;
    }

    /** The variables a law cannot do without; what it takes any number of, none included, is not among them. */
    private static java.util.List<JsonNode> needed(JsonNode law) {
        java.util.List<JsonNode> variables = new java.util.ArrayList<>();
        for (JsonNode variable : law.path("bind"))
            if (variable.hasNonNull("role") && (!variable.path("many").asBoolean() || variable.path("min").asInt(0) > 0)) variables.add(variable);
        return variables;
    }

    /** A variable of a law the way a quantity has to be declared to stand for it: its role and the attributes the law asks for. */
    private static String asked(JsonNode variable) {
        java.util.List<String> terms = new java.util.ArrayList<>();
        variable.path("where").fields().forEachRemaining(term -> {
            JsonNode value = term.getValue();
            if (value.isNull()) terms.add("no " + term.getKey());
            else if (value.asText().equals("*")) terms.add("with " + term.getKey());
            else if (!value.asText().startsWith("$")) terms.add(term.getKey() + " " + String.join(" | ", options(value)));
        });
        return variable.path("role").asText() + (terms.isEmpty() ? "" : " (" + String.join(", ", terms) + ")");
    }

    private static java.util.List<String> options(JsonNode value) {
        java.util.List<String> options = new java.util.ArrayList<>();
        if (value.isArray()) value.forEach(option -> options.add(option.asText())); else options.add(value.asText());
        return options;
    }

    /** Whether a declared quantity has the role of a law's variable and the attributes the law asks for; with spare, also when it carries one the law does without. */
    private static boolean standsFor(JsonNode quantity, JsonNode variable, boolean spare) {
        if (!quantity.path("role").asText(KEY_OTHER).equals(variable.path("role").asText())) return false;
        var terms = variable.path("where").fields();
        while (terms.hasNext()) {
            var term = terms.next();
            String own = quantity.path(term.getKey()).asText("");
            String value = term.getValue().asText("");
            boolean met;
            if (term.getValue().isNull()) met = spare || own.isEmpty();
            else if (value.equals("*")) met = !own.isEmpty();
            else met = value.startsWith("$") || options(term.getValue()).contains(own);
            if (!met) return false;
        }
        return true;
    }

    private String resource(String path) {
        try {
            return new ClassPathResource(path).getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException ex) {
            throw new IllegalStateException("Required simulation contract is unavailable: " + path, ex);
        }
    }

    private JsonNode jsonResource(String path) {
        try {
            return json.readTree(resource(path));
        } catch (IOException ex) {
            throw new IllegalStateException("Invalid simulation response contract: " + path, ex);
        }
    }

    /**
     * For plans saved before models were written per description: each solver field ("participant.output")
     * described from the library law the plan binds.
     */
    private ObjectNode solverFieldMeta(JsonNode definition, JsonNode brief) {
        ObjectNode result = json.createObjectNode();
        Map<String, JsonNode> quantities = new LinkedHashMap<>();
        for (JsonNode quantity : definition.path("quantityDefinitions"))
            quantities.put(quantity.path("key").asText(), quantity);
        for (JsonNode model : brief.path("physicsModels")) {
            String id = model.path("id").asText();
            JsonNode capability = capabilityOf(definition, model.path(CAPABILITY_ID).asText());
            if (id.isBlank() || capability == null)
                continue;
            putOutputFields(result, model, capability, quantities);
            putFixedInputs(result, model, capability, quantities);
        }
        return result;
    }

    /** Each output of the model's capability, with its catalog label and symbol and the role the renderer draws it in. */
    private static void putOutputFields(ObjectNode result, JsonNode model, JsonNode capability, Map<String, JsonNode> quantities) {
        String id = model.path("id").asText();
        Map<String, String> roles = new LinkedHashMap<>();
        for (JsonNode binding : capability.path("rendererBindings"))
            roles.put(binding.path("source").asText(), binding.path("role").asText());
        for (JsonNode output : capability.path("outputs")) {
            String key = output.path("key").asText();
            ObjectNode field = result.putObject(id + "." + key);
            field.put(PARTICIPANT_ID, id);
            field.put(PARTICIPANT_LABEL, model.path(LABEL).asText(id));
            field.put("quantity", key);
            field.put("unit", output.path("unit").asText(""));
            JsonNode quantity = quantities.get(key);
            if (quantity != null)
                field.put(LABEL, quantity.path(LABEL).asText(key));
            if (quantity != null && !quantity.path("aliases").path(0).asText("").isBlank())
                field.put("symbol", quantity.path("aliases").path(0).asText());
            String role = roles.get(key);
            if (role != null)
                field.put("rendererRole", role);
        }
    }

    /** A value the plan fixes (an input bound to a number) can be shown beside its object as well. */
    private static void putFixedInputs(ObjectNode result, JsonNode model, JsonNode capability, Map<String, JsonNode> quantities) {
        String id = model.path("id").asText();
        Map<String, String> units = new LinkedHashMap<>();
        capability.path("canonicalInputs").forEach(input -> units.put(input.path("key").asText(), input.path("unit").asText("")));
        model.path("inputs").fields().forEachRemaining(input -> {
            String key = id + "." + input.getKey();
            if (!input.getValue().isNumber() || result.has(key))
                return;
            ObjectNode field = result.putObject(key);
            field.put(PARTICIPANT_ID, id);
            field.put(PARTICIPANT_LABEL, model.path(LABEL).asText(id));
            field.put("quantity", input.getKey());
            field.put("unit", units.getOrDefault(input.getKey(), ""));
            JsonNode quantity = quantities.get(input.getKey());
            if (quantity != null)
                field.put(LABEL, quantity.path(LABEL).asText(input.getKey()));
            field.set("constant", input.getValue());
        });
    }

    /** What the server and an earlier drawing added to a plan that was drawn before: solved and sent anew each time. */
    private static final java.util.List<String> DRAWN_FIELDS = java.util.List.of(SOLVER_TIMELINE, SOLVER_FIELD_META, VISUAL_PROGRAM, "visualDesign", "runtimeKind");
    /** What a drawing can use of the checks: how far the numbers may be trusted. The evidence itself is for the page. */
    private static final java.util.List<String> VERDICT_FIELDS = java.util.List.of(STATUS, "flags", "assumptions", "verificationScope", "uncheckedQuantities");

    /**
     * What the drawing model is given: the signed plan with its equations in ordinary notation, a preview of the run and the outcome of the checks.
     * A saved simulation comes back with its whole run and its old drawing inside the plan; those are left out.
     */
    static ObjectNode completeVisualInput(ObjectMapper json, JsonNode request, JsonNode schemaDefinition,
            JsonNode fieldMeta, JsonNode computed) {
        ObjectNode input = json.createObjectNode();
        input.set(DESCRIPTION, request.path(DESCRIPTION).deepCopy());
        if (request.has(EXPLANATION))
            input.set("planExplanation", request.get(EXPLANATION).deepCopy());
        JsonNode plan = request.path(SIMULATION_SPEC);
        ObjectNode bound = plan instanceof ObjectNode spec && !written(spec) ? without(json, spec, DRAWN_FIELDS) : null;
        input.set("confirmedPlan", bound == null ? FreeModel.asWritten(plan) : bound);
        input.set("physicsSchema", schemaDefinition.deepCopy());
        input.set(SOLVER_FIELD_META, fieldMeta.deepCopy());
        input.set(SOLVER_TIMELINE, timelinePreview(json, computed.path(SOLVER_TIMELINE)));
        ObjectNode validation = input.putObject("solverValidation");
        for (String field : VERDICT_FIELDS)
            if (computed.path(VALIDATION).has(field)) validation.set(field, computed.path(VALIDATION).get(field));
        return input;
    }

    private static ObjectNode without(ObjectMapper json, ObjectNode node, java.util.List<String> left) {
        ObjectNode kept = json.createObjectNode();
        node.properties().forEach(field -> { if (!left.contains(field.getKey())) kept.set(field.getKey(), field.getValue()); });
        return kept;
    }

    private static final int PREVIEW_FRAMES = 16;
    private static final java.math.MathContext PREVIEW_DIGITS = new java.math.MathContext(5);
    private static final int PREVIEW_MEMBERS = 3;
    private static final int PREVIEW_CELLS = 400;

    /**
     * What the drawing model studies of a run: a few rounded frames, the frames at every stage boundary and the
     * extremes of every field; one that never changes is given in the first frame alone. The page still receives
     * every frame; sending them all to the model only fills its input with digits without telling it more. The few
     * are closer together at the start: at even distances a motion that repeats can be met at the same point each
     * time and look still.
     */
    static ObjectNode timelinePreview(ObjectMapper json, JsonNode timeline) {
        ObjectNode preview = (ObjectNode) timeline.deepCopy();
        preview.remove(HELD);
        JsonNode frames = timeline.path(FRAMES);
        ObjectNode ranges = fieldRanges(json, frames);
        // a group is studied through its first members and the extremes over all of them; a quantity over space
        // through its axes, its extremes and one instant
        java.util.Set<String> beyond = foldLaterMembers(ranges);
        for (JsonNode space : preview.path("fields")) keepFirstInstant((ObjectNode) space);
        java.util.Set<String> constant = new java.util.HashSet<>();
        ranges.properties().forEach(field -> {
            double min = rounded(field.getValue().path("min"));
            double max = rounded(field.getValue().path("max"));
            if (field.getValue().path("min").asDouble() == field.getValue().path("max").asDouble()) constant.add(field.getKey());
            // a change too small for the rounding is still a change: its ends stay as they are
            else if (min == max) return;
            ((ObjectNode) field.getValue()).put("min", min).put("max", max);
        });
        preview.set("fieldRanges", ranges);
        preview.put("frameCount", frames.size());
        java.util.TreeSet<Integer> kept = new java.util.TreeSet<>();
        for (int i = 0; i < PREVIEW_FRAMES; i++)
            kept.add((int) Math.round(Math.pow(i / (PREVIEW_FRAMES - 1.0), 2) * (frames.size() - 1)));
        for (JsonNode phase : timeline.path("phases"))
            for (String edge : java.util.List.of("start", "end")) {
                if (phase.path(edge).isNumber()) keepAround(kept, nearestFrame(frames, phase.path(edge).asDouble()), frames.size());
            }
        com.fasterxml.jackson.databind.node.ArrayNode sample = preview.putArray(FRAMES);
        kept.forEach(index -> {
            ObjectNode frame = sample.addObject().put("t", rounded(frames.get(index).path("t")));
            ObjectNode values = frame.putObject(VALUES);
            frames.get(index).path(VALUES).fields().forEachRemaining(value -> { if (!beyond.contains(value.getKey()) && (index == 0 || !constant.contains(value.getKey()))) values.put(value.getKey(), rounded(value.getValue())); });
        });
        return preview;
    }

    private static double rounded(JsonNode number) {
        double value = number.asDouble();
        return Double.isFinite(value) ? new java.math.BigDecimal(value).round(PREVIEW_DIGITS).doubleValue() : value;
    }

    /** The exact extremes of every field over all frames. */
    private static ObjectNode fieldRanges(ObjectMapper json, JsonNode frames) {
        ObjectNode ranges = json.createObjectNode();
        for (JsonNode frame : frames)
            frame.path(VALUES).fields().forEachRemaining(field -> {
                double value = field.getValue().asDouble();
                ObjectNode range = ranges.has(field.getKey()) ? (ObjectNode) ranges.get(field.getKey())
                        : ranges.putObject(field.getKey()).put("min", value).put("max", value);
                range.put("min", Math.min(range.path("min").asDouble(), value));
                range.put("max", Math.max(range.path("max").asDouble(), value));
            });
        return ranges;
    }

    /** Members of a group past the first few are folded into one group[i] range; returns the folded keys. */
    private static java.util.Set<String> foldLaterMembers(ObjectNode ranges) {
        java.util.Set<String> beyond = new java.util.LinkedHashSet<>();
        for (String key : (Iterable<String>) ranges::fieldNames) {
            com.example.backend.common.text.CodeText.memberKey(key)
                    .filter(member -> Integer.parseInt(member.index()) >= PREVIEW_MEMBERS)
                    .ifPresent(member -> beyond.add(key));
        }
        for (String key : beyond) {
            com.example.backend.common.text.CodeText.Member member = com.example.backend.common.text.CodeText.memberKey(key).orElseThrow();
            String all = member.group() + "[i]." + member.quantity();
            JsonNode own = ranges.get(key);
            ObjectNode range = ranges.has(all) ? (ObjectNode) ranges.get(all) : ranges.putObject(all).put("min", own.path("min").asDouble()).put("max", own.path("max").asDouble());
            range.put("min", Math.min(range.path("min").asDouble(), own.path("min").asDouble())).put("max", Math.max(range.path("max").asDouble(), own.path("max").asDouble()));
            ranges.remove(key);
        }
        return beyond;
    }

    /** A quantity over space keeps its axes by their ends, and one instant, or none when that instant alone is too large. */
    private static void keepFirstInstant(ObjectNode space) {
        com.fasterxml.jackson.databind.node.ArrayNode instants = (com.fasterxml.jackson.databind.node.ArrayNode) space.path(FRAMES);
        space.put("instants", instants.size());
        while (instants.size() > 1) instants.remove(1);
        if (instants.size() == 1 && instants.get(0).size() > PREVIEW_CELLS) space.remove(FRAMES);
        for (JsonNode instant : space.path(FRAMES))
            for (int i = 0; i < instant.size(); i++)
                if (instant.get(i).isNumber()) ((ArrayNode) instant).set(i, rounded(instant.get(i)));
        for (JsonNode axis : space.path("axes")) {
            JsonNode points = ((ObjectNode) axis).remove("values");
            if (points != null && !points.isEmpty())
                ((ObjectNode) axis).put("from", rounded(points.get(0))).put("to", rounded(points.get(points.size() - 1))).put("points", points.size());
        }
    }

    /** The first frame closest in time. */
    private static int nearestFrame(JsonNode frames, double time) {
        int nearest = 0;
        for (int i = 1; i < frames.size(); i++)
            if (Math.abs(frames.get(i).path("t").asDouble() - time)
                    < Math.abs(frames.get(nearest).path("t").asDouble() - time))
                nearest = i;
        return nearest;
    }

    private static void keepAround(java.util.Set<Integer> kept, int index, int count) {
        kept.add(index);
        kept.add(Math.max(0, index - 1));
        kept.add(Math.min(count - 1, index + 1));
    }

    /**
     * Routing needs only what distinguishes one topic from another: its name, grade, the curriculum description
     * written for routing, the curriculum contents and the titles of its worked examples.
     */
    private String schemaDescription(SchemaVersion schema, int characterBudget) {
        JsonNode definition = schema.getDefinition();
        StringBuilder summary = new StringBuilder();
        appendBounded(summary, schema.getName(), characterBudget);
        if (definition.hasNonNull(GRADE))
            appendBounded(summary, "(lớp " + definition.path(GRADE).asText() + ").", characterBudget);
        appendBounded(summary, definition.path(DESCRIPTION).asText(""), characterBudget);
        for (JsonNode content : definition.path(CURRICULUM))
            appendBounded(summary, content.path("name").asText("") + ": " + content.path("summary").asText(""),
                    characterBudget);
        StringBuilder examples = new StringBuilder();
        for (JsonNode capability : definition.path(CAPABILITIES)) {
            String title = capability.path(TITLE).asText("");
            if (!title.isBlank())
                examples.append(examples.isEmpty() ? "Ví dụ: " : "; ").append(title);
        }
        appendBounded(summary, examples.toString(), characterBudget);
        return summary.toString();
    }

    private void appendBounded(StringBuilder target, String value, int characterBudget) {
        if (value == null || value.isBlank() || target.length() >= characterBudget)
            return;
        if (!target.isEmpty())
            target.append(' ');
        int remaining = characterBudget - target.length();
        target.append(value, 0, Math.min(value.length(), remaining));
    }

    private String runnerUp(JsonNode probabilities, String selectedId) {
        String best = "";
        double bestValue = -1;
        var fields = probabilities.fields();
        while (fields.hasNext()) {
            var field = fields.next();
            if (!field.getKey().equals(selectedId) && field.getValue().asDouble(0) > bestValue) {
                best = field.getKey();
                bestValue = field.getValue().asDouble(0);
            }
        }
        return best;
    }

    private double margin(JsonNode probabilities, String selectedId) {
        double selected = probabilities.path(selectedId).asDouble(0);
        double second = 0;
        var fields = probabilities.fields();
        while (fields.hasNext()) {
            var field = fields.next();
            if (!field.getKey().equals(selectedId))
                second = Math.max(second, field.getValue().asDouble(0));
        }
        return selected - second;
    }

}
