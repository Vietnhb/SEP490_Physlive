package com.example.backend.system.reviewer.service;

import com.example.backend.exception.ApiException;
import com.example.backend.integration.ai.AIClient;
import com.example.backend.integration.ai.AiFailure;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

/** Reads the objects, quantities and laws of a topic, or of several, out of a reviewer's own material. */
@Service
@RequiredArgsConstructor
public class TopicExtraction {
    /** Longer material is read up to here. */
    private static final int MAX_SOURCE_CHARACTERS = 30_000;

    private final SandboxAi sandbox;
    private final ObjectMapper json;

    /** An image of the material, or null bytes for none. */
    public record Picture(byte[] bytes, String mediaType) { }

    /** @param known what the topic already holds, so that only what is new comes back; null for a new one */
    public ObjectNode extract(String schemaId, String schemaVersion, String text, Picture picture, JsonNode known, boolean severalTopics) {
        if (text.isBlank() && picture == null)
            throw ApiException.badRequest("Vui lòng tải lên tệp tài liệu/ảnh hoặc nhập nội dung vật lý để AI trích xuất.");
        return sandbox.ask(SandboxAi.Step.EXTRACT, named(schemaId, "draft_topic"), named(schemaVersion, "draft"), client -> {
            String source = (text.trim() + (picture == null ? "" : read(client, picture))).trim();
            if (source.isEmpty()) throw ApiException.badRequest("Không đọc được nội dung văn bản từ tệp/ảnh đã tải lên.");
            ObjectNode input = json.createObjectNode();
            input.put("sourceContent", source.substring(0, Math.min(source.length(), MAX_SOURCE_CHARACTERS)));
            if (known != null && known.isObject()) input.set("currentState", known);
            JsonNode extracted = client.text(input, () -> prompt(severalTopics ? "topic-batch-extract-system" : "topic-extract-system"));
            if (extracted == null || !extracted.isObject()) throw new AiFailure(AiFailure.Kind.BAD_ANSWER, "Kết quả phân tích tài liệu của AI không hợp lệ");
            return json.createObjectNode().set("extracted", extracted);
        });
    }

    private static String read(AIClient client, Picture picture) {
        String text = client.transcribe(picture.bytes(), picture.mediaType(),
                "Trích xuất toàn bộ nội dung kiến thức vật lý, đại lượng, đơn vị, đối tượng và công thức định luật từ ảnh này.",
                () -> "Transcribe all Vietnamese physics text, quantities, units, and formulas from the image accurately. Return JSON: {\"text\": \"...\"}")
                .path("text").asText("").trim();
        return text.isEmpty() ? "" : "\n\n--- Nội dung đọc từ ảnh ---\n" + text;
    }

    private static String named(String value, String otherwise) { return value == null || value.isBlank() ? otherwise : value.trim(); }

    private static String prompt(String name) {
        try {
            return new ClassPathResource("prompts/" + name + ".txt").getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }
}
