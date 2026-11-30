package com.example.backend.system.operations.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.curriculum.dto.CurriculumTreeResponse;
import com.example.backend.system.curriculum.repository.TopicRepository;
import com.example.backend.system.curriculum.service.CurriculumService;
import com.example.backend.system.operations.dto.OperationsContracts.PlanRequest;
import com.example.backend.system.operations.dto.OperationsContracts.TopicStatus;
import com.example.backend.system.operations.dto.OperationsContracts.ValidationMetrics;
import com.example.backend.system.operations.dto.OperationsContracts.ValidationRow;
import com.example.backend.system.school.dto.SchoolContracts;
import com.example.backend.system.school.dto.SchoolPaymentContracts.LicensePlanResponse;
import com.example.backend.system.school.model.entity.LicensePlan;
import com.example.backend.system.school.model.entity.School;
import com.example.backend.system.school.repository.LicensePlanRepository;
import com.example.backend.system.school.repository.SchoolRepository;
import com.example.backend.system.simulation.repository.SimulationRunRepository;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class AdminOperationsService {
    private final SchoolRepository schoolRepository;
    private final SimulationRunRepository simulationRunRepository;
    private final CurriculumService curriculumService;
    private final LicensePlanRepository planRepository;
    private final TopicRepository topicRepository;
    private final com.example.backend.system.account.repository.UserRepository users;
    private final com.example.backend.system.school.service.AiQuotaService aiQuota;

    public record OverviewCounts(java.util.Map<String, Long> accounts, long schools, long activeSchools, ValidationMetrics validation) { }

    @Transactional(readOnly = true)
    public OverviewCounts overviewCounts() {
        java.util.Map<String, Long> counts = new java.util.HashMap<>();
        for (var row : users.accountCounts(null)) {
            counts.merge(row.getRole() == null ? "UNKNOWN" : row.getRole(), row.getTotal(), Long::sum);
            counts.merge("total", row.getTotal(), Long::sum);
            if (Boolean.FALSE.equals(row.getActive())) counts.merge("suspended", row.getTotal(), Long::sum);
        }
        return new OverviewCounts(counts, schoolRepository.count(), schoolRepository.countByActiveTrue(), computeValidationMetrics());
    }

    @Transactional(readOnly = true)
    public List<LicensePlanResponse> plans() {
        return planRepository.findAll(Sort.by("annualPriceVnd")).stream().map(LicensePlanResponse::from).toList();
    }

    @Transactional
    public LicensePlanResponse createPlan(PlanRequest request) {
        if (planRepository.existsById(request.code())) {
            throw ApiException.conflict("Mã gói đã tồn tại.");
        }
        LicensePlan plan = new LicensePlan();
        plan.setCode(request.code());
        return savePlan(plan, request);
    }

    @Transactional
    public LicensePlanResponse updatePlan(String code, PlanRequest request) {
        if (!code.equals(request.code())) {
            throw ApiException.conflict("Không thể thay đổi mã gói.");
        }
        LicensePlan plan = planRepository.findById(code)
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy gói."));
        return savePlan(plan, request);
    }

    @Transactional(readOnly = true)
    public List<SchoolContracts.Response> schools() {
        return schoolRepository.findAll().stream().map(SchoolContracts.Response::from).toList();
    }

    @Transactional(readOnly = true)
    public SchoolContracts.Subscription schoolSubscription(UUID id) {
        School school = schoolRepository.findById(id)
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy trường."));
        String planName = school.getPlanCode() == null ? null : planRepository.findById(school.getPlanCode())
                .map(LicensePlan::getName).orElse(school.getPlanCode());
        var managers = users.findBySchoolId(id).stream()
                .filter(user -> user.getRole() != null && "SCHOOL".equalsIgnoreCase(user.getRole().getName()))
                .map(user -> new SchoolContracts.ManagerAccount(user.getId(), user.getFullName(), user.getEmail(),
                        !Boolean.FALSE.equals(user.getActive())))
                .toList();
        return new SchoolContracts.Subscription(SchoolContracts.Response.from(school), planName, managers,
                users.countActiveStudents(id), aiQuota.usedThisMonth(school), aiQuota.currentMonth());
    }

    @Transactional
    public SchoolContracts.Response createSchool(SchoolContracts.Save request) {
        String code = normalizeCode(request.code());
        String name = request.name().trim();
        if (schoolRepository.existsByCode(code)) {
            throw ApiException.conflict("Mã trường đã tồn tại");
        }
        if (schoolRepository.findByName(name).isPresent()) {
            throw ApiException.conflict("Tên trường đã tồn tại");
        }
        School school = new School();
        school.setCode(code);
        return saveSchool(school, request);
    }

    @Transactional
    public SchoolContracts.Response updateSchool(UUID id, SchoolContracts.Save request) {
        School school = schoolRepository.findById(id)
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy trường"));
        if (!school.getCode().equals(normalizeCode(request.code()))) {
            throw ApiException.conflict("Không thể thay đổi mã trường");
        }
        schoolRepository.findByName(request.name().trim())
                .filter(existing -> !existing.getId().equals(id))
                .ifPresent(existing -> {
                    throw ApiException.conflict("Tên trường đã tồn tại");
                });
        return saveSchool(school, request);
    }

    @Transactional(readOnly = true)
    public CurriculumTreeResponse curriculum() {
        return curriculumService.getTree(true);
    }

    @Transactional
    public TopicStatus toggleTopic(UUID id) {
        var topic = topicRepository.findById(id)
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy chủ đề"));
        topic.setEnabled(!topic.isEnabled());
        topicRepository.save(topic);
        return new TopicStatus(topic.getId(), topic.getName(), topic.isEnabled());
    }

    @Transactional(readOnly = true)
    public ValidationMetrics validationMetrics() {
        return computeValidationMetrics();
    }

    private ValidationMetrics computeValidationMetrics() {
        long total = simulationRunRepository.count();
        long failed = simulationRunRepository.countByValidationPassedFalse();
        return new ValidationMetrics(total, failed, total == 0 ? 0 : (double) failed / total);
    }

    @Transactional(readOnly = true)
    public com.example.backend.common.dto.PageResponse<SchoolContracts.Response> schoolsPage(int page, int size) {
        return com.example.backend.common.dto.PageResponse.from(schoolRepository.findAll(
                com.example.backend.common.dto.PageResponse.request(page, size, Sort.by("name").and(Sort.by("id"))))
                .map(SchoolContracts.Response::from));
    }

    @Transactional(readOnly = true)
    public com.example.backend.common.dto.PageResponse<ValidationRow> validationPage(int page, int size) {
        return findValidationPage(page, size, null, "ALL", null, null);
    }

    @Transactional(readOnly = true)
    public List<String> validationTopics() { return simulationRunRepository.validationTopics(); }

    @Transactional(readOnly = true)
    public com.example.backend.common.dto.PageResponse<ValidationRow> validationPage(int page, int size, String topic, String status,
            java.time.LocalDate fromDate, java.time.LocalDate toDate) {
        return findValidationPage(page, size, topic, status, fromDate, toDate);
    }

    private com.example.backend.common.dto.PageResponse<ValidationRow> findValidationPage(int page, int size, String topic, String status,
            java.time.LocalDate fromDate, java.time.LocalDate toDate) {
        String normalizedStatus = status == null ? "ALL" : status.trim().toUpperCase(Locale.ROOT);
        if (!List.of("ALL", "PASS", "FAIL").contains(normalizedStatus)) throw ApiException.badRequest("Trạng thái kiểm định không hợp lệ.");
        if (fromDate != null && toDate != null && fromDate.isAfter(toDate)) throw ApiException.badRequest("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.");
        var zone = java.time.ZoneId.of("Asia/Ho_Chi_Minh");
        var from = fromDate == null ? java.time.Instant.parse("1900-01-01T00:00:00Z") : fromDate.atStartOfDay(zone).toInstant();
        var until = toDate == null ? java.time.Instant.parse("9999-12-31T00:00:00Z") : toDate.plusDays(1).atStartOfDay(zone).toInstant();
        var rows = simulationRunRepository.readValidationPage(topic == null ? "" : topic.trim(), normalizedStatus, from, until,
                com.example.backend.common.dto.PageResponse.request(page, size,
                Sort.by(Sort.Direction.DESC, "createdAt").and(Sort.by("id"))));
        return com.example.backend.common.dto.PageResponse.from(rows.map(row -> new ValidationRow(row.getId(), row.getSubmissionId(),
                row.getTopic(), row.getSchemaId(), row.getSchemaVersion(), row.getSolverVersion(), row.getPassed(),
                row.getStatus(), row.getErrorMessage(), row.getCreatedAt())));
    }

    @Transactional(readOnly = true)
    public List<ValidationRow> validationRuns() {
        return simulationRunRepository.findAll(Sort.by(Sort.Direction.DESC, "createdAt")).stream().map(run -> {
            var simulation = run.getSimulation();
            var specification = simulation.getSpecification();
            return new ValidationRow(run.getId(), specification.getSubmission().getId(), specification.getTopic(),
                    simulation.getSchemaId(), specification.getSchemaVersion(), simulation.getSolverVersion(),
                    run.isValidationPassed(), run.isValidationPassed() ? "PASS" : "FAIL", run.getValidationError(),
                    run.getCreatedAt());
        }).toList();
    }

    private LicensePlanResponse savePlan(LicensePlan plan, PlanRequest request) {
        plan.setName(request.name().trim());
        plan.setDescription(request.description().trim());
        plan.setAnnualPriceVnd(request.annualPriceVnd());
        plan.setStudentQuota(request.studentQuota());
        plan.setMonthlyTokenQuota(request.monthlyTokenQuota());
        plan.setActive(request.active());
        return LicensePlanResponse.from(planRepository.save(plan));
    }

    private SchoolContracts.Response saveSchool(School school, SchoolContracts.Save request) {
        if ((request.licenseStart() == null) != (request.licenseEnd() == null)
                || (request.licenseStart() != null && request.licenseEnd().isBefore(request.licenseStart()))) {
            throw ApiException.badRequest("Vui lòng nhập khoảng thời gian hiệu lực hợp lệ");
        }
        school.setLicenseStart(request.licenseStart());
        school.setLicenseEnd(request.licenseEnd());
        school.setMonthlyTokenQuota(request.monthlyTokenQuota());
        school.setName(request.name().trim());
        school.setAddress(request.address());
        school.setActive(request.active());
        return SchoolContracts.Response.from(schoolRepository.save(school));
    }

    private String normalizeCode(String code) {
        return code.trim().toUpperCase(Locale.ROOT);
    }
}
