package com.example.backend.system.physics.dto;

import com.example.backend.base.crud.model.enums.LifecycleStatus;
import com.example.backend.system.physics.model.entity.SchemaVersion;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

/** Schema HTTP contracts; entity changes cannot silently expand the public response. */
public final class SchemaContracts {
    private SchemaContracts() { }
    public record Request(@NotBlank @Size(max = 80) String schemaId, @NotBlank @Size(max = 120) String name,
                          @NotBlank @Size(max = 32) String topic, @NotBlank @Size(max = 16) String version,
                          @NotNull JsonNode definition, LifecycleStatus lifecycleStatus, Long expectedRecordVersion) {
        public Request(String schemaId, String name, String topic, String version, JsonNode definition, LifecycleStatus lifecycleStatus) {
            this(schemaId, name, topic, version, definition, lifecycleStatus, null);
        }
    }
    public record Response(UUID id, String schemaId, String name, String topic, String version,
                           JsonNode definition, String definitionChecksum, LifecycleStatus lifecycleStatus,
                           long recordVersion, Instant createdAt, Instant updatedAt,
                           String createdByName, String approvedByName, Instant approvedAt) {
        public static Response from(SchemaVersion schema) {
            return from(schema, null, null, null);
        }

        public static Response from(SchemaVersion schema, String createdByName, String approvedByName, Instant approvedAt) {
            return new Response(schema.getId(), schema.getSchemaId(), schema.getName(), schema.getTopic(),
                    schema.getVersion(), schema.getDefinition(), schema.getDefinitionChecksum(),
                    schema.getLifecycleStatus(), schema.getRecordVersion(), schema.getCreatedAt(), schema.getUpdatedAt(),
                    createdByName, approvedByName, approvedAt);
        }

        /** A list shows only the grade of a version no longer in use; its definition is most of a megabyte list. */
        public Response briefWhenRetired() {
            if (lifecycleStatus != LifecycleStatus.RETIRED) return this;
            var kept = com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.objectNode();
            if (definition != null && definition.has("grade")) kept.set("grade", definition.get("grade"));
            return new Response(id, schemaId, name, topic, version, kept, definitionChecksum, lifecycleStatus, recordVersion,
                    createdAt, updatedAt, createdByName, approvedByName, approvedAt);
        }
    }
    public record TopicName(String topic, String name, LifecycleStatus lifecycleStatus) {}
    public record QuantityLabel(String key, String label) {}
    public record Summary(UUID id, String schemaId, String name, String topic, String version,
                          LifecycleStatus lifecycleStatus, Instant createdAt, String grade) {}
    public record Audit(UUID id, UUID schemaVersionId, String actorName, String actorEmail, String action,
                        LifecycleStatus fromStatus, LifecycleStatus toStatus, String note, Instant createdAt) {}
    public record FamilyAudit(UUID id, UUID schemaVersionId, String schemaId, String topicName, String version,
                              String actorName, String actorEmail, String action,
                              LifecycleStatus fromStatus, LifecycleStatus toStatus, String note, Instant createdAt) {}
}
