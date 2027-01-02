package com.example.backend.system.simulation.controller;

import com.example.backend.system.jobs.service.LongJobs;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.http.ResponseEntity;
import java.util.Map;
import com.example.backend.config.UploadProperties;
import com.example.backend.exception.ApiException;
import com.example.backend.system.library.dto.LibraryItemResponse;
import com.example.backend.system.simulation.dto.SimulationRequests;
import com.example.backend.system.simulation.service.AIService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.validation.Valid;
import java.io.IOException;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/simulation")
@RequiredArgsConstructor
public class AIController {
    private final AIService ai;
    private final UploadProperties upload;
    private final LongJobs jobs;

    @PostMapping(path = "/understand", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Object> understandText(@Valid @RequestBody SimulationRequests.Understand request,
            @RequestHeader(name = LongJobs.ID_HEADER, required = false) UUID job) {
        return jobs.run(job, "SIMULATION_UNDERSTAND", request,
                () -> ai.understandText(request.description(), request.sessionId(), request.recognizedText(), request.correctedText()));
    }

    @PostMapping(path = "/understand", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Object> understandImage(@RequestPart("file") MultipartFile file,
            @RequestParam(required = false) String text, @RequestHeader(name = LongJobs.ID_HEADER, required = false) UUID job) {
        if (file.isEmpty() || file.getSize() > upload.maxImageBytes())
            throw ApiException.badRequest("Ảnh trống hoặc vượt quá giới hạn dung lượng");
        // read here: the uploaded file is gone once the request is answered
        byte[] picture;
        try { picture = file.getBytes(); }
        catch (IOException ex) { throw ApiException.badRequest("Không thể đọc ảnh đã tải lên"); }
        return jobs.run(job, "SIMULATION_RECOGNISE", Map.of("description", text == null ? "" : text), () -> ai.understandImage(picture, text));
    }

    @PostMapping(path = "/generate", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Object> generate(@RequestBody JsonNode request, @RequestHeader(name = LongJobs.ID_HEADER, required = false) UUID job) {
        return jobs.run(job, "SIMULATION_GENERATE", request, () -> ai.generate(request));
    }

    @PostMapping(path = "/revise", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Object> revise(@Valid @RequestBody SimulationRequests.Revision request, @RequestHeader(name = LongJobs.ID_HEADER, required = false) UUID job) {
        return jobs.run(job, "SIMULATION_REVISE", request, () -> ai.revise(request.intent(), request.text()));
    }

    @PostMapping(path = "/render-diagnostics", consumes = MediaType.APPLICATION_JSON_VALUE)
    public void renderDiagnostic(@Valid @RequestBody SimulationRequests.RenderDiagnostic request) {
        ai.reportRenderDiagnostic(request.simulation(), request.message(), request.runtime());
    }

    @PostMapping(path = "/compute", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ObjectNode compute(@RequestBody JsonNode request) { return ai.compute(request); }

    @PostMapping(path = "/compute/runs", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ObjectNode computeRuns(@RequestBody JsonNode request) { return ai.computeRuns(request); }

    @PostMapping(path = "/saved", consumes = MediaType.APPLICATION_JSON_VALUE)
    public LibraryItemResponse save(@Valid @RequestBody SimulationRequests.Save request) { return ai.save(request); }

    @GetMapping("/saved/{id}")
    public ObjectNode openSaved(@PathVariable UUID id) { return ai.openSaved(id); }

    @PatchMapping("/saved/{id}/visual")
    public void updateSavedVisual(@PathVariable UUID id, @RequestBody ObjectNode generated) { ai.updateSavedVisual(id, generated); }

}
