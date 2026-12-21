package com.example.backend.system.assignment.model.entity;

import com.example.backend.base.crud.model.entity.AuditedEntity;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "student_action_logs")
@Getter @Setter
public class StudentActionLog extends AuditedEntity {
    @Column(name = "student_id") private Integer studentId;
    @Column(name = "assignment_id", nullable = false) private UUID assignmentId;
    @Column(nullable = false, length = 64) private String action;
    @JdbcTypeCode(SqlTypes.JSON) @Column(columnDefinition = "jsonb") private JsonNode payload;
    @Column(nullable = false) private Instant occurredAt = Instant.now();
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "actor_id") private com.example.backend.system.account.model.entity.User actor;
    @Column(name = "actor_name", length = 255) private String actorName;
}
