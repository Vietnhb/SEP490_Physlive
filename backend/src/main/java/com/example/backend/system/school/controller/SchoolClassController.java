package com.example.backend.system.school.controller;

import com.example.backend.system.school.dto.SchoolClassContracts.AssignTeacherRequest;
import com.example.backend.system.school.dto.SchoolClassContracts.EnrollStudentRequest;
import com.example.backend.system.school.dto.SchoolClassContracts.SchoolClassRequest;
import com.example.backend.system.school.dto.SchoolClassContracts;
import com.example.backend.system.school.service.SchoolClassService;
import com.example.backend.system.school.dataio.service.SchoolClassCsv;
import org.springframework.http.ResponseEntity;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/schools/{schoolId}/classes")
@RequiredArgsConstructor
public class SchoolClassController {
    private final SchoolClassService service;
    private final com.example.backend.system.school.service.SchoolClassGradeService grades;

    private final com.example.backend.system.school.service.SchoolClassGradePageService gradePages;

    @GetMapping("/{classId}/grades/page")
    public com.example.backend.system.school.service.SchoolClassGradePageService.Page gradePage(@PathVariable UUID schoolId, @PathVariable UUID classId,
            @RequestParam(defaultValue = "0") int assignmentPage, @RequestParam(defaultValue = "5") int assignmentSize,
            @RequestParam(defaultValue = "0") int studentPage, @RequestParam(defaultValue = "5") int studentSize,
            @RequestParam(defaultValue = "ALL") String assignment, @RequestParam(defaultValue = "") String title,
            @RequestParam(defaultValue = "") String studentQuery, @RequestParam(defaultValue = "CURRENT") String membership,
            @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate from,
            @RequestParam(required = false) @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) java.time.LocalDate to) {
        return gradePages.get(schoolId, classId, new com.example.backend.system.school.service.SchoolClassGradePageService.Query(
                assignmentPage, assignmentSize, studentPage, studentSize, assignment, title, studentQuery, membership, from, to));
    }

    @GetMapping("/{classId}/grades")
    public com.example.backend.system.school.dto.ClassGradebook grades(@PathVariable UUID schoolId, @PathVariable UUID classId) {
        return grades.get(schoolId, classId);
    }

    @GetMapping("/{classId}/grades.csv")
    public ResponseEntity<byte[]> exportGrades(@PathVariable UUID schoolId, @PathVariable UUID classId, @org.springframework.web.bind.annotation.RequestParam(defaultValue = "csv") String format) {
        return com.example.backend.common.export.TabularFile.download(grades.csv(schoolId, classId), "bang-diem-lop-" + classId, format);
    }

    @GetMapping
    public List<SchoolClassContracts.ClassSummary> list(@PathVariable UUID schoolId,
            @RequestParam(defaultValue = "false") boolean includeInactive) { return service.list(schoolId, includeInactive); }
    @GetMapping("/statistics")
    public SchoolClassContracts.ClassStatistics statistics(@PathVariable UUID schoolId) {
        return service.statistics(schoolId);
    }

    @GetMapping("/page")
    public SchoolClassService.ClassPage page(@PathVariable UUID schoolId,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) Integer grade, @RequestParam(defaultValue = "ALL") String year,
            @RequestParam(defaultValue = "ACTIVE") String status, @RequestParam(defaultValue = "") String query) {
        return service.page(schoolId, page, size, grade, year, status, query);
    }

    @GetMapping("/{classId}/overview")
    public SchoolClassContracts.ClassOverview overview(@PathVariable UUID schoolId, @PathVariable UUID classId) {
        return service.overview(schoolId, classId);
    }
    @GetMapping("/{classId}")
    public SchoolClassContracts.ClassDetail get(@PathVariable UUID schoolId, @PathVariable UUID classId) { return service.get(schoolId, classId); }
    @GetMapping("/{classId}/students.csv")
    public ResponseEntity<byte[]> exportStudents(@PathVariable UUID schoolId, @PathVariable UUID classId, @org.springframework.web.bind.annotation.RequestParam(defaultValue = "csv") String format) {
        // Reuse the detail access check: the class must belong to a school the actor can read.
        var detail = service.get(schoolId, classId);
        return com.example.backend.common.export.TabularFile.download(SchoolClassCsv.students(detail), "danh-sach-hoc-sinh-" + classId, format);
    }
    @PostMapping
    public SchoolClassContracts.ClassDetail create(@PathVariable UUID schoolId, @Valid @RequestBody SchoolClassRequest request) { return service.create(schoolId, request); }
    @PutMapping("/{classId}")
    public SchoolClassContracts.ClassDetail update(@PathVariable UUID schoolId, @PathVariable UUID classId, @Valid @RequestBody SchoolClassRequest request) { return service.update(schoolId, classId, request); }
    @DeleteMapping("/{classId}")
    @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    public void archive(@PathVariable UUID schoolId, @PathVariable UUID classId) { service.archive(schoolId, classId); }
    @GetMapping("/{classId}/closing-check")
    public SchoolClassContracts.ClosingCheck closingCheck(@PathVariable UUID schoolId, @PathVariable UUID classId) {
        return service.closingCheck(schoolId, classId);
    }
    @GetMapping("/{classId}/promotion")
    public SchoolClassContracts.PromotionPreview preview(@PathVariable UUID schoolId, @PathVariable UUID classId) {
        return service.preview(schoolId, classId);
    }
    @PostMapping("/{classId}/promotion")
    public SchoolClassContracts.ClassDetail promote(@PathVariable UUID schoolId, @PathVariable UUID classId,
            @Valid @RequestBody SchoolClassContracts.PromotionRequest request) {
        return service.promote(schoolId, classId, request);
    }
    @PostMapping("/{classId}/teachers")
    public SchoolClassContracts.TeacherAssignment assignTeacher(@PathVariable UUID schoolId, @PathVariable UUID classId, @Valid @RequestBody AssignTeacherRequest request) { return service.assignTeacher(schoolId, classId, request.teacherId()); }
    @PutMapping("/{classId}/teacher")
    public SchoolClassContracts.TeacherAssignment replaceTeacher(@PathVariable UUID schoolId, @PathVariable UUID classId,
            @Valid @RequestBody SchoolClassContracts.ReplaceTeacherRequest request) {
        return service.replaceTeacher(schoolId, classId, request.teacherId(), request.expectedTeacherId());
    }
    @DeleteMapping("/{classId}/teachers/{teacherId}")
    @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    public void unassignTeacher(@PathVariable UUID schoolId, @PathVariable UUID classId, @PathVariable Integer teacherId) { service.unassignTeacher(schoolId, classId, teacherId); }
    @PostMapping("/{classId}/students")
    public SchoolClassContracts.Enrollment enroll(@PathVariable UUID schoolId, @PathVariable UUID classId, @Valid @RequestBody EnrollStudentRequest request) { return service.enrollStudent(schoolId, classId, request.studentId()); }
    @PutMapping("/{classId}/students/{studentId}/transfer")
    public SchoolClassContracts.Enrollment transfer(@PathVariable UUID schoolId, @PathVariable UUID classId, @PathVariable Integer studentId) { return service.transferStudent(schoolId, classId, studentId); }
    @DeleteMapping("/{classId}/students/{studentId}")
    @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    public void remove(@PathVariable UUID schoolId, @PathVariable UUID classId, @PathVariable Integer studentId) { service.removeStudent(schoolId, classId, studentId); }
}
