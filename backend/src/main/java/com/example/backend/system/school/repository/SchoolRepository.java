package com.example.backend.system.school.repository;

import com.example.backend.system.school.model.entity.School;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.repository.query.Param;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

@Repository
public interface SchoolRepository extends JpaRepository<School, UUID> {
    long countByActiveTrue();


    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM School s WHERE s.id = :id")
    Optional<School> findByIdForUpdate(@org.springframework.data.repository.query.Param("id") UUID id);

    boolean existsByCode(String code);

    /** Written differently only in case or in repeated spaces is the same name. */
    @Query(nativeQuery = true, value = "select * from schools where lower(regexp_replace(btrim(name), '\\s+', ' ', 'g')) = :key limit 1")
    Optional<School> findByNameKey(@org.springframework.data.repository.query.Param("key") String key);


    @Modifying(flushAutomatically = true)
    @Query(nativeQuery = true, value = """
            INSERT INTO school_initial_grants (school_id, granted_by, plan_code, license_start, license_end,
                                               annual_price_vnd, student_quota, monthly_token_quota)
            SELECT id, :actor, plan_code, license_start, license_end, annual_price_vnd, student_quota, monthly_token_quota
            FROM schools WHERE id = :school
            """)
    int recordInitialGrant(@Param("school") UUID school, @Param("actor") Integer actor);

    interface GrantDetails {
        Integer getGrantedBy();
        java.time.Instant getGrantedAt();
        String getPlanCode();
        java.time.LocalDate getLicenseStart();
        java.time.LocalDate getLicenseEnd();
    }

    @Query(nativeQuery = true, value = """
            SELECT granted_by AS "grantedBy", granted_at AS "grantedAt", plan_code AS "planCode",
                   license_start AS "licenseStart", license_end AS "licenseEnd"
            FROM school_initial_grants WHERE school_id = :school
            """)
    Optional<GrantDetails> initialGrant(@Param("school") UUID school);
}
