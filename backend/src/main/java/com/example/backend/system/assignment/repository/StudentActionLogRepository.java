package com.example.backend.system.assignment.repository;

import com.example.backend.system.assignment.model.entity.StudentActionLog;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.repository.query.Param;

public interface StudentActionLogRepository extends JpaRepository<StudentActionLog, UUID> {
    List<StudentActionLog> findTop200ByStudentIdOrderByOccurredAtDesc(Integer studentId);

    @Query("select log from StudentActionLog log where log.assignmentId in :assignmentIds "
            + "and (:assignmentId is null or log.assignmentId = :assignmentId) "
            + "and (:studentId is null or log.studentId = :studentId or log.studentId is null) "
            + "order by log.occurredAt desc, log.id desc")
    Page<StudentActionLog> timeline(@Param("assignmentIds") List<UUID> assignmentIds,
                                    @Param("assignmentId") UUID assignmentId,
                                    @Param("studentId") Integer studentId,
                                    Pageable pageable);

    /** A parameter of an assigned simulation as its author named it. */
    interface ParameterLabel { UUID getAssignmentId(); String getName(); String getLabel(); String getUnit(); }

    /** The names and units of the sliders of these assignments' simulations, without reading the stored runs. */
    @Query(value = """
            select a.id as "assignmentId", parameter ->> 'name' as "name", parameter ->> 'label' as "label", parameter ->> 'unit' as "unit"
            from assignments a
            join simulation_runs run on run.id = a.assigned_simulation_run_id
            cross join lateral jsonb_array_elements(
                case when jsonb_typeof(run.result -> 'parameters') = 'array' then run.result -> 'parameters' else '[]'::jsonb end) parameter
            where a.id in (:assignmentIds)
            """, nativeQuery = true)
    List<ParameterLabel> parameterLabels(@Param("assignmentIds") java.util.Collection<UUID> assignmentIds);
}
