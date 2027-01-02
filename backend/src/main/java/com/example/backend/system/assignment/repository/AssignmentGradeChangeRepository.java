package com.example.backend.system.assignment.repository;

import com.example.backend.system.assignment.model.entity.AssignmentGradeChange;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AssignmentGradeChangeRepository extends JpaRepository<AssignmentGradeChange, UUID> {
    Page<AssignmentGradeChange> findBySubmissionId(UUID submissionId, Pageable pageable);

    java.util.List<AssignmentGradeChange> findTop30BySubmissionIdOrderByCreatedAtDescIdDesc(UUID submissionId);

    /** Every change of one kind on these submissions, newest first. */
    java.util.List<AssignmentGradeChange> findBySubmissionIdInAndEventTypeOrderByCreatedAtDescIdDesc(
            java.util.Collection<UUID> submissionIds, String eventType);

    /** The latest change of one kind on a submission, e.g. why the teacher last handed it back (REOPENED). */
    Optional<AssignmentGradeChange> findFirstBySubmissionIdAndEventTypeOrderByCreatedAtDescIdDesc(
            UUID submissionId, String eventType);
}
