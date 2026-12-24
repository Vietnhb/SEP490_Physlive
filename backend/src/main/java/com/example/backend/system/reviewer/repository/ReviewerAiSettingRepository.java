package com.example.backend.system.reviewer.repository;

import com.example.backend.system.reviewer.model.entity.ReviewerAiSetting;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ReviewerAiSettingRepository extends JpaRepository<ReviewerAiSetting, UUID> {
    Optional<ReviewerAiSetting> findByUserId(Integer userId);
}
