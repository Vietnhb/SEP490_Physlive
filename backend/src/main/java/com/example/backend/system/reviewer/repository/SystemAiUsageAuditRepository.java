package com.example.backend.system.reviewer.repository;

import com.example.backend.system.reviewer.model.entity.SystemAiUsageAudit;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SystemAiUsageAuditRepository extends JpaRepository<SystemAiUsageAudit, UUID> {
    @Query("SELECT COALESCE(SUM(a.tokens), 0) FROM SystemAiUsageAudit a WHERE a.usageMonth = :month")
    long sumTokensByMonth(@Param("month") LocalDate month);

    List<SystemAiUsageAudit> findByUserIdOrderByRecordedAtDesc(Integer userId);
}
