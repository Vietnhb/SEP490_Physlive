package com.example.backend.system.reviewer.repository;

import com.example.backend.system.reviewer.model.entity.ReviewerSandboxSimulation;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ReviewerSandboxSimulationRepository extends JpaRepository<ReviewerSandboxSimulation, UUID> {

    /** What a list shows of a saved simulation, without its (large) contents. */
    interface Listed {
        UUID getId();
        String getSchemaId();
        String getSchemaVersion();
        String getTopicName();
        String getTitle();
        String getDescription();
        String getValidationStatus();
        long getTokensUsed();
        Instant getCreatedAt();
    }

    /** One reviewer's simulations, newest first; those of one topic where its id is given, of all where it is blank. */
    @Query("""
            SELECT s.id AS id, s.schemaId AS schemaId, s.schemaVersion AS schemaVersion, s.topicName AS topicName, s.title AS title,
                   s.description AS description, s.validationStatus AS validationStatus, s.tokensUsed AS tokensUsed, s.createdAt AS createdAt
            FROM ReviewerSandboxSimulation s
            WHERE s.user.id = :userId AND (:schemaId = '' OR LOWER(s.schemaId) = LOWER(:schemaId))
            ORDER BY s.createdAt DESC
            """)
    List<Listed> list(@Param("userId") Integer userId, @Param("schemaId") String schemaId);
}
