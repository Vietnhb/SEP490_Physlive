package com.example.backend.system.assignment.repository;

import com.example.backend.system.assignment.model.entity.Assignment;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface AssignmentRepository extends JpaRepository<Assignment, UUID> {
    List<Assignment> findByTeacherIdOrderByCreatedAtDesc(Integer teacherId);
    /** Starts from the student's own rows: asking every assignment whether it names the student reads those of all schools. */
    @Query("select a from Assignment a join a.assignedStudentIds given where given = :studentId order by a.assignedAt desc, a.id")
    List<Assignment> findByAssignedStudentIdsContaining(@Param("studentId") Integer studentId);

    @EntityGraph(attributePaths = {"assignedStudentIds", "libraryItem", "libraryItem.simulation",
            "libraryItem.simulation.specification"})
    @Query("select a from Assignment a where a.id = :id")
    java.util.Optional<Assignment> findForStudentAdjustment(
            @org.springframework.data.repository.query.Param("id") UUID id);

    /**
     * Teachers and recipients come from separate batched reads. Joining them repeated the whole assignment and the
     * teacher's avatar once per recipient: one class of 23 assignments read 10 MB.
     */
    List<Assignment> findBySchoolClassIdOrderByAssignedAtDesc(UUID classId);
    List<Assignment> findBySchoolClassIdInOrderByAssignedAtDesc(java.util.Collection<UUID> classIds);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Assignment a where a.schoolClass.id = :classId and a.status = 'ACTIVE' and (a.dueAt is null or a.dueAt > :now)")
    List<Assignment> findOpenForTransfer(UUID classId, java.time.Instant now);

    /**
     * A student who leaves a class is no longer asked for its open work, so no missed deadline is recorded against
     * them. What they handed in stays theirs; joining the class again gives the open work back.
     */
    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true)
    @Query(nativeQuery = true, value = """
            delete from assignment_students given using assignments a
            where given.assignment_id = a.id and given.student_id = :studentId and a.school_class_id = :classId and a.status = 'ACTIVE'
              and (a.due_at is null or a.due_at > now() or a.allow_late_submission)
              and not exists (select 1 from assignment_submissions s
                              where s.assignment_id = a.id and s.student_id = :studentId and s.completed_at is not null)
            """)
    int leaveOpenWork(UUID classId, Integer studentId);

    interface RecipientCount {
        UUID getAssignmentId();
        long getTotal();
    }

    @Query("select a.id as assignmentId, count(given) as total from Assignment a join a.assignedStudentIds given where a.id in :assignmentIds group by a.id")
    List<RecipientCount> countRecipients(
            @org.springframework.data.repository.query.Param("assignmentIds") java.util.Collection<UUID> assignmentIds);

    @EntityGraph(attributePaths = {"teacher", "schoolClass"})
    @Query("select a from Assignment a left join a.schoolClass c where c.school.id = :schoolId "
            + "or (c is null and a.teacher.school.id = :schoolId)")
    Page<Assignment> findSchoolAssignments(UUID schoolId, Pageable pageable);

    @Query("""
            select count(s) from AssignmentSubmission s where s.assignment.schoolClass.id = :classId
            and s.completedAt is not null and s.retryAllowed = false
            and (s.gradingStatus is null or s.gradingStatus not in ('TEACHER_CONFIRMED', 'MISSED_DEADLINE'))
            """)
    long pendingForClosure(@Param("classId") UUID classId);

    @Query("select count(a) from Assignment a where a.schoolClass.id = :classId and a.status = 'ACTIVE'")
    long openForClosure(@Param("classId") UUID classId);
}
