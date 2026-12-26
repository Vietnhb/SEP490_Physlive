package com.example.backend.system.school.repository;

import com.example.backend.system.school.model.entity.School;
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

}
