package com.example.backend.system.school.controller;

import com.example.backend.system.school.dto.SchoolReportContracts;
import com.example.backend.system.school.service.SchoolReportService;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/schools/{schoolId}/reports")
@RequiredArgsConstructor
public class SchoolReportController {
    private final SchoolReportService service;

    @GetMapping("/summary")
    public SchoolReportContracts.Summary summary(@PathVariable UUID schoolId,
            @RequestParam(required = false) String month,
            @RequestParam(required = false) Integer year) {
        return service.summary(schoolId, month, year);
    }

    @GetMapping("/classes")
    public List<SchoolReportContracts.ClassRow> classes(@PathVariable UUID schoolId) {
        return service.classes(schoolId);
    }

    @GetMapping("/assignments")
    public SchoolReportService.AssignmentReport assignments(@PathVariable UUID schoolId,
            @RequestParam(required = false) String month,
            @RequestParam(required = false) Integer year) {
        return service.assignments(schoolId, month, year);
    }

    @GetMapping("/assignments/lessons")
    public SchoolReportService.AssignmentLessons assignmentLessons(@PathVariable UUID schoolId,
            @RequestParam(required = false) String month, @RequestParam(required = false) Integer year,
            @RequestParam(required = false) UUID classId, @RequestParam(required = false) Integer teacherId,
            @RequestParam(defaultValue = "0") int page) {
        return service.assignmentLessons(schoolId, month, year, classId, teacherId, page);
    }

    @GetMapping("/assignments/file")
    public ResponseEntity<byte[]> assignmentsFile(@PathVariable UUID schoolId, @RequestParam(defaultValue = "csv") String format,
            @RequestParam(required = false) String month, @RequestParam(required = false) Integer year) {
        return com.example.backend.common.export.TabularFile.download(service.assignmentsCsv(schoolId, month, year), "giao-bai-tap", format);
    }

    @GetMapping("/tokens/monthly")
    public List<SchoolReportContracts.MonthlyTokenRow> monthlyTokens(@PathVariable UUID schoolId,
            @RequestParam(required = false) String month,
            @RequestParam(required = false) Integer year) {
        return service.monthlyTokens(schoolId, month, year);
    }

    @GetMapping("/token-audit")
    public List<SchoolReportContracts.TokenRow> tokenAudit(@PathVariable UUID schoolId) {
        return service.tokenAudit(schoolId);
    }

    @GetMapping("/token-audit/page")
    public SchoolReportContracts.TokenPage tokenPage(@PathVariable UUID schoolId,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "25") int size,
            @RequestParam(required = false) String query, @RequestParam(required = false) String operation,
            @RequestParam(required = false) String month, @RequestParam(required = false) Integer year) {
        return service.tokenPage(schoolId, page, size, query, operation, month, year);
    }

    @GetMapping("/token-audit/options")
    public SchoolReportContracts.TokenOptions tokenOptions(@PathVariable UUID schoolId) {
        return service.tokenOptions(schoolId);
    }

    @GetMapping("/classes.csv")
    public ResponseEntity<byte[]> exportClasses(@PathVariable UUID schoolId, @org.springframework.web.bind.annotation.RequestParam(defaultValue = "csv") String format,
            @RequestParam(required = false) Integer grade, @RequestParam(required = false) String year,
            @RequestParam(required = false) String query) {
        // headed in Vietnamese like the other school exports; the columns are only read by people
        StringBuilder csv = new StringBuilder("\uFEFFLớp,Khối,Năm học,Số giáo viên,Số học sinh\r\n");
        service.filteredClasses(schoolId, grade, year, query)
                .forEach(row -> csv.append(csv(row.name())).append(',').append(row.gradeLevel()).append(',')
                        .append(csv(row.schoolYear())).append(',').append(row.teachers()).append(',')
                        .append(row.students()).append("\r\n"));
        return com.example.backend.common.export.TabularFile.download(csv.toString().getBytes(StandardCharsets.UTF_8), "danh-sach-lop", format);
    }

    private static String csv(String value) {
        String safe = value == null ? "" : value;
        if (!safe.isEmpty() && "=+@-\t\r\n".indexOf(safe.charAt(0)) >= 0) safe = "'" + safe;
        return "\"" + safe.replace("\"", "\"\"") + "\"";
    }
}
