package com.example.backend.system.assignment.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.model.enums.RoleName;
import com.example.backend.system.account.repository.UserRepository;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.assignment.dto.AssignmentContracts.AssignmentReport;
import com.example.backend.system.assignment.dto.AssignmentContracts.AssignmentResponse;
import com.example.backend.system.assignment.dto.AssignmentContracts.AssignmentSubmissionResponse;
import com.example.backend.system.assignment.dto.AssignmentContracts.CompleteAssignmentRequest;
import com.example.backend.system.assignment.dto.AssignmentContracts.CreateAssignmentRequest;
import com.example.backend.system.assignment.dto.AssignmentContracts.SubmitPredictionRequest;
import com.example.backend.system.assignment.dto.AssignmentContracts.TeacherClassOption;
import com.example.backend.system.assignment.dto.AssignmentContracts.TeacherClassStudent;
import com.example.backend.system.assignment.model.entity.Assignment;
import com.example.backend.system.assignment.model.entity.AssignmentSubmission;
import com.example.backend.system.assignment.model.enums.AssignmentStatus;
import com.example.backend.system.assignment.model.enums.GradingStatus;
import com.example.backend.system.assignment.repository.AssignmentRepository;
import com.example.backend.system.assignment.repository.AssignmentSubmissionRepository;
import com.example.backend.system.library.model.entity.LibraryItem;
import com.example.backend.system.library.repository.LibraryItemRepository;
import com.example.backend.system.problem.model.entity.Specification;
import com.example.backend.system.school.model.entity.SchoolClass;
import com.example.backend.system.school.repository.ClassEnrollmentRepository;
import com.example.backend.system.school.repository.ClassTeacherAssignmentRepository;
import com.example.backend.system.simulation.dto.SimulationRequests;
import com.example.backend.system.simulation.dto.SimulationResponse;
import com.example.backend.system.simulation.model.enums.SimulationStatus;
import com.example.backend.system.simulation.service.SimulationService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class AssignmentService {
    private static final String NOT_ASSIGNED_TO_STUDENT = "Bài tập chưa được giao cho học sinh này";
    private static final String MEASUREMENT = "MEASUREMENT";
    private static final String EXPECTED_VALUE = "expectedValue";
    private static final String TOLERANCE = "tolerance";
    private static final String ANSWER_TEXT = "answerText";
    private static final String ESTIMATED_VALUE = "estimatedValue";
    private static final String ASSIGNMENT_NOT_FOUND = "Không tìm thấy bài tập";
    private final AssignmentRepository assignmentRepository;
    private final AssignmentSubmissionRepository submissionRepository;
    private final LibraryItemRepository libraryItemRepository;
    private final UserRepository userRepository;
    private final CurrentUserService currentUserService;
    private final SimulationService simulationService;
    private final ClassEnrollmentRepository classEnrollments;
    private final ClassTeacherAssignmentRepository classTeacherAssignments;
    private final com.example.backend.system.assignment.repository.AssignmentGradeChangeRepository gradeChanges;
    private final com.example.backend.system.school.repository.SchoolRepository schools;

    private static String activityType(JsonNode questions) {
        String value = questions == null ? "" : questions.path("activityType").asText("");
        return switch (value) {
            case MEASUREMENT, "PARAMETER_INVESTIGATION", "FREE_EXPLORATION" -> value;
            default -> "PREDICT_OBSERVE_EXPLAIN";
        };
    }

    private static boolean requiresPrediction(Assignment assignment) {
        return "PREDICT_OBSERVE_EXPLAIN".equals(activityType(assignment.getQuestions()));
    }

    private static double sampleSeries(SimulationResponse simulation, String source, double sampleTime) {
        String[] path = source.split("\\.", 2);
        if (path.length != 2) throw ApiException.badRequest("Nguồn chuỗi dữ liệu mô phỏng không hợp lệ");
        java.util.Map<String, java.util.List<Double>> group = switch (path[0]) {
            case "positions" -> simulation.positions();
            case "velocities" -> simulation.velocities();
            case "accelerations" -> simulation.accelerations();
            case "values" -> simulation.values();
            default -> null;
        };
        java.util.List<Double> values = group == null ? null : group.get(path[1]);
        java.util.List<Double> times = simulation.time();
        if ("timeline".equals(path[0])) {
            // Scenes built by the new pipeline keep their series only in the stored solver timeline.
            JsonNode frames = simulation.rawResult() == null ? null : simulation.rawResult().path("simulationSpec").path("solverTimeline").path("frames");
            times = new java.util.ArrayList<>();
            values = new java.util.ArrayList<>();
            if (frames != null && frames.isArray()) for (JsonNode frame : frames) {
                JsonNode value = frame.path("values").path(path[1]);
                if (!frame.path("t").isNumber() || !value.isNumber()) continue;
                times.add(frame.path("t").asDouble());
                values.add(value.asDouble());
            }
        }
        if (values == null || values.isEmpty() || times == null || times.size() != values.size()
                || sampleTime < times.getFirst() - 1e-3 || sampleTime > times.getLast() + 1e-3)
            throw ApiException.badRequest("Không có dữ liệu đo tại thời điểm đã chọn");
        // the form rounds to the millisecond, so an end of 7.4999… is asked for as 7.5
        sampleTime = Math.max(times.getFirst(), Math.min(times.getLast(), sampleTime));
        if (sampleTime <= times.getFirst()) return values.getFirst();
        for (int i = 1; i < times.size(); i++) {
            if (times.get(i) >= sampleTime) {
                double t0 = times.get(i - 1);
                double t1 = times.get(i);
                double v0 = values.get(i - 1);
                double v1 = values.get(i);
                return t1 == t0 ? v1 : v0 + (sampleTime - t0) / (t1 - t0) * (v1 - v0);
            }
        }
        return values.getLast();
    }

    @Transactional
    public AssignmentResponse create(CreateAssignmentRequest request) {
        User teacher = currentUserService.requireCurrentUser();
        if (teacher.getSchool() != null) lockSchool(teacher.getSchool().getId());
        if (request.questions() == null || !request.questions().path("prompt").isTextual()
                || request.questions().path("prompt").asText().isBlank())
            throw ApiException.badRequest("Vui lòng nhập câu hỏi bài tập");
        if (request.dueAt() != null && !request.dueAt().isAfter(Instant.now()))
            throw ApiException.badRequest("Hạn nộp phải sau thời điểm hiện tại");
        if (request.maxScore() != null && request.maxScore().signum() <= 0)
            throw ApiException.badRequest("Điểm tối đa phải lớn hơn 0");
        if (RoleName.STAFF.matches(teacher.getRole() == null ? null : teacher.getRole().getName())
                && request.classId() == null)
            throw ApiException.badRequest("Vui lòng chọn lớp trước khi giao bài");
        String activityType = activityType(request.questions());
        LibraryItem libraryItem = libraryItemRepository.findByIdAndOwnerIdAndActiveTrue(request.libraryItemId(), teacher.getId())
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy mục trong thư viện cá nhân"));
        Specification specification = libraryItem.getSpecification();
        if (libraryItem.getSimulation() == null || libraryItem.getSimulation().getStatus() != SimulationStatus.READY
                || !java.util.Set.of("PASSED", "FLAGGED").contains(specification.getValidationStatus()))
            throw ApiException.conflict("Chỉ có thể giao mô phỏng đã lưu và đã kiểm định");
        for (Integer studentId : request.studentIds()) {
            User student = userRepository.findById(studentId)
                    .orElseThrow(() -> ApiException.badRequest("Không tìm thấy học sinh: " + studentId));
            String role = student.getRole() == null ? "" : student.getRole().getName();
            if (!RoleName.STUDENT.matches(role)) {
                throw ApiException.badRequest("Tất cả người được giao bài phải có vai trò học sinh");
            }
            validateTeacherClassAccess(teacher, student);
        }
        SchoolClass targetClass = null;
        if (request.classId() != null) {
            if (classTeacherAssignments == null || classEnrollments == null
                    || (!RoleName.MANAGER.matches(teacher.getRole() == null ? null : teacher.getRole().getName())
                    && !classTeacherAssignments.existsBySchoolClassIdAndTeacherIdAndIsActiveTrue(request.classId(), teacher.getId())))
                throw ApiException.forbidden("Giáo viên chưa được phân công vào lớp đã chọn");
            targetClass = classTeacherAssignments.findByClassIdAndIsActiveTrue(request.classId()).stream()
                    .map(item -> item.getSchoolClass()).findFirst()
                    .orElseThrow(() -> ApiException.badRequest("Lớp đã chọn không còn hoạt động"));
            Set<Integer> classStudentIds = classEnrollments.findActiveStudentsByClassId(request.classId()).stream()
                    .map(item -> item.getStudent().getId()).collect(java.util.stream.Collectors.toSet());
            if (!classStudentIds.containsAll(request.studentIds()))
                throw ApiException.badRequest("Tất cả học sinh được chọn phải thuộc lớp đã chọn");
        }
        Assignment assignment = new Assignment();
        assignment.setLibraryItem(libraryItem);
        assignment.setSpecification(specification);
        assignment.setTeacher(teacher);
        assignment.setSchoolClass(targetClass);
        UUID assignedRunId = simulationService == null ? null : simulationService.latestRunId(libraryItem.getSimulation());
        assignment.setAssignedSimulationRunId(assignedRunId);
        assignment.setTitle(request.title().trim());
        assignment.setDescription(request.description());
        assignment.setQuestions(request.questions());
        // Teachers grade every submission themselves; a measurement keeps the simulation's value only as their reference.
        JsonNode gradingCriteria = request.gradingCriteria();
        if (MEASUREMENT.equals(activityType)) {
            JsonNode measurement = request.questions().path("measurement");
            String source = measurement.path("seriesSource").asText("");
            double sampleTime = measurement.path("sampleTime").asDouble(Double.NaN);
            double tolerance = measurement.path(TOLERANCE).asDouble(Double.NaN);
            if (source.isBlank() || !Double.isFinite(sampleTime) || !Double.isFinite(tolerance) || tolerance < 0)
                throw ApiException.badRequest("Bài tập đo lường cần có chuỗi dữ liệu, thời điểm đo và sai số cho phép không âm");
            SimulationResponse snapshot = simulationService.replay(libraryItem.getSimulation(), assignedRunId);
            double expected = sampleSeries(snapshot, source, sampleTime);
            ObjectNode derived = JsonNodeFactory.instance.objectNode();
            derived.put(EXPECTED_VALUE, expected);
            derived.put(TOLERANCE, tolerance);
            derived.put("seriesSource", source);
            derived.put("sampleTime", sampleTime);
            derived.put("unit", measurement.path("unit").asText(""));
            gradingCriteria = derived;
        } else if ("PARAMETER_INVESTIGATION".equals(activityType)) {
            String parameterKey = request.questions().path("investigation").path("parameterKey").asText("");
            SimulationResponse snapshot = simulationService.replay(libraryItem.getSimulation(), assignedRunId);
            if (parameterKey.isBlank() || snapshot.adjustableParams() == null || !snapshot.adjustableParams().containsKey(parameterKey))
                throw ApiException.badRequest("Không thể điều chỉnh tham số khảo sát trong mô phỏng này");
            gradingCriteria = null;
        }
        assignment.setGradingCriteria(gradingCriteria);
        assignment.setMaxScore(request.maxScore() == null || request.maxScore().signum() <= 0 ? BigDecimal.TEN : request.maxScore());
        assignment.setAutoGrade(false);
        assignment.setAssignedStudentIds(request.studentIds());
        assignment.setDueAt(request.dueAt());
        assignment.setAllowLateSubmission(!Boolean.FALSE.equals(request.allowLateSubmission()));
        assignment.setAssignedAt(Instant.now());
        return toResponse(assignmentRepository.save(assignment));
    }

    @Transactional
    public AssignmentResponse update(UUID id, com.example.backend.system.assignment.dto.AssignmentContracts.UpdateAssignmentRequest request) {
        User teacher = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(id)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        if (!canManageAssignment(teacher, assignment)) {
            throw ApiException.forbidden("Bạn không có quyền chỉnh sửa bài tập này");
        }
        lockAssignmentSchool(assignment);

        boolean hasActivity = submissionRepository.existsByAssignmentId(id);
        boolean dueChanged = !java.util.Objects.equals(request.dueAt(), assignment.getDueAt());
        if (dueChanged && request.dueAt() != null && !request.dueAt().isAfter(Instant.now())) {
            throw ApiException.badRequest("Hạn nộp phải sau thời điểm hiện tại");
        }

        if (hasActivity) {
            // Đã có học sinh bắt đầu/nộp bài: khóa đề bài, mô phỏng, hình thức hoạt động, thang điểm và không cho gỡ học sinh đã giao.
            UUID currentLibId = assignment.getLibraryItem() == null ? null : assignment.getLibraryItem().getId();
            if (request.libraryItemId() != null && !request.libraryItemId().equals(currentLibId)) {
                throw ApiException.conflict("Đã có học sinh bắt đầu làm bài, không thể đổi mô phỏng. Hãy tạo bản sao để giao đề mới.");
            }
            if (request.title() != null && !request.title().trim().equals(assignment.getTitle())) {
                throw ApiException.conflict("Đã có học sinh bắt đầu làm bài, không thể đổi tiêu đề. Hãy tạo bản sao để giao đề mới.");
            }
            if (request.questions() != null && !request.questions().equals(assignment.getQuestions())) {
                throw ApiException.conflict("Đã có học sinh bắt đầu làm bài, không thể sửa đề bài hoặc hình thức hoạt động. Hãy tạo bản sao để giao đề mới.");
            }
            if (request.maxScore() != null && assignment.getMaxScore() != null
                    && request.maxScore().compareTo(assignment.getMaxScore()) != 0) {
                throw ApiException.conflict("Đã có học sinh bắt đầu làm bài, không thể đổi thang điểm.");
            }
            if (request.studentIds() != null) {
                Set<Integer> currentIds = assignment.getAssignedStudentIds() == null ? Set.of() : assignment.getAssignedStudentIds();
                if (!request.studentIds().containsAll(currentIds)) {
                    throw ApiException.conflict("Đã có học sinh bắt đầu làm bài, chỉ có thể thêm học sinh mới.");
                }
                Set<Integer> added = new java.util.HashSet<>(request.studentIds());
                added.removeAll(currentIds);
                if (!added.isEmpty()) {
                    validateAssignedStudents(teacher, assignment.getSchoolClass(), added);
                    Set<Integer> merged = new java.util.HashSet<>(currentIds);
                    merged.addAll(added);
                    assignment.setAssignedStudentIds(merged);
                }
            }
        } else {
            // Chưa có học sinh nào bắt đầu/nộp bài: cho phép sửa toàn bộ.
            if (request.title() != null) {
                if (request.title().isBlank()) throw ApiException.badRequest("Vui lòng nhập tiêu đề bài tập");
                assignment.setTitle(request.title().trim());
            }
            if (request.maxScore() != null) {
                if (request.maxScore().signum() <= 0) throw ApiException.badRequest("Điểm tối đa phải lớn hơn 0");
                assignment.setMaxScore(request.maxScore());
            }
            LibraryItem libraryItem = assignment.getLibraryItem();
            UUID assignedRunId = assignment.getAssignedSimulationRunId();
            if (request.libraryItemId() != null
                    && (libraryItem == null || !request.libraryItemId().equals(libraryItem.getId()))) {
                libraryItem = libraryItemRepository.findByIdAndOwnerIdAndActiveTrue(request.libraryItemId(), teacher.getId())
                        .orElseThrow(() -> ApiException.notFound("Không tìm thấy mục trong thư viện cá nhân"));
                Specification specification = libraryItem.getSpecification();
                if (libraryItem.getSimulation() == null || libraryItem.getSimulation().getStatus() != SimulationStatus.READY
                        || !java.util.Set.of("PASSED", "FLAGGED").contains(specification.getValidationStatus())) {
                    throw ApiException.conflict("Chỉ có thể giao mô phỏng đã lưu và đã kiểm định");
                }
                assignedRunId = simulationService == null ? null : simulationService.latestRunId(libraryItem.getSimulation());
                assignment.setLibraryItem(libraryItem);
                assignment.setSpecification(specification);
                assignment.setAssignedSimulationRunId(assignedRunId);
            }
            if (request.questions() != null) {
                if (!request.questions().path("prompt").isTextual() || request.questions().path("prompt").asText().isBlank()) {
                    throw ApiException.badRequest("Vui lòng nhập câu hỏi bài tập");
                }
                String activityType = activityType(request.questions());
                JsonNode gradingCriteria = request.gradingCriteria();
                if (MEASUREMENT.equals(activityType)) {
                    JsonNode measurement = request.questions().path("measurement");
                    String source = measurement.path("seriesSource").asText("");
                    double sampleTime = measurement.path("sampleTime").asDouble(Double.NaN);
                    double tolerance = measurement.path(TOLERANCE).asDouble(Double.NaN);
                    if (source.isBlank() || !Double.isFinite(sampleTime) || !Double.isFinite(tolerance) || tolerance < 0) {
                        throw ApiException.badRequest("Bài tập đo lường cần có chuỗi dữ liệu, thời điểm đo và sai số cho phép không âm");
                    }
                    SimulationResponse snapshot = simulationService.replay(libraryItem.getSimulation(), assignedRunId);
                    double expected = sampleSeries(snapshot, source, sampleTime);
                    ObjectNode derived = JsonNodeFactory.instance.objectNode();
                    derived.put(EXPECTED_VALUE, expected);
                    derived.put(TOLERANCE, tolerance);
                    derived.put("seriesSource", source);
                    derived.put("sampleTime", sampleTime);
                    derived.put("unit", measurement.path("unit").asText(""));
                    gradingCriteria = derived;
                } else if ("PARAMETER_INVESTIGATION".equals(activityType)) {
                    String parameterKey = request.questions().path("investigation").path("parameterKey").asText("");
                    SimulationResponse snapshot = simulationService.replay(libraryItem.getSimulation(), assignedRunId);
                    if (parameterKey.isBlank() || snapshot.adjustableParams() == null || !snapshot.adjustableParams().containsKey(parameterKey)) {
                        throw ApiException.badRequest("Không thể điều chỉnh tham số khảo sát trong mô phỏng này");
                    }
                    gradingCriteria = null;
                }
                assignment.setQuestions(request.questions());
                assignment.setGradingCriteria(gradingCriteria);
            }
            if (request.studentIds() != null) {
                if (request.studentIds().isEmpty()) {
                    throw ApiException.badRequest("Chọn ít nhất một học sinh nhận bài");
                }
                validateAssignedStudents(teacher, assignment.getSchoolClass(), request.studentIds());
                assignment.setAssignedStudentIds(new java.util.HashSet<>(request.studentIds()));
            }
        }

        // Các trường an toàn cho phép sửa ở cả 2 trạng thái
        assignment.setDescription(request.description());
        assignment.setDueAt(request.dueAt());
        if (request.allowLateSubmission() != null) {
            assignment.setAllowLateSubmission(request.allowLateSubmission());
        }
        return toResponse(assignmentRepository.save(assignment));
    }

    private void validateAssignedStudents(User teacher, SchoolClass targetClass, Set<Integer> studentIds) {
        for (Integer studentId : studentIds) {
            User student = userRepository.findById(studentId)
                    .orElseThrow(() -> ApiException.badRequest("Không tìm thấy học sinh: " + studentId));
            String role = student.getRole() == null ? "" : student.getRole().getName();
            if (!RoleName.STUDENT.matches(role)) {
                throw ApiException.badRequest("Tất cả người được giao bài phải có vai trò học sinh");
            }
            validateTeacherClassAccess(teacher, student);
        }
        if (targetClass != null) {
            Set<Integer> classStudentIds = classEnrollments.findActiveStudentsByClassId(targetClass.getId()).stream()
                    .map(item -> item.getStudent().getId()).collect(java.util.stream.Collectors.toSet());
            if (!classStudentIds.containsAll(studentIds)) {
                throw ApiException.badRequest("Tất cả học sinh được chọn phải thuộc lớp đã chọn");
            }
        }
    }

    private void validateTeacherClassAccess(User teacher, User student) {
        if (classEnrollments == null || classTeacherAssignments == null)
            throw new IllegalStateException("Class authorization repositories are not configured");
        if (teacher.getRole() != null && RoleName.MANAGER.matches(teacher.getRole().getName())) return;
        if (teacher.getSchool() == null || student.getSchool() == null
                || !teacher.getSchool().getId().equals(student.getSchool().getId()))
            throw ApiException.forbidden("Giáo viên và học sinh phải thuộc cùng một trường");
        boolean assigned = classEnrollments.findActiveEnrollmentsByStudentId(student.getId()).stream()
                .filter(enrollment -> enrollment.getSchoolClass() != null
                        && enrollment.getSchoolClass().getSchool() != null
                        && teacher.getSchool().getId().equals(enrollment.getSchoolClass().getSchool().getId()))
                .anyMatch(enrollment -> classTeacherAssignments.existsBySchoolClassIdAndTeacherIdAndIsActiveTrue(
                        enrollment.getSchoolClass().getId(), teacher.getId()));
        if (!assigned) throw ApiException.forbidden("Giáo viên chưa được phân công vào lớp của học sinh");
    }

    /** Hand-in and grading counts for every assignment the teacher can see, read with one query for the dashboard. */
    @Transactional(readOnly = true)
    public List<com.example.backend.system.assignment.dto.AssignmentContracts.AssignmentProgress> progressForTeacher() {
        List<AssignmentResponse> visible = forTeacher();
        if (visible.isEmpty()) return List.of();
        java.util.Map<UUID, List<AssignmentSubmission>> byAssignment = submissionRepository
                .findByAssignmentIdIn(visible.stream().map(AssignmentResponse::id).toList()).stream()
                .collect(java.util.stream.Collectors.groupingBy(item -> item.getAssignment().getId()));
        return visible.stream().map(item -> {
            List<AssignmentSubmission> rows = byAssignment.getOrDefault(item.id(), List.of()).stream()
                    .filter(row -> item.studentIds().contains(row.getStudent().getId())).toList();
            int submitted = (int) rows.stream().filter(row -> row.getCompletedAt() != null).count();
            int awaiting = (int) rows.stream().filter(row -> row.getCompletedAt() != null && !row.isRetryAllowed()
                    && row.getGradingStatus() != GradingStatus.TEACHER_CONFIRMED && row.getGradingStatus() != GradingStatus.MISSED_DEADLINE).count();
            int confirmed = (int) rows.stream().filter(row -> row.getGradingStatus() == GradingStatus.TEACHER_CONFIRMED).count();
            return new com.example.backend.system.assignment.dto.AssignmentContracts.AssignmentProgress(
                    item.id(), item.studentIds().size(), submitted, awaiting, confirmed);
        }).toList();
    }

    @Transactional(readOnly = true)
    public List<AssignmentResponse> forTeacher() {
        User teacher = currentUserService.requireCurrentUser();
        if (!isTeachingStaff(teacher) && (teacher.getRole() == null || !RoleName.MANAGER.matches(teacher.getRole().getName())))
            throw ApiException.forbidden("Tài khoản không có quyền giảng dạy.");
        java.util.Map<UUID, Assignment> visible = new java.util.LinkedHashMap<>();
        assignmentRepository.findByTeacherIdOrderByCreatedAtDesc(teacher.getId()).forEach(item -> visible.put(item.getId(), item));
        // the teacher's active class links, already loaded here, answer "does this teacher teach the class" for every row
        Set<UUID> taughtClassIds = new java.util.HashSet<>();
        classTeacherAssignments.findActiveByTeacherId(teacher.getId()).forEach(link -> {
            SchoolClass classroom = link.getSchoolClass();
            taughtClassIds.add(classroom.getId());
            if (teacher.getSchool() != null && teacher.getSchool().getId().equals(classroom.getSchool().getId()))
                assignmentRepository.findBySchoolClassIdOrderByAssignedAtDesc(classroom.getId()).forEach(item -> visible.put(item.getId(), item));
        });
        return visible.values().stream().filter(item -> canManageAssignment(teacher, item, taughtClassIds::contains))
                .sorted(java.util.Comparator.comparing(Assignment::getAssignedAt).reversed())
                .map(item -> toResponse(item, teacher, null, true)).toList();
    }

    @Transactional(readOnly = true)
    public List<TeacherClassOption> classesForTeacher() {
        User teacher = currentUserService.requireCurrentUser();
        if (!isTeachingStaff(teacher)) throw ApiException.forbidden("Tài khoản không có quyền giảng dạy.");
        if (classTeacherAssignments == null || classEnrollments == null) return List.of();
        return classTeacherAssignments.findActiveByTeacherId(teacher.getId()).stream()
                .map(item -> item.getSchoolClass())
                .distinct()
                .filter(schoolClass -> teacher.getSchool() != null && teacher.getSchool().getId().equals(schoolClass.getSchool().getId()))
                .map(schoolClass -> new TeacherClassOption(schoolClass.getId(), schoolClass.getName(),
                        schoolClass.getGradeLevel(), schoolClass.getSchoolYear(), schoolClass.getSubject(),
                        classEnrollments.findActiveStudentsByClassId(schoolClass.getId()).stream()
                                .map(enrollment -> new TeacherClassStudent(enrollment.getStudent().getId(), enrollment.getStudent().getFullName(), enrollment.getStudent().getEmail(), enrollment.getStudent().getAvatarUrl()))
                                .toList()))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<AssignmentResponse> forStudent() {
        User student = currentUserService.requireCurrentUser();
        List<Assignment> assigned = assignmentRepository.findByAssignedStudentIdsContaining(student.getId());
        if (assigned.isEmpty()) return List.of();
        boolean viewerIsStudent = student.getRole() != null && RoleName.STUDENT.matches(student.getRole().getName());
        // the student's own submissions for all of them in one query, instead of one query per assignment
        java.util.Map<UUID, AssignmentSubmission> own = submissionRepository
                .findByStudentIdAndAssignmentIdIn(student.getId(), assigned.stream().map(Assignment::getId).toList()).stream()
                .collect(java.util.stream.Collectors.toMap(submission -> submission.getAssignment().getId(),
                        submission -> submission, (first, second) -> first));
        // A closed assignment stays visible to students who handed it in, so their score and feedback are not lost.
        return assigned.stream()
                .filter(item -> item.getStatus() == AssignmentStatus.ACTIVE
                        || own.containsKey(item.getId()) && own.get(item.getId()).getCompletedAt() != null
                        || AssignmentDeadlinePolicy.missed(item, own.get(item.getId()), Instant.now()))
                .map(item -> toResponse(item, student, viewerIsStudent ? own.get(item.getId()) : null,
                        canManageAssignment(student, item)))
                .toList();
    }

    @Transactional(readOnly = true, noRollbackFor = Exception.class)
    public SimulationResponse simulationForStudent(java.util.UUID assignmentId) {
        User student = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        if (!assignment.getAssignedStudentIds().contains(student.getId())) {
            throw ApiException.forbidden(NOT_ASSIGNED_TO_STUDENT);
        }
        if (requiresPrediction(assignment) && !submissionRepository.existsByAssignmentIdAndStudentId(assignmentId, student.getId())) {
            throw ApiException.forbidden("Vui lòng nộp dự đoán trước khi xem mô phỏng");
        }
        if (assignment.getLibraryItem() == null || assignment.getLibraryItem().getSimulation() == null) {
            throw ApiException.notFound("Không tìm thấy mô phỏng đã giao");
        }
        java.util.UUID runId = assignment.getAssignedSimulationRunId();
        if (runId == null) {
            // Legacy assignments predate the run snapshot column. Select the last
            // run available when the assignment was created instead of a later
            // teacher adjustment, preserving the best reproducible result.
            runId = simulationService.runIdAtOrBefore(
                    assignment.getLibraryItem().getSimulation(), assignment.getAssignedAt());
        }
        return simulationService.replay(assignment.getLibraryItem().getSimulation(), runId);
    }

    @Transactional(readOnly = true, noRollbackFor = Exception.class)
    public SimulationResponse adjustSimulationForStudent(java.util.UUID assignmentId,
                                                          SimulationRequests.Adjustment request) {
        User student = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        if (!assignment.getAssignedStudentIds().contains(student.getId())) {
            throw ApiException.forbidden(NOT_ASSIGNED_TO_STUDENT);
        }
        if (requiresPrediction(assignment) && !submissionRepository.existsByAssignmentIdAndStudentId(assignmentId, student.getId())) {
            throw ApiException.forbidden("Vui lòng nộp dự đoán trước khi điều chỉnh mô phỏng");
        }
        if (assignment.getLibraryItem() == null || assignment.getLibraryItem().getSimulation() == null) {
            throw ApiException.notFound("Không tìm thấy mô phỏng đã giao");
        }

        var simulation = assignment.getLibraryItem().getSimulation();
        if (request.simulationId() == null || !simulation.getId().equals(request.simulationId())) {
            throw ApiException.badRequest("Mô phỏng không thuộc bài tập này");
        }
        java.util.UUID runId = assignment.getAssignedSimulationRunId();
        if (runId == null) {
            runId = simulationService.runIdAtOrBefore(simulation, assignment.getAssignedAt());
        }
        return simulationService.previewAdjustment(simulation, runId, request.adjustableParams());
    }

    @Transactional
    public AssignmentSubmissionResponse submit(java.util.UUID assignmentId, SubmitPredictionRequest request) {
        User student = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        if (!assignment.getAssignedStudentIds().contains(student.getId())) {
            throw ApiException.forbidden(NOT_ASSIGNED_TO_STUDENT);
        }
        AssignmentSubmission submission = submissionRepository.findByAssignmentIdAndStudentId(assignmentId, student.getId()).orElse(null);
        if (assignment.getStatus() != com.example.backend.system.assignment.model.enums.AssignmentStatus.ACTIVE)
            throw ApiException.badRequest("Bài tập đã đóng, không nhận thêm bài làm.");
        AssignmentDeadlinePolicy.requireBeforeDeadline(assignment);
        JsonNode prediction = request.predictions();
        if (prediction == null || !prediction.path(ANSWER_TEXT).isTextual()
                || prediction.path(ANSWER_TEXT).asText().isBlank())
            throw ApiException.badRequest("Vui lòng nhập dự đoán");
        if (submission != null && !submission.isRetryAllowed())
            throw ApiException.conflict("Dự đoán đã được nộp");
        if (submission == null) submission = new AssignmentSubmission();
        submission.setAssignment(assignment);
        submission.setStudent(student);
        submission.setPredictions(request.predictions());
        submission.setSubmittedAt(Instant.now());
        submission.setCompletedAt(null);
        submission.setRetryAllowed(false);
        submission.setGradingStatus(com.example.backend.system.assignment.model.enums.GradingStatus.PENDING);
        submission.setScore(null); submission.setMaxScore(null); submission.setFeedback(null); submission.setGradedAt(null); submission.setGradedBy(null);
        return toSubmission(submissionRepository.save(submission));
    }

    @Transactional
    public AssignmentSubmissionResponse complete(java.util.UUID assignmentId, CompleteAssignmentRequest request) {
        User student = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        if (!assignment.getAssignedStudentIds().contains(student.getId()))
            throw ApiException.forbidden(NOT_ASSIGNED_TO_STUDENT);
        if (assignment.getStatus() != com.example.backend.system.assignment.model.enums.AssignmentStatus.ACTIVE)
            throw ApiException.badRequest("Bài tập đã đóng, không nhận thêm bài làm.");
        AssignmentDeadlinePolicy.requireBeforeDeadline(assignment);
        AssignmentSubmission submission = submissionRepository.findByAssignmentIdAndStudentId(assignmentId, student.getId()).orElse(null);
        if (submission == null && requiresPrediction(assignment))
            throw ApiException.badRequest("Vui lòng nộp dự đoán trước khi hoàn thành bài tập");
        if (submission == null) {
            submission = new AssignmentSubmission();
            submission.setAssignment(assignment);
            submission.setStudent(student);
            submission.setSubmittedAt(Instant.now());
            submission.setPredictions(JsonNodeFactory.instance.objectNode());
        }
        if (submission.getCompletedAt() != null && !submission.isRetryAllowed())
            throw ApiException.conflict("Bài tập đã được nộp");
        if (!(submission.getPredictions() instanceof ObjectNode prediction))
            throw ApiException.badRequest("Nội dung dự đoán không hợp lệ");
        // The prediction made before the simulation opened is the record of a predict-observe-explain
        // activity; completing the work must never replace it with the conclusion.
        boolean keepsPrediction = requiresPrediction(assignment) && prediction.path(ANSWER_TEXT).isTextual()
                && !prediction.path(ANSWER_TEXT).asText().isBlank();
        if (!keepsPrediction) {
            String answer = request.answerText() == null || request.answerText().isBlank()
                    ? request.conclusion().trim() : request.answerText().trim();
            prediction.put(ANSWER_TEXT, answer);
        }
        prediction.put("conclusion", request.conclusion().trim());
        if (request.estimatedValue() != null && Double.isFinite(request.estimatedValue()))
            prediction.put(ESTIMATED_VALUE, request.estimatedValue());
        if (MEASUREMENT.equals(activityType(assignment.getQuestions())) && !finiteNumber(prediction.path(ESTIMATED_VALUE)))
            throw ApiException.badRequest("Vui lòng nhập kết quả đo dạng số cho bài tập này");
        submission.setCompletedAt(Instant.now());
        submission.setRetryAllowed(false);
        submission.setGradingStatus(com.example.backend.system.assignment.model.enums.GradingStatus.PENDING);
        submission = submissionRepository.save(submission);
        return toSubmission(submission);
    }

    private static boolean finiteNumber(JsonNode value) {
        return value.isNumber() && Double.isFinite(value.asDouble());
    }

    @Transactional
    public AssignmentSubmissionResponse grade(java.util.UUID assignmentId, java.util.UUID submissionId,
                                               BigDecimal score, String feedback, boolean confirm) {
        return grade(assignmentId, submissionId, score, feedback, confirm, null);
    }

    @Transactional
    public AssignmentSubmissionResponse grade(java.util.UUID assignmentId, java.util.UUID submissionId,
                                               BigDecimal score, String feedback, boolean confirm, String reason) {
        User teacher = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        lockAssignmentSchool(assignment);
        if (!canManageAssignment(teacher, assignment))
            throw ApiException.forbidden("Bạn không có quyền chấm bài này. Sau bàn giao, giáo viên đang phụ trách lớp sẽ tiếp nhận.");
        AssignmentSubmission submission = submissionRepository.findByIdForUpdate(submissionId)
                .filter(item -> item.getAssignment().getId().equals(assignmentId))
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy bài nộp"));
        if (submission.getCompletedAt() == null)
            throw ApiException.badRequest("Học sinh chưa nộp bài tập này");
        BigDecimal assignmentMaxScore = assignment.getMaxScore();
        if (score == null || score.signum() < 0 || score.compareTo(assignmentMaxScore) > 0)
            throw ApiException.badRequest("Điểm phải từ 0 đến điểm tối đa của bài tập");
        String nextFeedback = feedback == null ? null : feedback.trim();
        if (confirm && submission.getGradingStatus() == GradingStatus.TEACHER_CONFIRMED && submission.getScore() != null
                && submission.getScore().compareTo(score) == 0 && java.util.Objects.equals(submission.getFeedback(), nextFeedback))
            return toSubmission(submission);
        requireGradeChangeReason(submission, reason);
        var change = captureGrade(submission, teacher, "GRADED", reason);
        submission.setScore(score); submission.setMaxScore(assignmentMaxScore); submission.setFeedback(feedback == null ? null : feedback.trim());
        submission.setGradingStatus(confirm ? com.example.backend.system.assignment.model.enums.GradingStatus.TEACHER_CONFIRMED : com.example.backend.system.assignment.model.enums.GradingStatus.AI_GRADED);
        submission.setGradedAt(Instant.now()); submission.setGradedBy(teacher); submission.setRetryAllowed(false);
        submission = submissionRepository.save(submission);
        saveGradeChange(change, submission);
        return toSubmission(submission);
    }

    @Transactional
    public AssignmentSubmissionResponse reopen(java.util.UUID assignmentId, java.util.UUID submissionId) {
        return reopen(assignmentId, submissionId, null);
    }

    @Transactional
    public AssignmentSubmissionResponse reopen(java.util.UUID assignmentId, java.util.UUID submissionId, String reason) {
        User teacher = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        lockAssignmentSchool(assignment);
        if (!canManageAssignment(teacher, assignment))
            throw ApiException.forbidden("Bạn không có quyền trả bài làm lại. Sau bàn giao, giáo viên đang phụ trách lớp sẽ tiếp nhận.");
        AssignmentSubmission submission = submissionRepository.findByIdForUpdate(submissionId)
                .filter(item -> item.getAssignment().getId().equals(assignmentId))
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy bài nộp"));
        if (assignment.getStatus() != AssignmentStatus.ACTIVE)
            throw ApiException.badRequest("Bài tập đã đóng. Hãy mở lại bài tập trước khi trả bài cho học sinh.");
        if (submission.getCompletedAt() == null)
            throw ApiException.badRequest("Học sinh chưa nộp bài này nên không thể trả lại.");
        requireGradeChangeReason(submission, reason);
        AssignmentDeadlinePolicy.requireBeforeDeadline(assignment);
        var change = captureGrade(submission, teacher, "REOPENED", reason);
        // The old grade belongs to the returned attempt; the new attempt is graded afresh.
        submission.setScore(null); submission.setMaxScore(null); submission.setGradedAt(null); submission.setGradedBy(null);
        submission.setRetryAllowed(true); submission.setGradingStatus(com.example.backend.system.assignment.model.enums.GradingStatus.RETURNED);
        submission.setCompletedAt(null);
        submission = submissionRepository.save(submission);
        saveGradeChange(change, submission);
        return toSubmission(submission);
    }

    /** Closing stops new work from students; reopening accepts it again. Grades already given are kept. */
    @Transactional
    public AssignmentResponse setStatus(java.util.UUID assignmentId, AssignmentStatus status) {
        User teacher = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        lockAssignmentSchool(assignment);
        if (!canManageAssignment(teacher, assignment))
            throw ApiException.forbidden("Bạn không có quyền đóng hoặc mở bài này. Sau bàn giao, giáo viên đang phụ trách lớp sẽ tiếp nhận.");
        assignment.setStatus(status);
        return toResponse(assignmentRepository.save(assignment));
    }

    @Transactional(readOnly = true)
    public List<AssignmentSubmissionResponse> submissions(java.util.UUID assignmentId) {
        User teacher = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        if (!canReadAssignment(teacher, assignment)) {
            throw ApiException.forbidden("Chỉ giáo viên mới được xem bài nộp");
        }
        var rows = submissionRepository.findByAssignmentIdOrderBySubmittedAtDesc(assignmentId);
        var response = new java.util.ArrayList<>(rows.stream().map(this::toSubmission).toList());
        if (AssignmentDeadlinePolicy.expired(assignment, Instant.now())) {
            Set<Integer> existing = rows.stream().map(row -> row.getStudent().getId()).collect(java.util.stream.Collectors.toSet());
            Set<Integer> missing = new java.util.HashSet<>(assignment.getAssignedStudentIds()); missing.removeAll(existing);
            userRepository.findAllById(missing).forEach(student -> response.add(new AssignmentSubmissionResponse(null, assignmentId,
                    student.getId(), student.getFullName(), JsonNodeFactory.instance.objectNode(), assignment.getDueAt(), null,
                    BigDecimal.ZERO, assignment.getMaxScore(), AssignmentDeadlinePolicy.FEEDBACK, GradingStatus.MISSED_DEADLINE,
                    assignment.getDueAt(), false, null, null, student.getAvatarUrl())));
        }
        return response;
    }

    @Transactional(readOnly = true)
    public byte[] exportGrades(UUID assignmentId) {
        User teacher = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        if (!isTeachingStaff(teacher) || teacher.isSuspendedReadOnly() || !canManageAssignment(teacher, assignment))
            throw ApiException.forbidden("Bạn chỉ được xuất điểm bài tập của lớp đang phụ trách.");
        var recipients = userRepository.findAllById(assignment.getAssignedStudentIds());
        var work = submissionRepository.findByAssignmentIdIn(List.of(assignmentId));
        return AssignmentGradeCsv.render(assignment, recipients, work, Instant.now());
    }

    @Transactional(readOnly = true)
    public AssignmentReport report(java.util.UUID assignmentId) {
        User teacher = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        if (!canReadAssignment(teacher, assignment))
            throw ApiException.forbidden("Chỉ giáo viên giao bài mới được xem báo cáo");
        List<AssignmentSubmission> rows = submissionRepository.findByAssignmentIdOrderBySubmittedAtDesc(assignmentId);
        List<AssignmentSubmission> completed = rows.stream().filter(row -> row.getCompletedAt() != null).toList();
        Set<Integer> completedIds = completed.stream().map(row -> row.getStudent().getId()).collect(java.util.stream.Collectors.toSet());
        long missed = AssignmentDeadlinePolicy.expired(assignment, Instant.now()) ? assignment.getAssignedStudentIds().stream().filter(id -> !completedIds.contains(id)).count() : 0;
        BigDecimal total = completed.stream().map(AssignmentSubmission::getScore).filter(java.util.Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add);
        long graded = completed.stream().filter(row -> row.getScore() != null).count() + missed;
        long confirmed = completed.stream().filter(row -> row.getGradingStatus() == GradingStatus.TEACHER_CONFIRMED).count();
        return new AssignmentReport(assignment.getAssignedStudentIds().size(), completed.size(),
                (long) assignment.getAssignedStudentIds().size() - completed.size(), graded, confirmed,
                AssignmentDeadlinePolicy.expired(assignment, Instant.now()) ? 0 : rows.stream().filter(AssignmentSubmission::isRetryAllowed).count(),
                graded == 0 ? null : total.divide(BigDecimal.valueOf(graded), 3, java.math.RoundingMode.HALF_UP), assignment.getMaxScore());
    }

    private AssignmentResponse toResponse(Assignment item) {
        User current = currentUserService.requireCurrentUser();
        AssignmentSubmission ownSubmission = current.getRole() != null && RoleName.STUDENT.matches(current.getRole().getName())
                ? submissionRepository.findByAssignmentIdAndStudentId(item.getId(), current.getId()).orElse(null) : null;
        return toResponse(item, current, ownSubmission, canManageAssignment(current, item));
    }

    /** {@code ownSubmission} is the viewer's own submission when the viewer is a student, otherwise null. */
    private AssignmentResponse toResponse(Assignment item, User current, AssignmentSubmission ownSubmission, boolean canManage) {
        boolean missed = AssignmentDeadlinePolicy.missed(item, ownSubmission, Instant.now());
        boolean predictionSubmitted = ownSubmission != null && ownSubmission.getGradingStatus() != GradingStatus.MISSED_DEADLINE;
        boolean isStudent = current.getRole() != null && RoleName.STUDENT.matches(current.getRole().getName());
        boolean hasStudentActivity = !isStudent && submissionRepository.existsByAssignmentId(item.getId());
        return new AssignmentResponse(item.getId(), item.getLibraryItem() == null ? null : item.getLibraryItem().getId(),
                item.getLibraryItem() == null ? null : item.getLibraryItem().getTitle(),
                item.getSchoolClass() == null ? null : item.getSchoolClass().getId(),
                item.getSchoolClass() == null ? null : item.getSchoolClass().getName(),
                item.getSchoolClass() == null ? null : item.getSchoolClass().getGradeLevel(),
                item.getSpecification().getId(), item.getAssignedSimulationRunId(), item.getTitle(), item.getDescription(),
                item.getQuestions(), item.getAssignedStudentIds() == null ? Set.of() : Set.copyOf(item.getAssignedStudentIds()),
                item.getStatus(), item.getAssignedAt(), item.getDueAt(),
                predictionSubmitted, ownSubmission != null && ownSubmission.getCompletedAt() != null,
                ownSubmission == null ? null : ownSubmission.getCompletedAt(),
                isStudent ? null : item.getGradingCriteria(), item.getMaxScore(), false,
                missed ? BigDecimal.ZERO : ownSubmission == null ? null : ownSubmission.getScore(), missed ? AssignmentDeadlinePolicy.FEEDBACK : ownSubmission == null ? null : ownSubmission.getFeedback(),
                missed ? GradingStatus.MISSED_DEADLINE : ownSubmission == null ? null : ownSubmission.getGradingStatus(), !missed && ownSubmission != null && ownSubmission.isRetryAllowed(),
                ownSubmission == null ? null : ownSubmission.getPredictions(), canManage,
                item.getTeacher().getId(), item.getTeacher().getFullName(), item.isAllowLateSubmission(), hasStudentActivity);
    }

    @Transactional(readOnly = true)
    public com.example.backend.common.dto.PageResponse<com.example.backend.system.assignment.dto.AssignmentContracts.GradeChangeResponse> gradeHistory(
            UUID assignmentId, UUID submissionId, int page, int size) {
        User actor = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        boolean schoolReader = actor.getRole() != null && RoleName.SCHOOL.matches(actor.getRole().getName())
                && actor.getSchool() != null && assignment.getSchoolClass() != null
                && actor.getSchool().getId().equals(assignment.getSchoolClass().getSchool().getId());
        if (actor.isSuspendedReadOnly() || (!schoolReader && !canReadAssignment(actor, assignment)))
            throw ApiException.forbidden("Bạn không có quyền xem lịch sử điểm của bài này.");
        submissionRepository.findById(submissionId).filter(item -> item.getAssignment().getId().equals(assignmentId))
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy bài nộp"));
        var request = com.example.backend.common.dto.PageResponse.request(page, size,
                org.springframework.data.domain.Sort.by("createdAt").descending().and(org.springframework.data.domain.Sort.by("id").descending()));
        return com.example.backend.common.dto.PageResponse.from(gradeChanges.findBySubmissionId(submissionId, request).map(item ->
                new com.example.backend.system.assignment.dto.AssignmentContracts.GradeChangeResponse(item.getId(), item.getCreatedAt(),
                        item.getActor() == null ? null : item.getActor().getId(), item.getActorName(), item.getEventType(),
                        item.getPreviousScore(), item.getNewScore(), item.getPreviousFeedback(), item.getNewFeedback(),
                        item.getPreviousStatus(), item.getNewStatus(), item.getPreviousGraderId(), item.getPreviousGraderName(),
                        item.getPreviousGradedAt(), item.getReason())));
    }

    private void lockSchool(UUID schoolId) {
        schools.findByIdForUpdate(schoolId).orElseThrow(() -> ApiException.notFound("Không tìm thấy trường."));
    }

    private void lockAssignmentSchool(Assignment assignment) {
        if (assignment.getSchoolClass() != null) lockSchool(assignment.getSchoolClass().getSchool().getId());
    }

    private static void requireGradeChangeReason(AssignmentSubmission submission, String reason) {
        if (reason != null && reason.length() > 2000) throw ApiException.badRequest("Lý do tối đa 2000 ký tự.");
        if (submission.getGradingStatus() == GradingStatus.TEACHER_CONFIRMED && (reason == null || reason.isBlank()))
            throw ApiException.badRequest("Vui lòng nhập lý do khi thay đổi điểm hoặc trả lại bài đã xác nhận.");
    }

    private com.example.backend.system.assignment.model.entity.AssignmentGradeChange captureGrade(
            AssignmentSubmission submission, User actor, String eventType, String reason) {
        var change = new com.example.backend.system.assignment.model.entity.AssignmentGradeChange();
        change.setSubmission(submission); change.setActor(actor);
        change.setActorName(actor == null ? "Hệ thống" : actor.getFullName()); change.setEventType(eventType);
        change.setPreviousScore(submission.getScore()); change.setPreviousFeedback(submission.getFeedback());
        change.setPreviousStatus(submission.getGradingStatus() == null ? null : submission.getGradingStatus().name());
        change.setPreviousGradedAt(submission.getGradedAt());
        if (submission.getGradedBy() != null) {
            change.setPreviousGraderId(submission.getGradedBy().getId());
            change.setPreviousGraderName(submission.getGradedBy().getFullName());
        }
        change.setReason(reason == null || reason.isBlank() ? null : reason.trim());
        return change;
    }

    private void saveGradeChange(com.example.backend.system.assignment.model.entity.AssignmentGradeChange change, AssignmentSubmission submission) {
        change.setSubmission(submission); change.setNewScore(submission.getScore()); change.setNewFeedback(submission.getFeedback());
        change.setNewStatus(submission.getGradingStatus() == null ? null : submission.getGradingStatus().name());
        gradeChanges.save(change);
    }

    private boolean canReadAssignment(User actor, Assignment assignment) {
        return canManageAssignment(actor, assignment);
    }

    private boolean canManageAssignment(User actor, Assignment assignment) {
        return canManageAssignment(actor, assignment, classId ->
                classTeacherAssignments.existsBySchoolClassIdAndTeacherIdAndIsActiveTrue(classId, actor.getId()));
    }

    /** {@code teachesClass} tells whether the actor holds an active teaching link to a class. */
    private boolean canManageAssignment(User actor, Assignment assignment, java.util.function.Predicate<UUID> teachesClass) {
        if (actor.getRole() != null && RoleName.MANAGER.matches(actor.getRole().getName())) return true;
        if (!isTeachingStaff(actor)) return false;
        SchoolClass classroom = assignment.getSchoolClass();
        if (classroom == null) return assignment.getTeacher().getId().equals(actor.getId());
        return Boolean.TRUE.equals(classroom.getIsActive()) && actor.getSchool() != null
                && actor.getSchool().getId().equals(classroom.getSchool().getId())
                && teachesClass.test(classroom.getId());
    }

    private static boolean isTeachingStaff(User actor) {
        return Boolean.TRUE.equals(actor.getActive()) && actor.getRole() != null && RoleName.STAFF.matches(actor.getRole().getName())
                && actor.hasPermission(com.example.backend.system.account.model.enums.PermissionCode.TEACH);
    }

    private AssignmentSubmissionResponse toSubmission(AssignmentSubmission item) {
        boolean missed = AssignmentDeadlinePolicy.missed(item.getAssignment(), item, Instant.now());
        return new AssignmentSubmissionResponse(item.getId(), item.getAssignment().getId(), item.getStudent().getId(),
                item.getStudent().getFullName(), item.getPredictions(), item.getSubmittedAt(), item.getCompletedAt(), missed ? BigDecimal.ZERO : item.getScore(), item.getMaxScore() == null ? item.getAssignment().getMaxScore() : item.getMaxScore(),
                missed ? AssignmentDeadlinePolicy.FEEDBACK : item.getFeedback(), missed ? GradingStatus.MISSED_DEADLINE : item.getGradingStatus(), item.getGradedAt(), !missed && item.isRetryAllowed(),
                item.getGradedBy() == null ? null : item.getGradedBy().getId(),
                item.getGradedBy() == null ? null : item.getGradedBy().getFullName(), item.getStudent().getAvatarUrl());
    }
}
