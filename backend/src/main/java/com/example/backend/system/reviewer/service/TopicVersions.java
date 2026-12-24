package com.example.backend.system.reviewer.service;

import com.example.backend.base.crud.model.enums.LifecycleStatus;
import com.example.backend.system.physics.repository.SchemaVersionRepository.VersionSummary;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Names and states of the topic versions that saved work refers to, which may since have been renamed or deleted. */
public final class TopicVersions {
    private static final String NEVER_SAVED = "draft";
    private final Map<String, String> names = new HashMap<>();
    private final Map<String, String> statuses = new HashMap<>();

    public TopicVersions(List<VersionSummary> all) {
        for (VersionSummary version : all) {
            String id = plain(version.getSchemaId());
            boolean approved = version.getLifecycleStatus() == LifecycleStatus.APPROVED;
            if (!version.getName().isBlank() && (approved || !names.containsKey(id))) names.put(id, version.getName());
            statuses.put(id + "@" + plain(version.getVersion()), version.getLifecycleStatus().name());
        }
    }

    /** The topic's name, its id where nothing by that id is left. */
    public String nameOf(String schemaId) { return schemaId == null ? null : names.getOrDefault(plain(schemaId), schemaId); }

    public String statusOf(String schemaId, String version) {
        if (plain(schemaId).isEmpty() || plain(version).isEmpty()) return null;
        return statuses.getOrDefault(plain(schemaId) + "@" + plain(version), NEVER_SAVED.equals(plain(version)) ? "UNSAVED_DRAFT" : "DELETED");
    }

    private static String plain(String text) { return text == null ? "" : text.trim().toLowerCase(Locale.ROOT); }
}
