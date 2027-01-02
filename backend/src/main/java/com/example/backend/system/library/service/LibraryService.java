package com.example.backend.system.library.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.curriculum.model.entity.Lesson;
import com.example.backend.system.curriculum.repository.LessonRepository;
import com.example.backend.system.library.dto.LibraryItemResponse;
import com.example.backend.system.library.dto.LibraryRequests;
import com.example.backend.system.library.model.entity.LibraryFolder;
import com.example.backend.system.library.model.entity.LibraryItem;
import com.example.backend.system.library.model.enums.LibraryModerationStatus;
import com.example.backend.system.library.model.enums.Visibility;
import com.example.backend.system.library.repository.LibraryFolderRepository;
import com.example.backend.system.library.repository.LibraryItemRepository;
import com.example.backend.system.problem.model.entity.Specification;
import com.example.backend.system.simulation.model.entity.Simulation;
import com.example.backend.system.simulation.model.enums.SimulationStatus;
import com.example.backend.system.simulation.repository.SimulationRepository;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class LibraryService {
    private static final int MAX_TITLE = 160;
    private static final String FOLDER_NOT_FOUND = "Không tìm thấy thư mục thư viện";
    private static final String LIBRARY_ITEM_NOT_FOUND = "Không tìm thấy mục thư viện";
    private static final String SCHOOL_ACCOUNT_REQUIRED = "Chia sẻ cấp trường cần tài khoản thuộc một trường.";
    private static final Set<LibraryModerationStatus> PUBLISHED_STATUSES = Set.of(
            LibraryModerationStatus.APPROVED, LibraryModerationStatus.FEATURED);
    private final LibraryItemRepository libraryRepository;
    private final LibraryFolderRepository folderRepository;
    private final SimulationRepository simulationRepository;
    private final LessonRepository lessonRepository;
    private final CurrentUserService currentUserService;
    private final com.example.backend.system.account.repository.UserRepository userRepository;
    private final com.example.backend.system.simulation.service.SimulationCopier copier;

    @Transactional
    public LibraryItemResponse save(LibraryRequests.Save request) {
        User user = currentUserService.requireCurrentUser();
        Simulation simulation = simulationRepository.findByIdAndOwnerId(request.simulationId(), user.getId())
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy mô phỏng"));
        Specification specification = simulation.getSpecification();
        // a run the law checks flagged is kept and used like any other; its "needs review" warning travels with it
        if (simulation.getStatus() != SimulationStatus.READY || !java.util.Set.of("PASSED", "FLAGGED").contains(specification.getValidationStatus())) {
            throw ApiException.conflict("Chỉ có thể lưu mô phỏng đã kiểm định");
        }
        LibraryFolder folder = folderRepository.findByIdAndOwnerIdAndActiveTrue(request.folderId(), user.getId())
                .orElseThrow(() -> ApiException.notFound(FOLDER_NOT_FOUND));
        Lesson lesson = lessonRepository.findById(request.lessonId())
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy bài học"));
        if (!lesson.getLevel().getModule().getTopic().matchesCode(specification.getTopic())) {
            throw ApiException.conflict("Chủ đề bài học không khớp với chủ đề mô phỏng đã kiểm định");
        }
        LibraryItem item = libraryRepository.findBySimulationIdAndOwnerId(simulation.getId(), user.getId())
                .orElseGet(LibraryItem::new);
        Visibility requested = request.visibility() == null ? Visibility.PERSONAL : request.visibility();
        boolean school = requested == Visibility.SHARED;
        if (school && !hasSchool(user))
            throw ApiException.badRequest(SCHOOL_ACCOUNT_REQUIRED);
        item.setSimulation(simulation);
        item.setFolder(folder);
        item.setLesson(lesson);
        item.setSpecification(specification);
        item.setOwner(user);
        item.setTitle(request.title().trim());
        applyShare(item, user, school, requested == Visibility.PUBLIC);
        item.setActive(true);
        return toResponse(libraryRepository.save(item));
    }

    @Transactional
    public LibraryItemResponse cloneShared(UUID id, UUID folderId, String title) {
        User user = currentUserService.requireCurrentUser();
        LibraryItem source = libraryRepository.findById(id)
                .filter(item -> isPublishedFor(user, item))
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy mục trong thư viện chia sẻ"));
        LibraryFolder folder = folderRepository.findByIdAndOwnerIdAndActiveTrue(folderId, user.getId())
                .orElseThrow(() -> ApiException.notFound(FOLDER_NOT_FOUND));
        // the clone is the teacher's own: a copy of the whole saved simulation, so changing it never touches the original
        var simulation = copier.copyFor(user, source.getSimulation());
        LibraryItem copy = new LibraryItem();
        copy.setSimulation(simulation); copy.setFolder(folder); copy.setLesson(source.getLesson());
        copy.setSpecification(simulation.getSpecification()); copy.setOwner(user);
        copy.setTitle(title == null || title.isBlank() ? copyTitle(source.getTitle()) : title.trim());
        copy.setVisibility(Visibility.PERSONAL); copy.setSharedInstitutionId(null);
        copy.setModerationStatus(LibraryModerationStatus.APPROVED); copy.setActive(true);
        // credit the first author: a copy of a copy keeps the original author and school, not the teacher in between
        copy.setClonedFromId(source.getId());
        if (source.getOriginAuthorName() != null) {
            copy.setOriginAuthorName(source.getOriginAuthorName());
            copy.setOriginSchoolName(source.getOriginSchoolName());
        } else if (source.getOwner() != null) {
            copy.setOriginAuthorName(source.getOwner().getFullName());
            copy.setOriginSchoolName(source.getOwner().getSchool() == null ? null : source.getOwner().getSchool().getName());
        }
        return toResponse(libraryRepository.save(copy));
    }

    @Transactional(readOnly = true)
    public List<LibraryItemResponse> search(String topic) {
        User user = currentUserService.requireCurrentUser();
        return libraryRepository.findSearchVisibleItems(user.getId(), user.getInstitutionId(),
                        PUBLISHED_STATUSES, normalizedTopic(topic))
                .stream().map(this::toResponse).toList();
    }

    @Transactional(readOnly = true)
    public List<LibraryItemResponse> community(String topic) {
        User user = currentUserService.currentUserOrNull();
        if (user == null) return withReactions(libraryRepository.findCommunityItems(Visibility.PUBLIC, PUBLISHED_STATUSES, normalizedTopic(topic))
                .stream().filter(item -> isPublishedFor(null, item)).map(this::toResponse).toList());
        return withReactions(libraryRepository.findSearchVisibleItems(user.getId(), user.getInstitutionId(),
                        PUBLISHED_STATUSES, normalizedTopic(topic))
                .stream()
                .filter(item -> isPublishedFor(user, item))
                .map(this::toResponse).toList());
    }

    private List<LibraryItemResponse> withReactions(List<LibraryItemResponse> items) {
        if (items.isEmpty()) return items;
        var counted = libraryRepository.reactionsOf(items.stream().map(LibraryItemResponse::id).toList()).stream()
                .collect(java.util.stream.Collectors.toMap(LibraryItemRepository.Reactions::getItemId, value -> value));
        return items.stream().map(item -> {
            var found = counted.get(item.id());
            return found == null ? item.withReactions(0, 0) : item.withReactions(found.getLikes(), found.getComments());
        }).toList();
    }

    static boolean sharedWithSchool(User user, LibraryItem item) {
        if (user == null) return false;
        String institutionId = user.getInstitutionId();
        if (institutionId == null || institutionId.isBlank()) return false;
        String scope = item.getSharedInstitutionId();
        if ((scope == null || scope.isBlank()) && item.getOwner() != null) {
            scope = item.getOwner().getInstitutionId();
        }
        return institutionId.equals(scope);
    }

    @Transactional(readOnly = true)
    public List<LibraryItemResponse> mine() {
        User user = currentUserService.requireCurrentUser();
        return libraryRepository.findByOwnerIdAndActiveTrueOrderByCreatedAtDesc(user.getId()).stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional
    public void remove(java.util.UUID id) {
        User user = currentUserService.requireCurrentUser();
        LibraryItem item = libraryRepository.findById(id)
                .orElseThrow(() -> ApiException.notFound(LIBRARY_ITEM_NOT_FOUND));
        if (!item.getOwner().getId().equals(user.getId())) {
            throw ApiException.forbidden("Chỉ chủ sở hữu mới được xóa mục này");
        }
        item.setActive(false);
        libraryRepository.save(item);
    }

    @Transactional
    public LibraryItemResponse rename(java.util.UUID id, String title) {
        User user = currentUserService.requireCurrentUser();
        LibraryItem item = libraryRepository.findById(id)
                .filter(value -> value.isActive() && value.getOwner().getId().equals(user.getId()))
                .orElseThrow(() -> ApiException.notFound(LIBRARY_ITEM_NOT_FOUND));
        if (!item.getTitle().equals(title.trim())) {
            item.setTitle(title.trim());
            reviewAgain(item);
        }
        return toResponse(libraryRepository.save(item));
    }

    @Transactional
    public LibraryItemResponse move(java.util.UUID id, java.util.UUID folderId) {
        User user = currentUserService.requireCurrentUser();
        LibraryItem item = libraryRepository.findById(id)
                .filter(value -> value.isActive() && value.getOwner().getId().equals(user.getId()))
                .orElseThrow(() -> ApiException.notFound(LIBRARY_ITEM_NOT_FOUND));
        LibraryFolder folder = folderRepository.findByIdAndOwnerIdAndActiveTrue(folderId, user.getId())
                .orElseThrow(() -> ApiException.notFound(FOLDER_NOT_FOUND));
        item.setFolder(folder);
        return toResponse(libraryRepository.save(item));
    }

    /**
     * Changes who can see an item the caller owns. The school share and the community share are independent:
     * the school's physics department head reviews the first, a PhysLive reviewer the second. Turning a share off
     * needs no review; turning one on (or resubmitting a rejected one) waits for its reviewer.
     */
    @Transactional
    public LibraryItemResponse share(java.util.UUID id, boolean school, boolean community) {
        User user = currentUserService.requireCurrentUser();
        LibraryItem item = libraryRepository.findById(id)
                .filter(value -> value.isActive() && value.getOwner().getId().equals(user.getId()))
                .orElseThrow(() -> ApiException.notFound(LIBRARY_ITEM_NOT_FOUND));
        if (school || community) requireShareable(item, user, school);
        // without a head the share would wait with nobody to review it
        if (school && (!item.isSchoolShared() || resubmitted(item.getSchoolModerationStatus()))
                && !userRepository.hasWorkingDepartmentHead(user.getSchool().getId()))
            throw ApiException.conflict("Trường chưa có tổ trưởng bộ môn để duyệt.");
        applyShare(item, user, school, community);
        return toResponse(libraryRepository.save(item));
    }

    /** Sets both shares; a share that is switched on, or was rejected or removed and is asked again, goes back to review. */
    private static void applyShare(LibraryItem item, User user, boolean school, boolean community) {
        Visibility next = community ? Visibility.PUBLIC : Visibility.PERSONAL;
        if (next != item.getVisibility() || community && resubmitted(item.getModerationStatus())) {
            item.setVisibility(next);
            item.setModerationStatus(community ? LibraryModerationStatus.PENDING : LibraryModerationStatus.APPROVED);
            item.setSubmittedAt(community ? java.time.Instant.now() : null);
            item.setModerationComment(null);
            item.setModeratedAt(null);
            item.setModeratedBy(null);
            item.setAssignedTo(null);
        }
        if (school != item.isSchoolShared() || school && resubmitted(item.getSchoolModerationStatus())) {
            item.setSchoolShared(school);
            item.setSharedInstitutionId(school ? user.getInstitutionId() : null);
            item.setSchoolModerationStatus(school ? LibraryModerationStatus.PENDING : null);
            item.setSchoolModerationComment(null);
            item.setSchoolModeratedAt(null);
            item.setSchoolModeratedBy(null);
        }
    }

    /** The scene of a saved simulation was drawn again: what reviewers approved is no longer what people would see. */
    @Transactional
    public void sceneChanged(UUID simulationId, Integer ownerId) {
        libraryRepository.findBySimulationIdAndOwnerId(simulationId, ownerId).ifPresent(item -> {
            reviewAgain(item);
            libraryRepository.save(item);
        });
    }

    /** Sends back to review each share that had been approved; a share still waiting or refused stays as it is. */
    private static void reviewAgain(LibraryItem item) {
        if (item.getVisibility() == Visibility.PUBLIC && PUBLISHED_STATUSES.contains(item.getModerationStatus())) {
            item.setModerationStatus(LibraryModerationStatus.PENDING);
            item.setSubmittedAt(java.time.Instant.now());
            item.setModerationComment(null);
            item.setModeratedAt(null);
            item.setModeratedBy(null);
        }
        if (item.isSchoolShared() && PUBLISHED_STATUSES.contains(item.getSchoolModerationStatus())) {
            item.setSchoolModerationStatus(LibraryModerationStatus.PENDING);
            item.setSchoolModerationComment(null);
            item.setSchoolModeratedAt(null);
            item.setSchoolModeratedBy(null);
        }
    }

    /** "… (bản sao)", shortened so it still fits a title. */
    private static String copyTitle(String title) {
        String mark = " (bản sao)";
        int room = MAX_TITLE - mark.length();
        return (title.length() > room ? title.substring(0, room - 1).strip() + "…" : title) + mark;
    }

    private static boolean resubmitted(LibraryModerationStatus status) {
        return status == LibraryModerationStatus.REJECTED || status == LibraryModerationStatus.REMOVED;
    }

    private static boolean hasSchool(User user) {
        return user.getInstitutionId() != null && !user.getInstitutionId().isBlank();
    }

    /** Only the author's own validated simulation is shared, never a copy of someone else's, and school sharing needs an account of a school. */
    private static void requireShareable(LibraryItem item, User user, boolean school) {
        Simulation simulation = item.getSimulation();
        if (item.getClonedFromId() != null || simulation == null || simulation.getOwner() == null || !user.getId().equals(simulation.getOwner().getId()))
            throw ApiException.forbidden("Chỉ chia sẻ được mô phỏng do chính bạn tạo, không chia sẻ được bản sao lấy từ người khác.");
        if (simulation.getStatus() != SimulationStatus.READY || !java.util.Set.of("PASSED", "FLAGGED").contains(item.getSpecification().getValidationStatus()))
            throw ApiException.conflict("Chỉ chia sẻ được mô phỏng đã kiểm định.");
        if (school && !hasSchool(user))
            throw ApiException.badRequest(SCHOOL_ACCOUNT_REQUIRED);
    }

    private LibraryItemResponse toResponse(LibraryItem item) {
        return new LibraryItemResponse(item.getId(), item.getSimulation() == null ? null : item.getSimulation().getId(),
                item.getFolder() == null ? null : item.getFolder().getId(),
                item.getLesson() == null ? null : item.getLesson().getId(),
                item.getSpecification().getId(), item.getTitle(),
                item.getSpecification().getTopic(), item.getSpecification().getValidationStatus(),
                item.getVisibility(), item.getCreatedAt(), item.getModerationStatus(), item.getModerationComment(),
                item.getOwner() == null ? null : item.getOwner().getId(),
                item.getOwner() == null ? null : item.getOwner().getFullName(),
                item.getOwner() == null || item.getOwner().getSchool() == null ? null : item.getOwner().getSchool().getId(),
                item.getOwner() == null || item.getOwner().getSchool() == null ? null : item.getOwner().getSchool().getName(),
                null, null, item.getClonedFromId(), item.getOriginAuthorName(), item.getOriginSchoolName(),
                item.isSchoolShared(), item.getSchoolModerationStatus(), item.getSchoolModerationComment(), null, null, item.waitingSince());
    }

    /** Whether the item is out for this viewer: approved for the community, or approved for the viewer's school. */
    static boolean isPublishedFor(User user, LibraryItem item) {
        if (item == null || !item.isActive()) return false;
        if (item.getVisibility() == Visibility.PUBLIC && PUBLISHED_STATUSES.contains(item.getModerationStatus())) return true;
        return item.isSchoolShared() && PUBLISHED_STATUSES.contains(item.getSchoolModerationStatus()) && sharedWithSchool(user, item);
    }

    private String normalizedTopic(String topic) {
        return topic == null || topic.isBlank() ? null : topic.trim();
    }
}
