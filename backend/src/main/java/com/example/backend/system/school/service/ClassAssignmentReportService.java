package com.example.backend.system.school.service;

import com.example.backend.common.text.SearchText;
import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.enums.PermissionCode;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.school.model.entity.SchoolClass;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** Class report keeps historical recipients and final hand-ins; no per-assignment/entity queries. */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class ClassAssignmentReportService {
    private static final String KEY_SUBMITTED = "submitted";
    private static final String KEY_RECIPIENTS = "recipients";
    private final SchoolClassGradeService grades;
    private final CurrentUserService currentUser;
    private final NamedParameterJdbcTemplate jdbc;
    private static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    public record Totals(long assignments, long recipients, long submitted, long notSubmitted, long late,
                         long awaitingGrade, long confirmed, long missedDeadline, BigDecimal average10, BigDecimal submissionRate) { }
    public record Row(UUID id, String title, String assignedBy, String status, Instant assignedAt, Instant dueAt,
                      long recipients, long submitted, long notSubmitted, long late, long awaitingGrade,
                      long confirmed, long missedDeadline, BigDecimal average10) { }
    public record Page(UUID classId, String className, String schoolYear, Instant asOf, Totals summary,
                       List<Row> items, int page, int size, int totalPages, long totalElements) { }

    // UNION retains an old submission even if its recipient entry was removed by a historical transfer.
    static final String REPORT_SQL = """
        WITH lessons AS (
          SELECT a.*, coalesce(u.full_name, '') AS assigned_by FROM assignments a
          JOIN users u ON u.id = a.teacher_id
          WHERE a.school_class_id IN (:classIds) AND (:status = 'ALL' OR a.status = :status)
            AND strpos(vn_fold(a.title), :query) > 0 AND a.assigned_at >= :from AND a.assigned_at < :until
            AND (:teacherId = 0 OR a.teacher_id = :teacherId)
        ), recipients AS (
          SELECT r.assignment_id, r.student_id FROM assignment_students r JOIN lessons a ON a.id = r.assignment_id
          UNION
          SELECT s.assignment_id, s.student_id FROM assignment_submissions s JOIN lessons a ON a.id = s.assignment_id
        ), facts AS (
          SELECT r.assignment_id, s.completed_at, s.score, coalesce(s.max_score, a.max_score) AS max_score,
            coalesce(s.retry_allowed, false) AS returned, s.grading_status, a.due_at,
            (NOT a.allow_late_submission AND a.due_at <= :now AND s.completed_at IS NULL) AS missed
          FROM recipients r JOIN lessons a ON a.id = r.assignment_id
          LEFT JOIN assignment_submissions s ON s.assignment_id = r.assignment_id AND s.student_id = r.student_id
        ), counts AS (
          SELECT assignment_id, count(*) AS recipients,
            count(*) FILTER (WHERE completed_at IS NOT NULL AND NOT returned) AS submitted,
            count(*) FILTER (WHERE completed_at IS NOT NULL AND NOT returned AND completed_at > due_at) AS late,
            count(*) FILTER (WHERE completed_at IS NOT NULL AND NOT returned
              AND (score IS NULL OR grading_status IS DISTINCT FROM 'TEACHER_CONFIRMED')) AS awaiting_grade,
            count(*) FILTER (WHERE completed_at IS NOT NULL AND NOT returned AND score IS NOT NULL
              AND grading_status = 'TEACHER_CONFIRMED') AS confirmed,
            count(*) FILTER (WHERE missed) AS missed_deadline,
            count(*) FILTER (WHERE missed OR (completed_at IS NOT NULL AND NOT returned AND score IS NOT NULL
              AND grading_status = 'TEACHER_CONFIRMED' AND max_score > 0)) AS score_count,
            coalesce(sum(CASE WHEN missed THEN 0 WHEN completed_at IS NOT NULL AND NOT returned
              AND grading_status = 'TEACHER_CONFIRMED' AND score IS NOT NULL AND max_score > 0
              THEN score * 10 / max_score ELSE 0 END), 0) AS score_total
          FROM facts GROUP BY assignment_id
        ), report AS (
          SELECT a.id, a.school_class_id, a.teacher_id, a.title, a.assigned_by, a.status, a.assigned_at, a.due_at,
            coalesce(c.recipients, 0) AS recipients, coalesce(c.submitted, 0) AS submitted,
            coalesce(c.recipients, 0) - coalesce(c.submitted, 0) AS not_submitted,
            coalesce(c.late, 0) AS late, coalesce(c.awaiting_grade, 0) AS awaiting_grade,
            coalesce(c.confirmed, 0) AS confirmed, coalesce(c.missed_deadline, 0) AS missed_deadline,
            coalesce(c.score_count, 0) AS score_count, coalesce(c.score_total, 0) AS score_total
          FROM lessons a LEFT JOIN counts c ON c.assignment_id = a.id
        )
        """;
    private static final String TOTALS_SQL = """
        count(*) AS assignments, coalesce(sum(recipients),0) AS recipients,
          coalesce(sum(submitted),0) AS submitted, coalesce(sum(not_submitted),0) AS not_submitted,
          coalesce(sum(late),0) AS late, coalesce(sum(awaiting_grade),0) AS awaiting_grade,
          coalesce(sum(confirmed),0) AS confirmed, coalesce(sum(missed_deadline),0) AS missed_deadline,
          coalesce(sum(score_count),0) AS score_count, coalesce(sum(score_total),0) AS score_total
        """;
    private static final RowMapper<Totals> TOTALS = (rs, index) -> new Totals(rs.getLong("assignments"), rs.getLong(KEY_RECIPIENTS), rs.getLong(KEY_SUBMITTED),
            rs.getLong("not_submitted"), rs.getLong("late"), rs.getLong("awaiting_grade"), rs.getLong("confirmed"), rs.getLong("missed_deadline"),
            average(rs.getBigDecimal("score_total"), rs.getLong("score_count")), percent(rs.getLong(KEY_SUBMITTED), rs.getLong(KEY_RECIPIENTS)));
    private record Context(SchoolClass classroom, Map<String, Object> parameters, Instant now) { }
    private Context prepare(UUID classId, String query, String status, LocalDate from, LocalDate to) {
        var actor = currentUser.requireCurrentUser();
        if (actor.getRole() == null || !"STAFF".equals(actor.getRole().getName()) || actor.getSchool() == null
                || !Boolean.TRUE.equals(actor.getActive()) || actor.isSuspendedReadOnly() || !actor.hasPermission(PermissionCode.TEACH))
            throw ApiException.forbidden("Bạn không có quyền xem báo cáo giảng dạy.");
        var classroom = grades.authorize(actor.getSchool().getId(), classId);
        if (!Set.of("ALL", "ACTIVE", "CLOSED").contains(status)) throw ApiException.badRequest("Trạng thái bài tập không hợp lệ.");
        if (query == null || query.length() > 160) throw ApiException.badRequest("Từ khóa tối đa 160 ký tự.");
        if ((from != null && (from.getYear() < 1900 || from.getYear() > 9998))
                || (to != null && (to.getYear() < 1900 || to.getYear() > 9998)) || (from != null && to != null && from.isAfter(to)))
            throw ApiException.badRequest("Khoảng ngày giao bài không hợp lệ.");
        Instant now = Instant.now();
        return new Context(classroom, parameters(List.of(classId), 0, query, status, from, to, now), now);
    }
    private static Map<String, Object> parameters(Collection<UUID> classIds, int teacherId, String query, String status, LocalDate from, LocalDate to, Instant now) {
        Map<String, Object> p = new HashMap<>(); p.put("classIds", classIds); p.put("teacherId", teacherId); p.put("status", status);
        p.put("query", SearchText.fold(query.trim())); p.put("now", Timestamp.from(now));
        p.put("from", Timestamp.from(from == null ? Instant.parse("1900-01-01T00:00:00Z") : from.atStartOfDay(ZONE).toInstant()));
        p.put("until", Timestamp.from(to == null ? Instant.parse("9999-12-31T00:00:00Z") : to.plusDays(1).atStartOfDay(ZONE).toInstant()));
        return p;
    }
    /** What was assigned in some classes, for one of: a class, a teacher, the week or month beginning on a day; or altogether when none is set. */
    record Share(UUID classId, Integer teacherId, String teacher, LocalDate start, long teachers, long classes, Totals totals) { }
    /** One assignment and the class it was given to. */
    record Lesson(UUID classId, Row row) { }
    record Lessons(List<Lesson> items, int page, int totalPages) { }
    /** The assignments given in these classes from one day to another, counted as the class report counts them; the caller checks access. */
    List<Share> shares(Collection<UUID> classIds, LocalDate from, LocalDate to, boolean byMonth) {
        if (classIds.isEmpty()) return List.of();
        var p = parameters(classIds, 0, "", "ALL", from, to, Instant.now());
        p.put("span", byMonth ? "month" : "week"); p.put("zone", ZONE.getId());
        return jdbc.query(REPORT_SQL + ", spans AS (SELECT report.*, CAST(date_trunc(:span, assigned_at AT TIME ZONE :zone) AS date) AS span_start FROM report)"
                + " SELECT school_class_id, teacher_id, assigned_by, span_start, count(DISTINCT teacher_id) AS teachers, count(DISTINCT school_class_id) AS classes, " + TOTALS_SQL
                + " FROM spans GROUP BY GROUPING SETS ((school_class_id, teacher_id), (school_class_id), (teacher_id, assigned_by), (span_start), ())", p,
                (rs, index) -> new Share(rs.getObject("school_class_id", UUID.class), rs.getObject("teacher_id", Integer.class), rs.getString("assigned_by"),
                        rs.getObject("span_start", LocalDate.class), rs.getLong("teachers"), rs.getLong("classes"), TOTALS.mapRow(rs, index)));
    }
    /** Those assignments one by one, newest first; of one teacher, or of all when teacherId is null. The caller checks access. */
    Lessons lessons(Collection<UUID> classIds, Integer teacherId, LocalDate from, LocalDate to, int page, int size) {
        if (classIds.isEmpty()) return new Lessons(List.of(), 0, 1);
        var p = parameters(classIds, teacherId == null ? 0 : teacherId, "", "ALL", from, to, Instant.now());
        long total = Objects.requireNonNull(jdbc.queryForObject(REPORT_SQL + "SELECT count(*) FROM report", p, Long.class), "report total");
        int pages = Math.max(1, (int) Math.ceil((double) total / size));
        page = Math.clamp(page, 0, pages - 1); p.put("limit", size); p.put("offset", (long) page * size);
        return new Lessons(jdbc.query(REPORT_SQL + "SELECT * FROM report ORDER BY assigned_at DESC, id DESC LIMIT :limit OFFSET :offset", p,
                (rs, index) -> new Lesson(rs.getObject("school_class_id", UUID.class), ROW.mapRow(rs, index))), page, pages);
    }
    public Page page(UUID classId, String query, String status, LocalDate from, LocalDate to, int page, int size) {
        Context ctx = prepare(classId, query, status, from, to);
        Totals totals = Objects.requireNonNull(jdbc.queryForObject(REPORT_SQL + "SELECT " + TOTALS_SQL + " FROM report", ctx.parameters(), TOTALS), "report totals");
        size = Math.clamp(size, 1, 50); int pages = Math.max(1, (int) Math.ceil((double) totals.assignments() / size));
        page = Math.clamp(page, 0, pages - 1); ctx.parameters().put("limit", size); ctx.parameters().put("offset", (long) page * size);
        List<Row> rows = totals.assignments() == 0 ? List.of() : jdbc.query(REPORT_SQL + "SELECT * FROM report ORDER BY assigned_at DESC, id DESC LIMIT :limit OFFSET :offset", ctx.parameters(), ROW);
        return new Page(classId, ctx.classroom().getName(), ctx.classroom().getSchoolYear(), ctx.now(), totals, rows, page, size, pages, totals.assignments());
    }
    static BigDecimal average(BigDecimal total, long count) { return count == 0 ? null : total.divide(BigDecimal.valueOf(count), 2, RoundingMode.HALF_UP); }
    static BigDecimal percent(long submitted, long recipients) { return recipients == 0 ? null : BigDecimal.valueOf(submitted * 100).divide(BigDecimal.valueOf(recipients), 1, RoundingMode.HALF_UP); }
    private static Instant instant(ResultSet rs, String name) throws SQLException { Timestamp time = rs.getTimestamp(name); return time == null ? null : time.toInstant(); }
    static final RowMapper<Row> ROW = (rs, index) -> new Row(rs.getObject("id", UUID.class), rs.getString("title"), rs.getString("assigned_by"), rs.getString("status"), instant(rs,"assigned_at"), instant(rs,"due_at"),
        rs.getLong(KEY_RECIPIENTS), rs.getLong(KEY_SUBMITTED), rs.getLong("not_submitted"), rs.getLong("late"), rs.getLong("awaiting_grade"), rs.getLong("confirmed"), rs.getLong("missed_deadline"), average(rs.getBigDecimal("score_total"), rs.getLong("score_count")));

    public byte[] csv(UUID classId, String query, String status, LocalDate from, LocalDate to) {
        Context ctx = prepare(classId, query, status, from, to);
        StringBuilder csv = new StringBuilder("\uFEFF");
        csvHeader(csv);
        jdbc.query(REPORT_SQL + "SELECT * FROM report ORDER BY assigned_at DESC, id DESC", ctx.parameters(), (org.springframework.jdbc.core.RowCallbackHandler) rs -> {
            csvLesson(csv, ctx.classroom(), Objects.requireNonNull(ROW.mapRow(rs, 0), "report row"));
        });
        return csv.toString().getBytes(StandardCharsets.UTF_8);
    }
    /** The class report's file for several classes at once; the caller checks access. */
    byte[] csv(Collection<SchoolClass> rooms, LocalDate from, LocalDate to) {
        StringBuilder csv = new StringBuilder("\uFEFF");
        csvHeader(csv);
        var byId = rooms.stream().collect(Collectors.toMap(SchoolClass::getId, room -> room));
        for (Lesson lesson : lessons(byId.keySet(), null, from, to, 0, Integer.MAX_VALUE).items()) csvLesson(csv, byId.get(lesson.classId()), lesson.row());
        return csv.toString().getBytes(StandardCharsets.UTF_8);
    }
    private static void csvHeader(StringBuilder csv) {
        csvRow(csv, "Lớp", "Năm học", "Bài tập", "Người giao", "Ngày giao", "Hạn nộp", "Trạng thái", "Được giao", "Đã nộp", "Chưa nộp", "Nộp trễ", "Chờ chấm", "Đã chấm", "Quá hạn 0 điểm", "Điểm TB /10");
    }
    private static void csvLesson(StringBuilder csv, SchoolClass room, Row row) {
        csvRow(csv, room.getName(), room.getSchoolYear(), row.title(), row.assignedBy(), time(row.assignedAt()), time(row.dueAt()), "ACTIVE".equals(row.status()) ? "Đang mở" : "Đã đóng",
            row.recipients(), row.submitted(), row.notSubmitted(), row.late(), row.awaitingGrade(), row.confirmed(), row.missedDeadline(), row.average10());
    }
    private static String time(Instant value) { return value == null ? "" : DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm").withZone(ZONE).format(value); }
    static void csvRow(StringBuilder out, Object... values) { out.append(Arrays.stream(values).map(value -> {
        String text = Objects.toString(value, "");
        String leading = text.stripLeading();
        if ((!text.isEmpty() && "\t\r\n".indexOf(text.charAt(0)) >= 0) || (!leading.isEmpty() && "=+-@".indexOf(leading.charAt(0)) >= 0)) text = "'" + text;
        return "\"" + text.replace("\"", "\"\"") + "\"";
    }).collect(Collectors.joining(","))).append("\r\n"); }
}
