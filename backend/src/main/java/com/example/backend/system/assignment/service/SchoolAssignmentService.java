package com.example.backend.system.assignment.service;

import com.example.backend.common.text.VietnameseName;
import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.service.AccountAccessService;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.account.repository.UserRepository;
import com.example.backend.system.assignment.dto.AssignmentContracts.SchoolAssignment;
import com.example.backend.system.assignment.dto.AssignmentContracts.SchoolAssignmentDetail;
import com.example.backend.system.assignment.dto.AssignmentContracts.SchoolAssignmentStudent;
import com.example.backend.system.assignment.model.entity.Assignment;
import com.example.backend.system.assignment.model.entity.AssignmentSubmission;
import com.example.backend.system.assignment.repository.AssignmentRepository;
import com.example.backend.system.assignment.repository.AssignmentSubmissionRepository;
import java.util.Comparator;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class SchoolAssignmentService {
    private final AssignmentRepository assignments;
    private final CurrentUserService currentUser;
    private final AccountAccessService access;
    private final AssignmentSubmissionRepository submissions;
    private final UserRepository users;

    private void requireHeadOf(UUID schoolId) {
        User actor = currentUser.requireCurrentUser();
        if (!access.isDepartmentHead(actor) || actor.getSchool() == null || !schoolId.equals(actor.getSchool().getId()))
            throw ApiException.forbidden("Chỉ Trưởng bộ môn được xem phân công bài tập trong trường mình.");
    }

    @Transactional(readOnly = true)
    public Page<SchoolAssignment> list(UUID schoolId, int page, int size) {
        requireHeadOf(schoolId);
        Page<Assignment> found = assignments.findSchoolAssignments(schoolId, com.example.backend.common.dto.PageResponse.request(page, size, Sort.by("createdAt").descending()));
        Map<UUID, Long> given = found.isEmpty() ? Map.of() : assignments.countRecipients(found.map(Assignment::getId).getContent()).stream()
                .collect(java.util.stream.Collectors.toMap(AssignmentRepository.RecipientCount::getAssignmentId, AssignmentRepository.RecipientCount::getTotal));
        return found.map(item -> new SchoolAssignment(item.getId(), item.getTitle(),
                        item.getSchoolClass() == null ? null : item.getSchoolClass().getId(),
                        item.getSchoolClass() == null ? null : item.getSchoolClass().getName(),
                        item.getSchoolClass() == null ? null : item.getSchoolClass().getSchoolYear(),
                        item.getTeacher().getId(), item.getTeacher().getFullName(), given.getOrDefault(item.getId(), 0L).intValue(),
                        item.getStatus().name(), item.getAssignedAt(), item.getDueAt()));
    }

    /**
     * One assignment of the head's school, read-only: what the teacher set and where each assigned student is.
     * Answers stay with the teacher who grades them; the head sees progress and scores only.
     */
    @Transactional(readOnly = true)
    public SchoolAssignmentDetail detail(UUID schoolId, UUID assignmentId) {
        requireHeadOf(schoolId);
        var assignment = assignments.findById(assignmentId)
                // the same ownership as the list: the class's school, or the teacher's for work set without a class
                .filter(item -> belongsTo(item, schoolId))
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy bài tập trong trường."));
        Map<Integer, AssignmentSubmission> byStudent = submissions.findByAssignmentIdOrderBySubmittedAtDesc(assignmentId).stream()
                .filter(item -> item.getStudent() != null)
                .collect(Collectors.toMap(item -> item.getStudent().getId(), Function.identity(), (latest, older) -> latest));
        var students = users.findAllById(assignment.getAssignedStudentIds()).stream()
                .sorted(Comparator.comparing(com.example.backend.system.account.model.entity.User::getFullName, VietnameseName.BY_GIVEN_NAME))
                .map(user -> studentRow(user, byStudent.get(user.getId()), assignment.getMaxScore())).toList();
        var schoolClass = assignment.getSchoolClass();
        UUID classId = schoolClass == null ? null : schoolClass.getId();
        String className = schoolClass == null ? null : schoolClass.getName();
        String schoolYear = schoolClass == null ? null : schoolClass.getSchoolYear();
        return new SchoolAssignmentDetail(assignment.getId(), assignment.getTitle(), assignment.getDescription(),
                classId, className, schoolYear, assignment.getTeacher().getId(),
                assignment.getTeacher().getFullName(), assignment.getTeacher().getEmail(), assignment.getStatus().name(),
                assignment.getAssignedAt(), assignment.getDueAt(), assignment.isAllowLateSubmission(), assignment.getMaxScore(),
                assignment.getQuestions() != null && assignment.getQuestions().isArray() ? assignment.getQuestions().size() : 0,
                students);
    }

    /** The same ownership as the list: the class's school, or the teacher's for work set without a class. */
    private static boolean belongsTo(com.example.backend.system.assignment.model.entity.Assignment item, UUID schoolId) {
        if (item.getSchoolClass() != null)
            return item.getSchoolClass().getSchool() != null && schoolId.equals(item.getSchoolClass().getSchool().getId());
        return item.getTeacher() != null && item.getTeacher().getSchool() != null && schoolId.equals(item.getTeacher().getSchool().getId());
    }

    private static SchoolAssignmentStudent studentRow(com.example.backend.system.account.model.entity.User user, AssignmentSubmission work,
                                                      java.math.BigDecimal assignmentMax) {
        if (work == null)
            return new SchoolAssignmentStudent(user.getId(), user.getFullName(), user.getEmail(), user.getAvatarUrl(), null, null, null, null, assignmentMax);
        return new SchoolAssignmentStudent(user.getId(), user.getFullName(), user.getEmail(), user.getAvatarUrl(),
                work.getSubmittedAt(), work.getCompletedAt(), work.getGradingStatus().name(), work.getScore(),
                work.getMaxScore() == null ? assignmentMax : work.getMaxScore());
    }
}
