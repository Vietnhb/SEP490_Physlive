package com.example.backend.system.reviewer.controller;

import com.example.backend.system.jobs.service.LongJobs;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.http.ResponseEntity;
import com.example.backend.base.crud.model.enums.LifecycleStatus;
import com.example.backend.exception.ApiException;
import com.example.backend.system.physics.dto.SchemaContracts;
import com.example.backend.system.physics.model.entity.SchemaVersion;
import com.example.backend.system.reviewer.service.ReviewerVersionService;
import com.example.backend.system.reviewer.service.SandboxAi;
import com.example.backend.system.reviewer.service.TopicExtraction;
import com.example.backend.system.simulation.service.AIService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.validation.Valid;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/reviewer")
@RequiredArgsConstructor
public class ReviewerVersionsController {
    private final ReviewerVersionService service;
    private final AIService aiService;
    private final SandboxAi sandbox;
    private final TopicExtraction extraction;
    private final ObjectMapper json;
    private final LongJobs jobs;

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
    public ResponseEntity<Object> sandboxUnderstand(@RequestBody SandboxUnderstandRequest request,
            @RequestHeader(name = LongJobs.ID_HEADER, required = false) UUID job) {
        if (request == null) throw ApiException.badRequest("Thiếu dữ liệu thử nghiệm chủ đề");
        SchemaVersion pinned = buildTransientSchema(request.schemaId(), request.version(), request.name(), request.topic(), request.definition());
        return jobs.run(job, "SANDBOX", null, () -> sandbox.ask(SandboxAi.Step.ANALYSE, pinned.getSchemaId(), pinned.getVersion(),
                client -> aiService.understandWithin(pinned, request.description(), client)));
    }

    @PostMapping("/schema-versions/sandbox/generate")
    public ResponseEntity<Object> sandboxGenerate(@RequestBody SandboxGenerateRequest request,
            @RequestHeader(name = LongJobs.ID_HEADER, required = false) UUID job) {
        if (request == null || request.plan() == null || !request.plan().isObject())
            throw ApiException.badRequest("Thiếu kế hoạch mô phỏng đã phân tích để dựng thử");
        SchemaVersion pinned = buildTransientSchema(request.schemaId(), request.version(), request.name(), request.topic(), request.definition());
        return jobs.run(job, "SANDBOX", null, () -> sandbox.ask(SandboxAi.Step.DRAW, pinned.getSchemaId(), pinned.getVersion(),
                client -> aiService.generateWithin(pinned, request.plan(), client)));
    }

    @PostMapping("/schema-versions/sandbox/compute")
    public ObjectNode sandboxCompute(@RequestBody SandboxComputeRequest request) {
        if (request == null || request.simulation() == null || !request.simulation().isObject())
            throw ApiException.badRequest("Thiếu dữ liệu mô phỏng để tính lại thông số");
        SchemaVersion pinned = buildTransientSchema(request.schemaId(), request.version(), request.name(), request.topic(), request.definition());
        return aiService.computeWithin(pinned, request.simulation(), request.parameters());
    }

    private static final Set<String> IMAGE_TYPES = Set.of("image/png", "image/jpeg", "image/webp", "image/gif");

    @PostMapping(path = "/schema-versions/ai-extract", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Object> aiExtractTopic(
            @RequestPart(value = "file", required = false) MultipartFile file,
            @RequestParam(required = false) String notes,
            @RequestParam(required = false) String schemaId,
            @RequestParam(required = false) String version,
            @RequestParam(required = false) Integer pageFrom,
            @RequestParam(required = false) Integer pageTo,
            @RequestParam(required = false) String mode,
            @RequestParam(required = false) String currentStateJson,
            @RequestHeader(name = LongJobs.ID_HEADER, required = false) UUID job) {
        StringBuilder docText = new StringBuilder();
        if (notes != null && !notes.isBlank()) docText.append(notes.trim());
        byte[] imageBytes = null;
        String imageMediaType = null;

        if (file != null && !file.isEmpty()) {
            if (file.getSize() > 25L * 1024 * 1024) {
                throw ApiException.badRequest("Tệp tải lên vượt quá giới hạn 25 MB.");
            }
            String contentType = file.getContentType() == null ? "" : file.getContentType().toLowerCase(Locale.ROOT);
            String filename = file.getOriginalFilename() == null ? "" : file.getOriginalFilename().toLowerCase(Locale.ROOT);
            try {
                if (IMAGE_TYPES.contains(contentType) || filename.endsWith(".png") || filename.endsWith(".jpg") || filename.endsWith(".jpeg") || filename.endsWith(".webp")) {
                    imageBytes = file.getBytes();
                    imageMediaType = IMAGE_TYPES.contains(contentType) ? contentType : (filename.endsWith(".png") ? "image/png" : "image/jpeg");
                } else if (filename.endsWith(".pdf") || contentType.contains("pdf")) {
                    String extracted = extractPdfText(file, pageFrom, pageTo);
                    if (extracted.isBlank()) {
                        throw ApiException.badRequest("Tệp PDF này là bản scan dạng ảnh (không có lớp văn bản). Vui lòng chụp ảnh các trang cần trích xuất (.png, .jpg) rồi tải lên để AI đọc OCR.");
                    }
                    if (!docText.isEmpty()) docText.append("\n\n");
                    docText.append(extracted);
                } else if (filename.endsWith(".docx") || contentType.contains("wordprocessingml")) {
                    String extracted = extractDocxText(file);
                    if (!extracted.isBlank()) {
                        if (!docText.isEmpty()) docText.append("\n\n");
                        docText.append(extracted);
                    }
                } else if (filename.endsWith(".txt") || filename.endsWith(".md") || filename.endsWith(".csv") || filename.endsWith(".json") || contentType.startsWith("text/") || contentType.contains("json")) {
                    String text = new String(file.getBytes(), StandardCharsets.UTF_8).trim();
                    if (!text.isBlank()) {
                        if (!docText.isEmpty()) docText.append("\n\n");
                        docText.append(text);
                    }
                } else {
                    throw ApiException.badRequest("Định dạng tệp chưa được hỗ trợ. Vui lòng dùng .pdf, .docx, .txt, .md, .csv, .json hoặc ảnh (.png, .jpg, .webp).");
                }
            } catch (ApiException ex) {
                throw ex;
            } catch (IOException ex) {
                throw ApiException.badRequest("Không thể đọc nội dung tệp đã tải lên.");
            }
        }

        JsonNode currentState = null;
        if (currentStateJson != null && !currentStateJson.isBlank()) {
            try {
                currentState = json.readTree(currentStateJson);
            } catch (IOException ignored) {
                currentState = null;
            }
        }
        boolean multi = "multi".equalsIgnoreCase(mode);
        TopicExtraction.Picture picture = imageBytes == null || imageBytes.length == 0 ? null : new TopicExtraction.Picture(imageBytes, imageMediaType);
        JsonNode state = currentState;
        return jobs.run(job, "SANDBOX", null, () -> extraction.extract(schemaId, version, docText.toString(), picture, state, multi));
    }

    private static String extractPdfText(MultipartFile file, Integer pageFrom, Integer pageTo) throws IOException {
        try (org.apache.pdfbox.pdmodel.PDDocument pdf = org.apache.pdfbox.Loader.loadPDF(file.getBytes())) {
            int total = pdf.getNumberOfPages();
            if (total <= 0) return "";
            int start = pageFrom != null && pageFrom >= 1 ? Math.min(pageFrom, total) : 1;
            int defaultEnd = Math.min(total, start + 29);
            int end = pageTo != null && pageTo >= start ? Math.min(pageTo, Math.min(total, start + 49)) : defaultEnd;
            org.apache.pdfbox.text.PDFTextStripper stripper = new org.apache.pdfbox.text.PDFTextStripper();
            stripper.setStartPage(start);
            stripper.setEndPage(end);
            String raw = stripper.getText(pdf);
            if (raw == null) return "";
            String cleaned = raw.replace("\r\n", "\n").trim();
            return cleaned.length() > 45000 ? cleaned.substring(0, 45000) : cleaned;
        }
    }

    private static String extractDocxText(MultipartFile file) throws IOException {
        StringBuilder out = new StringBuilder();
        try (ZipInputStream zis = new ZipInputStream(file.getInputStream())) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if ("word/document.xml".equalsIgnoreCase(entry.getName())) {
                    String xml = new String(zis.readAllBytes(), StandardCharsets.UTF_8);
                    String plain = xml
                            .replaceAll("</w:p>", "\n")
                            .replaceAll("</w:tr>", "\n")
                            .replaceAll("<w:tab/>", "\t")
                            .replaceAll("<[^>]+>", "")
                            .replace("&amp;", "&")
                            .replace("&lt;", "<")
                            .replace("&gt;", ">")
                            .replace("&quot;", "\"")
                            .replace("&apos;", "'");
                    out.append(plain.trim());
                    break;
                }
            }
        }
        return out.toString();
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
