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
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(AssignmentService.class);
    private static final String ACTIVITY_PARAMETER_INVESTIGATION = "PARAMETER_INVESTIGATION";
    private static final String KEY_PROMPT = "prompt";
    private static final String KEY_SERIES_SOURCE = "seriesSource";
    private static final String KEY_SAMPLE_TIME = "sampleTime";
    private static final String SUBMISSION_NOT_FOUND = "Không tìm thấy bài nộp";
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
    private final StudentActionLogService actionLogs;
    private AssignmentPersonalization personalization;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void setPersonalization(AssignmentPersonalization personalization) {
        this.personalization = personalization;
    }

    private AssignmentPersonalization personalization() {
        if (personalization == null) throw ApiException.badRequest("Chưa hỗ trợ đề riêng cho từng học sinh.");
        return personalization;
    }

    /** The stored result of the run students get: where the sliders and the signed plan of a saved scene live. */
    private JsonNode savedResult(LibraryItem libraryItem, UUID runId) {
        return simulationService.replay(libraryItem.getSimulation(), runId).rawResult();
    }

    /**
     * Teacher-only check of the per-student versions before sending: validates them and solves every answer, stores
     * nothing.
     */
    @Transactional(readOnly = true, noRollbackFor = Exception.class)
    public JsonNode previewPersonalization(com.example.backend.system.assignment.dto.AssignmentContracts.PersonalPreviewRequest request) {
        User teacher = currentUserService.requireCurrentUser();
        LibraryItem libraryItem = ownAssignableItem(request.libraryItemId(), teacher);
        requireStudents(teacher, request.studentIds());
        UUID runId = simulationService.latestRunId(libraryItem.getSimulation());
        return personalization().build(request.personalization(), activityType(request.questions()), request.questions(),
                savedResult(libraryItem, runId), request.studentIds());
    }

    private static String activityType(JsonNode questions) {
        String value = questions == null ? "" : questions.path("activityType").asText("");
        return switch (value) {
            case MEASUREMENT, ACTIVITY_PARAMETER_INVESTIGATION, "FREE_EXPLORATION" -> value;
            default -> "PREDICT_OBSERVE_EXPLAIN";
        };
    }

    /**
     * Whether the simulation of a predict-observe-explain task is open to the student: after they sent a prediction
     * (the zero the deadline settlement writes is not one), or once a strict deadline has closed the task, when
     * nothing can be handed in any more and watching gives nothing away.
     */
    private boolean predicted(Assignment assignment, Integer studentId) {
        if (AssignmentDeadlinePolicy.expired(assignment, Instant.now())) return true;
        return submissionRepository.findByAssignmentIdAndStudentId(assignment.getId(), studentId)
                .map(work -> work.getPredictions() != null && work.getPredictions().path(ANSWER_TEXT).isTextual()
                        && !work.getPredictions().path(ANSWER_TEXT).asText().isBlank())
                .orElse(false);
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
        java.util.List<Double> grouped = group == null ? null : group.get(path[1]);
        Series series = "timeline".equals(path[0]) ? timelineSeries(simulation, path[1]) : new Series(simulation.time(), grouped);
        java.util.List<Double> times = series.times();
        java.util.List<Double> values = series.values();
        if (values == null || values.isEmpty() || times == null || times.size() != values.size()
                || sampleTime < times.getFirst() - 1e-3 || sampleTime > times.getLast() + 1e-3)
            throw ApiException.badRequest("Không có dữ liệu đo tại thời điểm đã chọn");
        // the form rounds to the millisecond, so an end of 7.4999… is asked for as 7.5
        return interpolate(times, values, Math.max(times.getFirst(), Math.min(times.getLast(), sampleTime)));
    }

    private record Series(java.util.List<Double> times, java.util.List<Double> values) { }

    /** Scenes built by the new pipeline keep their series only in the stored solver timeline. */
    private static Series timelineSeries(SimulationResponse simulation, String key) {
        JsonNode frames = simulation.rawResult() == null ? null : simulation.rawResult().path("simulationSpec").path("solverTimeline").path("frames");
        java.util.List<Double> times = new java.util.ArrayList<>();
        java.util.List<Double> values = new java.util.ArrayList<>();
        if (frames == null || !frames.isArray()) return new Series(times, values);
        for (JsonNode frame : frames) {
            JsonNode value = frame.path("values").path(key);
            if (frame.path("t").isNumber() && value.isNumber()) {
                times.add(frame.path("t").asDouble());
                values.add(value.asDouble());
            }
        }
        return new Series(times, values);
    }

    /** The value at the sample time, linear between the two samples around it (the time is within the series). */
    private static double interpolate(java.util.List<Double> times, java.util.List<Double> values, double sampleTime) {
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

    /** The last assignments given, by the key their form sent: a form sent again because the answer was lost gives the work once. */
    private final java.util.Map<String, UUID> givenByKey = java.util.Collections.synchronizedMap(new java.util.LinkedHashMap<>() {
        @Override protected boolean removeEldestEntry(java.util.Map.Entry<String, UUID> eldest) { return size() > 500; }
    });

    @Transactional
    public AssignmentResponse create(CreateAssignmentRequest request) {
        return create(request, null);
    }

    @Transactional
    public AssignmentResponse create(CreateAssignmentRequest request, String sendingKey) {
        User teacher = currentUserService.requireCurrentUser();
        if (request.questions() == null) throw ApiException.badRequest("Vui lòng nhập câu hỏi bài tập");
        requirePrompt(request.questions());
        requireComingDeadline(request.dueAt());
        if (request.maxScore() != null && request.maxScore().signum() <= 0)
            throw ApiException.badRequest("Điểm tối đa phải lớn hơn 0");
        if (RoleName.STAFF.matches(teacher.getRole() == null ? null : teacher.getRole().getName())
                && request.classId() == null)
            throw ApiException.badRequest("Vui lòng chọn lớp trước khi giao bài");
        LibraryItem libraryItem = ownAssignableItem(request.libraryItemId(), teacher);
        Specification specification = libraryItem.getSpecification();
        requireStudents(teacher, request.studentIds());
        UUID assignedRunId = simulationService == null ? null : simulationService.latestRunId(libraryItem.getSimulation());
        // solving a version for everyone in the class takes seconds, so it is done before the school is locked: grading
        // and every other change of the school's work wait for that lock
        JsonNode gradingCriteria = gradingCriteriaFor(request.questions(), request.gradingCriteria(), libraryItem, assignedRunId);
        JsonNode versions = AssignmentPersonalization.requested(request.personalization())
                ? personalization().build(request.personalization(), activityType(request.questions()), request.questions(),
                        savedResult(libraryItem, assignedRunId), request.studentIds()) : null;
        if (teacher.getSchool() != null) lockSchool(teacher.getSchool().getId());
        String key = sendingKey == null || sendingKey.isBlank() || sendingKey.length() > 80 ? null : teacher.getId() + " " + sendingKey;
        if (key != null && givenByKey.get(key) instanceof UUID given) {
            Assignment already = assignmentRepository.findById(given).orElse(null);
            if (already != null) return toResponse(already);
        }
        SchoolClass targetClass = request.classId() == null ? null : targetClass(teacher, request.classId(), request.studentIds());
        Assignment assignment = new Assignment();
        assignment.setLibraryItem(libraryItem);
        assignment.setSpecification(specification);
        assignment.setTeacher(teacher);
        assignment.setSchoolClass(targetClass);
        assignment.setAssignedSimulationRunId(assignedRunId);
        assignment.setTitle(request.title().trim());
        assignment.setDescription(request.description());
        assignment.setQuestions(request.questions());
        assignment.setGradingCriteria(gradingCriteria);
        assignment.setParameterTemplate(versions);
        assignment.setMaxScore(request.maxScore() == null || request.maxScore().signum() <= 0 ? BigDecimal.TEN : request.maxScore());
        assignment.setAutoGrade(false);
        assignment.setAssignedStudentIds(request.studentIds());
        assignment.setDueAt(request.dueAt());
        assignment.setAllowLateSubmission(!Boolean.FALSE.equals(request.allowLateSubmission()));
        assignment.setAssignedAt(Instant.now());
        Assignment saved = assignmentRepository.save(assignment);
        if (key != null) givenByKey.put(key, saved.getId());
        ObjectNode event = JsonNodeFactory.instance.objectNode();
        event.put("recipients", saved.getAssignedStudentIds().size());
        if (saved.getDueAt() != null) event.put("dueAt", saved.getDueAt().toString());
        recordTimeline(saved, null, teacher, "ASSIGNMENT_ASSIGNED", event);
        return toResponse(saved);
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
        boolean lateChanged = request.allowLateSubmission() != null
                && request.allowLateSubmission() != assignment.isAllowLateSubmission();
        boolean enablesLateSubmission = lateChanged && Boolean.TRUE.equals(request.allowLateSubmission());
        if (dueChanged) requireComingDeadline(request.dueAt());

        JsonNode questionsBefore = assignment.getQuestions();
        Set<Integer> studentsBefore = Set.copyOf(assignment.getAssignedStudentIds());
        if (hasActivity) applyLockedChanges(teacher, assignment, request);
        else applyFullChanges(teacher, assignment, request);
        // the versions follow only a changed task or class list; a new due date leaves them as they are
        boolean versionsStale = !java.util.Objects.equals(questionsBefore, assignment.getQuestions())
                || !studentsBefore.equals(Set.copyOf(assignment.getAssignedStudentIds()));
        if (request.personalization() != null || versionsStale)
            refreshPersonalization(assignment, request.personalization(), hasActivity);

        // Các trường an toàn cho phép sửa ở cả 2 trạng thái
        assignment.setDescription(request.description());
        assignment.setDueAt(request.dueAt());
        if (request.allowLateSubmission() != null) {
            assignment.setAllowLateSubmission(request.allowLateSubmission());
        }
        Assignment saved = assignmentRepository.save(assignment);
        if (dueChanged || enablesLateSubmission) restoreMissedSubmissions(saved.getId());
        // the timeline says what changed, and only that
        ObjectNode event = JsonNodeFactory.instance.objectNode();
        if (dueChanged) event.put("dueAt", saved.getDueAt() == null ? null : saved.getDueAt().toString());
        if (lateChanged) event.put("allowLateSubmission", saved.isAllowLateSubmission());
        long added = saved.getAssignedStudentIds().stream().filter(student -> !studentsBefore.contains(student)).count();
        if (added > 0) event.put("addedRecipients", added);
        if (!event.isEmpty()) recordTimeline(saved, null, teacher, "ASSIGNMENT_UPDATED", event);
        return toResponse(saved);
    }

    /**
     * A later/unlimited deadline or newly allowed late hand-ins gives only students who missed the old strict deadline
     * another chance. Submitted work and teacher grades use other statuses and are deliberately left untouched. Work the
     * teacher had handed back when the deadline passed (it already holds a conclusion) waits to be redone again.
     */
    void restoreMissedSubmissions(UUID assignmentId) {
        List<AssignmentSubmission> missed = submissionRepository.findByAssignmentIdAndGradingStatus(
                assignmentId, GradingStatus.MISSED_DEADLINE);
        List<AssignmentSubmission> started = new java.util.ArrayList<>();
        for (AssignmentSubmission submission : missed) {
            if (submission.getCompletedAt() != null) {
                continue;
            }
            JsonNode predictions = submission.getPredictions();
            boolean hasStarted = predictions != null && predictions.size() > 0;
            if (!hasStarted) {
                submissionRepository.delete(submission);
                continue;
            }
            submission.setScore(null);
            submission.setMaxScore(null);
            submission.setFeedback(null);
            boolean handedBack = predictions.path("conclusion").isTextual();
            submission.setGradingStatus(handedBack ? GradingStatus.RETURNED : GradingStatus.PENDING);
            submission.setGradedAt(null);
            submission.setGradedBy(null);
            submission.setRetryAllowed(handedBack);
            started.add(submission);
        }
        if (!started.isEmpty()) submissionRepository.saveAll(started);
    }

    private static void requirePrompt(JsonNode questions) {
        if (!questions.path(KEY_PROMPT).isTextual() || questions.path(KEY_PROMPT).asText().isBlank())
            throw ApiException.badRequest("Vui lòng nhập câu hỏi bài tập");
        if (questions.path(KEY_PROMPT).asText().length() > 4000) throw ApiException.badRequest("Câu hỏi bài tập tối đa 4000 ký tự.");
    }

    /** One of the teacher's own library items whose simulation is saved and has passed (or been flagged by) validation. */
    private LibraryItem ownAssignableItem(UUID libraryItemId, User teacher) {
        LibraryItem libraryItem = libraryItemRepository.findByIdAndOwnerIdAndActiveTrue(libraryItemId, teacher.getId())
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy mục trong thư viện cá nhân"));
        if (libraryItem.getSimulation() == null || libraryItem.getSimulation().getStatus() != SimulationStatus.READY
                || !java.util.Set.of("PASSED", "FLAGGED").contains(libraryItem.getSpecification().getValidationStatus()))
            throw ApiException.conflict("Chỉ có thể giao mô phỏng đã lưu và đã kiểm định");
        return libraryItem;
    }

    /** Everyone chosen is a student the teacher teaches now (a manager may choose any student), checked together. */
    private void requireStudents(User teacher, Set<Integer> studentIds) {
        if (studentIds == null || studentIds.isEmpty()) return;
        java.util.Map<Integer, UserRepository.Recipient> found = new java.util.HashMap<>();
        userRepository.findRecipients(studentIds).forEach(person -> found.put(person.getId(), person));
        for (Integer studentId : studentIds) {
            UserRepository.Recipient student = found.get(studentId);
            if (student == null) throw ApiException.badRequest("Không tìm thấy học sinh: " + studentId);
            if (!RoleName.STUDENT.matches(student.getRole()))
                throw ApiException.badRequest("Tất cả người được giao bài phải có vai trò học sinh");
        }
        if (teacher.getRole() != null && RoleName.MANAGER.matches(teacher.getRole().getName())) return;
        UUID school = teacher.getSchool() == null ? null : teacher.getSchool().getId();
        if (school == null || found.values().stream().anyMatch(student -> !school.equals(student.getSchoolId())))
            throw ApiException.forbidden("Giáo viên và học sinh phải thuộc cùng một trường");
        if (!classEnrollments.findTaughtStudentIds(teacher.getId(), school, studentIds).containsAll(studentIds))
            throw ApiException.forbidden("Giáo viên chưa được phân công vào lớp của học sinh");
    }

    /** The chosen class: the teacher (or a manager) must teach it, and every chosen student must be enrolled in it. */
    private SchoolClass targetClass(User teacher, UUID classId, Set<Integer> studentIds) {
        if (classTeacherAssignments == null || classEnrollments == null
                || (!RoleName.MANAGER.matches(teacher.getRole() == null ? null : teacher.getRole().getName())
                && !classTeacherAssignments.existsBySchoolClassIdAndTeacherIdAndIsActiveTrue(classId, teacher.getId())))
            throw ApiException.forbidden("Giáo viên chưa được phân công vào lớp đã chọn");
        SchoolClass targetClass = classTeacherAssignments.findByClassIdAndIsActiveTrue(classId).stream()
                .map(item -> item.getSchoolClass()).findFirst()
                .orElseThrow(() -> ApiException.badRequest("Lớp đã chọn không còn hoạt động"));
        if (!classEnrollments.findActiveStudentIdsByClassId(classId).containsAll(studentIds))
            throw ApiException.badRequest("Tất cả học sinh được chọn phải thuộc lớp đã chọn");
        return targetClass;
    }

    /**
     * Teachers grade every submission themselves; a measurement keeps the simulation's value only as their reference,
     * and a parameter investigation needs a parameter the simulation lets students adjust.
     */
    private JsonNode gradingCriteriaFor(JsonNode questions, JsonNode requested, LibraryItem libraryItem, UUID assignedRunId) {
        String activityType = activityType(questions);
        if (MEASUREMENT.equals(activityType)) {
            JsonNode measurement = questions.path("measurement");
            String source = measurement.path(KEY_SERIES_SOURCE).asText("");
            double sampleTime = measurement.path(KEY_SAMPLE_TIME).asDouble(Double.NaN);
            double tolerance = measurement.path(TOLERANCE).asDouble(Double.NaN);
            if (source.isBlank() || !Double.isFinite(sampleTime) || !Double.isFinite(tolerance) || tolerance < 0)
                throw ApiException.badRequest("Bài tập đo lường cần có chuỗi dữ liệu, thời điểm đo và sai số cho phép không âm");
            SimulationResponse snapshot = simulationService.replay(libraryItem.getSimulation(), assignedRunId);
            double expected = sampleSeries(snapshot, source, sampleTime);
            ObjectNode derived = JsonNodeFactory.instance.objectNode();
            derived.put(EXPECTED_VALUE, expected);
            derived.put(TOLERANCE, tolerance);
            derived.put(KEY_SERIES_SOURCE, source);
            derived.put(KEY_SAMPLE_TIME, sampleTime);
            derived.put("unit", measurement.path("unit").asText(""));
            return derived;
        }
        if (ACTIVITY_PARAMETER_INVESTIGATION.equals(activityType)) {
            String parameterKey = questions.path("investigation").path("parameterKey").asText("");
            SimulationResponse snapshot = simulationService.replay(libraryItem.getSimulation(), assignedRunId);
            boolean adjustable = snapshot.adjustableParams() != null && snapshot.adjustableParams().containsKey(parameterKey);
            boolean sceneSlider = snapshot.rawResult() != null && java.util.stream.StreamSupport.stream(snapshot.rawResult().path("parameters").spliterator(), false)
                    .anyMatch(parameter -> parameterKey.equals(parameter.path("name").asText()));
            if (parameterKey.isBlank() || !(adjustable || sceneSlider))
                throw ApiException.badRequest("Không thể điều chỉnh tham số khảo sát trong mô phỏng này");
            return null;
        }
        return requested;
    }

    /**
     * New per-student versions when the teacher sends them (only before anyone started), otherwise the current ones
     * follow the assignment: kept for its students, drawn for students added later, answers solved again.
     */
    private void refreshPersonalization(Assignment assignment, JsonNode requested, boolean hasActivity) {
        if (requested != null && !requested.isNull()) {
            if (hasActivity) throw ApiException.conflict("Đã có học sinh bắt đầu làm bài, không thể đổi đề riêng của từng học sinh.");
            assignment.setParameterTemplate(AssignmentPersonalization.requested(requested)
                    ? personalization().build(requested, activityType(assignment.getQuestions()), assignment.getQuestions(),
                            savedResult(assignment.getLibraryItem(), assignment.getAssignedSimulationRunId()), assignment.getAssignedStudentIds())
                    : null);
            return;
        }
        if (assignment.getParameterTemplate() == null || assignment.getParameterTemplate().isNull()) return;
        assignment.setParameterTemplate(personalization().rebuild(assignment.getParameterTemplate(), activityType(assignment.getQuestions()),
                assignment.getQuestions(), savedResult(assignment.getLibraryItem(), assignment.getAssignedSimulationRunId()), assignment.getAssignedStudentIds()));
    }

    /** Students have started: the task, simulation, activity and scale stay; students can only be added. */
    private void applyLockedChanges(User teacher, Assignment assignment, com.example.backend.system.assignment.dto.AssignmentContracts.UpdateAssignmentRequest request) {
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
        if (request.studentIds() != null) addStudents(teacher, assignment, request.studentIds());
    }

    private void addStudents(User teacher, Assignment assignment, Set<Integer> requested) {
        Set<Integer> currentIds = assignment.getAssignedStudentIds() == null ? Set.of() : assignment.getAssignedStudentIds();
        if (!requested.containsAll(currentIds)) {
            throw ApiException.conflict("Đã có học sinh bắt đầu làm bài, chỉ có thể thêm học sinh mới.");
        }
        Set<Integer> added = new java.util.HashSet<>(requested);
        added.removeAll(currentIds);
        if (!added.isEmpty()) {
            validateAssignedStudents(teacher, assignment.getSchoolClass(), added);
            Set<Integer> merged = new java.util.HashSet<>(currentIds);
            merged.addAll(added);
            assignment.setAssignedStudentIds(merged);
        }
    }

    /** No student has started yet: every part of the assignment may change. */
    private void applyFullChanges(User teacher, Assignment assignment, com.example.backend.system.assignment.dto.AssignmentContracts.UpdateAssignmentRequest request) {
        if (request.title() != null) {
            if (request.title().isBlank()) throw ApiException.badRequest("Vui lòng nhập tiêu đề bài tập");
            assignment.setTitle(request.title().trim());
        }
        if (request.maxScore() != null) {
            if (request.maxScore().signum() <= 0) throw ApiException.badRequest("Điểm tối đa phải lớn hơn 0");
            assignment.setMaxScore(request.maxScore());
        }
        LibraryItem libraryItem = assignment.getLibraryItem();
        if (request.libraryItemId() != null
                && (libraryItem == null || !request.libraryItemId().equals(libraryItem.getId()))) {
            libraryItem = ownAssignableItem(request.libraryItemId(), teacher);
            assignment.setLibraryItem(libraryItem);
            assignment.setSpecification(libraryItem.getSpecification());
            assignment.setAssignedSimulationRunId(simulationService == null ? null : simulationService.latestRunId(libraryItem.getSimulation()));
        }
        if (request.questions() != null) {
            requirePrompt(request.questions());
            JsonNode gradingCriteria = gradingCriteriaFor(request.questions(), request.gradingCriteria(), libraryItem, assignment.getAssignedSimulationRunId());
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

    private void validateAssignedStudents(User teacher, SchoolClass targetClass, Set<Integer> studentIds) {
        requireStudents(teacher, studentIds);
        if (targetClass != null && !classEnrollments.findActiveStudentIdsByClassId(targetClass.getId()).containsAll(studentIds))
            throw ApiException.badRequest("Tất cả học sinh được chọn phải thuộc lớp đã chọn");
    }

    /** Hand-in and grading counts for every assignment the teacher can see, read with one query for the dashboard. */
    @Transactional(readOnly = true)
    public List<com.example.backend.system.assignment.dto.AssignmentContracts.AssignmentProgress> progressForTeacher() {
        List<UUID> visible = managedAssignments(currentUserService.requireCurrentUser()).stream().map(Assignment::getId).toList();
        if (visible.isEmpty()) return List.of();
        java.util.Map<UUID, Long> recipients = assignmentRepository.countRecipients(visible).stream().collect(java.util.stream.Collectors.toMap(
                AssignmentRepository.RecipientCount::getAssignmentId, AssignmentRepository.RecipientCount::getTotal));
        java.util.Map<UUID, AssignmentSubmissionRepository.AssignmentCount> counts = submissionRepository.countByAssignmentIds(visible).stream()
                .collect(java.util.stream.Collectors.toMap(AssignmentSubmissionRepository.AssignmentCount::getAssignmentId, item -> item));
        return visible.stream().map(id -> {
            AssignmentSubmissionRepository.AssignmentCount done = counts.get(id);
            int given = recipients.getOrDefault(id, 0L).intValue();
            return done == null ? new com.example.backend.system.assignment.dto.AssignmentContracts.AssignmentProgress(id, given, 0, 0, 0)
                    : new com.example.backend.system.assignment.dto.AssignmentContracts.AssignmentProgress(
                            id, given, (int) done.getSubmitted(), (int) done.getAwaiting(), (int) done.getConfirmed());
        }).toList();
    }

    @Transactional(readOnly = true)
    public List<AssignmentResponse> forTeacher() {
        return teacherAssignments();
    }

    private List<AssignmentResponse> teacherAssignments() {
        User teacher = currentUserService.requireCurrentUser();
        List<Assignment> managed = managedAssignments(teacher);
        if (managed.isEmpty()) return List.of();
        Set<UUID> started = submissionRepository.findStartedAssignmentIds(managed.stream().map(Assignment::getId).toList());
        return managed.stream().map(item -> toResponse(item, teacher, null, true, started.contains(item.getId()))).toList();
    }

    /** The assignments a teacher looks after, newest first: their own and those of the classes they teach. */
    private List<Assignment> managedAssignments(User teacher) {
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
                .sorted(java.util.Comparator.comparing(Assignment::getAssignedAt).reversed()).toList();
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
        // A closed assignment stays visible to students who began it, so what they wrote, their score and feedback are not lost.
        return assigned.stream()
                .filter(item -> item.getStatus() == AssignmentStatus.ACTIVE
                        || own.containsKey(item.getId())
                        || AssignmentDeadlinePolicy.missed(item, own.get(item.getId()), Instant.now()))
                .map(item -> toResponse(item, student, viewerIsStudent ? own.get(item.getId()) : null,
                        canManageAssignment(student, item), !viewerIsStudent && submissionRepository.existsByAssignmentId(item.getId())))
                .toList();
    }

    /**
     * What to solve when a student moves a slider of the simulation they were assigned: the plan stored with that
     * simulation (never one sent by the client) and the slider values, limited to the parameters the plan declares.
     * Same gate as viewing it; a measurement keeps the values its expected answer was computed with.
     */
    @Transactional(readOnly = true, noRollbackFor = Exception.class)
    public ObjectNode studentComputeRequest(java.util.UUID assignmentId, JsonNode parameters) {
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        Integer studentId = currentUserService.requireCurrentUser().getId();
        boolean personal = AssignmentPersonalization.entry(assignment.getParameterTemplate(), studentId) != null;
        // a measurement keeps the stored values, or the student's own version when the teacher gave one
        if (MEASUREMENT.equals(activityType(assignment.getQuestions())) && !personal)
            throw ApiException.badRequest("Bài đo lường giữ nguyên thông số để kết quả đo khớp với đề.");
        JsonNode saved = simulationForStudent(assignmentId).rawResult();
        if (saved == null || !saved.path("planSignature").isTextual() || !saved.path("simulationSpec").isObject())
            throw ApiException.badRequest("Mô phỏng này không hỗ trợ điều chỉnh thông số.");
        java.util.Set<String> declared = new java.util.HashSet<>();
        saved.path("parameters").forEach(parameter -> declared.add(parameter.path("name").asText()));
        ObjectNode values = JsonNodeFactory.instance.objectNode();
        if (parameters != null) parameters.fields().forEachRemaining(entry -> {
            if (!declared.contains(entry.getKey()) || !entry.getValue().isNumber() || !Double.isFinite(entry.getValue().asDouble()))
                throw ApiException.badRequest("Thông số không hợp lệ: " + entry.getKey());
            values.put(entry.getKey(), entry.getValue().asDouble());
        });
        AssignmentPersonalization.enforce(values, assignment.getParameterTemplate(), studentId, activityType(assignment.getQuestions()), saved);
        ObjectNode request = JsonNodeFactory.instance.objectNode();
        for (String field : java.util.List.of("schemaId", "schemaVersion", "description", "planSignature", "simulationSpec"))
            request.set(field, saved.path(field));
        request.set("parameters", values);
        return request;
    }

    @Transactional(readOnly = true, noRollbackFor = Exception.class)
    public SimulationResponse simulationForStudent(java.util.UUID assignmentId) {
        User student = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        if (!assignment.getAssignedStudentIds().contains(student.getId())) {
            throw ApiException.forbidden(NOT_ASSIGNED_TO_STUDENT);
        }
        if (requiresPrediction(assignment) && !predicted(assignment, student.getId())) {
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

    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    public SimulationResponse adjustSimulationForStudent(java.util.UUID assignmentId,
                                                          SimulationRequests.Adjustment request) {
        User student = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findForStudentAdjustment(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        if (!assignment.getAssignedStudentIds().contains(student.getId())) {
            throw ApiException.forbidden(NOT_ASSIGNED_TO_STUDENT);
        }
        if (requiresPrediction(assignment) && !predicted(assignment, student.getId())) {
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
        SimulationResponse response;
        try {
            response = simulationService.previewAdjustment(simulation, runId, request.adjustableParams());
        } catch (ApiException error) {
            throw error;
        } catch (RuntimeException error) {
            log.error("Parameter recomputation failed for assignment {} and simulation {}",
                    assignment.getId(), simulation.getId(), error);
            throw ApiException.internal(
                    "Không thể chạy lại mô phỏng với thông số này. Vui lòng báo mã SIMULATION_ADJUST_COMPUTE.",
                    "SIMULATION_ADJUST_COMPUTE", "COMPUTE");
        }
        return response;
    }

    @Transactional
    public AssignmentSubmissionResponse submit(java.util.UUID assignmentId, SubmitPredictionRequest request) {
        User student = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        if (!assignment.getAssignedStudentIds().contains(student.getId())) {
            throw ApiException.forbidden(NOT_ASSIGNED_TO_STUDENT);
        }
        submissionRepository.lockWork(assignmentId, student.getId());
        AssignmentSubmission submission = submissionRepository.findByAssignmentIdAndStudentId(assignmentId, student.getId()).orElse(null);
        if (assignment.getStatus() != com.example.backend.system.assignment.model.enums.AssignmentStatus.ACTIVE)
            throw ApiException.badRequest("Bài tập đã đóng, không nhận thêm bài làm.");
        AssignmentDeadlinePolicy.requireBeforeDeadline(assignment);
        ObjectNode prediction = predictionOf(request.predictions());
        if (submission != null && !submission.isRetryAllowed())
            throw ApiException.conflict("Dự đoán đã được nộp");
        if (submission == null) submission = new AssignmentSubmission();
        submission.setAssignment(assignment);
        submission.setStudent(student);
        submission.setPredictions(prediction);
        submission.setSubmittedAt(Instant.now());
        submission.setCompletedAt(null);
        submission.setRetryAllowed(false);
        submission.setGradingStatus(com.example.backend.system.assignment.model.enums.GradingStatus.PENDING);
        submission.setScore(null); submission.setMaxScore(null); submission.setFeedback(null); submission.setGradedAt(null); submission.setGradedBy(null);
        submission = submissionRepository.save(submission);
        recordTimeline(assignment, student.getId(), student, "PREDICTION_SUBMITTED", null);
        return toOwnSubmission(submission);
    }

    /** The parts of a prediction the teacher reads; anything else a client sends along is not kept. */
    private static ObjectNode predictionOf(JsonNode sent) {
        if (sent == null || !sent.path(ANSWER_TEXT).isTextual() || sent.path(ANSWER_TEXT).asText().isBlank())
            throw ApiException.badRequest("Vui lòng nhập dự đoán");
        ObjectNode prediction = JsonNodeFactory.instance.objectNode();
        for (String part : List.of(ANSWER_TEXT, "reasoning")) {
            if (!sent.path(part).isTextual()) continue;
            String text = sent.path(part).asText();
            if (text.length() > 4000) throw ApiException.badRequest("Dự đoán và lập luận tối đa 4000 ký tự mỗi phần.");
            prediction.put(part, text);
        }
        if (finiteNumber(sent.path(ESTIMATED_VALUE))) prediction.set(ESTIMATED_VALUE, sent.path(ESTIMATED_VALUE));
        return prediction;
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
        // the same work sent twice at once is taken once; the deadline is judged after the wait
        submissionRepository.lockWork(assignmentId, student.getId());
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
        String currentActivity = activityType(assignment.getQuestions());
        recordAnswer(prediction, request, requiresPrediction(assignment),
                ACTIVITY_PARAMETER_INVESTIGATION.equals(currentActivity), "FREE_EXPLORATION".equals(currentActivity));
        if (MEASUREMENT.equals(currentActivity) && !finiteNumber(prediction.path(ESTIMATED_VALUE)))
            throw ApiException.badRequest("Vui lòng nhập kết quả đo dạng số cho bài tập này");
        JsonNode version = AssignmentPersonalization.forTeacher(assignment.getParameterTemplate(), student.getId());
        if (version != null) {
            if (!finiteNumber(prediction.path(ESTIMATED_VALUE)))
                throw ApiException.badRequest("Vui lòng nhập đáp số cho đề riêng của bạn");
            // the version and its answer as they were when the work was handed in
            submission.setAssignedParameters(version);
        }
        submission.setCompletedAt(Instant.now());
        submission.setRetryAllowed(false);
        submission.setGradingStatus(com.example.backend.system.assignment.model.enums.GradingStatus.PENDING);
        submission = submissionRepository.save(submission);
        ObjectNode event = JsonNodeFactory.instance.objectNode();
        event.put("activityType", activityType(assignment.getQuestions()));
        recordTimeline(assignment, student.getId(), student, "ASSIGNMENT_SUBMITTED", event);
        return toOwnSubmission(submission);
    }

    /**
     * The prediction made before the simulation opened is the record of a predict-observe-explain
     * activity; completing the work must never replace it with the conclusion.
     */
    private static void recordAnswer(ObjectNode prediction, CompleteAssignmentRequest request, boolean predictionFirst,
                                     boolean parameterInvestigation, boolean freeExploration) {
        // work handed back keeps the last attempt's answers; none of them may pass for this attempt's
        if (!predictionFirst) prediction.remove(ESTIMATED_VALUE);
        prediction.remove(List.of("investigationTrials", "explorationTrials"));
        boolean keepsPrediction = predictionFirst && prediction.path(ANSWER_TEXT).isTextual()
                && !prediction.path(ANSWER_TEXT).asText().isBlank();
        if (!keepsPrediction && request.answerText() != null && !request.answerText().isBlank())
            prediction.put(ANSWER_TEXT, request.answerText().trim());
        else if (!predictionFirst) prediction.remove(ANSWER_TEXT);
        prediction.put("conclusion", request.conclusion().trim());
        if (request.estimatedValue() != null && Double.isFinite(request.estimatedValue()))
            prediction.put(ESTIMATED_VALUE, request.estimatedValue());
        if (parameterInvestigation && validInvestigationTrials(request.investigationTrials()))
            prediction.set("investigationTrials", request.investigationTrials().deepCopy());
        if (freeExploration && validExplorationTrials(request.explorationTrials()))
            prediction.set("explorationTrials", request.explorationTrials().deepCopy());
    }

    private static boolean finiteNumber(JsonNode value) {
        return value.isNumber() && Double.isFinite(value.asDouble());
    }

    /** The runs a student recorded are optional evidence: kept when they are well formed, left out otherwise. */
    private static boolean validInvestigationTrials(JsonNode trials) {
        if (trials == null || !trials.isArray() || trials.size() > 50) return false;
        for (JsonNode trial : trials)
            if (!trial.isObject() || !finiteNumber(trial.path("parameterValue")) || !finiteNumber(trial.path("outcomeValue"))) return false;
        return true;
    }

    private static boolean validExplorationTrials(JsonNode trials) {
        if (trials == null || !trials.isArray() || trials.size() > 50) return false;
        for (JsonNode trial : trials)
            if (!trial.isObject() || trial.path("settings").isEmpty() || !validReadings(trial.path("settings"))
                    || !validReadings(trial.path("observations"))) return false;
        return true;
    }

    private static boolean validReadings(JsonNode readings) {
        if (!readings.isArray() || readings.size() > 32) return false;
        for (JsonNode reading : readings) {
            String key = reading.path("key").asText("").trim();
            if (key.isEmpty() || key.length() > 100 || !finiteNumber(reading.path("value"))) return false;
        }
        return true;
    }

    @Transactional
    public AssignmentSubmissionResponse grade(java.util.UUID assignmentId, java.util.UUID submissionId,
                                               BigDecimal score, String feedback, boolean confirm) {
        return applyGrade(assignmentId, submissionId, score, feedback, confirm, null);
    }

    @Transactional
    public AssignmentSubmissionResponse grade(java.util.UUID assignmentId, java.util.UUID submissionId,
                                               BigDecimal score, String feedback, boolean confirm, String reason) {
        return applyGrade(assignmentId, submissionId, score, feedback, confirm, reason);
    }

    private AssignmentSubmissionResponse applyGrade(java.util.UUID assignmentId, java.util.UUID submissionId,
                                               BigDecimal score, String feedback, boolean confirm, String reason) {
        User teacher = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        lockAssignmentSchool(assignment);
        if (!canManageAssignment(teacher, assignment))
            throw ApiException.forbidden("Bạn không có quyền chấm bài này. Sau bàn giao, giáo viên đang phụ trách lớp sẽ tiếp nhận.");
        AssignmentSubmission submission = submissionRepository.findByIdForUpdate(submissionId)
                .filter(item -> item.getAssignment().getId().equals(assignmentId))
                .orElseThrow(() -> ApiException.notFound(SUBMISSION_NOT_FOUND));
        if (submission.getCompletedAt() == null)
            throw ApiException.badRequest("Học sinh chưa nộp bài tập này");
        BigDecimal assignmentMaxScore = assignment.getMaxScore();
        if (score == null || score.signum() < 0 || score.compareTo(assignmentMaxScore) > 0)
            throw ApiException.badRequest("Điểm phải từ 0 đến điểm tối đa của bài tập");
        String submittedFeedback = feedback == null ? null : feedback.trim();
        // Preserve an existing comment when a score-only edit submits an empty feedback field.
        // This also protects older clients that do not send the current comment back.
        String nextFeedback = submission.getGradingStatus() == GradingStatus.TEACHER_CONFIRMED
                && submission.getFeedback() != null && !submission.getFeedback().isBlank()
                && (submittedFeedback == null || submittedFeedback.isBlank())
                        ? submission.getFeedback()
                        : (submittedFeedback == null || submittedFeedback.isBlank() ? null : submittedFeedback);
        if (confirm && submission.getGradingStatus() == GradingStatus.TEACHER_CONFIRMED && submission.getScore() != null
                && submission.getScore().compareTo(score) == 0 && java.util.Objects.equals(submission.getFeedback(), nextFeedback))
            return toSubmission(submission);
        requireGradeChangeReason(submission, reason);
        var change = captureGrade(submission, teacher, "GRADED", reason);
        submission.setScore(score); submission.setMaxScore(assignmentMaxScore); submission.setFeedback(nextFeedback);
        submission.setGradingStatus(confirm ? com.example.backend.system.assignment.model.enums.GradingStatus.TEACHER_CONFIRMED : com.example.backend.system.assignment.model.enums.GradingStatus.AI_GRADED);
        submission.setGradedAt(Instant.now()); submission.setGradedBy(teacher); submission.setRetryAllowed(false);
        submission = submissionRepository.save(submission);
        saveGradeChange(change, submission);
        ObjectNode event = JsonNodeFactory.instance.objectNode();
        event.put("score", score);
        event.put("maxScore", assignmentMaxScore);
        if (reason != null && !reason.isBlank()) event.put("reason", reason.trim());
        recordTimeline(assignment, submission.getStudent().getId(), teacher, "GRADED", event);
        return toSubmission(submission);
    }

    @Transactional
    public AssignmentSubmissionResponse reopen(java.util.UUID assignmentId, java.util.UUID submissionId) {
        return applyReopen(assignmentId, submissionId, null);
    }

    @Transactional
    public AssignmentSubmissionResponse reopen(java.util.UUID assignmentId, java.util.UUID submissionId, String reason) {
        return applyReopen(assignmentId, submissionId, reason);
    }

    private AssignmentSubmissionResponse applyReopen(java.util.UUID assignmentId, java.util.UUID submissionId, String reason) {
        User teacher = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        lockAssignmentSchool(assignment);
        if (!canManageAssignment(teacher, assignment))
            throw ApiException.forbidden("Bạn không có quyền trả bài làm lại. Sau bàn giao, giáo viên đang phụ trách lớp sẽ tiếp nhận.");
        AssignmentSubmission submission = submissionRepository.findByIdForUpdate(submissionId)
                .filter(item -> item.getAssignment().getId().equals(assignmentId))
                .orElseThrow(() -> ApiException.notFound(SUBMISSION_NOT_FOUND));
        if (assignment.getStatus() != AssignmentStatus.ACTIVE)
            throw ApiException.badRequest("Bài tập đã đóng. Hãy mở lại bài tập trước khi trả bài cho học sinh.");
        if (submission.getCompletedAt() == null)
            throw ApiException.badRequest("Học sinh chưa nộp bài này nên không thể trả lại.");
        requireGradeChangeReason(submission, reason);
        if (AssignmentDeadlinePolicy.expired(assignment, Instant.now()))
            throw ApiException.badRequest("Bài đã hết hạn và không nhận nộp muộn nên học sinh không thể làm lại. Hãy gia hạn hoặc cho phép nộp muộn rồi trả bài.");
        var change = captureGrade(submission, teacher, "REOPENED", reason);
        // The old grade belongs to the returned attempt; the new attempt is graded afresh.
        submission.setScore(null); submission.setMaxScore(null); submission.setGradedAt(null); submission.setGradedBy(null);
        submission.setRetryAllowed(true); submission.setGradingStatus(com.example.backend.system.assignment.model.enums.GradingStatus.RETURNED);
        submission.setCompletedAt(null);
        submission = submissionRepository.save(submission);
        saveGradeChange(change, submission);
        ObjectNode event = JsonNodeFactory.instance.objectNode();
        if (reason != null && !reason.isBlank()) event.put("reason", reason.trim());
        recordTimeline(assignment, submission.getStudent().getId(), teacher, "RETURNED_FOR_RETRY", event);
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
        Assignment saved = assignmentRepository.save(assignment);
        ObjectNode event = JsonNodeFactory.instance.objectNode().put("status", status.name());
        recordTimeline(saved, null, teacher, status == AssignmentStatus.ACTIVE ? "ASSIGNMENT_OPENED_BY_TEACHER" : "ASSIGNMENT_CLOSED", event);
        return toResponse(saved);
    }

    /** No deadline is allowed; one that has passed, or lies beyond the school year, is a slip of typing. */
    private static void requireComingDeadline(Instant dueAt) {
        if (dueAt == null) return;
        Instant now = Instant.now();
        if (!dueAt.isAfter(now)) throw ApiException.badRequest("Hạn nộp phải sau thời điểm hiện tại");
        if (dueAt.isAfter(now.plus(366, java.time.temporal.ChronoUnit.DAYS))) throw ApiException.badRequest("Hạn nộp không được quá một năm kể từ hôm nay");
    }

    private void recordTimeline(Assignment assignment, Integer studentId, User actor, String action, JsonNode payload) {
        if (actionLogs != null) actionLogs.record(assignment, studentId, actor, action, payload);
    }

    @Transactional(readOnly = true)
    public List<AssignmentSubmissionResponse> submissions(java.util.UUID assignmentId) {
        User teacher = currentUserService.requireCurrentUser();
        Assignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> ApiException.notFound(ASSIGNMENT_NOT_FOUND));
        if (!canReadAssignment(teacher, assignment)) {
            throw ApiException.forbidden("Chỉ giáo viên mới được xem bài nộp");
        }
        // work begun by a student who then left the class was never handed in and is no longer expected
        var rows = submissionRepository.findByAssignmentIdOrderBySubmittedAtDesc(assignmentId).stream()
                .filter(row -> row.getCompletedAt() != null || assignment.getAssignedStudentIds().contains(row.getStudent().getId())).toList();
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
        boolean isStudent = current.getRole() != null && RoleName.STUDENT.matches(current.getRole().getName());
        return toResponse(item, current, ownSubmission, canManageAssignment(current, item),
                !isStudent && submissionRepository.existsByAssignmentId(item.getId()));
    }

    /** A missed deadline shows as zero with the policy's feedback, whatever was saved before. */
    private static BigDecimal shownScore(AssignmentSubmission own, boolean missed) {
        if (missed) return BigDecimal.ZERO;
        return own == null ? null : own.getScore();
    }

    private static String shownFeedback(AssignmentSubmission own, boolean missed) {
        if (missed) return AssignmentDeadlinePolicy.FEEDBACK;
        return own == null ? null : own.getFeedback();
    }

    private static GradingStatus shownGradingStatus(AssignmentSubmission own, boolean missed) {
        if (missed) return GradingStatus.MISSED_DEADLINE;
        return own == null ? null : own.getGradingStatus();
    }

    /**
     * {@code ownSubmission} is the viewer's own submission when the viewer is a student, otherwise null;
     * {@code started} tells whoever manages the work that some student has begun it.
     */
    private AssignmentResponse toResponse(Assignment item, User current, AssignmentSubmission ownSubmission, boolean canManage, boolean started) {
        boolean missed = AssignmentDeadlinePolicy.missed(item, ownSubmission, Instant.now());
        boolean predictionSubmitted = ownSubmission != null && ownSubmission.getGradingStatus() != GradingStatus.MISSED_DEADLINE;
        boolean isStudent = current.getRole() != null && RoleName.STUDENT.matches(current.getRole().getName());
        return new AssignmentResponse(item.getId(), item.getLibraryItem() == null ? null : item.getLibraryItem().getId(),
                item.getLibraryItem() == null ? null : item.getLibraryItem().getTitle(),
                item.getSchoolClass() == null ? null : item.getSchoolClass().getId(),
                item.getSchoolClass() == null ? null : item.getSchoolClass().getName(),
                item.getSchoolClass() == null ? null : item.getSchoolClass().getGradeLevel(),
                item.getSpecification().getId(), item.getAssignedSimulationRunId(), item.getTitle(), item.getDescription(),
                item.getQuestions(), recipientsFor(item, current, isStudent),
                item.getStatus(), item.getAssignedAt(), item.getDueAt(),
                predictionSubmitted, ownSubmission != null && ownSubmission.getCompletedAt() != null,
                ownSubmission == null ? null : ownSubmission.getCompletedAt(),
                isStudent ? null : item.getGradingCriteria(), item.getMaxScore(), false,
                shownScore(ownSubmission, missed), shownFeedback(ownSubmission, missed),
                shownGradingStatus(ownSubmission, missed), !missed && ownSubmission != null && ownSubmission.isRetryAllowed(),
                ownSubmission == null ? null : ownSubmission.getPredictions(), canManage,
                item.getTeacher().getId(), item.getTeacher().getFullName(), item.isAllowLateSubmission(), started,
                returnReason(ownSubmission, missed), personalFor(item, current, isStudent, canManage));
    }

    /** A student is told of themselves only: who else got the work is for whoever set it. */
    private static Set<Integer> recipientsFor(Assignment item, User current, boolean isStudent) {
        if (isStudent) return Set.of(current.getId());
        return item.getAssignedStudentIds() == null ? Set.of() : Set.copyOf(item.getAssignedStudentIds());
    }

    /** The student's own version without its answer; every version with its answer for whoever manages the work. */
    private static JsonNode personalFor(Assignment item, User current, boolean isStudent, boolean canManage) {
        JsonNode template = item.getParameterTemplate();
        if (template == null || template.isNull()) return null;
        if (isStudent) return AssignmentPersonalization.forStudent(template, current.getId());
        return canManage ? template : null;
    }

    /** Why the teacher handed the student's work back, while it is waiting to be redone; null otherwise. */
    private String returnReason(AssignmentSubmission own, boolean missed) {
        if (missed || own == null || own.getGradingStatus() != GradingStatus.RETURNED) return null;
        return gradeChanges.findFirstBySubmissionIdAndEventTypeOrderByCreatedAtDescIdDesc(own.getId(), "REOPENED")
                .map(com.example.backend.system.assignment.model.entity.AssignmentGradeChange::getReason)
                .filter(reason -> !reason.isBlank()).orElse(null);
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
                .orElseThrow(() -> ApiException.notFound(SUBMISSION_NOT_FOUND));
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

    /** As its student gets it back: their own version without the answer. */
    private AssignmentSubmissionResponse toOwnSubmission(AssignmentSubmission item) {
        return toSubmission(item, AssignmentPersonalization.forStudent(item.getAssignment().getParameterTemplate(), item.getStudent().getId()));
    }

    private AssignmentSubmissionResponse toSubmission(AssignmentSubmission item) {
        return toSubmission(item, item.getAssignedParameters() != null ? item.getAssignedParameters()
                : AssignmentPersonalization.forTeacher(item.getAssignment().getParameterTemplate(), item.getStudent().getId()));
    }

    private AssignmentSubmissionResponse toSubmission(AssignmentSubmission item, JsonNode personal) {
        boolean missed = AssignmentDeadlinePolicy.missed(item.getAssignment(), item, Instant.now());
        return new AssignmentSubmissionResponse(item.getId(), item.getAssignment().getId(), item.getStudent().getId(),
                item.getStudent().getFullName(), item.getPredictions(), item.getSubmittedAt(), item.getCompletedAt(), missed ? BigDecimal.ZERO : item.getScore(), item.getMaxScore() == null ? item.getAssignment().getMaxScore() : item.getMaxScore(),
                missed ? AssignmentDeadlinePolicy.FEEDBACK : item.getFeedback(), missed ? GradingStatus.MISSED_DEADLINE : item.getGradingStatus(), item.getGradedAt(), !missed && item.isRetryAllowed(),
                item.getGradedBy() == null ? null : item.getGradedBy().getId(),
                item.getGradedBy() == null ? null : item.getGradedBy().getFullName(), item.getStudent().getAvatarUrl(), personal);
    }
}
