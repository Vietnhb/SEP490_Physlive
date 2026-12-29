package com.example.backend.system.school.dataio.controller;

import com.example.backend.system.jobs.service.LongJobs;
import org.springframework.web.bind.annotation.RequestHeader;
import java.util.Map;
import com.example.backend.exception.ApiException;
import com.example.backend.system.school.dataio.dto.SchoolImport;
import com.example.backend.system.school.dataio.service.SchoolCsvParser;
import com.example.backend.system.school.dataio.service.SchoolImportService;
import java.io.IOException;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/schools/{schoolId}/imports")
@RequiredArgsConstructor
public class SchoolImportController {
    private final SchoolImportService service;
    private final LongJobs jobs;

    /** The import template as CSV, or as an Excel workbook with ?format=xlsx: both are accepted back by the import. */
    @GetMapping("/template")
    public ResponseEntity<byte[]> template(@PathVariable UUID schoolId, @RequestParam SchoolImport.Kind kind,
                                           @RequestParam(defaultValue = "csv") String format) {
        return com.example.backend.common.export.TabularFile.download(service.template(schoolId, kind), "mau-" + kind.name().toLowerCase(Locale.ROOT), format);
    }

    @PostMapping(value = "/preview", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public SchoolImport.Preview previewFile(@PathVariable UUID schoolId, @RequestParam SchoolImport.Kind kind,
                                           @RequestPart("file") MultipartFile file) {
        if (file.isEmpty()) throw ApiException.badRequest("Chọn tệp CSV hoặc Excel (.xlsx).");
        if (file.getSize() > SchoolCsvParser.MAX_BYTES) throw ApiException.badRequest("Tệp nhập tối đa 1 MB.");
        try { return service.previewFile(schoolId, kind, file.getBytes()); }
        catch (IOException ex) { throw ApiException.badRequest("Không thể đọc tệp CSV hoặc Excel."); }
    }

    @PostMapping(value = "/preview", consumes = MediaType.APPLICATION_JSON_VALUE)
    public SchoolImport.Preview previewRows(@PathVariable UUID schoolId, @RequestBody SchoolImport.Request request) {
        return service.preview(schoolId, request);
    }

    @PostMapping(value = "/commit", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Object> commit(@PathVariable UUID schoolId, @RequestBody SchoolImport.Request request,
            @RequestHeader(name = LongJobs.ID_HEADER, required = false) UUID job) {
        return jobs.run(job, "IMPORT_" + request.kind(), Map.of("schoolId", schoolId, "rows", request.rows() == null ? 0 : request.rows().size()),
                () -> service.commit(schoolId, request));
    }
}
