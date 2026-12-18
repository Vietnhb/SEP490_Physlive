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
}
