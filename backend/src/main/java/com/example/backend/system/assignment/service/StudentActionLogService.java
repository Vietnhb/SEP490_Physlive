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
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;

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
            throw ApiException.conflict("Bài đã được giáo viên chấm. Timeline chỉ ghi tiếp khi giáo viên trả bài làm lại.");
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

    /** Records a server-confirmed event independently so audit storage cannot roll back the learning operation. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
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

    public record TimelineItem(UUID id, Instant occurredAt, String action, JsonNode payload,
                               Integer studentId, String studentName, UUID assignmentId, String assignmentTitle,
                               Integer actorId, String actorName) { }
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
                PageRequest.of(safePage, safeSize));
        Set<Integer> studentIds = new java.util.HashSet<>();
        result.forEach(item -> { if (item.getStudentId() != null) studentIds.add(item.getStudentId()); });
        Map<Integer, String> names = new java.util.HashMap<>();
        users.findAllById(studentIds).forEach(user -> names.put(user.getId(), user.getFullName()));
        List<TimelineItem> items = result.stream().map(log -> {
            Assignment assignment = byId.get(log.getAssignmentId());
            User eventActor = log.getActor();
            return new TimelineItem(log.getId(), log.getOccurredAt(), log.getAction(), log.getPayload(),
                    log.getStudentId(), names.getOrDefault(log.getStudentId(), "Cả lớp"), log.getAssignmentId(),
                    assignment == null ? "Bài tập" : assignment.getTitle(), eventActor == null ? null : eventActor.getId(),
                    log.getActorName() == null || log.getActorName().isBlank()
                            ? eventActor == null ? "Hệ thống" : eventActor.getFullName() : log.getActorName());
        }).toList();
        return new TimelinePage(classId, items, result.getNumber(), result.getSize(),
                Math.max(1, result.getTotalPages()), result.getTotalElements());
    }

    private User requireTeacher(UUID classId) {
        User actor = currentUser.requireCurrentUser();
        boolean teacher = actor.getRole() != null && RoleName.STAFF.matches(actor.getRole().getName())
                && Boolean.TRUE.equals(actor.getActive()) && !actor.isSuspendedReadOnly()
                && actor.hasPermission(PermissionCode.TEACH) && actor.getSchool() != null;
        if (!teacher) throw ApiException.forbidden("Tài khoản không có quyền xem timeline lớp học");
        var classroom = classes.findById(classId)
                .filter(item -> item.getSchool() != null && actor.getSchool().getId().equals(item.getSchool().getId()))
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy lớp học"));
        if (!Boolean.TRUE.equals(classroom.getIsActive())
                || !teacherAssignments.existsBySchoolClassIdAndTeacherIdAndIsActiveTrue(classId, actor.getId()))
            throw ApiException.forbidden("Bạn chỉ được xem timeline của lớp đang phụ trách");
        return actor;
    }
}
