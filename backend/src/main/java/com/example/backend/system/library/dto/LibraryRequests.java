package com.example.backend.system.library.dto;

import com.example.backend.system.library.model.enums.Visibility;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

/** Input contracts for personal library items; validation is shared by all HTTP handlers. */
public final class LibraryRequests {
    private LibraryRequests() { }
    public record Save(@NotNull UUID simulationId, @NotNull UUID folderId, @NotNull UUID lessonId,
                       @NotBlank @Size(max = 160) String title, Visibility visibility) { }
    public record Clone(@NotNull UUID folderId, @Size(max = 160) String title) { }
    public record Rename(@NotBlank @Size(max = 160) String title) { }
    public record Move(@NotNull UUID folderId) { }
    /**
     * Who to share with: the school and the community are set separately. A client that still sends one
     * {@code visibility} gets that single share (SHARED: the school, PUBLIC: the community, PERSONAL: neither).
     */
    public record Share(Boolean school, Boolean community, Visibility visibility) {
        public boolean toSchool() { return school != null ? school : visibility == Visibility.SHARED; }
        public boolean toCommunity() { return community != null ? community : visibility == Visibility.PUBLIC; }
        @jakarta.validation.constraints.AssertTrue(message = "Cần chọn phạm vi chia sẻ.")
        public boolean isSpecified() { return school != null || community != null || visibility != null; }
    }
}
