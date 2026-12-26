package com.example.backend.system.assignment.dto;

import com.example.backend.system.assignment.model.entity.StudentActionLog;
import com.example.backend.system.assignment.model.enums.AssignmentStatus;
import com.example.backend.system.assignment.model.enums.GradingStatus;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** Requests and responses for learning assignments. */
public final class AssignmentContracts {
    private AssignmentContracts() { }

    public record CreateAssignmentRequest(
            @NotNull UUID libraryItemId,
            UUID classId,
            @NotBlank @Size(max = 160) String title,
            @Size(max = 2000) String description,
            @NotNull JsonNode questions,
            @NotEmpty Set<Integer> studentIds,
            Instant dueAt,
            JsonNode gradingCriteria,
            @DecimalMin("0.001") @Digits(integer = 5, fraction = 3) BigDecimal maxScore,
            Boolean autoGrade, Boolean allowLateSubmission,
            /** "Mỗi học sinh một đề": the varied parameters, their ranges and each student's values (optional). */
            JsonNode personalization) {
        public CreateAssignmentRequest(UUID libraryItemId, UUID classId, String title, String description, JsonNode questions,
                                       Set<Integer> studentIds, Instant dueAt, JsonNode gradingCriteria, BigDecimal maxScore,
                                       Boolean autoGrade, Boolean allowLateSubmission) {
            this(libraryItemId, classId, title, description, questions, studentIds, dueAt, gradingCriteria, maxScore, autoGrade, allowLateSubmission, null);
        }
        public CreateAssignmentRequest(UUID libraryItemId, UUID classId, String title, String description, JsonNode questions,
                                       Set<Integer> studentIds, Instant dueAt, JsonNode gradingCriteria, BigDecimal maxScore, Boolean autoGrade) {
            this(libraryItemId, classId, title, description, questions, studentIds, dueAt, gradingCriteria, maxScore, autoGrade, true, null);
        }
        public CreateAssignmentRequest(UUID libraryItemId, String title, String description, JsonNode questions,
                                       Set<Integer> studentIds, Instant dueAt) {
            this(libraryItemId, null, title, description, questions, studentIds, dueAt, null, null, false, true, null);
        }

        public CreateAssignmentRequest(UUID libraryItemId, String title, String description, JsonNode questions,
                                       Set<Integer> studentIds, Instant dueAt, JsonNode gradingCriteria,
                                       BigDecimal maxScore, Boolean autoGrade) {
            this(libraryItemId, null, title, description, questions, studentIds, dueAt, gradingCriteria, maxScore, autoGrade, true, null);
        }
    }

    public record UpdateAssignmentRequest(
            UUID libraryItemId,
            @Size(max = 160) String title,
            @Size(max = 2000) String description,
            JsonNode questions,
            Set<Integer> studentIds,
            Instant dueAt,
            JsonNode gradingCriteria,
            @DecimalMin("0.001") @Digits(integer = 5, fraction = 3) BigDecimal maxScore,
            Boolean allowLateSubmission,
            /** New per-student versions; null keeps the current ones (extended to students added later). */
            JsonNode personalization) {
        public UpdateAssignmentRequest(UUID libraryItemId, String title, String description, JsonNode questions, Set<Integer> studentIds,
                                       Instant dueAt, JsonNode gradingCriteria, BigDecimal maxScore, Boolean allowLateSubmission) {
            this(libraryItemId, title, description, questions, studentIds, dueAt, gradingCriteria, maxScore, allowLateSubmission, null);
        }
    }

    /** The versions the composer asks to check before the assignment is sent (nothing is stored). */
    public record PersonalPreviewRequest(@NotNull UUID libraryItemId, @NotNull JsonNode questions,
                                         @NotEmpty Set<Integer> studentIds, @NotNull JsonNode personalization) { }

    public record CompleteAssignmentRequest(
            @NotBlank @Size(max = 4000) String conclusion,
            @Size(max = 4000) String answerText,
            Double estimatedValue,
            JsonNode investigationTrials,
            JsonNode explorationTrials) {
        public CompleteAssignmentRequest(String conclusion) {
            this(conclusion, null, null, null, null);
        }
        public CompleteAssignmentRequest(String conclusion, String answerText, Double estimatedValue, JsonNode investigationTrials) {
            this(conclusion, answerText, estimatedValue, investigationTrials, null);
        }
    }

    public record SubmitPredictionRequest(@NotNull JsonNode predictions) {
    }

    public record GradeAssignmentRequest(
            @NotNull @DecimalMin("0.0") @Digits(integer = 5, fraction = 3) BigDecimal score,
            @Size(max = 4000) String feedback,
            boolean confirm,
            @Size(max = 2000) String reason) {
    }

    public record ReopenAssignmentRequest(@Size(max = 2000) String reason) { }

    public record GradeChangeResponse(UUID id, Instant createdAt, Integer actorId, String actorName, String eventType,
            BigDecimal previousScore, BigDecimal newScore, String previousFeedback, String newFeedback,
            String previousStatus, String newStatus, Integer previousGraderId, String previousGraderName,
            Instant previousGradedAt, String reason) { }

    /** How far one assignment has got: who handed in, how many wait for the teacher, how many grades are confirmed. */
    public record AssignmentProgress(UUID assignmentId, int recipients, int submitted, int awaitingGrade, int confirmed) { }

    public record AssignmentResponse(
            UUID id,
            UUID libraryItemId,
            String libraryItemTitle,
            UUID classId,
            String className,
            Integer classGradeLevel,
            UUID specificationId,
            UUID simulationRunId,
            String title,
            String description,
            JsonNode questions,
            Set<Integer> studentIds,
            AssignmentStatus status,
            Instant assignedAt,
            Instant dueAt,
            boolean predictionSubmitted,
            boolean submissionCompleted,
            Instant completedAt,
            JsonNode gradingCriteria,
            BigDecimal maxScore,
            boolean autoGrade,
            BigDecimal score,
            String feedback,
            GradingStatus gradingStatus,
            boolean retryAllowed,
            JsonNode predictions,
            boolean canManage,
            Integer assignedById,
            String assignedByName,
            boolean allowLateSubmission,
            boolean hasStudentActivity,
            String returnReason,
            /** A student's own version (no answer); every version with its answer for the teacher; null without. */
            JsonNode personal) {
        public AssignmentResponse(
                UUID id, UUID libraryItemId, String libraryItemTitle, UUID classId, String className,
                Integer classGradeLevel, UUID specificationId, UUID simulationRunId, String title, String description,
                JsonNode questions, Set<Integer> studentIds, AssignmentStatus status, Instant assignedAt, Instant dueAt,
                boolean predictionSubmitted, boolean submissionCompleted, Instant completedAt, JsonNode gradingCriteria,
                BigDecimal maxScore, boolean autoGrade, BigDecimal score, String feedback, GradingStatus gradingStatus,
                boolean retryAllowed, JsonNode predictions, boolean canManage, Integer assignedById,
                String assignedByName, boolean allowLateSubmission) {
            this(id, libraryItemId, libraryItemTitle, classId, className, classGradeLevel, specificationId,
                    simulationRunId, title, description, questions, studentIds, status, assignedAt, dueAt,
                    predictionSubmitted, submissionCompleted, completedAt, gradingCriteria, maxScore, autoGrade,
                    score, feedback, gradingStatus, retryAllowed, predictions, canManage, assignedById,
                    assignedByName, allowLateSubmission, false, null, null);
        }
    }

    public record AssignmentSubmissionResponse(UUID id, UUID assignmentId, Integer studentId,
                                               String studentName, JsonNode predictions, Instant submittedAt, Instant completedAt,
                                               BigDecimal score, BigDecimal maxScore, String feedback,
                                               GradingStatus gradingStatus, Instant gradedAt, boolean retryAllowed,
                                               Integer gradedById, String gradedByName, String studentAvatarUrl,
                                               /** The student's own version with its answer, when the assignment gives one. */
                                               JsonNode personal) {
        public AssignmentSubmissionResponse(UUID id, UUID assignmentId, Integer studentId, String studentName, JsonNode predictions,
                                            Instant submittedAt, Instant completedAt, BigDecimal score, BigDecimal maxScore, String feedback,
                                            GradingStatus gradingStatus, Instant gradedAt, boolean retryAllowed,
                                            Integer gradedById, String gradedByName, String studentAvatarUrl) {
            this(id, assignmentId, studentId, studentName, predictions, submittedAt, completedAt, score, maxScore, feedback,
                    gradingStatus, gradedAt, retryAllowed, gradedById, gradedByName, studentAvatarUrl, null);
        }
    }

    public record StudentActionLogRequest(
            @NotNull UUID assignmentId,
            @NotBlank @Size(max = 64) String action,
            JsonNode payload) {
    }

    public record StudentActionLogResponse(UUID id, Instant createdAt, Instant updatedAt, Integer studentId,
                                          UUID assignmentId, String action, JsonNode payload, Instant occurredAt) {
        public static StudentActionLogResponse from(StudentActionLog log) {
            return new StudentActionLogResponse(log.getId(), log.getCreatedAt(), log.getUpdatedAt(), log.getStudentId(),
                    log.getAssignmentId(), log.getAction(), log.getPayload(), log.getOccurredAt());
        }
    }

    public record AssignmentReport(long assigned, long submitted, long pending, long graded, long confirmed,
                                   long retryAllowed, BigDecimal averageScore, BigDecimal maxScore) { }
    public record TeacherClassStudent(Integer id, String fullName, String email, String avatarUrl) { }
    public record TeacherClassOption(UUID id, String name, Integer gradeLevel, String schoolYear,
                                     String subject, List<TeacherClassStudent> students) { }

    public record SchoolAssignment(UUID id, String title, UUID classId, String className, String schoolYear,
                                   Integer teacherId, String teacherName, int studentCount,
                                   String status, Instant assignedAt, Instant dueAt) { }

    /** One student's progress on an assignment, as the department head sees it: no answers, only where they are. */
    public record SchoolAssignmentStudent(Integer id, String fullName, String email, String avatarUrl,
                                          Instant startedAt, Instant completedAt, String gradingStatus,
                                          java.math.BigDecimal score, java.math.BigDecimal maxScore) { }

    /** An assignment of the school opened by the department head: what was set, for whom, and how far the class got. */
    public record SchoolAssignmentDetail(UUID id, String title, String description, UUID classId, String className,
                                         String schoolYear, Integer teacherId, String teacherName, String teacherEmail,
                                         String status, Instant assignedAt, Instant dueAt, boolean allowLateSubmission,
                                         java.math.BigDecimal maxScore, int questionCount,
                                         List<SchoolAssignmentStudent> students) { }
}
