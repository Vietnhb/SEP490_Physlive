package com.example.backend.system.reviewer.model.entity;

import com.example.backend.base.crud.model.entity.AuditedEntity;
import com.example.backend.system.account.model.entity.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import lombok.Getter;
import lombok.Setter;

/** Internal platform AI token usage (reviewer sandbox / content engineering), kept separate from school billing quotas. */
@Entity
@Table(name = "system_ai_usage_audits")
@Getter
@Setter
public class SystemAiUsageAudit extends AuditedEntity {
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false)
    private long tokens;

    @Column(nullable = false, length = 64)
    private String operation;

    @Column(name = "schema_id", length = 128)
    private String schemaId;

    @Column(name = "schema_version", length = 64)
    private String schemaVersion;

    @Column(length = 64)
    private String provider;

    @Column(name = "model_name", length = 255)
    private String modelName;

    @Column(name = "usage_month", nullable = false)
    private LocalDate usageMonth;

    @Column(name = "recorded_at", nullable = false)
    private Instant recordedAt = Instant.now();
}
