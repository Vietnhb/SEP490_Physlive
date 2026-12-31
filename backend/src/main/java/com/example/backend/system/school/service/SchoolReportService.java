package com.example.backend.system.school.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.enums.RoleName;
import com.example.backend.system.account.repository.UserRepository;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.account.service.RoleValidationService;
import com.example.backend.system.school.dto.SchoolReportContracts.ClassRow;
import com.example.backend.system.school.dto.SchoolReportContracts.Summary;
import com.example.backend.system.school.dto.SchoolReportContracts.TokenRow;
import com.example.backend.system.school.dto.SchoolReportContracts.TokenPage;
import com.example.backend.system.school.dto.SchoolReportContracts.TokenOptions;
import com.example.backend.system.school.dto.SchoolContracts;
import com.example.backend.system.school.model.entity.TokenUsageAudit;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import java.time.DayOfWeek;
import java.time.YearMonth;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;
import com.example.backend.system.school.model.entity.School;
import com.example.backend.system.school.model.entity.SchoolClass;
import com.example.backend.system.school.repository.ClassEnrollmentRepository;
import com.example.backend.system.school.repository.ClassTeacherAssignmentRepository;
import com.example.backend.system.school.repository.SchoolClassRepository;
import com.example.backend.system.school.repository.SchoolRepository;
import com.example.backend.system.school.repository.TokenUsageAuditRepository;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class SchoolReportService {
    private static final String KEY_USAGE_MONTH = "usageMonth";
    private final SchoolRepository schools;
    private final AiQuotaService aiQuota;
    private final SchoolClassRepository classes;
    private final ClassEnrollmentRepository enrollments;
    private final ClassTeacherAssignmentRepository teacherAssignments;
    private final UserRepository users;
    private final CurrentUserService currentUser;
    private final RoleValidationService roles;
    private final TokenUsageAuditRepository tokenAudits;
    private final ClassAssignmentReportService assignments;

    public Summary summary(UUID schoolId, String month, Integer year) {
        requireAccess(schoolId); School school = school(schoolId);
        long teachers = users.countReportAccounts(schoolId, RoleName.STAFF.name());
        long students = users.countActiveStudents(schoolId);
        long managers = users.countReportAccounts(schoolId, RoleName.SCHOOL.name());
        long enrolled = enrollments.countActiveStudentsBySchoolId(schoolId);
        Usage usage = tokenUsage(school, month, year);
        LocalDate usageMonth = usage.month();
        long usedTokens = usage.tokens();
        return new Summary(schoolId, school.getName(), students, teachers, managers,
                classes.countBySchoolIdAndIsActiveTrue(schoolId), enrolled,
                usedTokens, school.getMonthlyTokenQuota(), school.getLicenseEnd(),
                usageMonth, school.getStudentQuota(), school.getPlanCode(), school.getLicenseStart(),
                SchoolContracts.Response.from(school).subscriptionStatus());
    }

    /** The AI tokens of a month (or of a whole year, reported as its January); this month by default. */
    private record Usage(LocalDate month, long tokens) { }

    private Usage tokenUsage(School school, String month, Integer year) {
        UUID schoolId = school.getId();
        LocalDate currentMonth = aiQuota.currentMonth();
        if (month != null && !month.isBlank()) {
            LocalDate usageMonth = parseMonth(month);
            // the running month is counted live; closed months come from the audit
            if (usageMonth.equals(currentMonth)) return new Usage(usageMonth, aiQuota.usedThisMonth(school));
            return new Usage(usageMonth, tokenAudits.monthlyTokens(schoolId, usageMonth, usageMonth).stream()
                    .mapToLong(r -> r.getTokens() == null ? 0L : r.getTokens()).sum());
        }
        if (year == null) return new Usage(currentMonth, aiQuota.usedThisMonth(school));
        validateYear(year);
        LocalDate start = LocalDate.of(year, 1, 1);
        LocalDate end = LocalDate.of(year, 12, 1);
        var totals = tokenAudits.monthlyTokens(schoolId, start, end).stream().collect(java.util.stream.Collectors.toMap(
                TokenUsageAuditRepository.MonthlyTokens::getMonth, r -> r.getTokens() == null ? 0L : r.getTokens()));
        if (currentMonth.getYear() == year) totals.put(currentMonth, aiQuota.usedThisMonth(school));
        return new Usage(start, totals.values().stream().mapToLong(Long::longValue).sum());
    }

    public List<ClassRow> classes(UUID schoolId) {
        requireAccess(schoolId);
        var rows = classes.findBySchoolIdAndIsActiveTrue(schoolId);
        if (rows.isEmpty()) return List.of();
        var ids = rows.stream().map(com.example.backend.system.school.model.entity.SchoolClass::getId).toList();
        var teachers = teacherAssignments.countActiveByClasses(ids).stream().collect(java.util.stream.Collectors.toMap(
                ClassTeacherAssignmentRepository.ClassCount::getClassId, ClassTeacherAssignmentRepository.ClassCount::getTotal));
        var students = enrollments.countActiveByClasses(ids).stream().collect(java.util.stream.Collectors.toMap(
                ClassEnrollmentRepository.ClassCount::getClassId, ClassEnrollmentRepository.ClassCount::getTotal));
        return rows.stream().map(item -> new ClassRow(item.getId(), item.getName(), item.getGradeLevel(), item.getSchoolYear(),
                teachers.getOrDefault(item.getId(), 0L), students.getOrDefault(item.getId(), 0L))).toList();
    }

    private static final ClassAssignmentReportService.Totals NOTHING_ASSIGNED = new ClassAssignmentReportService.Totals(0, 0, 0, 0, 0, 0, 0, 0, null, null);
    /** What one class was given in the period. */
    public record ClassAssignments(UUID id, String name, String schoolYear, ClassAssignmentReportService.Totals totals) { }
    /** What one teacher gave in the period, and to how many classes. */
    public record TeacherAssignments(Integer id, String name, long classes, ClassAssignmentReportService.Totals totals,
                                     List<ClassAssignments> classList) { }
    /** What was given from one day to another: a week of the month, or a month of the year. */
    public record SpanAssignments(LocalDate from, LocalDate to, ClassAssignmentReportService.Totals totals) { }
    /** What the whole school was given in the period, and by whom, to whom and when. */
    public record AssignmentReport(long teachers, ClassAssignmentReportService.Totals totals, List<SpanAssignments> timeline,
                                   List<ClassAssignments> classes, List<TeacherAssignments> teacherList) { }
    public record AssignmentLesson(String className, ClassAssignmentReportService.Row row) { }
    public record AssignmentLessons(List<AssignmentLesson> items, int page, int totalPages) { }

    private record Period(LocalDate from, LocalDate to, boolean year) { }

    /** A month, or a year when only that is given; this month by default. */
    private Period period(String month, Integer year) {
        if (year != null && (month == null || month.isBlank())) {
            validateYear(year);
            return new Period(LocalDate.of(year, 1, 1), LocalDate.of(year, 12, 31), true);
        }
        LocalDate from = month == null || month.isBlank() ? aiQuota.currentMonth() : parseMonth(month);
        return new Period(from, from.plusMonths(1).minusDays(1), false);
    }

    /** The assignments given in the period. A class closed since then still counts; a class or a class's teacher with none is listed with none. */
    public AssignmentReport assignments(UUID schoolId, String month, Integer year) {
        requireAccess(schoolId);
        Period period = period(month, year);
        var rooms = classes.findBySchoolIdOrderByNameAsc(schoolId);
        var ids = rooms.stream().map(SchoolClass::getId).toList();
        Map<UUID, ClassAssignmentReportService.Totals> byClass = new HashMap<>();
        Map<LocalDate, ClassAssignmentReportService.Totals> bySpan = new HashMap<>();
        Map<Integer, String> names = new LinkedHashMap<>();
        Map<Integer, ClassAssignmentReportService.Totals> teacherTotals = new HashMap<>();
        Map<Integer, Map<UUID, ClassAssignmentReportService.Totals>> teaching = new HashMap<>();
        var all = new ClassAssignmentReportService.Share(null, null, null, null, 0, 0, NOTHING_ASSIGNED);
        for (var share : assignments.shares(ids, period.from(), period.to(), period.year())) {
            if (share.classId() != null && share.teacherId() != null) {
                teaching.computeIfAbsent(share.teacherId(), key -> new HashMap<>()).put(share.classId(), share.totals());
            } else if (share.classId() != null) byClass.put(share.classId(), share.totals());
            else if (share.teacherId() != null) {
                names.put(share.teacherId(), share.teacher());
                teacherTotals.put(share.teacherId(), share.totals());
            }
            else if (share.start() != null) bySpan.put(share.start(), share.totals());
            else all = share;
        }
        // Keep historical work even after reassignment, and include current classes with no work yet.
        if (!ids.isEmpty()) teacherAssignments.activeTeachers(ids).forEach(teacher -> {
            names.putIfAbsent(teacher.getId(), teacher.getFullName());
            teaching.computeIfAbsent(teacher.getId(), key -> new HashMap<>())
                    .putIfAbsent(teacher.getClassId(), NOTHING_ASSIGNED);
        });
        var byTeacher = names.entrySet().stream().map(entry -> {
            var pairs = teaching.getOrDefault(entry.getKey(), Map.of());
            var classList = rooms.stream().filter(room -> pairs.containsKey(room.getId()))
                    .map(room -> new ClassAssignments(room.getId(), room.getName(), room.getSchoolYear(), pairs.get(room.getId())))
                    .toList();
            return new TeacherAssignments(entry.getKey(), entry.getValue(), classList.size(),
                    teacherTotals.getOrDefault(entry.getKey(), NOTHING_ASSIGNED), classList);
        }).toList();
        return new AssignmentReport(all.teachers(), all.totals(), timeline(period, bySpan), rooms.stream()
                .filter(room -> byClass.containsKey(room.getId()) || Boolean.TRUE.equals(room.getIsActive()))
                .map(room -> new ClassAssignments(room.getId(), room.getName(), room.getSchoolYear(), byClass.getOrDefault(room.getId(), NOTHING_ASSIGNED))).toList(),
                byTeacher);
    }

    /** The months of the year, or the weeks (Monday to Sunday) of the month, cut to the period. */
    private static List<SpanAssignments> timeline(Period period, Map<LocalDate, ClassAssignmentReportService.Totals> bySpan) {
        List<SpanAssignments> spans = new ArrayList<>();
        LocalDate start = period.year() ? period.from() : period.from().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        while (!start.isAfter(period.to())) {
            LocalDate next = period.year() ? start.plusMonths(1) : start.plusWeeks(1);
            LocalDate last = next.minusDays(1);
            spans.add(new SpanAssignments(start.isBefore(period.from()) ? period.from() : start, last.isAfter(period.to()) ? period.to() : last,
                    bySpan.getOrDefault(start, NOTHING_ASSIGNED)));
            start = next;
        }
        return spans;
    }

    /** The period's assignments one by one, of one class, one teacher or the whole school. */
    public AssignmentLessons assignmentLessons(UUID schoolId, String month, Integer year, UUID classId, Integer teacherId, int page) {
        requireAccess(schoolId);
        Period period = period(month, year);
        Map<UUID, String> rooms = classes.findBySchoolIdOrderByNameAsc(schoolId).stream().filter(room -> classId == null || classId.equals(room.getId()))
                .collect(Collectors.toMap(SchoolClass::getId, SchoolClass::getName));
        if (classId != null && rooms.isEmpty()) throw ApiException.notFound("Không tìm thấy lớp trong trường này.");
        var found = assignments.lessons(rooms.keySet(), teacherId, period.from(), period.to(), page, 10);
        return new AssignmentLessons(found.items().stream().map(lesson -> new AssignmentLesson(rooms.get(lesson.classId()), lesson.row())).toList(), found.page(), found.totalPages());
    }

    public byte[] assignmentsCsv(UUID schoolId, String month, Integer year) {
        requireAccess(schoolId);
        Period period = period(month, year);
        return assignments.csv(classes.findBySchoolIdOrderByNameAsc(schoolId), period.from(), period.to());
    }

    public List<com.example.backend.system.school.dto.SchoolReportContracts.MonthlyTokenRow> monthlyTokens(UUID schoolId, String month, Integer year) {
        requireAccess(schoolId);
        School school = school(schoolId);
        LocalDate currentMonth = aiQuota.currentMonth();
        LocalDate start;
        LocalDate end;
        int count;
        if (year != null && (month == null || month.isBlank())) {
            validateYear(year);
            start = LocalDate.of(year, 1, 1);
            end = LocalDate.of(year, 12, 1);
            count = 12;
        } else {
            end = (month != null && !month.isBlank()) ? parseMonth(month) : currentMonth;
            start = end.minusMonths(5);
            count = 6;
        }
        var totals = tokenAudits.monthlyTokens(schoolId, start, end).stream().collect(java.util.stream.Collectors.toMap(
                TokenUsageAuditRepository.MonthlyTokens::getMonth, row -> row.getTokens() == null ? 0L : row.getTokens()));
        if (!currentMonth.isBefore(start) && !currentMonth.isAfter(end)) {
            totals.put(currentMonth, aiQuota.usedThisMonth(school));
        }
        return java.util.stream.IntStream.range(0, count).mapToObj(offset -> {
            LocalDate m = start.plusMonths(offset);
            return new com.example.backend.system.school.dto.SchoolReportContracts.MonthlyTokenRow(m, totals.getOrDefault(m, 0L));
        }).toList();
    }

    public List<ClassRow> filteredClasses(UUID schoolId, Integer grade, String year, String query) {
        String needle = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        return classes(schoolId).stream().filter(row -> grade == null || grade.equals(row.gradeLevel()))
                .filter(row -> year == null || year.isBlank() || year.equals(row.schoolYear()))
                .filter(row -> row.name().toLowerCase(Locale.ROOT).contains(needle)).toList();
    }

    public TokenOptions tokenOptions(UUID schoolId) {
        requireAccess(schoolId);
        return new TokenOptions(tokenAudits.operations(schoolId), tokenAudits.months(schoolId));
    }

    public TokenPage tokenPage(UUID schoolId, int page, int size, String query, String operation, String month, Integer year, String teacherName) {
        requireAccess(schoolId);
        if (page < 0 || size < 1 || size > 100) throw ApiException.badRequest("Phân trang không hợp lệ (1–100 dòng/trang).");
        if ((teacherName != null && teacherName.length() > 200) || (query != null && query.length() > 200) || (operation != null && operation.length() > 64))
            throw ApiException.badRequest("Bộ lọc quá dài.");
        LocalDate usageMonth = (month == null || month.isBlank()) ? null : parseMonth(month);
        if (usageMonth == null && year != null) validateYear(year);
        String needle = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        Specification<TokenUsageAudit> filter = tokenFilter(schoolId, usageMonth, year, operation, needle,
                teacherName == null ? "" : com.example.backend.common.text.SearchText.fold(teacherName.trim()));
        Sort sort = Sort.by(Sort.Order.desc("recordedAt"), Sort.Order.desc("id"));
        var result = tokenAudits.findAll(filter, com.example.backend.common.dto.PageResponse.request(page, size, sort));
        if (result.getTotalElements() > 0 && page >= result.getTotalPages())
            result = tokenAudits.findAll(filter, PageRequest.of(result.getTotalPages() - 1, size, sort));
        var items = result.getContent().stream().map(row -> new TokenRow(row.getUser().getFullName(), row.getUser().getEmail(), row.getOperation(),
                row.getTokens(), row.getUsageMonth(), row.getRecordedAt())).toList();
        return new TokenPage(items, result.getTotalElements(), result.getTotalPages(), result.getNumber(), result.getSize());
    }

    /** The school's token records of a month (or a year), of one operation, by email and teacher name. */
    private static Specification<TokenUsageAudit> tokenFilter(UUID schoolId, LocalDate usageMonth, Integer year, String operation, String needle, String teacherName) {
        return (root, criteria, cb) -> {
            var predicates = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
            predicates.add(cb.equal(root.get("school").get("id"), schoolId));
            if (usageMonth != null) predicates.add(cb.equal(root.get(KEY_USAGE_MONTH), usageMonth));
            else if (year != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get(KEY_USAGE_MONTH), LocalDate.of(year, 1, 1)));
                predicates.add(cb.lessThanOrEqualTo(root.get(KEY_USAGE_MONTH), LocalDate.of(year, 12, 31)));
            }
            if (operation != null && !operation.isBlank()) predicates.add(cb.equal(root.get("operation"), operation));
            if (!teacherName.isEmpty()) {
                var folded = cb.function("vn_fold", String.class, root.get("user").get("fullName"));
                predicates.add(cb.gt(cb.locate(folded, teacherName), 0));
            }
            if (!needle.isEmpty()) {
                String escaped = needle.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
                predicates.add(cb.like(cb.lower(root.get("user").get("email")), "%" + escaped + "%", '\\'));
            }
            return cb.and(predicates.toArray(jakarta.persistence.criteria.Predicate[]::new));
        };
    }

    private static LocalDate parseMonth(String month) {
        try { return YearMonth.parse(month.trim()).atDay(1); }
        catch (java.time.format.DateTimeParseException invalid) { throw ApiException.badRequest("Tháng cần có dạng yyyy-MM."); }
    }

    private static void validateYear(int year) {
        if (year < 2000 || year > 2100) throw ApiException.badRequest("Năm không hợp lệ.");
    }

    private School school(UUID schoolId) { return schools.findById(schoolId).orElseThrow(() -> ApiException.notFound("Không tìm thấy trường")); }
    private void requireAccess(UUID schoolId) {
        if (!roles.canManageSchool(currentUser.requireCurrentUser(), schoolId)) {
            throw ApiException.forbidden("Bạn không có quyền truy cập trường này");
        }
    }
}
