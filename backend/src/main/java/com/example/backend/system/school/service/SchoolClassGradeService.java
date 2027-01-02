package com.example.backend.system.school.service;

import com.example.backend.common.text.VietnameseName;
import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.repository.UserRepository;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.assignment.model.entity.Assignment;
import com.example.backend.system.assignment.model.entity.AssignmentSubmission;
import com.example.backend.system.assignment.repository.AssignmentRepository;
import com.example.backend.system.assignment.repository.AssignmentSubmissionRepository;
import com.example.backend.system.school.dto.ClassGradebook;
import com.example.backend.system.school.repository.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class SchoolClassGradeService {
    private static final String SUBMITTED = "SUBMITTED";
    private final SchoolClassRepository classes;
    private final ClassEnrollmentRepository enrollments;
    private final AssignmentRepository assignments;
    private final AssignmentSubmissionRepository submissions;
    private final UserRepository users;
    private final CurrentUserService currentUser;
    private final ClassTeacherAssignmentRepository teacherAssignments;

    public ClassGradebook get(UUID schoolId, UUID classId) {
        var classroom = authorize(schoolId, classId);
        List<Assignment> lessons = assignments.findBySchoolClassIdOrderByAssignedAtDesc(classId);
        var membership = enrollments.findByClassId(classId);
        Set<Integer> current = membership.stream().filter(item -> item.getStatus() == com.example.backend.system.school.model.entity.ClassEnrollment.EnrollmentStatus.ACTIVE)
                .map(item -> item.getStudent().getId()).collect(Collectors.toSet());
        Set<Integer> studentIds = new HashSet<>();
        membership.forEach(item -> studentIds.add(item.getStudent().getId()));
        lessons.forEach(item -> studentIds.addAll(item.getAssignedStudentIds()));
        List<AssignmentSubmission> results = lessons.isEmpty() ? List.of() : submissions.findByAssignmentIdIn(lessons.stream().map(Assignment::getId).toList());
        Map<UUID, Map<Integer, AssignmentSubmission>> byAssignment = new HashMap<>();
        results.forEach(item -> {
            studentIds.add(item.getStudent().getId());
            byAssignment.computeIfAbsent(item.getAssignment().getId(), ignored -> new HashMap<>()).put(item.getStudent().getId(), item);
        });
        List<ClassGradebook.Student> students = users.findAllById(studentIds).stream()
                .sorted(Comparator.comparing(com.example.backend.system.account.model.entity.User::getFullName, VietnameseName.BY_GIVEN_NAME))
                .map(user -> new ClassGradebook.Student(user.getId(), user.getFullName(), user.getEmail(), current.contains(user.getId()),
                        lessons.stream().map(lesson -> cell(lesson, user.getId(), byAssignment.getOrDefault(lesson.getId(), Map.of()).get(user.getId()))).toList())).toList();
        return new ClassGradebook(classId, classroom.getName(), classroom.getSchoolYear(), lessons.stream()
                .map(item -> new ClassGradebook.Assignment(item.getId(), item.getTitle(), item.getStatus().name(), item.getMaxScore(), item.getTeacher().getFullName(), item.getDueAt())).toList(), students);
    }

    com.example.backend.system.school.model.entity.SchoolClass authorize(UUID schoolId, UUID classId) {
        User actor = currentUser.requireCurrentUser();
        String role = actor.getRole() == null ? "" : actor.getRole().getName();
        boolean teaching = "STAFF".equals(role) && Boolean.TRUE.equals(actor.getActive()) && !actor.isSuspendedReadOnly()
                && actor.hasPermission(com.example.backend.system.account.model.enums.PermissionCode.TEACH)
                && actor.getSchool() != null && schoolId.equals(actor.getSchool().getId());
        if (!teaching && !"MANAGER".equals(role) && !("SCHOOL".equals(role) && actor.getSchool() != null && schoolId.equals(actor.getSchool().getId())))
            throw ApiException.forbidden("Bạn không được xem bảng điểm của trường này.");
        var classroom = classes.findById(classId).filter(item -> schoolId.equals(item.getSchool().getId()))
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy lớp trong trường."));
        if (teaching && (!Boolean.TRUE.equals(classroom.getIsActive()) || !teacherAssignments.existsBySchoolClassIdAndTeacherIdAndIsActiveTrue(classId, actor.getId())))
            throw ApiException.forbidden("Bạn không còn được phân công phụ trách lớp này.");
        return classroom;
    }

    public ClassGradebook forTeacher(UUID classId) {
        User actor = currentUser.requireCurrentUser();
        if (actor.getRole() == null || !"STAFF".equals(actor.getRole().getName()) || !Boolean.TRUE.equals(actor.getActive())
                || actor.isSuspendedReadOnly() || actor.getSchool() == null
                || !actor.hasPermission(com.example.backend.system.account.model.enums.PermissionCode.TEACH))
            throw ApiException.forbidden("Tài khoản không có quyền giảng dạy.");
        return get(actor.getSchool().getId(), classId);
    }

    ClassGradebook.Cell cell(Assignment assignment, Integer studentId, AssignmentSubmission submission) {
        boolean assigned = assignment.getAssignedStudentIds().contains(studentId);
        boolean missed = assigned && com.example.backend.system.assignment.service.AssignmentDeadlinePolicy.missed(assignment, submission, java.time.Instant.now());
        String state = cellState(submission, assigned, missed);
        if (submission == null)
            return new ClassGradebook.Cell(assignment.getId(), state, shownScore(null, missed), assignment.getMaxScore(),
                    shownFeedback(null, missed), null, null, null, null);
        return new ClassGradebook.Cell(assignment.getId(), state, shownScore(submission, missed),
                submission.getMaxScore() == null ? assignment.getMaxScore() : submission.getMaxScore(),
                shownFeedback(submission, missed),
                submission.getGradedBy() == null ? null : submission.getGradedBy().getFullName(),
                submission.getGradedAt(), submission.getCompletedAt(), submission.getId());
    }

    private static String cellState(AssignmentSubmission submission, boolean assigned, boolean missed) {
        if (missed) return "MISSED_DEADLINE";
        if (submission == null) return assigned ? "NOT_STARTED" : "NOT_ASSIGNED";
        if (submission.isRetryAllowed()) return "RETURNED";
        if (submission.getCompletedAt() == null) return "IN_PROGRESS";
        if (submission.getScore() == null) return SUBMITTED;
        return submission.getGradingStatus() == null ? SUBMITTED : submission.getGradingStatus().name();
    }

    private static final java.time.format.DateTimeFormatter GRADED_AT = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm")
            .withZone(java.time.ZoneId.of("Asia/Ho_Chi_Minh"));

    public byte[] csv(UUID schoolId, UUID classId) {
        ClassGradebook book = get(schoolId, classId);
        StringBuilder csv = new StringBuilder("\uFEFFLớp,Năm học,Học sinh,Email,Thành viên,Bài tập,Người giao bài,Trạng thái,Điểm,Điểm tối đa,Người chấm,Nhận xét,Ngày chấm\r\n");
        Map<UUID, ClassGradebook.Assignment> lessons = book.assignments().stream().collect(Collectors.toMap(ClassGradebook.Assignment::id, item -> item));
        for (var student : book.students()) for (var result : student.cells()) {
            if ("NOT_ASSIGNED".equals(result.state())) continue;
            var lesson = lessons.get(result.assignmentId());
            List<String> row = Arrays.asList(book.className(), book.schoolYear(), student.fullName(), student.email(), student.current() ? "Đang học" : "Đã rời lớp",
                    lesson.title(), lesson.assignedBy(), stateLabel(result.state()), plain(result.score()),
                    plain(result.maxScore()), result.gradedBy(), result.feedback(), result.gradedAt() == null ? "" : GRADED_AT.format(result.gradedAt()));
            csv.append(csvRow(row));
        }
        return csv.toString().getBytes(StandardCharsets.UTF_8);
    }

    /** The teacher's gradebook as it is read on the page: a row for each student, a column for each assignment, then the average. */
    public byte[] gradebookCsv(UUID classId) {
        ClassGradebook book = forTeacher(classId);
        List<String> header = new ArrayList<>(List.of("Học sinh", "Email", "Thành viên"));
        book.assignments().forEach(item -> header.add(item.title() + " (tối đa " + item.maxScore().stripTrailingZeros().toPlainString() + ")"));
        header.add("Điểm TB /10");
        StringBuilder csv = new StringBuilder("\uFEFF").append(csvRow(header));
        for (var student : book.students()) {
            List<String> row = new ArrayList<>(List.of(student.fullName(), student.email(), student.current() ? "Đang học" : "Đã rời lớp"));
            student.cells().forEach(cell -> row.add(gradebookCell(cell)));
            row.add(plain(average10(student.cells())));
            csv.append(csvRow(row));
        }
        return csv.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static boolean official(ClassGradebook.Cell cell) {
        return cell.score() != null && ("TEACHER_CONFIRMED".equals(cell.state()) || "MISSED_DEADLINE".equals(cell.state()));
    }

    /** A score that counts, or where the work stands. */
    private static String gradebookCell(ClassGradebook.Cell cell) {
        if (official(cell)) return plain(cell.score().stripTrailingZeros());
        return "NOT_ASSIGNED".equals(cell.state()) ? "" : stateLabel(cell.state());
    }

    private static java.math.BigDecimal average10(List<ClassGradebook.Cell> cells) {
        var scored = cells.stream().filter(cell -> official(cell) && cell.maxScore().signum() > 0).toList();
        return scored.isEmpty() ? null : scored.stream().map(cell -> cell.score().multiply(java.math.BigDecimal.TEN).divide(cell.maxScore(), 6, java.math.RoundingMode.HALF_UP))
                .reduce(java.math.BigDecimal.ZERO, java.math.BigDecimal::add)
                .divide(java.math.BigDecimal.valueOf(scored.size()), 2, java.math.RoundingMode.HALF_UP);
    }

    private static String csvRow(List<String> values) {
        return values.stream().map(SchoolClassGradeService::csvCell).collect(Collectors.joining(",")) + "\r\n";
    }

    private static String plain(java.math.BigDecimal value) {
        return value == null ? "" : value.toPlainString();
    }

    /** A missed deadline shows as zero; otherwise only a completed submission shows its score. */
    private static java.math.BigDecimal shownScore(AssignmentSubmission submission, boolean missed) {
        if (missed) return java.math.BigDecimal.ZERO;
        return submission == null || submission.getCompletedAt() == null ? null : submission.getScore();
    }

    private static String shownFeedback(AssignmentSubmission submission, boolean missed) {
        if (missed) return com.example.backend.system.assignment.service.AssignmentDeadlinePolicy.FEEDBACK;
        return submission == null ? null : submission.getFeedback();
    }

    private static String stateLabel(String state) {
        return switch (state) {
            case "MISSED_DEADLINE" -> "Quá hạn · Không nộp (0 điểm)"; case "NOT_STARTED" -> "Chưa làm"; case "IN_PROGRESS" -> "Đang làm"; case SUBMITTED -> "Chưa chấm";
            case "RETURNED" -> "Trả làm lại"; case "AI_GRADED" -> "Điểm tạm, chưa xác nhận"; case "TEACHER_CONFIRMED" -> "Giáo viên đã xác nhận";
            default -> state;
        };
    }
    private static String csvCell(String value) {
        String text = value == null ? "" : value;
        String leading = text.stripLeading();
        if ((!text.isEmpty() && "\t\r\n".indexOf(text.charAt(0)) >= 0) || (!leading.isEmpty() && "=+@-".indexOf(leading.charAt(0)) >= 0)) text = "'" + text;
        return "\"" + text.replace("\"", "\"\"") + "\"";
    }
}
