package com.example.backend.system.school.repository;

import com.example.backend.system.school.model.entity.TokenUsageAudit;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TokenUsageAuditRepository extends JpaRepository<TokenUsageAudit, UUID>, org.springframework.data.jpa.repository.JpaSpecificationExecutor<TokenUsageAudit> {
    @Override
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = "user")
    org.springframework.data.domain.Page<TokenUsageAudit> findAll(
            org.springframework.data.jpa.domain.Specification<TokenUsageAudit> filter, org.springframework.data.domain.Pageable page);

    @org.springframework.data.jpa.repository.Query("select distinct a.operation from TokenUsageAudit a where a.school.id = :schoolId order by a.operation")
    List<String> operations(@org.springframework.data.repository.query.Param("schoolId") UUID schoolId);

    @org.springframework.data.jpa.repository.Query("select distinct a.usageMonth from TokenUsageAudit a where a.school.id = :schoolId order by a.usageMonth desc")
    List<java.time.LocalDate> months(@org.springframework.data.repository.query.Param("schoolId") UUID schoolId);
    interface MonthlyTokens { java.time.LocalDate getMonth(); Long getTokens(); }

    @org.springframework.data.jpa.repository.Query("select a.usageMonth as month, sum(a.tokens) as tokens from TokenUsageAudit a where a.school.id = :schoolId and a.usageMonth >= :start and a.usageMonth <= :end group by a.usageMonth order by a.usageMonth")
    List<MonthlyTokens> monthlyTokens(@org.springframework.data.repository.query.Param("schoolId") UUID schoolId,
            @org.springframework.data.repository.query.Param("start") java.time.LocalDate start,
            @org.springframework.data.repository.query.Param("end") java.time.LocalDate end);
}
