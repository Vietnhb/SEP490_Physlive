package com.example.backend.system.school.service;

import com.example.backend.common.text.SearchText;
import com.example.backend.common.text.LikePattern;
import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.model.enums.RoleName;
import com.example.backend.system.account.repository.UserRepository;
import com.example.backend.system.account.service.AccountAccessService;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.account.service.RoleValidationService;
import com.example.backend.system.school.dto.SchoolClassContracts.ClassDetail;
import com.example.backend.system.school.dto.SchoolClassContracts.ClassSummary;
import com.example.backend.system.school.dto.SchoolClassContracts.Enrollment;
import com.example.backend.system.school.dto.SchoolClassContracts.Person;
import com.example.backend.system.school.dto.SchoolClassContracts.SchoolClassRequest;
import com.example.backend.system.school.dto.SchoolClassContracts.StudentClassSummary;
import com.example.backend.system.school.dto.SchoolClassContracts.StudentClassTeacher;
import com.example.backend.system.school.dto.SchoolClassContracts.TeacherAssignment;
import com.example.backend.system.school.model.entity.ClassEnrollment;
import com.example.backend.system.school.model.entity.ClassTeacherAssignment;
import com.example.backend.system.school.model.entity.School;
import com.example.backend.system.school.model.entity.SchoolClass;
import com.example.backend.system.school.repository.ClassEnrollmentRepository;
import com.example.backend.system.school.repository.ClassTeacherAssignmentRepository;
import com.example.backend.system.school.repository.SchoolClassRepository;
import com.example.backend.system.school.repository.SchoolRepository;
import com.example.backend.system.school.dto.SchoolClassContracts.ClosingCheck;
import com.example.backend.system.school.dto.SchoolClassContracts.PromotionPreview;
import com.example.backend.system.school.dto.SchoolClassContracts.PromotionRequest;
import com.example.backend.system.school.dto.SchoolClassContracts.Outcome;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Class, teacher assignment and student enrollment operations scoped to one school. */
@Service
@RequiredArgsConstructor
public class SchoolClassService {
    private static final String SCHOOL_NOT_FOUND = "Không tìm thấy trường.";
    private final SchoolClassRepository classes;
    private final ClassEnrollmentRepository enrollments;
    private final ClassTeacherAssignmentRepository teacherAssignments;
    private final SchoolRepository schools;
    private final UserRepository users;
    private final CurrentUserService currentUser;
    private final RoleValidationService roleValidation;
    private final LicenseCheckService licenseCheck;
    private final AccountAccessService accountAccess;
    private final jakarta.persistence.EntityManager entityManager;
    private final com.example.backend.system.assignment.repository.AssignmentRepository assignments;
    private com.example.backend.system.assignment.service.StudentActionLogService timeline;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void setTimeline(com.example.backend.system.assignment.service.StudentActionLogService timeline) {
        this.timeline = timeline;
    }

    @Transactional(readOnly = true)
    public List<StudentClassSummary> mineForStudent() {
        User student = currentUser.requireCurrentUser();
        if (student.getRole() == null || !RoleName.STUDENT.matches(student.getRole().getName()))
            throw ApiException.forbidden("Chỉ học sinh mới được xem danh sách lớp của mình");
        return enrollments.findActiveEnrollmentsByStudentId(student.getId()).stream()
                .filter(item -> item.getSchoolClass() != null && Boolean.TRUE.equals(item.getSchoolClass().getIsActive()))
                .filter(item -> student.getSchool() != null && item.getSchoolClass().getSchool() != null
                        && student.getSchool().getId().equals(item.getSchoolClass().getSchool().getId()))
                .map(item -> {
                    SchoolClass schoolClass = item.getSchoolClass();
                    List<StudentClassTeacher> teachers = teacherAssignments.findByClassIdAndIsActiveTrue(schoolClass.getId()).stream()
                            .map(assignment -> new StudentClassTeacher(assignment.getTeacher().getId(), assignment.getTeacher().getFullName())).toList();
                    long classmates = Math.max(0, enrollments.countActiveByClass(schoolClass.getId()) - 1L);
                    return new StudentClassSummary(schoolClass.getId(), schoolClass.getName(), schoolClass.getGradeLevel(),
                            schoolClass.getSchoolYear(), schoolClass.getSubject(), schoolClass.getSchool().getId(),
                            schoolClass.getSchool().getName(), teachers, classmates);
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public List<ClassSummary> list(UUID schoolId) {
        return listClasses(schoolId, false);
    }

    @Transactional(readOnly = true)
    public List<ClassSummary> list(UUID schoolId, boolean includeInactive) {
        return listClasses(schoolId, includeInactive);
    }

    private List<ClassSummary> listClasses(UUID schoolId, boolean includeInactive) {
        requireSchoolAccess(schoolId);
        List<SchoolClass> rows = includeInactive ? classes.findBySchoolIdOrderByNameAsc(schoolId)
                : classes.findBySchoolIdAndIsActiveTrue(schoolId);
        return summaries(rows);
    }

    public record ClassPage(List<ClassSummary> items, long totalElements, int totalPages, int page, int size, List<String> years, long totalClasses, long activeClasses) { }

    @Transactional(readOnly = true)
    public ClassPage page(UUID schoolId, int page, int size, Integer grade, String year, String status, String query) {
        requireSchoolAccess(schoolId);
        var request = com.example.backend.common.dto.PageResponse.request(page, size,
                org.springframework.data.domain.Sort.by("name").and(org.springframework.data.domain.Sort.by("id")));
        org.springframework.data.jpa.domain.Specification<SchoolClass> filter = (root, cq, cb) -> {
            var predicates = new java.util.ArrayList<jakarta.persistence.criteria.Predicate>();
            predicates.add(cb.equal(root.get("school").get("id"), schoolId));
            if (grade != null) predicates.add(cb.equal(root.get("gradeLevel"), grade));
            if (year != null && !year.equals("ALL")) predicates.add(cb.equal(root.get("schoolYear"), year));
            if (status != null && !status.equals("ALL")) predicates.add(cb.equal(root.get("isActive"), status.equals("ACTIVE")));
            if (query != null && !query.isBlank()) {
                String needle = LikePattern.containing(SearchText.fold(query.trim()));
                var text = cb.concat(cb.concat(root.get("name"), " "), cb.coalesce(root.get("subject"), ""));
                predicates.add(cb.like(cb.function("vn_fold", String.class, text), needle, '!'));
            }
            return cb.and(predicates.toArray(jakarta.persistence.criteria.Predicate[]::new));
        };
        var result = classes.findAll(filter, request);
        if (page > 0 && result.isEmpty() && result.getTotalElements() > 0)
            result = classes.findAll(filter, request.withPage(result.getTotalPages() - 1));
        var stateCounts = classes.classStateCounts(schoolId);
        long total = stateCounts.stream().mapToLong(SchoolClassRepository.StateCount::getTotal).sum();
        long active = stateCounts.stream().filter(row -> Boolean.TRUE.equals(row.getActive())).mapToLong(SchoolClassRepository.StateCount::getTotal).sum();
        return new ClassPage(summaries(result.getContent()), result.getTotalElements(), result.getTotalPages(), result.getNumber(), size, classes.schoolYears(schoolId), total, active);
    }

    /** Whole-school statistics, independent of directory filters and pagination. */
    @Transactional(readOnly = true)
    public com.example.backend.system.school.dto.SchoolClassContracts.ClassStatistics statistics(UUID schoolId) {
        requireSchoolAccess(schoolId);
        var rows = classes.activeStatisticsClasses(schoolId);
        if (rows.isEmpty()) return new com.example.backend.system.school.dto.SchoolClassContracts.ClassStatistics(
                0, 0, 0, 0, 0, 0, 0, List.of(), List.of());
        var ids = rows.stream().map(SchoolClassRepository.ProfileClass::getId).toList();
        var sizes = enrollments.countActiveByClasses(ids).stream().collect(java.util.stream.Collectors.toMap(
                ClassEnrollmentRepository.ClassCount::getClassId, ClassEnrollmentRepository.ClassCount::getTotal));
        var assigned = teacherAssignments.countActiveByClasses(ids).stream().filter(row -> row.getTotal() > 0)
                .map(ClassTeacherAssignmentRepository.ClassCount::getClassId).collect(java.util.stream.Collectors.toSet());
        var students = enrollments.activeClassCountsPerStudent(schoolId);
        var sizeStats = rows.stream().mapToLong(row -> sizes.getOrDefault(row.getId(), 0L)).summaryStatistics();
        var grades = rows.stream().map(SchoolClassRepository.ProfileClass::getGradeLevel).distinct().sorted()
                .map(grade -> {
                    var group = rows.stream().filter(row -> row.getGradeLevel() == grade).toList();
                    return new com.example.backend.system.school.dto.SchoolClassContracts.GradeSize(grade, group.size(),
                            group.stream().mapToLong(row -> sizes.getOrDefault(row.getId(), 0L)).average().orElse(0));
                }).toList();
        var missing = rows.stream().filter(row -> !assigned.contains(row.getId())).toList();
        var attention = missing.stream().limit(5).map(row -> new com.example.backend.system.school.dto.SchoolClassContracts.UnassignedClass(
                row.getId(), row.getName(), row.getGradeLevel(), sizes.getOrDefault(row.getId(), 0L))).toList();
        return new com.example.backend.system.school.dto.SchoolClassContracts.ClassStatistics(rows.size(), missing.size(),
                sizeStats.getAverage(), sizeStats.getMin(), sizeStats.getMax(), students.size(),
                students.stream().filter(row -> row.getTotal() > 1).count(), grades, attention);
    }

    private List<ClassSummary> summaries(List<SchoolClass> rows) {
        if (rows.isEmpty()) return List.of();
        var activeIds = rows.stream().filter(row -> Boolean.TRUE.equals(row.getIsActive())).map(SchoolClass::getId).toList();
        var historicalIds = rows.stream().filter(row -> !Boolean.TRUE.equals(row.getIsActive())).map(SchoolClass::getId).toList();
        var teacherRows = new java.util.ArrayList<ClassTeacherAssignmentRepository.ClassTeacherName>();
        if (!activeIds.isEmpty()) teacherRows.addAll(teacherAssignments.activeTeacherNames(activeIds));
        if (!historicalIds.isEmpty()) teacherRows.addAll(teacherAssignments.historicalTeacherNames(historicalIds));
        var teachers = teacherRows.stream().collect(java.util.stream.Collectors.groupingBy(
                ClassTeacherAssignmentRepository.ClassTeacherName::getClassId, java.util.stream.Collectors.mapping(
                        ClassTeacherAssignmentRepository.ClassTeacherName::getFullName, java.util.stream.Collectors.toList())));
        var studentRows = new java.util.ArrayList<ClassEnrollmentRepository.ClassCount>();
        if (!activeIds.isEmpty()) studentRows.addAll(enrollments.countActiveByClasses(activeIds));
        if (!historicalIds.isEmpty()) studentRows.addAll(enrollments.countHistoricalByClasses(historicalIds));
        var students = studentRows.stream().collect(java.util.stream.Collectors.toMap(
                ClassEnrollmentRepository.ClassCount::getClassId, ClassEnrollmentRepository.ClassCount::getTotal));
        var next = new java.util.HashMap<UUID, SchoolClassRepository.NextClass>();
        if (!historicalIds.isEmpty()) classes.successors(historicalIds).forEach(link -> next.put(link.getSourceId(), link));
        return rows.stream().map(row -> new ClassSummary(row.getId(), row.getName(), row.getGradeLevel(), row.getSchoolYear(),
                row.getSubject(), Boolean.TRUE.equals(row.getIsActive()), teachers.getOrDefault(row.getId(), List.of()).size(),
                students.getOrDefault(row.getId(), 0L), teachers.getOrDefault(row.getId(), List.of()),
                next.containsKey(row.getId()) ? next.get(row.getId()).getTargetId() : null,
                next.containsKey(row.getId()) ? next.get(row.getId()).getTargetName() : null)).toList();
    }

    @Transactional(readOnly = true)
    public ClassDetail get(UUID schoolId, UUID classId) {
        return getInternal(schoolId, classId);
    }

    @Transactional(readOnly = true)
    public com.example.backend.system.school.dto.SchoolClassContracts.ClassOverview overview(UUID schoolId, UUID classId) {
        requireSchoolAccess(schoolId);
        SchoolClass classroom = classInSchool(schoolId, classId);
        List<Person> teachers = teacherAssignments.findByClassIdAndIsActiveTrue(classId).stream()
                .map(item -> person(item.getTeacher())).toList();
        return new com.example.backend.system.school.dto.SchoolClassContracts.ClassOverview(classroom.getId(),
                classroom.getName(), classroom.getGradeLevel(), classroom.getSchoolYear(), classroom.getSubject(),
                Boolean.TRUE.equals(classroom.getIsActive()), teachers, enrollments.countActiveByClass(classId));
    }

    private ClassDetail getInternal(UUID schoolId, UUID classId) {
        requireSchoolAccess(schoolId);
        SchoolClass schoolClass = classInSchool(schoolId, classId);
        boolean active = Boolean.TRUE.equals(schoolClass.getIsActive());
        List<Person> teachers = (active
                ? teacherAssignments.findByClassIdAndIsActiveTrue(classId)
                : teacherAssignments.findHistoryByClassId(classId)).stream()
                .map(item -> person(item.getTeacher())).distinct().toList();
        List<Person> students = (active
                ? enrollments.findActiveStudentsByClassId(classId)
                : enrollments.findByClassId(classId)).stream()
                .map(item -> person(item.getStudent())).distinct().toList();
        return new ClassDetail(schoolClass.getId(), schoolClass.getName(), schoolClass.getGradeLevel(),
                schoolClass.getSchoolYear(), schoolClass.getSubject(), active, teachers, students);
    }

    @Transactional
    public ClassDetail create(UUID schoolId, SchoolClassRequest request) {
        User creator = currentUser.requireCurrentUser();
        if (creator.getRole() == null || !RoleName.SCHOOL.matches(creator.getRole().getName()))
            throw ApiException.forbidden("Chỉ SCHOOL được tạo lớp học.");
        requireWriteAccess(schoolId);
        School school = schools.findByIdForUpdate(schoolId)
                .orElseThrow(() -> ApiException.notFound(SCHOOL_NOT_FOUND));
        entityManager.refresh(school, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
        String name = clean(request.name());
        String year = clean(request.schoolYear());
        requireSchoolYear(year);
        if (classes.existsBySchoolIdAndNameIgnoreCaseAndSchoolYear(schoolId, name, year))
            throw ApiException.conflict("Lớp đã tồn tại trong năm học này.");
        SchoolClass schoolClass = new SchoolClass();
        schoolClass.setSchool(school); schoolClass.setName(name); schoolClass.setGradeLevel(request.gradeLevel());
        schoolClass.setSchoolYear(year); schoolClass.setSubject(blankToNull(request.subject())); schoolClass.setIsActive(true);
        return getInternal(schoolId, classes.save(schoolClass).getId());
    }

    @Transactional
    public ClassDetail update(UUID schoolId, UUID classId, SchoolClassRequest request) {
        requireSchoolManager(schoolId);
        SchoolClass schoolClass = activeClassInSchool(schoolId, classId);
        String name = clean(request.name());
        String year = clean(request.schoolYear());
        if ((!schoolClass.getName().equalsIgnoreCase(name) || !schoolClass.getSchoolYear().equals(year))
                && classes.existsBySchoolIdAndNameIgnoreCaseAndSchoolYear(schoolId, name, year))
            throw ApiException.conflict("Lớp đã tồn tại trong năm học này.");
        if (!schoolClass.getSchoolYear().equals(year)) {
            requireSchoolYear(year);
            if (!enrollments.findByClassId(classId).isEmpty())
                throw ApiException.conflict("Không thể đổi năm học khi lớp đã có học sinh.");
        }
        schoolClass.setName(name); schoolClass.setGradeLevel(request.gradeLevel()); schoolClass.setSchoolYear(year);
        schoolClass.setSubject(blankToNull(request.subject()));
        return getInternal(schoolId, classes.save(schoolClass).getId());
    }

    @Transactional
    public void archive(UUID schoolId, UUID classId) {
        requireSchoolManager(schoolId);
        schools.findByIdForUpdate(schoolId).orElseThrow(() -> ApiException.notFound(SCHOOL_NOT_FOUND));
        SchoolClass schoolClass = activeClassInSchool(schoolId, classId);
        if (assignments.pendingForClosure(classId) > 0)
            throw ApiException.conflict("Còn bài nộp chưa chấm hoặc chưa xác nhận điểm. Hãy xử lý trước khi kết thúc lớp.");
        schoolClass.setIsActive(false); classes.save(schoolClass);
        teacherAssignments.findByClassIdAndIsActiveTrue(classId).forEach(item -> { item.setIsActive(false); teacherAssignments.save(item); });
        enrollments.findActiveStudentsByClassId(classId).forEach(item -> { item.setStatus(ClassEnrollment.EnrollmentStatus.COMPLETED); enrollments.save(item); });
        assignments.findBySchoolClassIdOrderByAssignedAtDesc(classId).stream()
                .filter(item -> item.getStatus() == com.example.backend.system.assignment.model.enums.AssignmentStatus.ACTIVE)
                .forEach(item -> {
                    item.setStatus(com.example.backend.system.assignment.model.enums.AssignmentStatus.CLOSED);
                    assignments.save(item);
                    if (timeline != null) timeline.record(item, null, currentUser.requireCurrentUser(), "ASSIGNMENT_CLOSED",
                            com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.objectNode().put("reason", "Nhà trường kết thúc lớp"));
                });
    }

    /** What ending the class would close, and the handed-in work that must be graded first. */
    @Transactional(readOnly = true)
    public ClosingCheck closingCheck(UUID schoolId, UUID classId) {
        requireSchoolManager(schoolId);
        activeClassInSchool(schoolId, classId);
        return new ClosingCheck(assignments.openForClosure(classId), assignments.pendingForClosure(classId));
    }

    private User requirePromotionAccess(UUID schoolId) {
        var actor = requireSchoolManager(schoolId);
        if (actor.getRole() == null || !RoleName.SCHOOL.matches(actor.getRole().getName()))
            throw ApiException.forbidden("Chỉ tài khoản trường được lên lớp.");
        return actor;
    }

    private SchoolClass promotionSource(UUID schoolId, UUID classId) {
        SchoolClass source = classInSchool(schoolId, classId);
        if (source.getGradeLevel() == null || !Set.of(10, 11).contains(source.getGradeLevel()))
            throw ApiException.badRequest("Chỉ lớp khối 10 và 11 được lên lớp.");
        requireSchoolYear(source.getSchoolYear());
        if (!classes.successors(List.of(classId)).isEmpty())
            throw ApiException.conflict("Lớp này đã lên lớp.");
        return source;
    }

    private static String nextYear(SchoolClass source) {
        int year = Integer.parseInt(source.getSchoolYear().substring(5));
        return year + "-" + (year + 1);
    }

    // History includes transfers and removals. Only the final roster advances.
    private List<Person> finalRoster(SchoolClass source) {
        var status = Boolean.TRUE.equals(source.getIsActive()) ? ClassEnrollment.EnrollmentStatus.ACTIVE
                : ClassEnrollment.EnrollmentStatus.COMPLETED;
        return enrollments.findByClassId(source.getId()).stream().collect(Collectors.toMap(
                e -> e.getStudent().getId(), e -> e, java.util.function.BinaryOperator.maxBy(
                        java.util.Comparator.comparing(ClassEnrollment::getEnrolledAt,
                                java.util.Comparator.nullsFirst(java.util.Comparator.naturalOrder())))))
                .values().stream().filter(e -> e.getStatus() == status).map(e -> person(e.getStudent()))
                .sorted(java.util.Comparator.comparing(Person::id)).toList();
    }

    @Transactional(readOnly = true)
    public PromotionPreview preview(UUID schoolId, UUID classId) {
        requirePromotionAccess(schoolId);
        var source = promotionSource(schoolId, classId);
        String year = nextYear(source);
        requireSchoolYear(year);
        int grade = source.getGradeLevel() + 1;
        var placed = enrollments.placedStudents(schoolId, year);
        var people = users.findBySchoolId(schoolId);
        var available = people.stream().filter(u -> Boolean.TRUE.equals(u.getActive()) && u.getRole() != null
                && RoleName.STUDENT.matches(u.getRole().getName()) && !placed.contains(u.getId()))
                .map(SchoolClassService::person).toList();
        var teachers = people.stream().filter(accountAccess::canTeach).map(SchoolClassService::person).toList();
        var staff = Boolean.TRUE.equals(source.getIsActive()) ? teacherAssignments.findByClassIdAndIsActiveTrue(classId)
                : teacherAssignments.findHistoryByClassId(classId);
        Integer teacherId = staff.isEmpty() ? null : staff.getLast().getTeacher().getId();
        var targets = classes.findBySchoolIdAndIsActiveTrue(schoolId).stream()
                .filter(c -> year.equals(c.getSchoolYear()) && c.getGradeLevel() == grade).toList();
        return new PromotionPreview(grade, year, finalRoster(source), available, teachers, teacherId, summaries(targets),
                assignments.openForClosure(classId), assignments.pendingForClosure(classId));
    }

    @Transactional
    public ClassDetail promote(UUID schoolId, UUID classId, PromotionRequest request) {
        User actor = requirePromotionAccess(schoolId);
        School school = schools.findByIdForUpdate(schoolId).orElseThrow(() -> ApiException.notFound(SCHOOL_NOT_FOUND));
        var source = promotionSource(schoolId, classId);
        String year = nextYear(source);
        int grade = source.getGradeLevel() + 1;
        if (!year.equals(request.schoolYear()) || request.gradeLevel() != grade)
            throw ApiException.conflict("Khối hoặc năm học đã thay đổi. Hãy tải lại danh sách.");
        var remaining = finalRoster(source).stream().map(Person::id).collect(Collectors.toSet());
        var decisions = com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.objectNode();
        var selected = new java.util.HashSet<Integer>();
        for (var decision : request.students()) {
            String key = decision.studentId().toString();
            boolean added = decision.status() == Outcome.ADDED;
            boolean inRoster = remaining.remove(decision.studentId());
            if (decisions.has(key) || (added && inRoster) || (!added && !inRoster))
                throw ApiException.conflict("Danh sách học sinh bị trùng hoặc đã thay đổi. Hãy tải lại.");
            decisions.put(key, decision.status().name());
            if (added || decision.status() == Outcome.PROMOTED) selected.add(decision.studentId());
        }
        if (!remaining.isEmpty() || selected.isEmpty())
            throw ApiException.badRequest("Cần xử lý đủ danh sách cuối kỳ và chọn ít nhất một học sinh vào lớp mới.");
        if (!java.util.Collections.disjoint(selected, enrollments.placedStudents(schoolId, year)))
            throw ApiException.conflict("Có học sinh đã được xếp lớp năm học mới. Hãy tải lại danh sách.");
        var students = users.findAllById(selected);
        if (students.size() != selected.size() || students.stream().anyMatch(u -> u.getSchool() == null
                || !schoolId.equals(u.getSchool().getId()) || !Boolean.TRUE.equals(u.getActive())
                || u.getRole() == null || !RoleName.STUDENT.matches(u.getRole().getName())))
            throw ApiException.conflict("Có học sinh không còn hoạt động trong trường.");

        SchoolClass target;
        if (request.targetId() == null) {
            if (clean(request.name()).isBlank()) throw ApiException.badRequest("Vui lòng nhập tên lớp mới.");
            var created = create(schoolId, new SchoolClassRequest(request.name(), grade, year, request.subject()));
            target = activeClassInSchool(schoolId, created.id());
            if (request.teacherId() != null) assignTeacher(schoolId, target.getId(), request.teacherId());
        } else {
            target = activeClassInSchool(schoolId, request.targetId());
            if (!year.equals(target.getSchoolYear()) || target.getGradeLevel() != grade)
                throw ApiException.conflict("Lớp đích phải thuộc khối và năm học kế tiếp.");
        }
        if (Boolean.TRUE.equals(source.getIsActive())) archive(schoolId, classId);
        place(school, target, students);
        UUID id = UUID.randomUUID();
        classes.recordPromotion(id, classId, target.getId(), actor.getId());
        classes.recordDecisions(id, decisions.toString());
        return getInternal(schoolId, target.getId());
    }

    @Transactional
    public TeacherAssignment assignTeacher(UUID schoolId, UUID classId, Integer teacherId) {
        requireWriteAccess(schoolId);
        // Serialize manual and CSV assignments so each class keeps at most one teacher.
        schools.findByIdForUpdate(schoolId)
                .orElseThrow(() -> ApiException.notFound(SCHOOL_NOT_FOUND));
        SchoolClass schoolClass = activeClassInSchool(schoolId, classId);
        User teacher = userInSchool(schoolId, teacherId, RoleName.STAFF.name());
        if (!accountAccess.canTeach(teacher))
            throw ApiException.badRequest("Tài khoản này chưa được gắn quyền giáo viên nên không thể phân công giảng dạy.");
        if (teacherAssignments.existsBySchoolClassIdAndTeacherIdNotAndIsActiveTrue(classId, teacherId))
            throw ApiException.conflict("Lớp đã có giáo viên phụ trách. Hãy gỡ phân công hiện tại trước khi chọn giáo viên khác.");
        ClassTeacherAssignment assignment = teacherAssignments.findBySchoolClassIdAndTeacherId(classId, teacherId).orElseGet(ClassTeacherAssignment::new);
        assignment.setSchoolClass(schoolClass); assignment.setTeacher(teacher); assignment.setIsActive(true);
        assignment = teacherAssignments.save(assignment);
        return new TeacherAssignment(assignment.getId(), teacher.getId(), teacher.getFullName(), true);
    }

    @Transactional
    public TeacherAssignment replaceTeacher(UUID schoolId, UUID classId, Integer teacherId, Integer expectedTeacherId) {
        requireWriteAccess(schoolId);
        schools.findByIdForUpdate(schoolId).orElseThrow(() -> ApiException.notFound(SCHOOL_NOT_FOUND));
        SchoolClass schoolClass = activeClassInSchool(schoolId, classId);
        var current = teacherAssignments.findByClassIdAndIsActiveTrue(classId);
        if (current.size() != 1 || !current.getFirst().getTeacher().getId().equals(expectedTeacherId))
            throw ApiException.conflict("Phân công giáo viên đã thay đổi. Vui lòng tải lại lớp trước khi thay giáo viên.");
        if (teacherId.equals(expectedTeacherId)) throw ApiException.badRequest("Hãy chọn giáo viên khác người đang phụ trách.");
        User teacher = userInSchool(schoolId, teacherId, RoleName.STAFF.name());
        if (!accountAccess.canTeach(teacher)) throw ApiException.badRequest("Giáo viên mới chưa có quyền giảng dạy.");
        current.getFirst().setIsActive(false);
        teacherAssignments.saveAndFlush(current.getFirst());
        var next = teacherAssignments.findBySchoolClassIdAndTeacherId(classId, teacherId).orElseGet(ClassTeacherAssignment::new);
        next.setSchoolClass(schoolClass); next.setTeacher(teacher); next.setIsActive(true);
        next = teacherAssignments.save(next);
        return new TeacherAssignment(next.getId(), teacher.getId(), teacher.getFullName(), true);
    }

    @Transactional
    public void unassignTeacher(UUID schoolId, UUID classId, Integer teacherId) {
        requireWriteAccess(schoolId);
        schools.findByIdForUpdate(schoolId).orElseThrow(() -> ApiException.notFound(SCHOOL_NOT_FOUND));
        activeClassInSchool(schoolId, classId);
        ClassTeacherAssignment assignment = teacherAssignments.findBySchoolClassIdAndTeacherId(classId, teacherId)
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy phân công giáo viên."));
        assignment.setIsActive(false); teacherAssignments.save(assignment);
    }

    @Transactional
    public Enrollment enrollStudent(UUID schoolId, UUID classId, Integer studentId) {
        return enrollStudentInternal(schoolId, classId, studentId);
    }

    /** Places many students, none of them in a class of that year yet, in one class at once; for an import. */
    @Transactional
    public void enrollStudents(UUID schoolId, UUID classId, java.util.Collection<Integer> studentIds) {
        requireWriteAccess(schoolId);
        School school = schools.findByIdForUpdate(schoolId)
                .orElseThrow(() -> ApiException.notFound(SCHOOL_NOT_FOUND));
        SchoolClass target = activeClassInSchool(schoolId, classId);
        List<User> students = users.findAllById(studentIds);
        if (students.size() != Set.copyOf(studentIds).size()) throw ApiException.notFound("Không tìm thấy người dùng.");
        students.forEach(student -> requireInSchool(student, schoolId, RoleName.STUDENT.name()));
        if (enrollments.findPlacements(studentIds).stream().anyMatch(item -> target.getSchoolYear().equals(item.getSchoolYear())))
            throw ApiException.conflict("Học sinh đã thuộc một lớp khác trong năm học này.");
        place(school, target, students);
    }

    /** Adds the students to the class and to its open work; refused as a whole when the plan has no room for them. */
    private void place(School school, SchoolClass target, List<User> students) {
        enrollments.saveAll(students.stream().map(student -> {
            var enrollment = new ClassEnrollment();
            enrollment.setSchoolClass(target);
            enrollment.setStudent(student);
            enrollment.setSchoolYear(target.getSchoolYear());
            return enrollment;
        }).toList());
        if (school.getStudentQuota() != null && enrollments.countActiveStudentsBySchoolId(school.getId()) > school.getStudentQuota())
            throw ApiException.conflict("Trường đã đạt quota học sinh của gói hiện tại.");
        List<Integer> ids = students.stream().map(User::getId).toList();
        assignments.findOpenForTransfer(target.getId(), java.time.Instant.now())
                .forEach(assignment -> assignment.getAssignedStudentIds().addAll(ids));
    }

    private Enrollment enrollStudentInternal(UUID schoolId, UUID classId, Integer studentId) {
        requireWriteAccess(schoolId);
        School school = schools.findByIdForUpdate(schoolId)
                .orElseThrow(() -> ApiException.notFound(SCHOOL_NOT_FOUND));
        SchoolClass schoolClass = activeClassInSchool(schoolId, classId);
        User student = userInSchool(schoolId, studentId, RoleName.STUDENT.name());
        Optional<ClassEnrollment> activeEnrollment = enrollments.findActiveEnrollment(studentId, schoolClass.getSchoolYear());
        activeEnrollment.ifPresent(existing -> {
            if (!existing.getSchoolClass().getId().equals(classId))
                throw ApiException.conflict("Học sinh đã thuộc một lớp khác trong năm học này.");
        });
        if (activeEnrollment.isEmpty() && school.getStudentQuota() != null
                && enrollments.countActiveStudentsBySchoolId(schoolId) >= school.getStudentQuota())
            throw ApiException.conflict("Trường đã đạt quota học sinh của gói hiện tại.");
        ClassEnrollment enrollment = enrollments.findBySchoolClassIdAndStudentIdAndStatus(classId, studentId, ClassEnrollment.EnrollmentStatus.ACTIVE)
                .orElseGet(ClassEnrollment::new);
        enrollment.setSchoolClass(schoolClass); enrollment.setStudent(student); enrollment.setSchoolYear(schoolClass.getSchoolYear());
        enrollment.setStatus(ClassEnrollment.EnrollmentStatus.ACTIVE); enrollment = enrollments.save(enrollment);
        // Joining after removal and direct transfers must receive the same open work.
        // Existing recipients/submissions are preserved, including historical grades.
        assignments.findOpenForTransfer(classId, java.time.Instant.now()).forEach(assignment -> {
            if (assignment.getAssignedStudentIds().add(studentId)) assignments.save(assignment);
        });
        return new Enrollment(enrollment.getId(), student.getId(), student.getFullName(), enrollment.getSchoolYear(), enrollment.getStatus().name());
    }

    @Transactional
    public Enrollment transferStudent(UUID schoolId, UUID targetClassId, Integer studentId) {
        requireWriteAccess(schoolId);
        schools.findByIdForUpdate(schoolId).orElseThrow(() -> ApiException.notFound(SCHOOL_NOT_FOUND));
        SchoolClass target = activeClassInSchool(schoolId, targetClassId);
        User student = userInSchool(schoolId, studentId, RoleName.STUDENT.name());
        enrollments.findActiveEnrollment(studentId, target.getSchoolYear()).ifPresent(existing -> {
            if (existing.getSchoolClass().getId().equals(targetClassId))
                throw ApiException.conflict("Học sinh đang học lớp này rồi.");
            existing.setStatus(ClassEnrollment.EnrollmentStatus.TRANSFERRED); enrollments.save(existing);
            assignments.leaveOpenWork(existing.getSchoolClass().getId(), studentId);
        });
        return enrollStudentInternal(schoolId, targetClassId, student.getId());
    }

    @Transactional
    public void removeStudent(UUID schoolId, UUID classId, Integer studentId) {
        requireWriteAccess(schoolId); activeClassInSchool(schoolId, classId);
        ClassEnrollment enrollment = enrollments.findBySchoolClassIdAndStudentIdAndStatus(classId, studentId, ClassEnrollment.EnrollmentStatus.ACTIVE)
                .orElseThrow(() -> ApiException.notFound("Học sinh chưa ở trong lớp này."));
        enrollment.setStatus(ClassEnrollment.EnrollmentStatus.DROPPED); enrollments.save(enrollment);
        assignments.leaveOpenWork(classId, studentId);
    }

    private static void requireSchoolYear(String year) {
        if (!com.example.backend.common.text.InputRules.schoolYear(year))
            throw ApiException.badRequest("Năm học cần dạng 2026-2027 với hai năm liên tiếp.");
    }

    private User requireWriteAccess(UUID schoolId) {
        User actor = requireSchoolAccess(schoolId);
        if (!RoleName.MANAGER.matches(actor.getRole() == null ? null : actor.getRole().getName())) licenseCheck.requireWriteAccess(actor);
        return actor;
    }

    /**
     * Renaming, ending and moving a class up belong to the school account. A department head only
     * places teachers and students in classes, so these stay closed to them even inside their own school.
     */
    private User requireSchoolManager(UUID schoolId) {
        User actor = requireWriteAccess(schoolId);
        if (!roleValidation.canManageSchool(actor, schoolId))
            throw ApiException.forbidden("Chỉ tài khoản trường được quản lý lớp học.");
        return actor;
    }

    private User requireSchoolAccess(UUID schoolId) {
        User actor = currentUser.requireCurrentUser();
        boolean departmentAccess = accountAccess.isDepartmentHead(actor)
                && actor.getSchool() != null && schoolId.equals(actor.getSchool().getId());
        if (!roleValidation.canManageSchool(actor, schoolId) && !departmentAccess)
            throw ApiException.forbidden("Bạn không có quyền truy cập trường này");
        return actor;
    }

    private SchoolClass classInSchool(UUID schoolId, UUID classId) {
        SchoolClass schoolClass = classes.findById(classId).orElseThrow(() -> ApiException.notFound("Không tìm thấy lớp."));
        if (schoolClass.getSchool() == null || !schoolId.equals(schoolClass.getSchool().getId())) throw ApiException.forbidden("Lớp không thuộc trường này.");
        return schoolClass;
    }

    private SchoolClass activeClassInSchool(UUID schoolId, UUID classId) {
        SchoolClass schoolClass = classInSchool(schoolId, classId);
        if (!Boolean.TRUE.equals(schoolClass.getIsActive()))
            throw ApiException.conflict("Lớp đã kết thúc và không thể cập nhật.");
        return schoolClass;
    }

    private User userInSchool(UUID schoolId, Integer id, String role) {
        User user = users.findById(id).orElseThrow(() -> ApiException.notFound("Không tìm thấy người dùng."));
        requireInSchool(user, schoolId, role);
        return user;
    }

    private static void requireInSchool(User user, UUID schoolId, String role) {
        if (user.getSchool() == null || !schoolId.equals(user.getSchool().getId()) || user.getRole() == null || !role.equals(user.getRole().getName()) || !Boolean.TRUE.equals(user.getActive()))
            throw ApiException.badRequest("Người dùng không hợp lệ trong trường này.");
    }

    private static Person person(User user) { return new Person(user.getId(), user.getFullName(), user.getEmail(), user.getAvatarUrl()); }
    private static String clean(String value) { return value == null ? "" : value.trim(); }
    private static String blankToNull(String value) { String cleaned = clean(value); return cleaned.isBlank() ? null : cleaned; }
}
