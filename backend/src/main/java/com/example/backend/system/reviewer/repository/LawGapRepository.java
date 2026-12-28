package com.example.backend.system.reviewer.repository;

import com.example.backend.system.reviewer.model.entity.LawGap;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface LawGapRepository extends JpaRepository<LawGap, UUID> {
    Optional<LawGap> findByGapKey(String gapKey);

    /** For claiming and deciding: of two reviewers acting at once, the second sees what the first did. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select gap from LawGap gap where gap.id = :id")
    Optional<LawGap> findByIdForUpdate(@Param("id") UUID id);

    @EntityGraph(attributePaths = { "decidedBy" })
    List<LawGap> findTop300ByStatusOrderByOccurrencesDescUpdatedAtDesc(String status);

    long countByStatus(String status);
}
