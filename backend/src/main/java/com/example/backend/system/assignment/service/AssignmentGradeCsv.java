package com.example.backend.system.assignment.service;

import com.example.backend.common.text.VietnameseName;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.assignment.model.entity.Assignment;
import com.example.backend.system.assignment.model.entity.AssignmentSubmission;
import com.example.backend.system.assignment.model.enums.GradingStatus;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;

/** One row per recipient, independent of UI search, membership filters and pagination. */
public final class AssignmentGradeCsv {
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm:ss").withZone(ZoneId.of("Asia/Ho_Chi_Minh"));
    private AssignmentGradeCsv() { }
    public static byte[] render(Assignment assignment, List<User> recipients, List<AssignmentSubmission> submissions, Instant now) {
        Map<Integer, AssignmentSubmission> byStudent = submissions.stream().collect(Collectors.toMap(item -> item.getStudent().getId(), item -> item, (first, second) -> first));
        StringBuilder csv = new StringBuilder("\uFEFF");
        row(csv, "STT", "Họ và tên", "Email", "Lớp", "Bài tập", "Điểm", "Điểm tối đa", "Trạng thái", "Hạn nộp", "Thời gian nộp", "Nộp muộn", "Nhận xét", "Người chấm", "Thời gian chấm");
        List<User> ordered = recipients.stream().filter(user -> assignment.getAssignedStudentIds().contains(user.getId()))
                .sorted(Comparator.comparing(User::getFullName, VietnameseName.BY_GIVEN_NAME).thenComparing(User::getId)).toList();
        int index = 0;
        for (User student : ordered) {
            AssignmentSubmission work = byStudent.get(student.getId());
            boolean missed = AssignmentDeadlinePolicy.missed(assignment, work, now);
            boolean completed = work != null && work.getCompletedAt() != null;
            row(csv, Integer.toString(++index), student.getFullName(), student.getEmail(), assignment.getSchoolClass() == null ? "" : assignment.getSchoolClass().getName(),
                    assignment.getTitle(), number(score(work, missed, completed)), number(assignment.getMaxScore()), state(work, missed, completed),
                    time(assignment.getDueAt()), completed ? time(work.getCompletedAt()) : "", late(assignment, work, completed),
                    feedback(work, missed), grader(work, missed), time(gradedAt(assignment, work, missed)));
        }
        return csv.toString().getBytes(StandardCharsets.UTF_8);
    }
    private static String state(AssignmentSubmission work, boolean missed, boolean completed) {
        if (missed) return "Quá hạn · Không nộp";
        if (work == null) return "Chưa nộp";
        if (work.isRetryAllowed()) return "Trả làm lại";
        if (!completed) return "Đang làm";
        if (work.getScore() == null) return "Chờ chấm";
        return work.getGradingStatus() == GradingStatus.TEACHER_CONFIRMED ? "Đã chấm" : "Điểm tạm tính";
    }
    /** A missed deadline scores zero; otherwise only a completed submission has a score. */
    private static BigDecimal score(AssignmentSubmission work, boolean missed, boolean completed) {
        if (missed) return BigDecimal.ZERO;
        return completed ? work.getScore() : null;
    }
    private static String feedback(AssignmentSubmission work, boolean missed) {
        if (missed) return AssignmentDeadlinePolicy.FEEDBACK;
        return work == null ? "" : work.getFeedback();
    }
    private static String grader(AssignmentSubmission work, boolean missed) {
        if (missed) return "Hệ thống";
        return work == null || work.getGradedBy() == null ? "" : work.getGradedBy().getFullName();
    }
    private static String late(Assignment assignment, AssignmentSubmission work, boolean completed) {
        if (!completed) return "";
        return assignment.getDueAt() != null && work.getCompletedAt().isAfter(assignment.getDueAt()) ? "Có" : "Không";
    }
    /** A missed deadline is graded by the system at the deadline. */
    private static Instant gradedAt(Assignment assignment, AssignmentSubmission work, boolean missed) {
        if (missed) return assignment.getDueAt();
        return work == null ? null : work.getGradedAt();
    }
    private static String number(BigDecimal value) { return value == null ? "" : value.stripTrailingZeros().toPlainString(); }
    private static String time(Instant value) { return value == null ? "" : TIME.format(value); }
    private static void row(StringBuilder csv, String... fields) { csv.append(Arrays.stream(fields).map(AssignmentGradeCsv::cell).collect(Collectors.joining(","))).append("\r\n"); }
    private static String cell(String value) {
        String text = Objects.toString(value, "");
        String leading = text.stripLeading();
        if ((!text.isEmpty() && "\t\r\n".indexOf(text.charAt(0)) >= 0) || (!leading.isEmpty() && "=+@-".indexOf(leading.charAt(0)) >= 0)) text = "'" + text;
        return "\"" + text.replace("\"", "\"\"") + "\"";
    }
}
