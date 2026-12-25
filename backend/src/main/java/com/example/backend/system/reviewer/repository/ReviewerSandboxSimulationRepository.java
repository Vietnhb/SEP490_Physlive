package com.example.backend.system.reviewer.repository;

import com.example.backend.system.reviewer.model.entity.ReviewerSandboxSimulation;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ReviewerSandboxSimulationRepository extends JpaRepository<ReviewerSandboxSimulation, UUID> {

    @Query("""
            SELECT s FROM ReviewerSandboxSimulation s
            JOIN FETCH s.user u
            WHERE u.id = :userId
            ORDER BY s.createdAt DESC
            """)
    List<ReviewerSandboxSimulation> findAllByUserId(@Param("userId") Integer userId);

    @Query("""
            SELECT s FROM ReviewerSandboxSimulation s
            JOIN FETCH s.user u
            WHERE u.id = :userId AND LOWER(s.schemaId) = LOWER(:schemaId)
            ORDER BY s.createdAt DESC
            """)
    List<ReviewerSandboxSimulation> findAllByUserIdAndSchemaId(@Param("userId") Integer userId, @Param("schemaId") String schemaId);
}
