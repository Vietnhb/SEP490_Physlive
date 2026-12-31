package com.example.backend.system.school.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.repository.UserRepository;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.account.service.RoleValidationService;
import com.example.backend.system.school.model.entity.School;
import com.example.backend.system.school.model.entity.SchoolClass;
import com.example.backend.system.school.model.entity.TokenUsageAudit;
import com.example.backend.system.school.repository.*;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.domain.Specification;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SchoolReportServiceTest {
    private final UUID schoolId = UUID.randomUUID();
    private final SchoolRepository schools = mock(SchoolRepository.class);
    private final AiQuotaService quota = mock(AiQuotaService.class);
    private final SchoolClassRepository classes = mock(SchoolClassRepository.class);
    private final ClassEnrollmentRepository enrollments = mock(ClassEnrollmentRepository.class);
    private final ClassTeacherAssignmentRepository teachers = mock(ClassTeacherAssignmentRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final CurrentUserService current = mock(CurrentUserService.class);
    private final RoleValidationService roles = mock(RoleValidationService.class);
    private final TokenUsageAuditRepository audits = mock(TokenUsageAuditRepository.class);
    private final ClassAssignmentReportService lessons = mock(ClassAssignmentReportService.class);
    private final SchoolReportService service = new SchoolReportService(schools, quota, classes, enrollments, teachers, users, current, roles, audits, lessons);
    private final User actor = new User();

    @BeforeEach
    void setup() {
        when(current.requireCurrentUser()).thenReturn(actor);
        when(roles.canManageSchool(actor, schoolId)).thenReturn(true);
    }

    @Test
    void summaryExplainsCurrentMonthAndReturnsActualLicenceAndStudentQuota() {
        School school = new School(); school.setId(schoolId); school.setName("School"); school.setStudentQuota(100);
        school.setPlanCode("STARTER"); school.setLicenseStart(LocalDate.now().minusDays(1)); school.setLicenseEnd(LocalDate.now().plusYears(1));
        school.setUsedTokens(5000L); school.setMonthlyTokenQuota(null);
        when(schools.findById(schoolId)).thenReturn(Optional.of(school));
        when(quota.usedThisMonth(school)).thenReturn(0L);
        when(quota.currentMonth()).thenReturn(LocalDate.of(2026, 10, 1));
        when(users.countActiveStudents(schoolId)).thenReturn(91L);
        when(enrollments.countActiveStudentsBySchoolId(schoolId)).thenReturn(90L);
        var summary = service.summary(schoolId, null, null);
        assertEquals(0, summary.usedTokens()); assertEquals(LocalDate.of(2026, 10, 1), summary.usageMonth());
        assertEquals(100, summary.studentQuota()); assertEquals("ACTIVE", summary.licenseStatus());
        assertEquals(91, summary.students()); assertEquals(90, summary.enrolledStudents());
        assertNull(summary.tokenQuota());
    }

    @Test
    void historyPagesPastOldTwoHundredLimitAndKeepsTotalForPaging() {
        User user = new User(); user.setFullName("Đinh Hoàng Thái"); user.setEmail("teacher@example.test");
        TokenUsageAudit audit = new TokenUsageAudit(); audit.setUser(user); audit.setTokens(2500); audit.setOperation("AI_GENERATION"); audit.setUsageMonth(LocalDate.of(2026, 9, 1));
        when(audits.findAll(any(Specification.class), any(Pageable.class)))
                .thenAnswer(invocation -> new PageImpl<>(List.of(audit), invocation.getArgument(1), 526));
        var result = service.tokenPage(schoolId, 8, 25, "teacher", "AI_GENERATION", "2026-09", null, null);
        assertEquals(526, result.totalElements()); assertEquals(22, result.totalPages()); assertEquals(8, result.page());
        assertEquals("Đinh Hoàng Thái", result.items().getFirst().teacherName());
        assertEquals(2500, result.items().getFirst().tokens());
        verify(audits).findAll(any(Specification.class), argThat((Pageable page) -> page.getPageNumber() == 8
                && page.getSort().getOrderFor("recordedAt").isDescending() && page.getSort().getOrderFor("id").isDescending()));
    }

    @Test
    void filterSpecificationScopesSchoolMonthOperationAndLiteralEmailSearch() {
        when(audits.findAll(any(Specification.class), any(Pageable.class))).thenReturn(Page.empty(PageRequest.of(0, 10)));
        service.tokenPage(schoolId, 0, 10, "TEACH_ER%", "MODEL", "2026-09", null, "  Đinh Hoàng Thái  ");
        var captor = org.mockito.ArgumentCaptor.forClass(Specification.class);
        verify(audits).findAll(captor.capture(), any(Pageable.class));
        var root = mock(jakarta.persistence.criteria.Root.class, RETURNS_DEEP_STUBS);
        var cb = mock(jakarta.persistence.criteria.CriteriaBuilder.class);
        captor.getValue().toPredicate(root, null, cb);
        verify(cb).locate((jakarta.persistence.criteria.Expression<String>) null, "dinh hoang thai");
        verify(cb).equal(root.get("school").get("id"), schoolId);
        verify(cb).equal(root.get("usageMonth"), LocalDate.of(2026, 9, 1));
        verify(cb).equal(root.get("operation"), "MODEL");
        verify(cb).like(any(), eq("%teach\\_er\\%%"), eq('\\'));
    }

    @Test
    void metadataIncludesOldMonthsWithoutReadingTheRecentAuditWindow() {
        when(audits.operations(schoolId)).thenReturn(List.of("MODEL"));
        when(audits.months(schoolId)).thenReturn(List.of(LocalDate.of(2025, 1, 1)));
        assertEquals(LocalDate.of(2025, 1, 1), service.tokenOptions(schoolId).months().getFirst());
    }

    @Test
    void invalidPagingAndMonthAreRejectedAndOtherSchoolsCannotRead() {
        assertThrows(ApiException.class, () -> service.tokenPage(schoolId, -1, 10, null, null, null, null, null));
        assertThrows(ApiException.class, () -> service.tokenPage(schoolId, 0, 101, null, null, null, null, null));
        assertThrows(ApiException.class, () -> service.tokenPage(schoolId, 0, 10, null, null, "2026-99", null, null));
        when(roles.canManageSchool(actor, schoolId)).thenReturn(false);
        assertThrows(ApiException.class, () -> service.tokenOptions(schoolId));
        assertThrows(ApiException.class, () -> service.tokenPage(schoolId, 0, 10, null, null, null, null, null));
        verifyNoInteractions(audits);
    }

    @Test
    void csvFilteringUsesSameGradeYearAndNameAsClassTable() {
        SchoolClass a = new SchoolClass(); a.setId(UUID.randomUUID()); a.setName("10A1"); a.setGradeLevel(10); a.setSchoolYear("2026-2027");
        SchoolClass b = new SchoolClass(); b.setId(UUID.randomUUID()); b.setName("11A1"); b.setGradeLevel(11); b.setSchoolYear("2025-2026");
        when(classes.findBySchoolIdAndIsActiveTrue(schoolId)).thenReturn(List.of(a, b));
        var result = service.filteredClasses(schoolId, 10, "2026-2027", "10a");
        assertEquals(1, result.size()); assertEquals(a.getId(), result.getFirst().id());
    }

    @Test
    void monthlyTokensFillsMissingMonthsAcrossYearsAndUsesCurrentQuotaCounter() {
        School school = new School(); school.setId(schoolId);
        when(schools.findById(schoolId)).thenReturn(Optional.of(school));
        when(quota.currentMonth()).thenReturn(LocalDate.of(2026, 2, 1));
        when(quota.usedThisMonth(school)).thenReturn(95000L);
        TokenUsageAuditRepository.MonthlyTokens aggregate = mock(TokenUsageAuditRepository.MonthlyTokens.class);
        when(aggregate.getMonth()).thenReturn(LocalDate.of(2025, 12, 1));
        when(aggregate.getTokens()).thenReturn(640000L);
        when(audits.monthlyTokens(schoolId, LocalDate.of(2025, 9, 1), LocalDate.of(2026, 2, 1))).thenReturn(List.of(aggregate));
        var rows = service.monthlyTokens(schoolId, null, null);
        assertEquals(6, rows.size());
        assertEquals(LocalDate.of(2025, 9, 1), rows.getFirst().month());
        assertEquals(0L, rows.getFirst().tokens());
        assertEquals(640000L, rows.get(3).tokens());
        assertEquals(95000L, rows.getLast().tokens());
    }

    @Test
    void monthlyTokensRejectsOtherSchoolsBeforeReadingUsage() {
        when(roles.canManageSchool(actor, schoolId)).thenReturn(false);
        assertThrows(ApiException.class, () -> service.monthlyTokens(schoolId, null, null));
        verifyNoInteractions(audits, schools, quota);
    }

    @Test
    void linksEachTeacherToTheirOwnClassesAndFiltersLessonsByBothIds() {
        var a = new com.example.backend.system.school.model.entity.SchoolClass();
        var b = new com.example.backend.system.school.model.entity.SchoolClass();
        a.setId(UUID.randomUUID()); a.setName("10A1");
        b.setId(UUID.randomUUID()); b.setName("10A2");
        when(classes.findBySchoolIdOrderByNameAsc(schoolId)).thenReturn(List.of(a, b));
        var ids = List.of(a.getId(), b.getId());
        var teacher = mock(ClassTeacherAssignmentRepository.TeacherName.class);
        when(teacher.getId()).thenReturn(5);
        when(teacher.getClassId()).thenReturn(b.getId());
        when(teacher.getFullName()).thenReturn("Thái");
        when(teachers.activeTeachers(ids)).thenReturn(List.of(teacher));
        var start = LocalDate.of(2026, 12, 1);
        var end = start.plusDays(30);
        var totals = new ClassAssignmentReportService.Totals(1, 2, 1, 0, 1, 0, 0, 0, null, null);
        when(lessons.shares(ids, start, end, false)).thenReturn(List.of(
                new ClassAssignmentReportService.Share(null, 5, "Thái", null, 1, 1, totals),
                new ClassAssignmentReportService.Share(a.getId(), 5, null, null, 1, 1, totals),
                new ClassAssignmentReportService.Share(null, 6, "Phúc", null, 1, 1, totals),
                new ClassAssignmentReportService.Share(a.getId(), 6, null, null, 1, 1, totals)));
        var result = service.assignments(schoolId, "2026-12", null).teacherList();
        assertEquals(2, result.getFirst().classList().size());
        assertEquals(0, result.getFirst().classList().getLast().totals().assignments());
        assertEquals(1, result.getLast().classList().size());
        when(lessons.lessons(java.util.Set.of(a.getId()), 5, start, end, 1, 10))
                .thenReturn(new ClassAssignmentReportService.Lessons(List.of(), 1, 2));
        assertEquals(1, service.assignmentLessons(schoolId, "2026-12", null, a.getId(), 5, 1).page());
    }
}
