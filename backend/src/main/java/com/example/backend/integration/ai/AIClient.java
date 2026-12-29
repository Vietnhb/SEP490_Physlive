package com.example.backend.integration.ai;

import com.example.backend.config.AIProperties;
import com.example.backend.config.JevProperties;
import com.example.backend.exception.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Base64;
import java.util.function.Supplier;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;

/** Provider protocols and transport; simulation planning stays in its business service. */
@Component
@lombok.extern.slf4j.Slf4j
public class AIClient {
    private static final String CHAT_COMPLETIONS = "chat/completions";
    private static final String CHOICES = "choices";
    private static final String CONTENT = "content";
    private static final String ERROR = "error";
    private static final String CUT_SHORT = "length";
    private static final String FINISH_REASON = "finish_reason";
    private static final String JSON_OBJECT = "json_object";
    private static final String MAX_COMPLETION_TOKENS = "max_completion_tokens";
    private static final String MESSAGE = "message";
    private static final String MESSAGES = "messages";
    private static final String MODEL = "model";
    private static final String MODEL_OPERATION = "MODEL";
    private static final String OCR_OPERATION = "OCR";
    private static final String RESPONSE_FORMAT = "response_format";
    private static final String SCENE_OPERATION = "SCENE";
    private static final String SYSTEM = "system";
    private static final String TEMPERATURE = "temperature";
    private final AIProperties ai;
    private final JevProperties jev;
    private final ObjectMapper json;
    private final HttpClient http;
    /** Counts each provider call against the caller's allowance; absent where nothing is metered. */
    private AiUsageMeter meter;
    /** Claude, chosen by pointing AI_BASE_URL at api.anthropic.com or setting AI_VISUAL_PROVIDER=anthropic. */
    private final AnthropicMessages anthropic = new AnthropicMessages();

    public AIClient(AIProperties ai, JevProperties jev, ObjectMapper json) {
        this.ai = ai;
        this.jev = jev;
        this.json = json;
        this.http = HttpClient.newBuilder().connectTimeout(ai.provider().connectTimeout()).build();
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setUsageMeter(AiUsageMeter meter) { this.meter = meter; }

    public JsonNode route(String state, JsonNode questions) {
        ObjectNode body = json.createObjectNode();
        body.put(MODEL, jev.model());
        body.put("state", state);
        body.set("questions", questions);
        if (body.toString().length() > jev.maximumPromptCharacters())
            throw ApiException.unprocessable("Dữ liệu chọn mô hình vượt quá giới hạn xử lý");
        return post("ROUTE", endpoint(jev.baseUrl(), "systemone"), jev.apiKey(), body, jev.timeout()).path("answers");
    }

    /**
     * What comes before the description in the input is the same for every description of the topic; a provider that
     * caches is told where it ends.
     */
    public JsonNode text(JsonNode input, Supplier<String> prompt) {
        if (ai.provider().apiKey() == null || ai.provider().apiKey().isBlank())
            throw ApiException.unavailable("Dịch vụ phân tích AI chưa được cấu hình");
        if (AnthropicMessages.isAnthropic(ai.provider().baseUrl())) {
            try {
                String user = json.writeValueAsString(input);
                int own = sharedLength(input);
                return parseJsonObject(viaAnthropic(MODEL_OPERATION, () -> anthropic.text(textAccess(MODEL_OPERATION, ai.provider().textModel()),
                        prompt.get(), user.substring(0, own), user.substring(own), "", 0)));
            } catch (IOException ex) {
                throw new AiFailure(AiFailure.Kind.BAD_ANSWER, "Kết quả phân tích của AI không hợp lệ");
            }
        }
        if (usesGenerateContentApi(ai.provider().baseUrl())) {
            try {
                return askGenerateContent(MODEL_OPERATION, ai.provider().baseUrl(), ai.provider().apiKey(),
                        ai.provider().textModel(), prompt.get(), json.writeValueAsString(input),
                        ai.provider().understandingTemperature(), 0, "low", ai.provider().readTimeout());
            } catch (IOException ex) {
                throw new AiFailure(AiFailure.Kind.BAD_ANSWER, "Kết quả phân tích của AI không hợp lệ");
            }
        }
        try {
            ObjectNode body = json.createObjectNode();
            body.put(MODEL, ai.provider().textModel());
            body.put(TEMPERATURE, ai.provider().understandingTemperature());
            body.put(MAX_COMPLETION_TOKENS, AnthropicMessages.DEFAULT_MAX_TOKENS);
            var messages = body.putArray(MESSAGES);
            messages.addObject().put("role", SYSTEM).put(CONTENT, prompt.get());
            messages.addObject().put("role", "user").put(CONTENT, json.writeValueAsString(input));
            body.set(RESPONSE_FORMAT, json.createObjectNode().put("type", JSON_OBJECT));
            JsonNode completion = post(MODEL_OPERATION, endpoint(ai.provider().baseUrl(), CHAT_COMPLETIONS), ai.provider().apiKey(),
                    body, ai.provider().readTimeout());
            return parseJsonObject(wholeAnswer(completion));
        } catch (IOException ex) {
            throw new AiFailure(AiFailure.Kind.BAD_ANSWER, "Kết quả phân tích của AI không hợp lệ");
        }
    }

    /** How much of the written input stands before the description: 0 where the description comes first or is absent. */
    private int sharedLength(JsonNode input) throws IOException {
        ObjectNode shared = json.createObjectNode();
        for (java.util.Map.Entry<String, JsonNode> field : input.properties()) {
            // written alone, the shared fields end with the brace that closes the object
            if ("description".equals(field.getKey())) return shared.isEmpty() ? 0 : json.writeValueAsString(shared).length() - 1;
            shared.set(field.getKey(), field.getValue());
        }
        return 0;
    }

    private AnthropicMessages.Access textAccess(String operation, String model) {
        return new AnthropicMessages.Access(operation, ai.provider().apiKey(), ai.provider().readTimeout(), model);
    }

    public JsonNode transcribe(byte[] bytes, String mediaType, String context, Supplier<String> prompt) {
        if (ai.provider().apiKey() == null || ai.provider().apiKey().isBlank())
            throw ApiException.unavailable("Dịch vụ nhận dạng ảnh chưa được cấu hình");
        String instruction = context == null || context.isBlank()
                ? "Transcribe the image."
                : "Transcribe the image. User context, only to help read unclear symbols: " + context;
        if (AnthropicMessages.isAnthropic(ai.provider().baseUrl())) {
            try {
                return parseJsonObject(viaAnthropic(OCR_OPERATION, () -> anthropic.image(textAccess(OCR_OPERATION, ai.provider().visionModel()),
                        prompt.get(), instruction, bytes, mediaType)));
            } catch (IOException ex) {
                throw new AiFailure(AiFailure.Kind.BAD_ANSWER, "Kết quả nhận dạng ảnh không hợp lệ");
            }
        }
        if (usesGenerateContentApi(ai.provider().baseUrl())) {
            try {
                return askGenerateContentImage(ai.provider().baseUrl(), ai.provider().apiKey(),
                        ai.provider().visionModel(), prompt.get(), instruction, bytes, mediaType,
                        ai.provider().understandingTemperature(), ai.provider().readTimeout());
            } catch (IOException ex) {
                throw new AiFailure(AiFailure.Kind.BAD_ANSWER, "Kết quả nhận dạng ảnh không hợp lệ");
            }
        }
        try {
            String dataUrl = "data:" + mediaType + ";base64," + Base64.getEncoder().encodeToString(bytes);
            ObjectNode body = json.createObjectNode();
            body.put(MODEL, ai.provider().visionModel());
            body.put(TEMPERATURE, ai.provider().understandingTemperature());
            body.put(MAX_COMPLETION_TOKENS, AnthropicMessages.DEFAULT_MAX_TOKENS);
            var messages = body.putArray(MESSAGES);
            messages.addObject().put("role", SYSTEM).put(CONTENT, prompt.get());
            ObjectNode user = messages.addObject();
            user.put("role", "user");
            var content = user.putArray(CONTENT);
            content.addObject().put("type", "text").put("text", instruction);
            content.addObject().put("type", "image_url").putObject("image_url").put("url", dataUrl);
            body.set(RESPONSE_FORMAT, json.createObjectNode().put("type", JSON_OBJECT));
            JsonNode completion = post(OCR_OPERATION, endpoint(ai.provider().baseUrl(), CHAT_COMPLETIONS), ai.provider().apiKey(),
                    body, ai.provider().readTimeout());
            return parseJsonObject(wholeAnswer(completion));
        } catch (IOException ex) {
            throw new AiFailure(AiFailure.Kind.BAD_ANSWER, "Kết quả nhận dạng ảnh không hợp lệ");
        }
    }

    /**
     * The text of the first choice. A provider that runs out of room still closes the JSON, so an answer cut short
     * reads like a whole one with its end missing: only the reason it stopped tells them apart.
     */
    private static String wholeAnswer(JsonNode completion) {
        JsonNode choice = completion.path(CHOICES).path(0);
        if (CUT_SHORT.equals(choice.path(FINISH_REASON).asText()))
            throw new AiFailure(AiFailure.Kind.CUT_SHORT, "Câu trả lời của AI chưa được tạo đầy đủ. Vui lòng thử lại hoặc rút gọn mô tả");
        return choice.path(MESSAGE).path(CONTENT).asText("");
    }

    public JsonNode visual(JsonNode input, String system, JsonNode contract) {
        if (ai.visual().apiKey() == null || ai.visual().apiKey().isBlank())
            throw ApiException.unavailable("Dịch vụ tạo cảnh minh họa AI chưa được cấu hình. Vui lòng liên hệ quản trị viên");
        if ("gemini_interactions".equalsIgnoreCase(ai.visual().provider())) {
            return askInteraction(input, system, contract);
        }
        if ("gemini".equalsIgnoreCase(ai.visual().provider()) || usesGenerateContentApi(ai.visual().baseUrl())) {
            try {
                String withContract = system + "\n\nRESPONSE CONTRACT (JSON Schema):\n" + contract
                        + "\n\nAnswer with the JSON object only.";
                return askGenerateContent(SCENE_OPERATION, ai.visual().baseUrl(), ai.visual().apiKey(),
                        ai.visual().model(), withContract, json.writeValueAsString(input),
                        ai.visual().temperature(), ai.visual().maxCompletionTokens(),
                        ai.visual().reasoningEffort(), ai.visual().readTimeout());
            } catch (IOException ex) {
                throw new AiFailure(AiFailure.Kind.BAD_ANSWER, "Dữ liệu cảnh minh họa của AI không hợp lệ");
            }
        }
        if ("anthropic".equalsIgnoreCase(ai.visual().provider())) {
            try {
                // the contract travels in the prompt; the answer is parsed and validated server-side like any other
                String withContract = system + "\n\nRESPONSE CONTRACT (JSON Schema):\n" + contract
                        + "\n\nAnswer with the JSON object only.";
                String user = json.writeValueAsString(input);
                return parseJsonObject(viaAnthropic(SCENE_OPERATION, () -> anthropic.text(
                        new AnthropicMessages.Access(SCENE_OPERATION, ai.visual().apiKey(), ai.visual().readTimeout(), ai.visual().model()),
                        withContract, "", user, ai.visual().reasoningEffort(), ai.visual().maxCompletionTokens())));
            } catch (IOException ex) {
                throw new AiFailure(AiFailure.Kind.BAD_ANSWER, "Dữ liệu cảnh minh họa của AI không hợp lệ");
            }
        }
        try {
            boolean openRouter = "openrouter".equalsIgnoreCase(ai.visual().provider());
            ObjectNode body = json.createObjectNode();
            body.put(MODEL, ai.visual().model());
            body.put(TEMPERATURE, ai.visual().temperature());
            // OpenRouter normalises max_tokens across providers; reasoning tokens count
            // toward it.
            body.put(openRouter ? "max_tokens" : MAX_COMPLETION_TOKENS, ai.visual().maxCompletionTokens());
            if (!ai.visual().reasoningEffort().isEmpty()) putReasoning(body, openRouter);
            // The JSON contract is written into the prompt only for requests where the
            // provider
            // does not enforce it (json_object / plain fallback); strict json_schema
            // requests carry
            // it once, in response_format, instead of twice.
            String withContract = system + "\n\nRESPONSE CONTRACT (JSON Schema):\n" + contract;
            String user = json.writeValueAsString(input);
            var messages = body.putArray(MESSAGES);
            messages.addObject().put("role", SYSTEM).put(CONTENT, withContract);
            messages.addObject().put("role", "user").put(CONTENT, user);
            // Providers may opt out of response_format; the contract remains in
            // the prompt and the response is parsed and validated server-side.
            JsonNode completion;
            if (ai.visual().supportsResponseFormat()) {
                completion = postStructured(structuredRequest(body, system, user, contract, openRouter), body);
            } else {
                completion = post(SCENE_OPERATION, endpoint(ai.visual().baseUrl(), CHAT_COMPLETIONS), ai.visual().apiKey(), body, ai.visual().readTimeout());
            }
            return visualAnswer(completion);
        } catch (IOException ex) {
            throw new AiFailure(AiFailure.Kind.BAD_ANSWER, "Dữ liệu cảnh minh họa của AI không hợp lệ");
        }
    }

    private void putReasoning(ObjectNode body, boolean openRouter) {
        if (openRouter)
            body.putObject("reasoning").put("effort", ai.visual().reasoningEffort()).put("exclude", true);
        else
            body.put("reasoning_effort", ai.visual().reasoningEffort());
    }

    /** The request with structured output: a strict JSON schema (the contract sent once), or plain JSON mode. */
    private ObjectNode structuredRequest(ObjectNode body, String system, String user, JsonNode contract, boolean openRouter) {
        ObjectNode structured = body.deepCopy();
        ObjectNode format = structured.putObject(RESPONSE_FORMAT);
        if (ai.visual().strictStructuredOutput()) {
            var strictMessages = structured.putArray(MESSAGES);
            strictMessages.addObject().put("role", SYSTEM).put(CONTENT, system);
            strictMessages.addObject().put("role", "user").put(CONTENT, user);
            format.put("type", "json_schema");
            format.putObject("json_schema").put("name", "simulation_visual").put("strict", true).set("schema",
                    contract);
        } else
            format.put("type", JSON_OBJECT);
        // Route only to endpoints that honour structured output (free models have many
        // hosts).
        if (openRouter)
            structured.putObject("provider").put("require_parameters", true);
        return structured;
    }

    /** The scene JSON from the first choice; a cut-off answer or a provider error is an upstream failure. */
    private JsonNode visualAnswer(JsonNode completion) throws IOException {
        JsonNode choice = completion.path(CHOICES).path(0);
        if (CUT_SHORT.equals(choice.path(FINISH_REASON).asText()))
            throw new AiFailure(AiFailure.Kind.CUT_SHORT, "Cảnh minh họa AI chưa được tạo đầy đủ. Vui lòng thử lại hoặc rút gọn mô tả");
        if (completion.has(ERROR) && choice.isMissingNode()) {
            log.warn("Visual AI provider error: {}", completion.path(ERROR).path(MESSAGE)
                    .asText("unknown").replace(ai.visual().apiKey(), "[redacted]"));
            throw new AiFailure(AiFailure.Kind.PROVIDER_ERROR, "Dịch vụ tạo cảnh minh họa AI gặp lỗi. Vui lòng thử lại.");
        }
        // parseModelJson returns a JSON object or throws
        return parseModelJson(choice.path(MESSAGE).path(CONTENT));
    }

    /**
     * Asks with the structured-output parameters. Where no endpoint accepts them, asks again with the prompt-level
     * contract alone, which is still parsed and validated afterwards.
     */
    private JsonNode postStructured(ObjectNode structured, ObjectNode plain) {
        URI uri = endpoint(ai.visual().baseUrl(), CHAT_COMPLETIONS);
        try {
            return post(SCENE_OPERATION, uri, ai.visual().apiKey(), structured, ai.visual().readTimeout());
        } catch (AiFailure ex) {
            if (ex.kind() != AiFailure.Kind.REQUEST_REFUSED && ex.kind() != AiFailure.Kind.UNKNOWN_MODEL) throw ex;
            return post(SCENE_OPERATION, uri, ai.visual().apiKey(), plain, ai.visual().readTimeout());
        }
    }

    /**
     * Decode the documented OpenAI-compatible message content and parse its JSON
     * contract.
     */
    private JsonNode parseModelJson(JsonNode content) throws IOException {
        if (content == null || content.isNull())
            throw new IOException("Provider returned empty message content");
        String text;
        if (content.isTextual())
            text = content.textValue();
        else if (content.isArray()) {
            StringBuilder joined = new StringBuilder();
            for (JsonNode part : content) {
                if (!part.isObject() || !part.path("text").isTextual())
                    throw new IOException("Provider returned an unsupported message content part");
                joined.append(part.path("text").textValue());
            }
            text = joined.toString();
        } else
            throw new IOException("Provider returned unsupported message content");
        return parseJsonObject(text);
    }

    /**
     * Providers without response_format support often wrap JSON in markdown fences
     * or add a sentence around it; accept the single outermost JSON object only.
     */
    private JsonNode parseJsonObject(String text) throws IOException {
        String trimmed = text == null ? "" : text.trim();
        if (trimmed.startsWith("```"))
            trimmed = com.example.backend.common.text.CodeText.withoutClosingFence(com.example.backend.common.text.CodeText.withoutOpeningFence(trimmed,
                    c -> c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '_' || c == '-'));
        JsonNode result;
        try {
            result = json.readTree(trimmed);
        } catch (IOException direct) {
            int first = trimmed.indexOf('{');
            int last = trimmed.lastIndexOf('}');
            if (first < 0 || last <= first)
                throw direct;
            result = json.readTree(trimmed.substring(first, last + 1));
        }
        if (result == null || !result.isObject())
            throw new IOException("Provider response does not match the JSON object contract");
        return result;
    }

    private JsonNode askInteraction(JsonNode input, String system, JsonNode contract) {
        try {
            ObjectNode body = json.createObjectNode();
            body.put(MODEL, ai.visual().model());
            body.put("store", false);
            body.put("input", system + "\n\nUSER_INPUT_JSON:\n" + json.writeValueAsString(input));
            ObjectNode format = body.putObject(RESPONSE_FORMAT);
            format.put("type", "text");
            format.put("mime_type", "application/json");
            format.set("schema", contract);
            JsonNode completion = post(SCENE_OPERATION, ai.visual().baseUrl(), ai.visual().apiKey(), body, ai.visual().readTimeout(), true);
            // parseJsonObject returns a JSON object or throws
            return parseJsonObject(interactionText(completion));
        } catch (IOException ex) {
            throw new AiFailure(AiFailure.Kind.BAD_ANSWER, "Dữ liệu cảnh minh họa của AI không hợp lệ");
        }
    }

    private String interactionText(JsonNode completion) {
        JsonNode steps = completion.path("steps");
        if (steps.isArray()) {
            for (JsonNode step : steps) {
                String text = modelOutputText(step);
                if (text != null) return text;
            }
        }
        String output = completion.path("output_text").asText("");
        if (!output.isBlank())
            return output;
        throw new AiFailure(AiFailure.Kind.BAD_ANSWER, "Dịch vụ AI không trả về nội dung");
    }

    /** The first non-blank text of a model-output step; null for any other step. */
    private static String modelOutputText(JsonNode step) {
        JsonNode content = step.path(CONTENT);
        if (!"model_output".equals(step.path("type").asText()) || !content.isArray()) return null;
        for (JsonNode part : content) {
            String text = part.path("text").asText("");
            if (!text.isBlank()) return text;
        }
        return null;
    }

    /** A Claude call under the same allowance and usage count as every other provider call. */
    private String viaAnthropic(String operation, java.util.function.Supplier<AnthropicMessages.Answer> call) {
        if (meter != null) meter.requireAllowance();
        AnthropicMessages.Answer answer = call.get();
        if (meter != null) {
            try {
                meter.recordUsage(operation, Math.max(1, answer.tokens()));
            } catch (RuntimeException failure) {
                log.warn("AI_USAGE_NOT_RECORDED {}", failure.getMessage());
            }
        }
        return answer.text();
    }

    private static boolean usesGenerateContentApi(URI baseUrl) {
        if (baseUrl == null) return false;
        String host = baseUrl.getHost() == null ? "" : baseUrl.getHost().toLowerCase();
        String path = baseUrl.getPath() == null ? "" : baseUrl.getPath().toLowerCase();
        if (host.endsWith("aiplatform.googleapis.com")) return true;
        return host.equals("generativelanguage.googleapis.com") && !path.contains("/openai");
    }

    private URI generateContentEndpoint(URI baseUrl, String model) {
        String base = com.example.backend.common.text.CodeText.withoutTrailingSlashes(baseUrl.toString());
        if (base.endsWith(":generateContent")) return URI.create(base);
        return URI.create(base + "/" + model + ":generateContent");
    }

    private static java.util.List<String> modelChain(String configured) {
        java.util.List<String> models = new java.util.ArrayList<>();
        if (configured != null) {
            for (String part : configured.split(",")) {
                String trimmed = part.trim();
                if (!trimmed.isEmpty()) models.add(trimmed);
            }
        }
        return models;
    }

    private static void pauseBriefly(ApiException ex) {
        if (ex instanceof AiFailure failure
                && failure.kind() != AiFailure.Kind.BUSY
                && failure.kind() != AiFailure.Kind.OUT_OF_QUOTA) {
            return;
        }
        try {
            Thread.sleep(600);
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        }
    }

    private static boolean isFallbackableModelFailure(ApiException ex) {
        if (ex instanceof AiFailure failure) {
            return switch (failure.kind()) {
                case UNKNOWN_MODEL, OUT_OF_QUOTA, BUSY, PROVIDER_ERROR, UNREACHABLE -> true;
                default -> false;
            };
        }
        return false;
    }

    private static String thinkingLevelOf(String effort) {
        if (effort == null || effort.isBlank()) return "LOW";
        return switch (effort.trim().toLowerCase()) {
            case "minimal" -> "MINIMAL";
            case "medium" -> "MEDIUM";
            case "high" -> "HIGH";
            default -> "LOW";
        };
    }

    private JsonNode postGenerateContentWithThinkingFallback(
            String operation, URI uri, String apiKey, ObjectNode bodyWithThinking, Duration timeout) {
        try {
            return postWithAuth(operation, uri, apiKey, bodyWithThinking, timeout, AuthMode.API_KEY_HEADER);
        } catch (AiFailure ex) {
            if (ex.kind() != AiFailure.Kind.REQUEST_REFUSED
                    || !bodyWithThinking.path("generationConfig").has("thinkingConfig")) {
                throw ex;
            }
            ObjectNode plain = bodyWithThinking.deepCopy();
            ((ObjectNode) plain.path("generationConfig")).remove("thinkingConfig");
            return postWithAuth(operation, uri, apiKey, plain, timeout, AuthMode.API_KEY_HEADER);
        }
    }

    private JsonNode askGenerateContent(
            String operation, URI baseUrl, String apiKey, String modelSpec, String system, String user,
            double temperature, int maxOutputTokens, String thinkingEffort, Duration timeout) throws IOException {
        ObjectNode body = json.createObjectNode();
        body.putObject("systemInstruction").putArray("parts").addObject().put("text", system);
        ObjectNode content = body.putArray("contents").addObject();
        content.put("role", "user");
        content.putArray("parts").addObject().put("text", user);
        ObjectNode genCfg = body.putObject("generationConfig");
        genCfg.put(TEMPERATURE, temperature);
        genCfg.put("responseMimeType", "application/json");
        if (maxOutputTokens > 0) genCfg.put("maxOutputTokens", maxOutputTokens);
        genCfg.putObject("thinkingConfig").put("thinkingLevel", thinkingLevelOf(thinkingEffort));
        java.util.List<String> models = modelChain(modelSpec);
        ApiException lastError = null;
        for (int i = 0; i < models.size(); i++) {
            String candidateModel = models.get(i);
            try {
                JsonNode completion = postGenerateContentWithThinkingFallback(
                        operation, generateContentEndpoint(baseUrl, candidateModel), apiKey, body, timeout);
                return parseJsonObject(extractGenerateContentText(completion));
            } catch (ApiException ex) {
                lastError = ex;
                if (i + 1 < models.size() && isFallbackableModelFailure(ex)) {
                    log.warn("Model {} failed for {} ({}); falling back to {}", candidateModel, operation, ex.getMessage(), models.get(i + 1));
                    pauseBriefly(ex);
                    continue;
                }
                throw ex;
            }
        }
        throw lastError != null ? lastError : ApiException.unavailable("Dịch vụ AI chưa được cấu hình");
    }

    private JsonNode askGenerateContentImage(
            URI baseUrl, String apiKey, String modelSpec, String system, String instruction,
            byte[] bytes, String mediaType, double temperature, Duration timeout) throws IOException {
        ObjectNode body = json.createObjectNode();
        body.putObject("systemInstruction").putArray("parts").addObject().put("text", system);
        ObjectNode content = body.putArray("contents").addObject();
        content.put("role", "user");
        var parts = content.putArray("parts");
        parts.addObject().put("text", instruction);
        ObjectNode inline = parts.addObject().putObject("inlineData");
        inline.put("mimeType", mediaType);
        inline.put("data", Base64.getEncoder().encodeToString(bytes));
        ObjectNode genCfg = body.putObject("generationConfig");
        genCfg.put(TEMPERATURE, temperature);
        genCfg.put("responseMimeType", "application/json");
        genCfg.putObject("thinkingConfig").put("thinkingLevel", "LOW");
        java.util.List<String> models = modelChain(modelSpec);
        ApiException lastError = null;
        for (int i = 0; i < models.size(); i++) {
            String candidateModel = models.get(i);
            try {
                JsonNode completion = postGenerateContentWithThinkingFallback(
                        OCR_OPERATION, generateContentEndpoint(baseUrl, candidateModel), apiKey, body, timeout);
                return parseJsonObject(extractGenerateContentText(completion));
            } catch (ApiException ex) {
                lastError = ex;
                if (i + 1 < models.size() && isFallbackableModelFailure(ex)) {
                    log.warn("Model {} failed for OCR ({}); falling back to {}", candidateModel, ex.getMessage(), models.get(i + 1));
                    continue;
                }
                throw ex;
            }
        }
        throw lastError != null ? lastError : ApiException.unavailable("Dịch vụ nhận dạng ảnh chưa được cấu hình");
    }

    private String extractGenerateContentText(JsonNode completion) {
        JsonNode candidate = completion.path("candidates").path(0);
        if ("MAX_TOKENS".equalsIgnoreCase(candidate.path("finishReason").asText("")))
            throw new AiFailure(AiFailure.Kind.CUT_SHORT, "Cảnh minh họa AI chưa được tạo đầy đủ. Vui lòng thử lại hoặc rút gọn mô tả");
        JsonNode parts = candidate.path(CONTENT).path("parts");
        StringBuilder out = new StringBuilder();
        if (parts.isArray()) {
            for (JsonNode part : parts) {
                if (part.path("thought").asBoolean(false)) continue;
                String text = part.path("text").asText("");
                if (!text.isEmpty()) out.append(text);
            }
        }
        String result = out.toString().trim();
        if (!result.isEmpty()) return result;
        throw new AiFailure(AiFailure.Kind.BAD_ANSWER, "Dịch vụ AI không trả về nội dung");
    }

    private enum AuthMode { BEARER, API_KEY_HEADER, INTERACTIONS_HEADER }

    private JsonNode post(String operation, URI uri, String apiKey, JsonNode payload, Duration timeout) {
        return postWithAuth(operation, uri, apiKey, payload, timeout, AuthMode.BEARER);
    }

    private JsonNode post(String operation, URI uri, String apiKey, JsonNode payload, Duration timeout, boolean interactionsHeader) {
        return postWithAuth(operation, uri, apiKey, payload, timeout, interactionsHeader ? AuthMode.INTERACTIONS_HEADER : AuthMode.BEARER);
    }

    private JsonNode postWithAuth(String operation, URI uri, String apiKey, JsonNode payload, Duration timeout, AuthMode authMode) {
        if (apiKey == null || apiKey.isBlank())
            throw ApiException.unavailable("Dịch vụ AI chưa được cấu hình");
        if (meter != null) meter.requireAllowance();
        try {
            HttpRequest.Builder builder = HttpRequest.newBuilder(uri).timeout(timeout)
                    .header("Content-Type", MediaType.APPLICATION_JSON_VALUE);
            if (authMode == AuthMode.INTERACTIONS_HEADER) {
                builder.header("x-goog-api-key", apiKey).header("Api-Revision", "2026-05-20");
            } else if (authMode == AuthMode.API_KEY_HEADER) {
                builder.header("x-goog-api-key", apiKey);
            } else {
                builder.header("Authorization", "Bearer " + apiKey);
            }
            HttpRequest request = builder.POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(payload))).build();
            HttpResponse<String> response = send(request, apiKey);
            if (response.statusCode() == 429)
                throw AiFailure.outOfQuota("Dịch vụ AI đang nhận quá nhiều yêu cầu (HTTP 429). Vui lòng thử lại sau ít phút.");
            if (!succeeded(response) && refusedItsAnswer(response))
                throw new AiFailure(AiFailure.Kind.BAD_ANSWER, "AI chưa viết được câu trả lời đúng khuôn dạng. Vui lòng thử lại.");
            if (!succeeded(response))
                throw AiFailure.answered(response.statusCode());
            JsonNode answer = json.readTree(response.body());
            if (meter != null) recordUsage(operation, answer, request, response.body());
            return answer;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw ApiException.unavailable("Yêu cầu AI bị gián đoạn. Vui lòng thử lại");
        } catch (IOException ex) {
            log.warn("AI provider IO failure for {} on {}: {}", operation, uri, ex.toString());
            throw new AiFailure(AiFailure.Kind.UNREACHABLE, "Không thể hoàn tất yêu cầu AI. Vui lòng thử lại");
        }
    }

    private static final int MAX_RETRIES = 2;
    /** A provider that asks for a longer pause is out of quota rather than busy: whoever is waiting is told at once. */
    private static final long LONGEST_PAUSE_SECONDS = 20;

    private static boolean succeeded(HttpResponse<String> response) { return response.statusCode() >= 200 && response.statusCode() < 300; }

    /**
     * Sends a request, again where another try can succeed: after the pause it asks for when the provider is only busy
     * (the Claude client does the same by itself), and when it refused the answer it had just written.
     */
    private HttpResponse<String> send(HttpRequest request, String apiKey) throws IOException, InterruptedException {
        for (int retries = 0; ; retries++) {
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (succeeded(response)) return response;
            log.warn("AI provider returned HTTP {}{}", response.statusCode(), errorDetail(response.body(), apiKey));
            boolean busy = response.statusCode() == 429 || response.statusCode() >= 500;
            long pause = response.headers().firstValue("retry-after").filter(value -> value.matches("\\d{1,6}")).map(Long::parseLong).orElse(1L + retries);
            if (!(busy || refusedItsAnswer(response)) || retries == MAX_RETRIES || pause > LONGEST_PAUSE_SECONDS) return response;
            Thread.sleep(Duration.ofSeconds(pause));
        }
    }

    /** The provider's own error message for the log, without the key; empty where the body holds none. */
    private String errorDetail(String body, String apiKey) {
        String message = errorOf(body).path(MESSAGE).asText("").replace(apiKey, "[redacted]");
        return message.isBlank() ? "" : ": " + message.substring(0, Math.min(400, message.length()));
    }

    /** The provider takes the JSON form asked for, but this answer did not keep to it: worth another answer, not another form. */
    private boolean refusedItsAnswer(HttpResponse<String> response) {
        return "json_validate_failed".equals(errorOf(response.body()).path("code").asText());
    }

    private JsonNode errorOf(String body) {
        try {
            return json.readTree(body).path(ERROR);
        } catch (IOException ignored) {
            // Provider errors need not be JSON; never return the raw response body.
            return com.fasterxml.jackson.databind.node.MissingNode.getInstance();
        }
    }

    private void recordUsage(String operation, JsonNode answer, HttpRequest request, String body) {
        try {
            meter.recordUsage(operation, tokensUsed(answer, request, body));
        } catch (RuntimeException failure) {
            // the answer is paid for already; a count that cannot be written must not lose it
            log.warn("AI_USAGE_NOT_RECORDED {}", failure.getMessage());
        }
    }

    /** The provider's own count where it reports one, otherwise an estimate of about four characters per token. */
    private static long tokensUsed(JsonNode answer, HttpRequest request, String body) {
        JsonNode usage = answer.path("usage");
        if (usage.path("total_tokens").canConvertToLong()) return usage.path("total_tokens").asLong();
        if (usage.path("prompt_tokens").canConvertToLong() || usage.path("completion_tokens").canConvertToLong())
            return usage.path("prompt_tokens").asLong(0) + usage.path("completion_tokens").asLong(0);
        // Jev (and Anthropic-style providers) name the two sides input and output
        if (usage.path("input_tokens").canConvertToLong() || usage.path("output_tokens").canConvertToLong())
            return usage.path("input_tokens").asLong(0) + usage.path("output_tokens").asLong(0)
                    + usage.path("cache_creation_input_tokens").asLong(0) + usage.path("cache_read_input_tokens").asLong(0);
        if (answer.path("usageMetadata").path("totalTokenCount").canConvertToLong()) return answer.path("usageMetadata").path("totalTokenCount").asLong();
        long sent = request.bodyPublisher().map(HttpRequest.BodyPublisher::contentLength).orElse(0L);
        return Math.max(1, (Math.max(0, sent) + (body == null ? 0 : body.length())) / 4);
    }

    private URI endpoint(URI base, String path) {
        String value = com.example.backend.common.text.CodeText.withoutTrailingSlashes(base.toString());
        return URI.create(value + "/" + path);
    }

}
