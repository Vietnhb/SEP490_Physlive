package com.example.backend.integration.ai;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.core.JsonValue;
import com.anthropic.core.http.StreamResponse;
import com.anthropic.errors.AnthropicException;
import com.anthropic.errors.AnthropicServiceException;
import com.anthropic.errors.RateLimitException;
import com.anthropic.helpers.MessageAccumulator;
import com.anthropic.models.messages.Base64ImageSource;
import com.anthropic.models.messages.CacheControlEphemeral;
import com.anthropic.models.messages.ContentBlockParam;
import com.anthropic.models.messages.ImageBlockParam;
import com.anthropic.models.messages.Message;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.OutputConfig;
import com.anthropic.models.messages.OutputTokensDetails;
import com.anthropic.models.messages.RawMessageStreamEvent;
import com.anthropic.models.messages.StopReason;
import com.anthropic.models.messages.TextBlockParam;
import com.anthropic.models.messages.Usage;
import com.example.backend.exception.ApiException;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Calls Claude through the Anthropic Messages API for the same three jobs the OpenAI-compatible path serves:
 * reading a problem, reading an image of one, and drawing a scene. Each answer is the model's text; the caller
 * parses and validates the JSON it holds exactly as it does for any other provider.
 */
final class AnthropicMessages {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(AnthropicMessages.class);
    static final String HOST = "api.anthropic.com";
    /** Models that may hand a refused request to another model on the server side. */
    private static final Set<String> SERVER_FALLBACK_MODELS = Set.of(
            "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-1", "claude-fable-5-2");
    private static final Set<String> EFFORTS = Set.of("low", "medium", "high", "xhigh", "max");
    /** Room for the longest model and the thinking before it; a provider left to its own default may allow far less. */
    static final long DEFAULT_MAX_TOKENS = 16_000;

    /** One client per key and timeout: clients hold connection pools and are meant to be reused. */
    private final Map<String, AnthropicClient> clients = new ConcurrentHashMap<>();

    /** What a call is for (named in the usage log), and how it reaches which model. */
    record Access(String operation, String apiKey, Duration timeout, String model) { }

    /** The usage a call reported, for the caller's allowance. */
    record Answer(String text, long tokens) { }

    static boolean isAnthropic(java.net.URI baseUrl) {
        return baseUrl != null && HOST.equalsIgnoreCase(baseUrl.getHost());
    }

    /**
     * The user message is shared + own, read by the model as one text. What is shared is the same for other calls
     * soon after (a correction round, another description of the topic), which read it back from the cache.
     */
    Answer text(Access access, String system, String shared, String own, String effort, long maxTokens) {
        return send(access, textParams(access.model(), system, shared, own, effort, maxTokens));
    }

    static MessageCreateParams textParams(String model, String system, String shared, String own, String effort, long maxTokens) {
        MessageCreateParams.Builder params = base(model, system, effort, maxTokens);
        if (shared.isEmpty()) return params.addUserMessage(own).build();
        return params.addUserMessageOfContentBlockParams(List.of(
                ContentBlockParam.ofText(cached(shared)),
                ContentBlockParam.ofText(TextBlockParam.builder().text(own).build()))).build();
    }

    private static TextBlockParam cached(String text) {
        return TextBlockParam.builder().text(text).cacheControl(CacheControlEphemeral.builder().build()).build();
    }

    Answer image(Access access, String system, String instruction, byte[] bytes, String mediaType) {
        ImageBlockParam image = ImageBlockParam.builder()
                .source(Base64ImageSource.builder()
                        .data(Base64.getEncoder().encodeToString(bytes))
                        .mediaType(Base64ImageSource.MediaType.of(mediaType.toLowerCase(Locale.ROOT)))
                        .build())
                .build();
        MessageCreateParams.Builder params = base(access.model(), system, "", DEFAULT_MAX_TOKENS)
                .addUserMessageOfContentBlockParams(List.of(
                        ContentBlockParam.ofImage(image),
                        ContentBlockParam.ofText(TextBlockParam.builder().text(instruction).build())));
        return send(access, params.build());
    }

    private static MessageCreateParams.Builder base(String model, String system, String effort, long maxTokens) {
        MessageCreateParams.Builder params = MessageCreateParams.builder()
                .model(model)
                .maxTokens(maxTokens > 0 ? maxTokens : DEFAULT_MAX_TOKENS)
                // The system prompt (law catalogue, response contract) is the same on every call of a job, and a
                // correction round or the next teacher within five minutes reads it back at a fraction of the price.
                .systemOfTextBlockParams(List.of(cached(system)));
        String level = effort == null ? "" : effort.trim().toLowerCase(Locale.ROOT);
        if (EFFORTS.contains(level))
            params.outputConfig(OutputConfig.builder().effort(OutputConfig.Effort.of(level)).build());
        if (SERVER_FALLBACK_MODELS.contains(model))
            params.putAdditionalHeader("anthropic-beta", "server-side-fallback-2026-07-01")
                    .putAdditionalBodyProperty("fallbacks", JsonValue.from("default"));
        return params;
    }

    /** Streams the answer so a long one never runs into an HTTP timeout, then reads the finished message. */
    private Answer send(Access access, MessageCreateParams params) {
        AnthropicClient client = clients.computeIfAbsent(access.apiKey() + "|" + access.timeout(),
                ignored -> AnthropicOkHttpClient.builder().apiKey(access.apiKey()).timeout(access.timeout()).maxRetries(2).build());
        MessageAccumulator accumulator = MessageAccumulator.create();
        try (StreamResponse<RawMessageStreamEvent> stream = client.messages().createStreaming(params)) {
            stream.stream().forEach(accumulator::accumulate);
        } catch (RateLimitException ex) {
            throw ApiException.unavailable("Dịch vụ AI đang quá tải. Vui lòng thử lại sau ít phút");
        } catch (AnthropicServiceException ex) {
            throw ApiException.upstream("Yêu cầu đến dịch vụ AI thất bại với mã HTTP " + ex.statusCode() + ". Vui lòng thử lại.");
        } catch (AnthropicException ex) {
            // broken off while answering: what was read and written so far is billed, but never reported
            log.warn("ANTHROPIC_INTERRUPTED operation={} model={} cause={}", access.operation(), access.model(), ex.getClass().getSimpleName());
            throw ApiException.upstream("Không thể hoàn tất yêu cầu AI. Vui lòng thử lại");
        }
        Message message = accumulator.message();
        StopReason stop = message.stopReason().orElse(null);
        // before an unusable answer is refused below: it is billed like any other
        logUsage(access.operation(), message, stop);
        if (StopReason.REFUSAL.equals(stop))
            throw ApiException.unprocessable("Dịch vụ AI từ chối xử lý nội dung này. Vui lòng diễn đạt lại đề bài");
        if (StopReason.MAX_TOKENS.equals(stop))
            throw ApiException.upstream("Câu trả lời của AI chưa được tạo đầy đủ. Vui lòng thử lại hoặc rút gọn mô tả");
        StringBuilder text = new StringBuilder();
        message.content().forEach(block -> block.text().ifPresent(part -> text.append(part.text())));
        // input_tokens leaves out what was written to or read from the cache; the school's allowance counts all of it
        long tokens = message.usage().inputTokens() + message.usage().cacheCreationInputTokens().orElse(0L)
                + message.usage().cacheReadInputTokens().orElse(0L) + message.usage().outputTokens();
        return new Answer(text.toString(), tokens);
    }

    /** Each kind of token has its own price, so a call's cost can only be worked out from all of them. */
    private static void logUsage(String operation, Message message, StopReason stop) {
        Usage usage = message.usage();
        log.info("ANTHROPIC_USAGE operation={} model={} input={} cacheWrite={} cacheRead={} output={} thinking={} stop={}", operation,
                message.model().asString(), usage.inputTokens(), usage.cacheCreationInputTokens().orElse(0L),
                usage.cacheReadInputTokens().orElse(0L), usage.outputTokens(),
                usage.outputTokensDetails().map(OutputTokensDetails::thinkingTokens).orElse(0L), stop);
    }
}
