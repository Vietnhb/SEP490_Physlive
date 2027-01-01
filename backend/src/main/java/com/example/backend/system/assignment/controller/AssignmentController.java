package com.example.backend.system.assignment.controller;

import com.example.backend.system.assignment.model.enums.AssignmentStatus;
import com.example.backend.system.assignment.dto.AssignmentContracts.AssignmentResponse;
import com.example.backend.system.assignment.dto.AssignmentContracts.AssignmentSubmissionResponse;
import com.example.backend.system.assignment.dto.AssignmentContracts.CompleteAssignmentRequest;
import com.example.backend.system.assignment.dto.AssignmentContracts.CreateAssignmentRequest;
import com.example.backend.system.assignment.dto.AssignmentContracts.GradeAssignmentRequest;
import com.example.backend.system.assignment.dto.AssignmentContracts.SubmitPredictionRequest;
import com.example.backend.system.assignment.dto.AssignmentContracts;
import com.example.backend.system.assignment.service.AssignmentService;
import com.example.backend.system.simulation.dto.SimulationRequests;
import com.example.backend.system.simulation.dto.SimulationResponse;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/assignments")
@RequiredArgsConstructor
public class AssignmentController {
    private final AssignmentService assignmentService;

    @PostMapping
    public AssignmentResponse create(@Valid @RequestBody CreateAssignmentRequest request,
            @org.springframework.web.bind.annotation.RequestHeader(name = "Idempotency-Key", required = false) String sendingKey) {
        return assignmentService.create(request, sendingKey);
    }

    /** Checks the per-student versions and solves their answers before the assignment is sent; stores nothing. */
    @PostMapping("/personal-preview")
    public com.fasterxml.jackson.databind.JsonNode previewPersonalization(@Valid @RequestBody AssignmentContracts.PersonalPreviewRequest request) {
        return assignmentService.previewPersonalization(request);
    }

    @PutMapping("/{id}/deadline")
    public AssignmentResponse extendDeadline(@PathVariable UUID id,
                                             @Valid @RequestBody AssignmentContracts.ExtendDeadlineRequest request) {
        return assignmentService.extendDeadline(id, request.dueAt());
    }

    @GetMapping("/mine/teacher")
    public List<AssignmentResponse> teacherAssignments() {
        return assignmentService.forTeacher();
    }

    @GetMapping("/mine/teacher/progress")
    public List<AssignmentContracts.AssignmentProgress> teacherProgress() {
        return assignmentService.progressForTeacher();
    }

    @GetMapping("/mine/teacher/classes")
    public List<AssignmentContracts.TeacherClassOption> teacherClasses() {
        return assignmentService.classesForTeacher();
    }

    @GetMapping("/mine/student")
    public List<AssignmentResponse> studentAssignments() {
        return assignmentService.forStudent();
    }

    @PostMapping("/{id}/predictions")
    public AssignmentSubmissionResponse submit(@PathVariable UUID id,
                                               @Valid @RequestBody SubmitPredictionRequest request) {
        return assignmentService.submit(id, request);
    }

    @PostMapping("/{id}/submit")
    public AssignmentSubmissionResponse complete(@PathVariable UUID id,
                                                  @Valid @RequestBody CompleteAssignmentRequest request) {
        return assignmentService.complete(id, request);
    }

    @GetMapping("/{id}/simulation")
    public SimulationResponse simulation(@PathVariable UUID id) {
        return assignmentService.simulationForStudent(id);
    }

    @PostMapping("/{id}/simulation/adjust")
    public SimulationResponse adjustSimulation(@PathVariable UUID id,
                                                @Valid @RequestBody SimulationRequests.Adjustment request) {
        return assignmentService.adjustSimulationForStudent(id, request);
    }

    @GetMapping("/{id}/submissions")
    public List<AssignmentSubmissionResponse> submissions(@PathVariable UUID id) {
        return assignmentService.submissions(id);
    }

    /** The grades as CSV, or as an Excel workbook with ?format=xlsx. */
    @GetMapping("/{id}/grades.csv")
    public org.springframework.http.ResponseEntity<byte[]> exportGrades(@PathVariable UUID id, @org.springframework.web.bind.annotation.RequestParam(defaultValue = "csv") String format) {
        return com.example.backend.common.export.TabularFile.download(assignmentService.exportGrades(id), "diem-bai-tap-" + id, format);
    }

    @PutMapping("/{assignmentId}/submissions/{submissionId}/grade")
    public AssignmentSubmissionResponse grade(@PathVariable UUID assignmentId,
                                               @PathVariable UUID submissionId,
                                               @Valid @RequestBody GradeAssignmentRequest request) {
        return assignmentService.grade(assignmentId, submissionId, request.score(), request.feedback(), request.confirm(), request.reason());
    }

    @PostMapping("/{id}/close")
    public AssignmentResponse close(@PathVariable UUID id) {
        return assignmentService.setStatus(id, AssignmentStatus.CLOSED);
    }

    @PostMapping("/{id}/open")
    public AssignmentResponse open(@PathVariable UUID id) {
        return assignmentService.setStatus(id, AssignmentStatus.ACTIVE);
    }

    @PostMapping("/{assignmentId}/submissions/{submissionId}/reopen")
    public AssignmentSubmissionResponse reopen(@PathVariable UUID assignmentId, @PathVariable UUID submissionId,
            @Valid @RequestBody(required = false) AssignmentContracts.ReopenAssignmentRequest request) {
        return assignmentService.reopen(assignmentId, submissionId, request == null ? null : request.reason(), request == null ? null : request.feedback());
    }

    /** A student reads how their own work was graded and handed back; the teacher names the student. */
    @GetMapping("/{assignmentId}/replies")
    public java.util.List<AssignmentContracts.TeacherReply> replies(@PathVariable UUID assignmentId,
            @org.springframework.web.bind.annotation.RequestParam(required = false) Integer studentId) {
        return assignmentService.replies(assignmentId, studentId);
    }

    @GetMapping("/{assignmentId}/submissions/{submissionId}/grade-history")
    public com.example.backend.common.dto.PageResponse<AssignmentContracts.GradeChangeResponse> gradeHistory(
            @PathVariable UUID assignmentId, @PathVariable UUID submissionId,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "0") int page,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "10") int size) {
        return assignmentService.gradeHistory(assignmentId, submissionId, page, size);
    }
}
