package com.example.backend.system.school.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.Role;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.repository.UserRepository;
import com.example.backend.system.account.service.AccountAccessService;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.account.service.RoleValidationService;
import com.example.backend.system.school.model.entity.School;
import com.example.backend.system.school.model.entity.SchoolClass;
import com.example.backend.system.school.repository.*;
import jakarta.persistence.EntityManager;
import com.example.backend.system.school.dto.SchoolClassContracts.*;
import com.example.backend.system.school.model.entity.ClassEnrollment;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SchoolClassPromotionTest {
    private final SchoolClassRepository classes = mock(SchoolClassRepository.class);
    private final ClassEnrollmentRepository enrollments = mock(ClassEnrollmentRepository.class);
    private final ClassTeacherAssignmentRepository assignments = mock(ClassTeacherAssignmentRepository.class);
    private final SchoolRepository schools = mock(SchoolRepository.class);
    private final CurrentUserService currentUser = mock(CurrentUserService.class);
    private final RoleValidationService roles = mock(RoleValidationService.class);
    private final LicenseCheckService license = mock(LicenseCheckService.class);
    private final com.example.backend.system.assignment.repository.AssignmentRepository assignmentRepository =
            mock(com.example.backend.system.assignment.repository.AssignmentRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final SchoolClassService service = new SchoolClassService(classes, enrollments, assignments, schools,
            users, currentUser, roles, license, mock(AccountAccessService.class), mock(EntityManager.class), assignmentRepository);
    private final UUID schoolId = UUID.randomUUID(), classId = UUID.randomUUID();
    private final SchoolClass classroom = new SchoolClass();
    private final User actor = new User();

    @BeforeEach
    void setup() {
        School school = new School(); school.setId(schoolId);
        Role role = new Role(); role.setName("SCHOOL"); actor.setRole(role); actor.setSchool(school);
        classroom.setId(classId); classroom.setSchool(school); classroom.setName("10A1"); classroom.setGradeLevel(10);
        classroom.setSchoolYear("2026-2027"); classroom.setIsActive(false);
        when(currentUser.requireCurrentUser()).thenReturn(actor);
        when(roles.canManageSchool(actor, schoolId)).thenReturn(true);
        when(schools.findByIdForUpdate(schoolId)).thenReturn(Optional.of(school));
        when(classes.findById(classId)).thenReturn(Optional.of(classroom));
    }

    @Test
    void classDetailIncludesStudentAvatarAndPreservesMissingAvatar() {
        classroom.setIsActive(true);
        User first = new User(); first.setId(1); first.setFullName("Student One"); first.setAvatarUrl("https://example.test/avatar.png");
        User second = new User(); second.setId(2); second.setFullName("Student Two");
        var firstEnrollment = new com.example.backend.system.school.model.entity.ClassEnrollment(); firstEnrollment.setStudent(first);
        var secondEnrollment = new com.example.backend.system.school.model.entity.ClassEnrollment(); secondEnrollment.setStudent(second);
        when(enrollments.findActiveStudentsByClassId(classId)).thenReturn(List.of(firstEnrollment, secondEnrollment));
        var detail = service.get(schoolId, classId);
        assertEquals("https://example.test/avatar.png", detail.students().getFirst().avatarUrl());
        assertNull(detail.students().get(1).avatarUrl());
    }

    @Test
    void classListIncludesTeacherNamesInOneBatchedRead() {
        classroom.setIsActive(true);
        when(classes.findBySchoolIdAndIsActiveTrue(schoolId)).thenReturn(List.of(classroom));
        var name = mock(ClassTeacherAssignmentRepository.ClassTeacherName.class);
        when(name.getClassId()).thenReturn(classId); when(name.getFullName()).thenReturn("Nguyễn Văn An");
        when(assignments.activeTeacherNames(List.of(classId))).thenReturn(List.of(name));
        var result = service.list(schoolId).getFirst();
        assertEquals(List.of("Nguyễn Văn An"), result.teacherNames()); assertEquals(1, result.teacherCount());
        verify(assignments).activeTeacherNames(List.of(classId));
        verify(assignments, never()).findByClassIdAndIsActiveTrue(any());
    }

    @Test
    void blocksUnconfirmedGradesBeforeChangingMemberships() {
        classroom.setIsActive(true);
        when(assignmentRepository.pendingForClosure(classId)).thenReturn(1L);
        assertThrows(ApiException.class, () -> service.archive(schoolId, classId));
        assertTrue(classroom.getIsActive());
        verifyNoInteractions(enrollments, assignments);
    }

    @Test
    void rejectsGraduatesAndRepeatedPromotion() {
        classroom.setGradeLevel(12);
        assertThrows(ApiException.class, () -> service.preview(schoolId, classId));
        classroom.setGradeLevel(10);
        when(classes.successors(List.of(classId))).thenReturn(List.of(mock(SchoolClassRepository.NextClass.class)));
        assertThrows(ApiException.class, () -> service.preview(schoolId, classId));
    }

    private ClassEnrollment member(int id, ClassEnrollment.EnrollmentStatus status) {
        var student = new User();
        var role = new Role();
        role.setName("STUDENT");
        student.setRole(role);
        student.setId(id);
        student.setActive(true);
        student.setSchool(classroom.getSchool());
        var row = new ClassEnrollment();
        row.setStudent(student);
        row.setStatus(status);
        row.setSchoolClass(classroom);
        return row;
    }

    @Test
    void createsNextYearAndClosesSourceOnlyAfterRosterValidation() {
        classroom.setIsActive(true);
        var first = member(1, ClassEnrollment.EnrollmentStatus.ACTIVE);
        var second = member(2, ClassEnrollment.EnrollmentStatus.ACTIVE);
        when(enrollments.findByClassId(classId)).thenReturn(List.of(first, second));
        when(enrollments.findActiveStudentsByClassId(classId)).thenReturn(List.of(first, second));
        var missing = new PromotionRequest(null, "11A1", "Vật lý", null, "2027-2028", 11,
                List.of(new Decision(1, Outcome.PROMOTED)));
        assertThrows(ApiException.class, () -> service.promote(schoolId, classId, missing));
        verify(classes, never()).save(any());
        assertTrue(classroom.getIsActive());
        var newId = UUID.randomUUID();
        var target = new SchoolClass[1];
        when(classes.save(any(SchoolClass.class))).thenAnswer(call -> {
            SchoolClass saved = call.getArgument(0);
            if (saved.getId() == null) {
                saved.setId(newId);
                target[0] = saved;
            }
            return saved;
        });
        when(classes.findById(newId)).thenAnswer(call -> Optional.of(target[0]));
        when(users.findAllById(java.util.Set.of(1))).thenReturn(List.of(first.getStudent()));
        var request = new PromotionRequest(null, "11A1", "Vật lý", null, "2027-2028", 11,
                List.of(new Decision(1, Outcome.PROMOTED), new Decision(2, Outcome.TRANSFERRED)));
        var result = service.promote(schoolId, classId, request);
        assertEquals(newId, result.id());
        assertEquals("11A1", result.name());
        assertEquals("2027-2028", result.schoolYear());
        assertEquals(11, result.gradeLevel());
        assertEquals("10A1", classroom.getName());
        assertFalse(classroom.getIsActive());
        assertEquals(ClassEnrollment.EnrollmentStatus.COMPLETED, second.getStatus());
        verify(classes).recordPromotion(any(), eq(classId), eq(newId), eq(actor.getId()));
    }

    @Test
    void promotesOnlySelectedFinalMembersWithoutReopeningSource() {
        var first = member(1, ClassEnrollment.EnrollmentStatus.COMPLETED);
        var held = member(2, ClassEnrollment.EnrollmentStatus.COMPLETED);
        var left = member(3, ClassEnrollment.EnrollmentStatus.TRANSFERRED);
        when(enrollments.findByClassId(classId)).thenReturn(List.of(first, held, left));
        var preview = service.preview(schoolId, classId);
        assertEquals(List.of(1, 2), preview.roster().stream().map(Person::id).toList());
        assertEquals("2027-2028", preview.schoolYear());
        var target = new SchoolClass();
        target.setSchool(classroom.getSchool());
        target.setId(UUID.randomUUID());
        target.setGradeLevel(11);
        target.setSchoolYear(preview.schoolYear());
        when(classes.findById(target.getId())).thenReturn(Optional.of(target));
        when(users.findAllById(java.util.Set.of(1))).thenReturn(List.of(first.getStudent()));
        var request = new PromotionRequest(target.getId(), null, null, null, preview.schoolYear(), 11,
                List.of(new Decision(1, Outcome.PROMOTED), new Decision(2, Outcome.RETAINED)));
        when(enrollments.placedStudents(schoolId, preview.schoolYear())).thenReturn(java.util.Set.of(1));
        assertThrows(ApiException.class, () -> service.promote(schoolId, classId, request));
        verify(enrollments, never()).saveAll(anyList());
        when(enrollments.placedStudents(schoolId, preview.schoolYear())).thenReturn(java.util.Set.of());
        assertEquals(target.getId(), service.promote(schoolId, classId, request).id());
        verify(enrollments).saveAll(argThat((List<ClassEnrollment> rows) -> rows.size() == 1
                && rows.getFirst().getStudent() == first.getStudent() && rows.getFirst().getSchoolClass() == target));
        assertFalse(classroom.getIsActive());
        assertEquals(ClassEnrollment.EnrollmentStatus.COMPLETED, first.getStatus());
        verify(classes).recordDecisions(any(), contains("RETAINED"));
    }

    @Test
    void endingClassClosesMembershipsTeacherAssignmentAndOpenWork() {
        classroom.setIsActive(true);
        var teacherLink = new com.example.backend.system.school.model.entity.ClassTeacherAssignment();
        teacherLink.setIsActive(true);
        when(assignments.findByClassIdAndIsActiveTrue(classId)).thenReturn(List.of(teacherLink));
        var enrollment = new com.example.backend.system.school.model.entity.ClassEnrollment();
        enrollment.setStatus(com.example.backend.system.school.model.entity.ClassEnrollment.EnrollmentStatus.ACTIVE);
        when(enrollments.findActiveStudentsByClassId(classId)).thenReturn(List.of(enrollment));
        var work = new com.example.backend.system.assignment.model.entity.Assignment();
        work.setStatus(com.example.backend.system.assignment.model.enums.AssignmentStatus.ACTIVE);
        when(assignmentRepository.findBySchoolClassIdOrderByAssignedAtDesc(classId)).thenReturn(List.of(work));

        service.archive(schoolId, classId);

        assertFalse(classroom.getIsActive());
        assertFalse(teacherLink.getIsActive());
        assertEquals(com.example.backend.system.school.model.entity.ClassEnrollment.EnrollmentStatus.COMPLETED, enrollment.getStatus());
        assertEquals(com.example.backend.system.assignment.model.enums.AssignmentStatus.CLOSED, work.getStatus());
        verify(assignmentRepository).save(work);
    }

    @Test
    void cannotPreviewClassBelongingToAnotherSchool() {
        School other = new School(); other.setId(UUID.randomUUID()); classroom.setSchool(other);
        assertThrows(ApiException.class, () -> service.preview(schoolId, classId));
        assertFalse(classroom.getIsActive()); verify(classes, never()).save(any());
    }

    @Test
    void deniedSchoolAccessCannotListOrPreviewArchivedClasses() {
        when(roles.canManageSchool(actor, schoolId)).thenReturn(false);
        assertThrows(ApiException.class, () -> service.list(schoolId, true));
        assertThrows(ApiException.class, () -> service.preview(schoolId, classId));
        verifyNoInteractions(classes, schools);
    }

    @Test
    void readOnlyLicenceCannotPreviewClass() {
        doThrow(ApiException.forbidden("Gói dịch vụ không cho phép cập nhật.")).when(license).requireWriteAccess(actor);
        assertThrows(ApiException.class, () -> service.preview(schoolId, classId));
        assertFalse(classroom.getIsActive()); verifyNoInteractions(classes, schools);
    }

    @Test
    void managerCanReadArchivedClassWithoutChangingMemberships() {
        actor.getRole().setName("MANAGER");
        User teacher = new User(); teacher.setId(7); teacher.setFullName("Teacher Demo"); teacher.setEmail("teacher@test");
        var link = new com.example.backend.system.school.model.entity.ClassTeacherAssignment(); link.setTeacher(teacher);
        when(assignments.findByClassIdAndIsActiveTrue(classId)).thenReturn(List.of(link));
        User student = new User(); student.setId(8); student.setFullName("Student Demo"); student.setEmail("student@test");
        var enrollment = new com.example.backend.system.school.model.entity.ClassEnrollment(); enrollment.setStudent(student);
        when(enrollments.countActiveByClass(classId)).thenReturn(1L);
        var detail = service.overview(schoolId, classId);
        assertFalse(detail.active());
        assertEquals("Teacher Demo", detail.teachers().getFirst().fullName());
        assertEquals(1, detail.studentCount());
        verify(classes, never()).save(any()); verify(assignments, never()).save(any()); verify(enrollments, never()).save(any());
    }

    @Test
    void schoolCanOpenEndedClassAndSeeHistoricalTeacherAndStudents() {
        User teacher = new User(); teacher.setId(7); teacher.setFullName("Teacher Demo"); teacher.setEmail("teacher@test");
        var link = new com.example.backend.system.school.model.entity.ClassTeacherAssignment(); link.setTeacher(teacher);
        when(assignments.findHistoryByClassId(classId)).thenReturn(List.of(link));
        User student = new User(); student.setId(8); student.setFullName("Student Demo"); student.setEmail("student@test");
        var enrollment = new com.example.backend.system.school.model.entity.ClassEnrollment(); enrollment.setStudent(student);
        enrollment.setStatus(com.example.backend.system.school.model.entity.ClassEnrollment.EnrollmentStatus.COMPLETED);
        when(enrollments.findByClassId(classId)).thenReturn(List.of(enrollment));

        var detail = service.get(schoolId, classId);

        assertFalse(detail.active());
        assertEquals("Teacher Demo", detail.teachers().getFirst().fullName());
        assertEquals("Student Demo", detail.students().getFirst().fullName());
        verify(assignments, never()).findByClassIdAndIsActiveTrue(classId);
        verify(enrollments, never()).findActiveStudentsByClassId(classId);
    }

    @Test
    void readOnlyArchivedClassStillRejectsUpdatesAndWrongSchool() {
        actor.getRole().setName("MANAGER");
        var request = new com.example.backend.system.school.dto.SchoolClassContracts.SchoolClassRequest("New name", 10, "2026-2027", "Physics");
        assertThrows(ApiException.class, () -> service.update(schoolId, classId, request));
        UUID otherSchool = UUID.randomUUID();
        when(roles.canManageSchool(actor, otherSchool)).thenReturn(true);
        assertThrows(ApiException.class, () -> service.overview(otherSchool, classId));
        verify(classes, never()).save(any());
    }

    @Test
    void defaultListStaysActiveOnlyWhileManagementCanRequestInactiveClasses() {
        when(classes.findBySchoolIdAndIsActiveTrue(schoolId)).thenReturn(List.of());
        when(classes.findBySchoolIdOrderByNameAsc(schoolId)).thenReturn(List.of(classroom));
        assertTrue(service.list(schoolId).isEmpty());
        assertFalse(service.list(schoolId, true).getFirst().active());
    }

    @Test
    void classStatisticsIncludesEmptyClassesAndCountsUniqueStudents() {
        UUID secondId = UUID.randomUUID();
        var first = mock(SchoolClassRepository.ProfileClass.class);
        var second = mock(SchoolClassRepository.ProfileClass.class);
        when(first.getId()).thenReturn(classId); when(first.getName()).thenReturn("10A1"); when(first.getGradeLevel()).thenReturn(10);
        when(second.getId()).thenReturn(secondId); when(second.getName()).thenReturn("11A1"); when(second.getGradeLevel()).thenReturn(11);
        when(classes.activeStatisticsClasses(schoolId)).thenReturn(List.of(first, second));
        var size = mock(ClassEnrollmentRepository.ClassCount.class);
        when(size.getClassId()).thenReturn(classId); when(size.getTotal()).thenReturn(2L);
        when(enrollments.countActiveByClasses(List.of(classId, secondId))).thenReturn(List.of(size));
        var teacher = mock(ClassTeacherAssignmentRepository.ClassCount.class);
        when(teacher.getClassId()).thenReturn(classId); when(teacher.getTotal()).thenReturn(1L);
        when(assignments.countActiveByClasses(List.of(classId, secondId))).thenReturn(List.of(teacher));
        var student = mock(ClassEnrollmentRepository.StudentClassCount.class);
        when(student.getTotal()).thenReturn(2L);
        when(enrollments.activeClassCountsPerStudent(schoolId)).thenReturn(List.of(student));
        var stats = service.statistics(schoolId);
        assertEquals(2, stats.activeClasses()); assertEquals(1, stats.unassignedClasses());
        assertEquals(1.0, stats.averageSize()); assertEquals(0, stats.minimumSize()); assertEquals(2, stats.maximumSize());
        assertEquals(1, stats.enrolledStudents()); assertEquals(1, stats.multiClassStudents());
        assertEquals(secondId, stats.needsAttention().getFirst().id());
        assertEquals(2.0, stats.grades().getFirst().averageSize());
        assertEquals(0.0, stats.grades().get(1).averageSize());
        verify(enrollments, never()).findActiveStudentsByClassId(any());
    }

    @Test
    void emptySchoolStatisticsHasNoInventedNumbers() {
        var stats = service.statistics(schoolId);
        assertEquals(0, stats.activeClasses()); assertEquals(0, stats.averageSize());
        assertTrue(stats.grades().isEmpty()); assertTrue(stats.needsAttention().isEmpty());
        verifyNoInteractions(enrollments, assignments);
    }

    @Test
    void statisticsRejectsAccessToAnotherSchool() {
        UUID otherSchool = UUID.randomUUID();
        assertThrows(ApiException.class, () -> service.statistics(otherSchool));
        verify(classes, never()).activeStatisticsClasses(any());
    }
}
