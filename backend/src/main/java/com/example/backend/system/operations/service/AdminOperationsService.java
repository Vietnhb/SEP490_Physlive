package com.example.backend.system.operations.service;

import com.example.backend.common.text.InputRules;
import com.example.backend.exception.ApiException;
import com.example.backend.system.curriculum.dto.CurriculumTreeResponse;
import com.example.backend.system.curriculum.service.CurriculumService;
import com.example.backend.system.operations.dto.OperationsContracts.PlanRequest;
import com.example.backend.system.operations.dto.OperationsContracts.ValidationMetrics;
import com.example.backend.system.operations.dto.OperationsContracts.ValidationRow;
import com.example.backend.system.school.dto.SchoolContracts;
import com.example.backend.system.school.dto.SchoolPaymentContracts.LicensePlanResponse;
import com.example.backend.system.school.model.entity.LicensePlan;
import com.example.backend.system.school.model.entity.School;
import com.example.backend.system.school.repository.LicensePlanRepository;
import com.example.backend.system.school.repository.SchoolRepository;
import com.example.backend.system.simulation.repository.SimulationRunRepository;
import com.example.backend.system.account.service.CurrentUserService;
import java.time.LocalDate;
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
    private final com.example.backend.system.account.repository.UserRepository users;
    private final com.example.backend.system.school.service.AiQuotaService aiQuota;

    private final CurrentUserService currentUser;

    public record OverviewCounts(java.util.Map<String, Long> accounts, long schools, long activeSchools, ValidationMetrics validation) { }

    @Transactional(readOnly = true)
    public OverviewCounts overviewCounts() {
        java.util.Map<String, Long> counts = new java.util.HashMap<>(java.util.Map.of("total", 0L, "suspended", 0L));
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
                users.countActiveStudents(id), aiQuota.usedThisMonth(school), aiQuota.currentMonth(),
                schoolRepository.initialGrant(id).map(g -> new SchoolContracts.InitialGrant(g.getGrantedBy(),
                        g.getGrantedAt(), g.getPlanCode(), g.getLicenseStart(), g.getLicenseEnd())).orElse(null));
    }

    @Transactional
    public SchoolContracts.Response createSchool(SchoolContracts.Save request) {
        String code = normalizeCode(request.code());
        if (schoolRepository.existsByCode(code)) {
            throw ApiException.conflict("Mã trường đã tồn tại");
        }
        requireFreeSchoolName(request.name(), null);
        if (request.planCode() == null || request.planCode().isBlank() || request.licenseStart() == null)
            throw ApiException.badRequest("Hãy chọn gói dịch vụ và ngày bắt đầu.");
        LicensePlan plan = planRepository.findById(request.planCode()).filter(LicensePlan::isActive)
                .orElseThrow(() -> ApiException.badRequest("Gói dịch vụ không tồn tại hoặc đã ngừng hoạt động."));
        LocalDate start = request.licenseStart();
        if (start.getYear() < 1 || start.getYear() > 9998)
            throw ApiException.badRequest("Ngày bắt đầu không hợp lệ.");
        LocalDate end = start.plusYears(1).minusDays(1);
        if (end.isBefore(LocalDate.now()))
            throw ApiException.badRequest("Không thể cấp gói đã hết hạn. Hãy chọn ngày bắt đầu khác.");
        var manager = currentUser.requireCurrentUser();
        School school = new School();
        school.setCode(code);
        school.setPlanCode(plan.getCode());
        school.setLicenseStart(start);
        school.setLicenseEnd(end);
        school.setAnnualPriceVnd(plan.getAnnualPriceVnd());
        school.setStudentQuota(plan.getStudentQuota());
        school.setMonthlyTokenQuota(plan.getMonthlyTokenQuota());
        var saved = saveSchool(school, request);
        if (schoolRepository.recordInitialGrant(saved.id(), manager.getId()) != 1)
            throw new IllegalStateException("Không ghi được lịch sử cấp gói.");
        return saved;
    }

    @Transactional
    public SchoolContracts.Response updateSchool(UUID id, SchoolContracts.Save request) {
        School school = schoolRepository.findByIdForUpdate(id)
                .orElseThrow(() -> ApiException.notFound("Không tìm thấy trường"));
        if (!school.getCode().equals(normalizeCode(request.code()))) {
            throw ApiException.conflict("Không thể thay đổi mã trường");
        }
        requireFreeSchoolName(request.name(), id);
        return saveSchool(school, request);
    }

    private void requireFreeSchoolName(String name, UUID own) {
        if (schoolRepository.findByNameKey(InputRules.nameKey(name)).filter(existing -> !existing.getId().equals(own)).isPresent())
            throw ApiException.conflict("Tên trường đã tồn tại");
    }

    @Transactional(readOnly = true)
    public CurriculumTreeResponse curriculum() {
        return curriculumService.getTree(true);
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

    private LicensePlanResponse savePlan(LicensePlan plan, PlanRequest request) {
        String nameKey = InputRules.nameKey(request.name());
        if (planRepository.findAll().stream().anyMatch(other -> !other.getCode().equals(plan.getCode()) && InputRules.nameKey(other.getName()).equals(nameKey)))
            throw ApiException.conflict("Đã có gói khác dùng tên này.");
        plan.setName(InputRules.name(request.name()));
        plan.setDescription(request.description().trim());
        plan.setAnnualPriceVnd(request.annualPriceVnd());
        plan.setStudentQuota(request.studentQuota());
        plan.setMonthlyTokenQuota(request.monthlyTokenQuota());
        plan.setActive(request.active());
        return LicensePlanResponse.from(planRepository.save(plan));
    }

    private SchoolContracts.Response saveSchool(School school, SchoolContracts.Save request) {
        school.setName(InputRules.name(request.name()));
        school.setAddress(request.address());
        school.setActive(request.active());
        return SchoolContracts.Response.from(schoolRepository.save(school));
    }

    private String normalizeCode(String code) {
        return code.trim().toUpperCase(Locale.ROOT);
    }
}
