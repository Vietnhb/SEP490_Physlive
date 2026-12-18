package com.example.backend.system.assignment.repository;

import com.example.backend.system.assignment.model.entity.Assignment;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface AssignmentRepository extends JpaRepository<Assignment, UUID> {
    List<Assignment> findByTeacherIdOrderByCreatedAtDesc(Integer teacherId);
    List<Assignment> findByAssignedStudentIdsContaining(Integer studentId);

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

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Assignment a where a.schoolClass.id = :classId and a.status = 'ACTIVE' and (a.dueAt is null or a.dueAt > :now)")
    List<Assignment> findOpenForTransfer(UUID classId, java.time.Instant now);

    @EntityGraph(attributePaths = {"teacher", "schoolClass"})
    @Query("select a from Assignment a left join a.schoolClass c where c.school.id = :schoolId "
            + "or (c is null and a.teacher.school.id = :schoolId)")
    Page<Assignment> findSchoolAssignments(UUID schoolId, Pageable pageable);
}
