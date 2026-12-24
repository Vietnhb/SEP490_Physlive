package com.example.backend.system.reviewer.repository;

import com.example.backend.system.reviewer.model.entity.SystemAiUsageAudit;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SystemAiUsageAuditRepository extends JpaRepository<SystemAiUsageAudit, UUID> {

    @Query("SELECT COALESCE(SUM(a.tokens), 0) FROM SystemAiUsageAudit a")
    long sumAllTokens();

    @Query("SELECT COUNT(a) FROM SystemAiUsageAudit a")
    long countAllCalls();

    @Query("SELECT COALESCE(SUM(a.tokens), 0) FROM SystemAiUsageAudit a WHERE a.usageMonth = :month")
    long sumTokensByMonth(@Param("month") LocalDate month);

    @Query("SELECT COUNT(a) FROM SystemAiUsageAudit a WHERE a.usageMonth = :month")
    long countCallsByMonth(@Param("month") LocalDate month);

    @Query("""
            SELECT a.usageMonth, COALESCE(SUM(a.tokens), 0), COUNT(a)
            FROM SystemAiUsageAudit a
            GROUP BY a.usageMonth
            ORDER BY a.usageMonth DESC
            """)
    List<Object[]> aggregateByMonth(Pageable pageable);

    @Query("""
            SELECT a.operation, COALESCE(SUM(a.tokens), 0), COUNT(a)
            FROM SystemAiUsageAudit a
            GROUP BY a.operation
            ORDER BY SUM(a.tokens) DESC
            """)
    List<Object[]> aggregateByOperationAll();

    @Query("""
            SELECT a.operation, COALESCE(SUM(a.tokens), 0), COUNT(a)
            FROM SystemAiUsageAudit a
            WHERE a.usageMonth = :month
            GROUP BY a.operation
            ORDER BY SUM(a.tokens) DESC
            """)
    List<Object[]> aggregateByOperationForMonth(@Param("month") LocalDate month);

    @Query("""
            SELECT COALESCE(a.schemaId, ''), COALESCE(SUM(a.tokens), 0), COUNT(a)
            FROM SystemAiUsageAudit a
            GROUP BY COALESCE(a.schemaId, '')
            ORDER BY SUM(a.tokens) DESC
            """)
    List<Object[]> aggregateBySchemaAll(Pageable pageable);

    @Query("""
            SELECT COALESCE(a.schemaId, ''), COALESCE(SUM(a.tokens), 0), COUNT(a)
            FROM SystemAiUsageAudit a
            WHERE a.usageMonth = :month
            GROUP BY COALESCE(a.schemaId, '')
            ORDER BY SUM(a.tokens) DESC
            """)
    List<Object[]> aggregateBySchemaForMonth(@Param("month") LocalDate month, Pageable pageable);

    @Query("""
            SELECT a.user.id, COALESCE(a.user.fullName, a.user.email), COALESCE(SUM(a.tokens), 0), COUNT(a)
            FROM SystemAiUsageAudit a
            GROUP BY a.user.id, a.user.fullName, a.user.email
            ORDER BY SUM(a.tokens) DESC
            """)
    List<Object[]> aggregateByUserAll();

    @Query("""
            SELECT a.user.id, COALESCE(a.user.fullName, a.user.email), COALESCE(SUM(a.tokens), 0), COUNT(a)
            FROM SystemAiUsageAudit a
            WHERE a.usageMonth = :month
            GROUP BY a.user.id, a.user.fullName, a.user.email
            ORDER BY SUM(a.tokens) DESC
            """)
    List<Object[]> aggregateByUserForMonth(@Param("month") LocalDate month);

    @Query("""
            SELECT a FROM SystemAiUsageAudit a
            JOIN FETCH a.user u
            ORDER BY a.recordedAt DESC
            """)
    List<SystemAiUsageAudit> findRecentAll(Pageable pageable);

    @Query("""
            SELECT a FROM SystemAiUsageAudit a
            JOIN FETCH a.user u
            WHERE a.usageMonth = :month
            ORDER BY a.recordedAt DESC
            """)
    List<SystemAiUsageAudit> findRecentForMonth(@Param("month") LocalDate month, Pageable pageable);

    @Query("""
            SELECT a FROM SystemAiUsageAudit a
            JOIN FETCH a.user u
            ORDER BY a.recordedAt DESC
            """)
    List<SystemAiUsageAudit> findAllWithUser();

    @Query("""
            SELECT a FROM SystemAiUsageAudit a
            JOIN FETCH a.user u
            WHERE a.usageMonth = :month
            ORDER BY a.recordedAt DESC
            """)
    List<SystemAiUsageAudit> findAllWithUserByMonth(@Param("month") LocalDate month);
}
