package com.example.backend.system.library.model.entity;

import com.example.backend.base.crud.model.entity.AuditedEntity;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.curriculum.model.entity.Lesson;
import com.example.backend.system.library.model.enums.LibraryModerationStatus;
import com.example.backend.system.library.model.enums.Visibility;
import com.example.backend.system.problem.model.entity.Specification;
import com.example.backend.system.simulation.model.entity.Simulation;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "library_items")
@Getter
@Setter
public class LibraryItem extends AuditedEntity {
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "folder_id")
    private LibraryFolder folder;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "simulation_id")
    private Simulation simulation;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "lesson_id")
    private Lesson lesson;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "specification_id", nullable = false)
    private Specification specification;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "owner_id", nullable = false)
    private User owner;

    @Column(nullable = false, length = 160)
    private String title;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Visibility visibility = Visibility.PERSONAL;

    /** Null keeps existing shared records visible while school scoping is introduced. */
    @Column(name = "shared_institution_id", length = 120)
    private String sharedInstitutionId;

    @Column(nullable = false)
    private boolean active = true;

    @Enumerated(EnumType.STRING)
    @Column(name = "moderation_status", nullable = false, length = 16)
    private LibraryModerationStatus moderationStatus = LibraryModerationStatus.APPROVED;

    /** When it was last sent to the community review; empty for items sent before this was recorded. */
    @Column(name = "submitted_at")
    private java.time.Instant submittedAt;

    @Column(name = "moderation_comment", columnDefinition = "text")
    private String moderationComment;

    @Column(name = "moderated_at")
    private java.time.Instant moderatedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "moderated_by")
    private User moderatedBy;

    /** Shared with the owner's school; reviewed by its physics department head, independently of the community review. */
    @Column(name = "school_shared", nullable = false)
    private boolean schoolShared;

    @Enumerated(EnumType.STRING)
    @Column(name = "school_moderation_status", length = 16)
    private LibraryModerationStatus schoolModerationStatus;

    @Column(name = "school_moderation_comment", columnDefinition = "text")
    private String schoolModerationComment;

    @Column(name = "school_moderated_at")
    private java.time.Instant schoolModeratedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "school_moderated_by")
    private User schoolModeratedBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "assigned_to_id")
    private User assignedTo;

    @Version
    @Column(name = "record_version", nullable = false)
    private long recordVersion;

    /** The shared item this one was copied from; empty for the teacher's own simulations or once the original is gone. */
    @Column(name = "cloned_from_id")
    private java.util.UUID clonedFromId;

    /** The original author and school, as named when the copy was made. */
    @Column(name = "origin_author_name")
    private String originAuthorName;

    @Column(name = "origin_school_name")
    private String originSchoolName;

    /** What the review queue counts the waiting time from. */
    public java.time.Instant waitingSince() {
        return submittedAt == null ? getCreatedAt() : submittedAt;
    }
}
