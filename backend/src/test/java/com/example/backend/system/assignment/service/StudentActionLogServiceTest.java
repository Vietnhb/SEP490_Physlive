package com.example.backend.system.assignment.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.model.entity.Role;
import com.example.backend.system.account.model.enums.PermissionCode;
import com.example.backend.system.account.repository.UserRepository;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.assignment.dto.AssignmentContracts.StudentActionLogRequest;
import com.example.backend.system.assignment.model.entity.Assignment;
import com.example.backend.system.assignment.model.entity.AssignmentSubmission;
import com.example.backend.system.assignment.model.entity.StudentActionLog;
import com.example.backend.system.assignment.model.enums.GradingStatus;
import com.example.backend.system.assignment.repository.AssignmentRepository;
import com.example.backend.system.assignment.repository.AssignmentSubmissionRepository;
import com.example.backend.system.assignment.repository.StudentActionLogRepository;
import com.example.backend.system.school.repository.ClassTeacherAssignmentRepository;
import com.example.backend.system.school.repository.SchoolClassRepository;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import java.util.LinkedHashSet;
import java.util.Optional;
import java.util.UUID;
import java.time.Instant;
import java.util.List;
import org.springframework.data.domain.PageImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class StudentActionLogServiceTest {
    private final StudentActionLogRepository logs = mock(StudentActionLogRepository.class);
    private final AssignmentRepository assignments = mock(AssignmentRepository.class);
    private final AssignmentSubmissionRepository submissions = mock(AssignmentSubmissionRepository.class);
    private final CurrentUserService currentUser = mock(CurrentUserService.class);
    private final UserRepository users = mock(UserRepository.class);
    private final SchoolClassRepository classes = mock(SchoolClassRepository.class);
    private final ClassTeacherAssignmentRepository teacherAssignments = mock(ClassTeacherAssignmentRepository.class);
    private StudentActionLogService service;
    private User student;
    private Assignment assignment;

    @BeforeEach
    void setUp() {
        service = new StudentActionLogService(logs, assignments, submissions, currentUser, users, classes, teacherAssignments);
        student = new User();
        student.setId(12);
        student.setFullName("Nguyễn Minh An");
        assignment = new Assignment();
        assignment.setId(UUID.randomUUID());
        assignment.setAssignedStudentIds(new LinkedHashSet<>(java.util.List.of(student.getId())));
        when(currentUser.requireCurrentUser()).thenReturn(student);
        when(assignments.findById(assignment.getId())).thenReturn(Optional.of(assignment));
        when(submissions.findByAssignmentIdAndStudentId(assignment.getId(), student.getId())).thenReturn(Optional.empty());
        when(logs.save(any(StudentActionLog.class))).thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void studentCannotForgeServerConfirmedTimelineEvent() {
        var request = new StudentActionLogRequest(assignment.getId(), "GRADED",
                JsonNodeFactory.instance.objectNode().put("score", 10));

        assertThrows(ApiException.class, () -> service.create(request));

        verify(logs, never()).save(any());
    }

    @Test
    void safeStudentEventUsesAuthenticatedIdentityAndDropsClientPayload() {
        var request = new StudentActionLogRequest(assignment.getId(), "SIMULATION_STARTED",
                JsonNodeFactory.instance.objectNode().put("score", 10));

        service.create(request);

        ArgumentCaptor<StudentActionLog> saved = ArgumentCaptor.forClass(StudentActionLog.class);
        verify(logs).save(saved.capture());
        assertEquals(student.getId(), saved.getValue().getStudentId());
        assertEquals(student, saved.getValue().getActor());
        assertEquals("SIMULATION_STARTED", saved.getValue().getAction());
        assertNull(saved.getValue().getPayload());
    }

    @Test
    void parameterTrialKeepsOnlyFiniteNumericParameters() {
        var payload = JsonNodeFactory.instance.objectNode();
        payload.putObject("parameters").put("m_car", 1d).put("note", "forged text");

        service.create(new StudentActionLogRequest(assignment.getId(), "PARAMETER_TRIAL_COMPLETED", payload));

        ArgumentCaptor<StudentActionLog> saved = ArgumentCaptor.forClass(StudentActionLog.class);
        verify(logs).save(saved.capture());
        assertEquals(1d, saved.getValue().getPayload().path("parameters").path("m_car").asDouble());
        assertEquals(false, saved.getValue().getPayload().path("parameters").has("note"));
    }

    @Test
    void confirmedGradeStopsStudentTimelineUntilTeacherReturnsTheWork() {
        var submission = new AssignmentSubmission();
        submission.setGradingStatus(GradingStatus.TEACHER_CONFIRMED);
        when(submissions.findByAssignmentIdAndStudentId(assignment.getId(), student.getId()))
                .thenReturn(Optional.of(submission));

        assertThrows(ApiException.class, () -> service.create(
                new StudentActionLogRequest(assignment.getId(), "ASSIGNMENT_OPENED", null)));

        verify(logs, never()).save(any());
    }

    @Test
    void returnedWorkAllowsStudentTimelineAgain() {
        var submission = new AssignmentSubmission();
        submission.setGradingStatus(GradingStatus.RETURNED);
        submission.setRetryAllowed(true);
        when(submissions.findByAssignmentIdAndStudentId(assignment.getId(), student.getId()))
                .thenReturn(Optional.of(submission));

        service.create(new StudentActionLogRequest(assignment.getId(), "ASSIGNMENT_OPENED", null));

        verify(logs).save(any(StudentActionLog.class));
    }

    @Test
    void studentFilterIncludesClassWideEventsOnlyForAssignmentsGivenToThatStudent() {
        UUID classId = UUID.randomUUID();
        assignment.setTitle("Bài Timeline");
        var teacher = mock(User.class);
        var role = new Role();
        role.setName("STAFF");
        var school = new com.example.backend.system.school.model.entity.School();
        school.setId(UUID.randomUUID());
        when(teacher.getId()).thenReturn(99);
        when(teacher.getRole()).thenReturn(role);
        when(teacher.getActive()).thenReturn(true);
        when(teacher.isSuspendedReadOnly()).thenReturn(false);
        when(teacher.hasPermission(PermissionCode.TEACH)).thenReturn(true);
        when(teacher.getSchool()).thenReturn(school);
        when(currentUser.requireCurrentUser()).thenReturn(teacher);
        var classroom = mock(com.example.backend.system.school.model.entity.SchoolClass.class);
        when(classroom.getSchool()).thenReturn(school);
        when(classroom.getIsActive()).thenReturn(true);
        when(classes.findById(classId)).thenReturn(Optional.of(classroom));
        when(teacherAssignments.existsBySchoolClassIdAndTeacherIdAndIsActiveTrue(classId, 99)).thenReturn(true);
        when(assignments.findBySchoolClassIdOrderByAssignedAtDesc(classId)).thenReturn(List.of(assignment));

        StudentActionLog classEvent = timelineLog(null, "ASSIGNMENT_UPDATED", assignment.getId());
        StudentActionLog studentEvent = timelineLog(student.getId(), "MISSED_DEADLINE", assignment.getId());
        when(logs.timeline(eq(List.of(assignment.getId())), eq(assignment.getId()), eq(student.getId()), any()))
                .thenReturn(new PageImpl<>(List.of(classEvent, studentEvent)));
        when(users.findAllById(any())).thenReturn(List.of(student));

        var result = service.timeline(classId, assignment.getId(), student.getId(), 0, 50);

        assertEquals(List.of("ASSIGNMENT_UPDATED", "MISSED_DEADLINE"),
                result.items().stream().map(StudentActionLogService.TimelineItem::action).toList());
    }

    private StudentActionLog timelineLog(Integer studentId, String action, UUID assignmentId) {
        StudentActionLog log = new StudentActionLog();
        log.setId(UUID.randomUUID());
        log.setStudentId(studentId);
        log.setAssignmentId(assignmentId);
        log.setAction(action);
        log.setOccurredAt(Instant.now());
        log.setActorName("Hệ thống");
        return log;
    }
}
