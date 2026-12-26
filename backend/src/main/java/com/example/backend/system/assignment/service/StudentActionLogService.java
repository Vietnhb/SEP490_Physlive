package com.example.backend.system.assignment.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.account.repository.UserRepository;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.model.enums.PermissionCode;
import com.example.backend.system.account.model.enums.RoleName;
import com.example.backend.system.assignment.dto.AssignmentContracts.StudentActionLogRequest;
import com.example.backend.system.assignment.dto.AssignmentContracts.StudentActionLogResponse;
import com.example.backend.system.assignment.model.entity.Assignment;
import com.example.backend.system.assignment.model.entity.StudentActionLog;
import com.example.backend.system.assignment.model.enums.GradingStatus;
import com.example.backend.system.assignment.repository.AssignmentRepository;
import com.example.backend.system.assignment.repository.AssignmentSubmissionRepository;
import com.example.backend.system.assignment.repository.StudentActionLogRepository;
import com.example.backend.system.school.repository.ClassTeacherAssignmentRepository;
import com.example.backend.system.school.repository.SchoolClassRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class StudentActionLogService {
    private final StudentActionLogRepository logRepository;
    private final AssignmentRepository assignmentRepository;
    private final AssignmentSubmissionRepository submissionRepository;
    private final CurrentUserService currentUser;
    private final UserRepository users;
    private final SchoolClassRepository classes;
    private final ClassTeacherAssignmentRepository teacherAssignments;
    private static final Set<String> STUDENT_ACTIONS = Set.of(
            "ASSIGNMENT_OPENED", "SIMULATION_STARTED", "PARAMETER_TRIAL_COMPLETED");
    /** Only the student does these; events kept before the actor was recorded name nobody. */
    private static final Set<String> DONE_BY_STUDENT = Set.of("ASSIGNMENT_OPENED", "SIMULATION_STARTED", "PARAMETER_TRIAL_COMPLETED",
            "PREDICTION_SUBMITTED", "ASSIGNMENT_SUBMITTED");

    @Transactional
    public StudentActionLogResponse create(StudentActionLogRequest request) {
        User student = currentUser.requireCurrentUser();
        String action = request.action().trim();
        if (!STUDENT_ACTIONS.contains(action))
            throw ApiException.badRequest("Sự kiện học tập không hợp lệ");
        Assignment assignment = assignmentRepository.findById(request.assignmentId()).orElse(null);
        if (assignment == null || !assignment.getAssignedStudentIds().contains(student.getId())) {
            throw ApiException.forbidden("Bài tập chưa được giao cho học sinh này");
        }
        boolean gradeConfirmed = submissionRepository.findByAssignmentIdAndStudentId(assignment.getId(), student.getId())
                .map(submission -> submission.getGradingStatus() == GradingStatus.TEACHER_CONFIRMED)
                .orElse(false);
        if (gradeConfirmed) {
            throw ApiException.conflict("Bài đã được giáo viên chấm. Hoạt động chỉ được ghi tiếp khi giáo viên trả bài làm lại.");
        }
        return StudentActionLogResponse.from(record(assignment, student.getId(), student, action,
                safeStudentPayload(action, request.payload())));
    }

    private JsonNode safeStudentPayload(String action, JsonNode supplied) {
        if (!"PARAMETER_TRIAL_COMPLETED".equals(action) || supplied == null
                || !supplied.path("parameters").isObject()) return null;
        ObjectNode safe = JsonNodeFactory.instance.objectNode();
        ObjectNode parameters = safe.putObject("parameters");
        int[] accepted = {0};
        supplied.path("parameters").fields().forEachRemaining(field -> {
            if (accepted[0] >= 32 || field.getKey().length() > 80 || !field.getValue().isNumber()) return;
            double value = field.getValue().asDouble(Double.NaN);
            if (!Double.isFinite(value)) return;
            parameters.put(field.getKey(), value);
            accepted[0]++;
        });
        return accepted[0] == 0 ? null : safe;
    }

    @Transactional(readOnly = true)
    public List<StudentActionLogResponse> mine() {
        return logRepository.findTop200ByStudentIdOrderByOccurredAtDesc(currentUser.requireCurrentUser().getId())
                .stream().map(StudentActionLogResponse::from).toList();
    }

    /**
     * Records a server-confirmed event together with the change it describes: both are saved, or neither. A transaction
     * of its own would need a second database connection for every hand-in, and a class handing in at the same moment
     * would leave the requests waiting for each other.
     */
    @Transactional
    public StudentActionLog record(Assignment assignment, Integer studentId, User actor, String action, JsonNode payload) {
        StudentActionLog log = new StudentActionLog();
        log.setStudentId(studentId);
        log.setAssignmentId(assignment.getId());
        log.setAction(action);
        log.setPayload(payload == null ? null : payload.deepCopy());
        log.setActor(actor);
        log.setActorName(actor == null ? "Hệ thống" : actor.getFullName());
        log.setOccurredAt(Instant.now());
        return logRepository.save(log);
    }

    /** A value a student tried, with the name and unit the simulation gives it. */
    public record TimelineParameter(String label, String unit, double value) { }
    /** {@code studentId} and {@code studentName} are null for an event of everyone the work was given to. */
    public record TimelineItem(UUID id, Instant occurredAt, String action, JsonNode payload,
                               Integer studentId, String studentName, UUID assignmentId, String assignmentTitle,
                               Integer actorId, String actorName, List<TimelineParameter> parameters) { }
    public record TimelinePage(UUID classId, List<TimelineItem> items, int page, int size,
                               int totalPages, long totalElements) { }

    @Transactional(readOnly = true)
    public TimelinePage timeline(UUID classId, UUID assignmentId, Integer studentId, int page, int size) {
        requireTeacher(classId);
        List<Assignment> assignments = assignmentRepository.findBySchoolClassIdOrderByAssignedAtDesc(classId);
        Map<UUID, Assignment> byId = new LinkedHashMap<>();
        assignments.forEach(item -> byId.put(item.getId(), item));
        if (assignmentId != null && !byId.containsKey(assignmentId))
            throw ApiException.badRequest("Bài tập không thuộc lớp đang xem");
        List<UUID> visibleAssignmentIds = assignments.stream()
                .filter(item -> studentId == null || item.getAssignedStudentIds().contains(studentId))
                .map(Assignment::getId)
                .toList();
        int safeSize = Math.clamp(size, 1, 100);
        int safePage = Math.max(0, page);
        if (visibleAssignmentIds.isEmpty() || assignmentId != null && !visibleAssignmentIds.contains(assignmentId))
            return new TimelinePage(classId, List.of(), safePage, safeSize, 1, 0);
        var result = logRepository.timeline(visibleAssignmentIds, assignmentId, studentId,
                com.example.backend.common.dto.PageResponse.request(safePage, safeSize, org.springframework.data.domain.Sort.unsorted()));
        // the students, and whoever acted before their name was kept with the event
        Set<Integer> studentIds = new java.util.HashSet<>();
        Set<UUID> triedIn = new java.util.HashSet<>();
        result.forEach(item -> {
            if (item.getStudentId() != null) studentIds.add(item.getStudentId());
            if (isBlank(item.getActorName()) && item.getActor() != null) studentIds.add(item.getActor().getId());
            if (triedParameters(item).isObject()) triedIn.add(item.getAssignmentId());
        });
        Map<Integer, String> names = new java.util.HashMap<>();
        if (!studentIds.isEmpty()) users.findNames(studentIds).forEach(person -> names.put(person.getId(), person.getFullName()));
        Map<UUID, Map<String, StudentActionLogRepository.ParameterLabel>> labels = new java.util.HashMap<>();
        if (!triedIn.isEmpty()) logRepository.parameterLabels(triedIn).forEach(label ->
                labels.computeIfAbsent(label.getAssignmentId(), id -> new java.util.HashMap<>()).put(label.getName(), label));
        List<TimelineItem> items = result.stream().map(log -> {
            Assignment assignment = byId.get(log.getAssignmentId());
            User eventActor = log.getActor();
            String actorName = log.getActorName();
            if (isBlank(actorName) && eventActor != null) actorName = names.get(eventActor.getId());
            if (isBlank(actorName) && DONE_BY_STUDENT.contains(log.getAction())) actorName = names.get(log.getStudentId());
            return new TimelineItem(log.getId(), log.getOccurredAt(), log.getAction(), log.getPayload(),
                    log.getStudentId(), log.getStudentId() == null ? null : names.getOrDefault(log.getStudentId(), "Học sinh đã xóa"),
                    log.getAssignmentId(), assignment == null ? "Bài tập" : assignment.getTitle(),
                    eventActor == null ? null : eventActor.getId(),
                    isBlank(actorName) ? "Hệ thống" : actorName,
                    named(triedParameters(log), labels.getOrDefault(log.getAssignmentId(), Map.of())));
        }).toList();
        return new TimelinePage(classId, items, result.getNumber(), result.getSize(),
                Math.max(1, result.getTotalPages()), result.getTotalElements());
    }

    private static boolean isBlank(String text) { return text == null || text.isBlank(); }

    private static JsonNode triedParameters(StudentActionLog log) {
        return log.getPayload() == null ? com.fasterxml.jackson.databind.node.MissingNode.getInstance() : log.getPayload().path("parameters");
    }

    /** The tried values under the simulation's own names; one it no longer declares keeps its key. */
    private static List<TimelineParameter> named(JsonNode values, Map<String, StudentActionLogRepository.ParameterLabel> labels) {
        List<TimelineParameter> named = new java.util.ArrayList<>();
        values.fields().forEachRemaining(field -> {
            var label = labels.get(field.getKey());
            boolean known = label != null && label.getLabel() != null && !label.getLabel().isBlank();
            named.add(new TimelineParameter(known ? label.getLabel() : field.getKey(),
                    label == null || label.getUnit() == null ? "" : label.getUnit(), field.getValue().asDouble()));
        });
        return named;
    }

    private User requireTeacher(UUID classId) {
        User actor = currentUser.requireCurrentUser();
        boolean teacher = actor.getRole() != null && RoleName.STAFF.matches(actor.getRole().getName())
                && Boolean.TRUE.equals(actor.getActive()) && !actor.isSuspendedReadOnly()
                && actor.hasPermission(PermissionCode.TEACH) && actor.getSchool() != null;
        if (!teacher) throw ApiException.forbidden("Tài khoản không có quyền xem dòng thời gian của lớp");
        var classroom = classes.findById(classId)
                .filter(item -> item.getSchool() != null && actor.getSchool().getId().equals(item.getSchool().getId()))
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy lớp học"));
        if (!Boolean.TRUE.equals(classroom.getIsActive())
                || !teacherAssignments.existsBySchoolClassIdAndTeacherIdAndIsActiveTrue(classId, actor.getId()))
            throw ApiException.forbidden("Bạn chỉ được xem dòng thời gian của lớp đang phụ trách");
        return actor;
    }
}
