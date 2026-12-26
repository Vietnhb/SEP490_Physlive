package com.example.backend.system.assignment.repository;

import com.example.backend.system.assignment.model.entity.AssignmentSubmission;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AssignmentSubmissionRepository extends JpaRepository<AssignmentSubmission, UUID> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select s from AssignmentSubmission s where s.id = :id")
    Optional<AssignmentSubmission> findByIdForUpdate(@org.springframework.data.repository.query.Param("id") UUID id);
    interface DashboardOperationCounts extends com.example.backend.system.simulation.repository.SimulationRunRepository.OperationCounts {
        long getSubmittedWeek();
        long getSubmittedMonth();
        long getGradedWeek();
        long getGradedMonth();
    }
    /** Submissions handed in plus submissions graded, since the start of this week and month and in each of the last four weeks. */
    @org.springframework.data.jpa.repository.Query("""
        select coalesce(sum((case when s.submittedAt >= :week then 1L else 0L end) + (case when s.gradedAt >= :week then 1L else 0L end)), 0L) as week,
            coalesce(sum((case when s.submittedAt >= :month then 1L else 0L end) + (case when s.gradedAt >= :month then 1L else 0L end)), 0L) as month,
            coalesce(sum(case when s.submittedAt >= :week then 1L else 0L end), 0L) as submittedWeek,
            coalesce(sum(case when s.submittedAt >= :month then 1L else 0L end), 0L) as submittedMonth,
            coalesce(sum(case when s.gradedAt >= :week then 1L else 0L end), 0L) as gradedWeek,
            coalesce(sum(case when s.gradedAt >= :month then 1L else 0L end), 0L) as gradedMonth,
            coalesce(sum((case when s.submittedAt >= :w1 and s.submittedAt < :w2 then 1L else 0L end) + (case when s.gradedAt >= :w1 and s.gradedAt < :w2 then 1L else 0L end)), 0L) as w1,
            coalesce(sum((case when s.submittedAt >= :w2 and s.submittedAt < :w3 then 1L else 0L end) + (case when s.gradedAt >= :w2 and s.gradedAt < :w3 then 1L else 0L end)), 0L) as w2,
            coalesce(sum((case when s.submittedAt >= :w3 and s.submittedAt < :w4 then 1L else 0L end) + (case when s.gradedAt >= :w3 and s.gradedAt < :w4 then 1L else 0L end)), 0L) as w3,
            coalesce(sum((case when s.submittedAt >= :w4 then 1L else 0L end) + (case when s.gradedAt >= :w4 then 1L else 0L end)), 0L) as w4
        from AssignmentSubmission s
        where s.submittedAt >= :w1 or s.gradedAt >= :w1 or s.submittedAt >= :month or s.gradedAt >= :month
        """)
    DashboardOperationCounts operationCounts(
            @org.springframework.data.repository.query.Param("week") java.time.Instant week,
            @org.springframework.data.repository.query.Param("month") java.time.Instant month,
            @org.springframework.data.repository.query.Param("w1") java.time.Instant w1, @org.springframework.data.repository.query.Param("w2") java.time.Instant w2,
            @org.springframework.data.repository.query.Param("w3") java.time.Instant w3, @org.springframework.data.repository.query.Param("w4") java.time.Instant w4);

    /** Holds a student's work until the transaction ends: read it after this, so two requests sent at once see each other. */
    @org.springframework.data.jpa.repository.Query(nativeQuery = true,
            value = "select cast(id as text) from assignment_submissions where assignment_id = :assignmentId and student_id = :studentId for update")
    List<String> lockWork(@org.springframework.data.repository.query.Param("assignmentId") UUID assignmentId,
            @org.springframework.data.repository.query.Param("studentId") Integer studentId);
    Optional<AssignmentSubmission> findByAssignmentIdAndStudentId(UUID assignmentId, Integer studentId);
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    List<AssignmentSubmission> findByAssignmentIdAndGradingStatus(UUID assignmentId,
            com.example.backend.system.assignment.model.enums.GradingStatus gradingStatus);
    List<AssignmentSubmission> findByStudentIdAndAssignmentIdIn(Integer studentId, java.util.Collection<UUID> assignmentIds);
    List<AssignmentSubmission> findByAssignmentIdOrderBySubmittedAtDesc(UUID assignmentId);
    boolean existsByAssignmentId(UUID assignmentId);

    interface AssignmentCount {
        UUID getAssignmentId();
        long getSubmitted();
        long getAwaiting();
        long getConfirmed();
    }

    /** How far the students an assignment was given to have come, for a whole list in one statement. */
    @org.springframework.data.jpa.repository.Query("""
            select a.id as assignmentId,
                coalesce(sum(case when s.completedAt is not null then 1L else 0L end), 0L) as submitted,
                coalesce(sum(case when s.completedAt is not null and s.retryAllowed = false
                    and s.gradingStatus <> com.example.backend.system.assignment.model.enums.GradingStatus.TEACHER_CONFIRMED
                    and s.gradingStatus <> com.example.backend.system.assignment.model.enums.GradingStatus.MISSED_DEADLINE then 1L else 0L end), 0L) as awaiting,
                coalesce(sum(case when s.gradingStatus = com.example.backend.system.assignment.model.enums.GradingStatus.TEACHER_CONFIRMED then 1L else 0L end), 0L) as confirmed
            from AssignmentSubmission s join s.assignment a join a.assignedStudentIds given
            where a.id in :assignmentIds and given = s.student.id
            group by a.id
            """)
    List<AssignmentCount> countByAssignmentIds(
            @org.springframework.data.repository.query.Param("assignmentIds") java.util.Collection<UUID> assignmentIds);

    /** Which of these assignments students have started, asked once for a whole list. */
    @org.springframework.data.jpa.repository.Query("select distinct s.assignment.id from AssignmentSubmission s where s.assignment.id in :assignmentIds")
    java.util.Set<UUID> findStartedAssignmentIds(
            @org.springframework.data.repository.query.Param("assignmentIds") java.util.Collection<UUID> assignmentIds);
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"student", "gradedBy", "assignment"})
    List<AssignmentSubmission> findByAssignmentIdInAndStudentIdIn(java.util.Collection<UUID> assignmentIds, java.util.Collection<Integer> studentIds);

    /** Students and graders come from batched reads, so an avatar is read once instead of once per submission. */
    List<AssignmentSubmission> findByAssignmentIdIn(java.util.Collection<UUID> assignmentIds);
}
