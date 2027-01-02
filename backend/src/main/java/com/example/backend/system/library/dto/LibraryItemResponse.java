package com.example.backend.system.library.dto;

import com.example.backend.system.library.model.entity.LibraryItem;
import com.example.backend.system.library.model.enums.LibraryModerationStatus;
import com.example.backend.system.library.model.enums.Visibility;
import java.time.Instant;
import java.util.UUID;

public record LibraryItemResponse(
        UUID id,
        UUID simulationId,
        UUID folderId,
        UUID lessonId,
        UUID specificationId,
        String title,
        String topic,
        String validationStatus,
        Visibility visibility,
        Instant createdAt,
        LibraryModerationStatus moderationStatus,
        String moderationComment,
        Integer sharedById,
        String sharedByName,
        UUID schoolId,
        String schoolName,
        Integer assignedToId,
        String assignedToName,
        UUID clonedFromId,
        String originAuthorName,
        String originSchoolName,
        boolean schoolShared,
        LibraryModerationStatus schoolModerationStatus,
        String schoolModerationComment,
        /** How many likes and comments it has; filled in only where the community is listed. */
        Long likes,
        Long comments,
        /** When it was sent to the community review. */
        Instant submittedAt) {
    public LibraryItemResponse(
            UUID id, UUID simulationId, UUID folderId, UUID lessonId, UUID specificationId,
            String title, String topic, String validationStatus, Visibility visibility,
            Instant createdAt, LibraryModerationStatus moderationStatus, String moderationComment,
            Integer sharedById, String sharedByName, UUID schoolId, String schoolName) {
        this(id, simulationId, folderId, lessonId, specificationId, title, topic, validationStatus,
                visibility, createdAt, moderationStatus, moderationComment, sharedById, sharedByName,
                schoolId, schoolName, null, null, null, null, null, false, null, null, null, null, createdAt);
    }

    public static LibraryItemResponse from(LibraryItem item) {
        var owner = item.getOwner();
        var school = owner == null ? null : owner.getSchool();
        var assignee = item.getAssignedTo();
        return new LibraryItemResponse(item.getId(), item.getSimulation() == null ? null : item.getSimulation().getId(),
                item.getFolder() == null ? null : item.getFolder().getId(), item.getLesson() == null ? null : item.getLesson().getId(),
                item.getSpecification().getId(), item.getTitle(), item.getSpecification().getTopic(), item.getSpecification().getValidationStatus(),
                item.getVisibility(), item.getCreatedAt(), item.getModerationStatus(), item.getModerationComment(),
                owner == null ? null : owner.getId(), owner == null ? null : owner.getFullName(),
                school == null ? null : school.getId(), school == null ? null : school.getName(),
                assignee == null ? null : assignee.getId(), assignee == null ? null : assignee.getFullName(),
                item.getClonedFromId(), item.getOriginAuthorName(), item.getOriginSchoolName(),
                item.isSchoolShared(), item.getSchoolModerationStatus(), item.getSchoolModerationComment(), null, null, item.waitingSince());
    }

    public LibraryItemResponse withReactions(long likes, long comments) {
        return new LibraryItemResponse(id, simulationId, folderId, lessonId, specificationId, title, topic, validationStatus,
                visibility, createdAt, moderationStatus, moderationComment, sharedById, sharedByName, schoolId, schoolName,
                assignedToId, assignedToName, clonedFromId, originAuthorName, originSchoolName, schoolShared,
                schoolModerationStatus, schoolModerationComment, likes, comments, submittedAt);
    }
}
