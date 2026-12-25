package com.example.backend.system.reviewer.model.entity;

import com.example.backend.base.crud.model.entity.AuditedEntity;
import com.example.backend.system.account.model.entity.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

/** Personal BYOK AI key and model configuration for a reviewer's sandbox tests. */
@Entity
@Table(name = "reviewer_ai_settings")
@Getter
@Setter
public class ReviewerAiSetting extends AuditedEntity {
    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @Column(nullable = false, length = 32)
    private String provider = "gemini";

    @Column(name = "base_url", nullable = false, length = 512)
    private String baseUrl;

    @Column(name = "api_key", nullable = false, columnDefinition = "text")
    private String apiKey;

    @Column(name = "text_model", nullable = false, length = 255)
    private String textModel;

    @Column(name = "visual_model", nullable = false, length = 255)
    private String visualModel;
}
