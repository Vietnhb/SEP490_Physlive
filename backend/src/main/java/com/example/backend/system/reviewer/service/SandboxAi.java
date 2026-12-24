package com.example.backend.system.reviewer.service;

import com.example.backend.config.AIProperties;
import com.example.backend.config.JevProperties;
import com.example.backend.exception.ApiException;
import com.example.backend.integration.ai.AIClient;
import com.example.backend.integration.ai.AiFailure;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.reviewer.model.entity.ReviewerAiSetting;
import com.example.backend.system.reviewer.repository.ReviewerAiSettingRepository;
import com.example.backend.system.school.service.AiQuotaService;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.net.URI;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.function.Function;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/** The AI a reviewer brings to the sandbox: their own key, and their models tried from left to right until one answers. */
@Service
@RequiredArgsConstructor
@Slf4j
public class SandboxAi {
    /** What the AI is asked for: how the step is named to the reviewer, how its use is counted, and what a useless answer means there. */
    public enum Step {
        ANALYSE("phân tích đề", "SANDBOX_", false,
                "trả về kết quả phân tích đề không đúng định dạng JSON yêu cầu. Hãy bấm “Tiếp tục” thử lại hoặc đổi Model đọc đề"),
        DRAW("dựng mô phỏng", "SANDBOX_", true,
                "đã đọc được đề nhưng trả về bản vẽ không đúng cấu trúc mô phỏng. Hãy bấm “Dựng mô phỏng” thử lại, hoặc đổi sang model khác"),
        EXTRACT("trích xuất tài liệu", "SANDBOX_EXTRACT_", false,
                "trả về kết quả trích xuất không đúng định dạng JSON yêu cầu. Hãy thử lại hoặc đổi Model đọc đề");

        private final String label;
        private final String operationPrefix;
        private final boolean drawing;
        private final String badAnswer;

        Step(String label, String operationPrefix, boolean drawing, String badAnswer) {
            this.label = label;
            this.operationPrefix = operationPrefix;
            this.drawing = drawing;
            this.badAnswer = badAnswer;
        }
    }

    private static final String SETTINGS = " trong mục “Token AI nội bộ”.";
    /** Gemini counts its reasoning in what it may write, so it is given the most it accepts. */
    private static final int GEMINI_OUTPUT_TOKENS = 65536;

    private final ReviewerAiSettingRepository settings;
    private final CurrentUserService currentUser;
    private final ReviewerApiKeyCipher cipher;
    private final AiQuotaService quota;
    private final AIProperties ai;
    private final JevProperties jev;
    private final ObjectMapper json;

    /** Does one step with the first of the reviewer's models that can; the answer says which one it was and what was used. */
    public ObjectNode ask(Step step, String schemaId, String schemaVersion, Function<AIClient, ObjectNode> work) {
        ReviewerAiSetting own = own();
        List<String> readers = models(own.getTextModel());
        List<String> drawers = models(own.getVisualModel());
        List<String> candidates = step.drawing ? drawers : readers;
        List<String> tried = new ArrayList<>();
        for (int i = 0; ; i++) {
            String model = candidates.get(i);
            boolean last = i + 1 == candidates.size();
            AIClient client = client(own, step.drawing ? readers.get(0) : model, step.drawing ? model : drawers.get(0));
            quota.beginInternalScope(schemaId, schemaVersion, step.operationPrefix, providerOf(own), model);
            try {
                ObjectNode answer = work.apply(client);
                AiQuotaService.UsageSummary usage = quota.endInternalScope();
                answer.put("sandbox", true).put("usedModel", model);
                answer.putObject("sandboxUsage").put("tokens", usage.tokens()).put("calls", usage.calls());
                return answer;
            } catch (RuntimeException ex) {
                AiFailure failure = failureOf(ex);
                log.warn("SANDBOX_MODEL_FAILED step={} model={} kind={} cause={}", step, model, failure.kind(), ex.toString());
                tried.add(model + ": " + reason(failure));
                // another model of the same provider is refused the same key
                if (last || failure.kind() == AiFailure.Kind.KEY_REFUSED) throw tried.size() > 1 ? allFailed(step, tried) : explained(failure, step, model);
            } finally {
                quota.endInternalScope();
            }
        }
    }

    /** What our own checks refuse is told as it is; an answer so odd that reading it fails is a bad answer. */
    private static AiFailure failureOf(RuntimeException ex) {
        if (ex instanceof AiFailure failure) return failure;
        if (ex instanceof ApiException refused) throw refused;
        return new AiFailure(AiFailure.Kind.BAD_ANSWER, "Kết quả của AI không hợp lệ");
    }

    private ReviewerAiSetting own() {
        var user = currentUser.currentUserOrNull();
        return (user == null ? java.util.Optional.<ReviewerAiSetting>empty() : settings.findByUserId(user.getId()))
                .filter(own -> !cipher.decrypt(own.getApiKey()).isBlank())
                .orElseThrow(() -> ApiException.badRequest("Bạn chưa cấu hình API Key cá nhân cho Sandbox. Vui lòng vào mục “Token AI nội bộ” để nhập API Key và Model trước khi thử tạo mô phỏng."));
    }

    /** The system's own limits and temperatures, with the reviewer's provider, key and models. */
    private AIClient client(ReviewerAiSetting own, String reader, String drawer) {
        String key = cipher.decrypt(own.getApiKey()).trim();
        AIProperties.Provider reading = ai.provider();
        AIProperties.Visual drawing = ai.visual();
        int written = "gemini".equals(own.getProvider()) ? Math.max(drawing.maxCompletionTokens(), GEMINI_OUTPUT_TOKENS) : drawing.maxCompletionTokens();
        try {
            URI address = URI.create(own.getBaseUrl().trim());
            AIClient client = new AIClient(new AIProperties(
                    new AIProperties.Provider(key, address, reader, reader, reading.ocrPromptResource(), reading.connectTimeout(),
                            reading.readTimeout(), reading.understandingTemperature()),
                    new AIProperties.Visual(key, own.getProvider(), address, drawer, drawing.temperature(), drawing.readTimeout(),
                            drawing.strictStructuredOutput(), drawing.supportsResponseFormat(), written, drawing.reasoningEffort())), jev, json);
            client.setUsageMeter(quota);
            return client;
        } catch (IllegalArgumentException ex) {
            throw ApiException.badRequest("Cấu hình API Key / Model cá nhân không hợp lệ: " + ex.getMessage());
        }
    }

    private static List<String> models(String listed) {
        List<String> models = Arrays.stream(String.valueOf(listed).split(",")).map(String::trim).filter(name -> !name.isEmpty()).toList();
        if (models.isEmpty()) throw ApiException.badRequest("Bạn chưa chọn đủ model đọc đề và model dựng mô phỏng" + SETTINGS);
        return models;
    }

    /** Under which provider the use is counted; Groq is reached as an OpenAI-compatible address. */
    private static String providerOf(ReviewerAiSetting own) {
        return own.getBaseUrl().contains("groq.com") ? "groq" : own.getProvider();
    }

    private static ApiException allFailed(Step step, List<String> tried) {
        return ApiException.upstream("Đã thử lần lượt từ trái sang phải nhưng không model nào " + step.label + " được: "
                + String.join(" → ", tried) + ". Hãy thử lại hoặc kiểm tra lại danh sách model" + SETTINGS);
    }

    private static String reason(AiFailure failure) {
        return switch (failure.kind()) {
            case KEY_REFUSED -> "sai API key hoặc không có quyền";
            case UNKNOWN_MODEL -> "không tồn tại";
            case REQUEST_REFUSED -> "không hỗ trợ yêu cầu này";
            case OUT_OF_QUOTA -> "hết lượt gọi";
            case BUSY -> "quá tải";
            case PROVIDER_ERROR -> "máy chủ gặp lỗi";
            case UNREACHABLE -> "hết thời gian chờ hoặc lỗi mạng";
            case CUT_SHORT -> "câu trả lời bị cắt giữa chừng";
            case BAD_ANSWER -> "trả lời không đúng khuôn dạng";
        };
    }

    /** What went wrong with the only model there was, and what the reviewer can do about it. */
    private static ApiException explained(AiFailure failure, Step step, String model) {
        String named = "Model “" + model + "” ";
        return switch (failure.kind()) {
            case KEY_REFUSED -> ApiException.badRequest("API Key cá nhân không hợp lệ, đã hết hạn hoặc không có quyền dùng model “" + model + "”. Vui lòng kiểm tra lại API Key" + SETTINGS);
            case UNKNOWN_MODEL -> ApiException.badRequest(named + "không tồn tại, hoặc địa chỉ máy chủ của nhà cung cấp chưa đúng. Vui lòng kiểm tra lại model và Base URL" + SETTINGS);
            case REQUEST_REFUSED -> ApiException.badRequest(named + "không phù hợp để " + step.label + ". Vui lòng đổi sang model văn bản/đa phương thức khác" + SETTINGS);
            case OUT_OF_QUOTA -> ApiException.unavailable("API Key cá nhân đã vượt giới hạn lượt gọi với model “" + model + "”. Hãy đợi ít phút hoặc thêm model dự phòng cách nhau bằng dấu phẩy" + SETTINGS);
            case BUSY -> ApiException.unavailable(named + "đang tạm quá tải trên máy chủ nhà cung cấp. Hãy thử lại sau hoặc thêm model dự phòng" + SETTINGS);
            case CUT_SHORT -> ApiException.upstream(named + "bị cắt giữa chừng khi " + step.label + " do hết giới hạn token đầu ra. Hãy rút gọn nội dung hoặc thử lại.");
            case BAD_ANSWER -> ApiException.upstream(named + step.badAnswer + SETTINGS);
            case PROVIDER_ERROR, UNREACHABLE -> failure;
        };
    }
}
