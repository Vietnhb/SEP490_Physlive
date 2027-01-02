package com.example.backend.system.school.service;

import com.example.backend.common.text.SearchText;
import com.example.backend.common.text.LikePattern;
import com.example.backend.config.SecurityProperties;
import com.example.backend.config.VnpayProperties;
import com.example.backend.common.text.InputRules;
import com.example.backend.exception.ApiException;
import com.example.backend.security.PasswordPolicy;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.model.enums.RoleName;
import com.example.backend.system.account.repository.RoleRepository;
import com.example.backend.system.account.repository.UserRepository;
import com.example.backend.system.account.service.AccountAccessService;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.realtime.dto.RealtimeEvent;
import com.example.backend.system.school.dto.SchoolPaymentContracts.AdminPaymentRow;
import com.example.backend.system.school.dto.SchoolPaymentContracts.Billing;
import com.example.backend.system.school.dto.SchoolPaymentContracts.Checkout;
import com.example.backend.system.school.dto.SchoolPaymentContracts.Notification;
import com.example.backend.system.school.dto.SchoolPaymentContracts.PaymentRow;
import com.example.backend.system.school.dto.SchoolPaymentContracts.PlanChoice;
import com.example.backend.system.school.dto.SchoolPaymentContracts.Quote;
import com.example.backend.system.school.dto.SchoolPaymentContracts.SchoolPaymentRecoveryRequest;
import com.example.backend.system.school.dto.SchoolPaymentContracts.SchoolRegistrationRequest;
import com.example.backend.system.school.model.entity.LicensePlan;
import com.example.backend.system.school.model.entity.School;
import com.example.backend.system.school.model.entity.SchoolPayment;
import com.example.backend.system.school.repository.LicensePlanRepository;
import com.example.backend.system.school.repository.SchoolPaymentRepository;
import com.example.backend.system.school.repository.SchoolRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

@lombok.extern.slf4j.Slf4j @Service @RequiredArgsConstructor
public class SchoolPaymentService {
    private static final String RENEWAL = "RENEWAL";
    private static final String PENDING = "PENDING";
    private static final String FAILED = "FAILED";
    private static final String REGISTRATION = "REGISTRATION";
    private static final String REQUIRES_REVIEW = "REQUIRES_REVIEW";
    private static final String ORDER_NOT_FOUND = "Không tìm thấy đơn hàng";
    private static final String VNP_AMOUNT = "vnp_Amount";
    private static final String VNP_COMMAND = "vnp_Command";
    private static final String VNP_ORDER_INFO = "vnp_OrderInfo";
    private static final String VNP_RESPONSE_CODE = "vnp_ResponseCode";
    private static final String VNP_SECURE_HASH = "vnp_SecureHash";
    private static final String VNP_TMN_CODE = "vnp_TmnCode";
    private static final String VNP_TRANSACTION_NO = "vnp_TransactionNo";
    private static final String VNP_TRANSACTION_STATUS = "vnp_TransactionStatus";
    private static final String VNP_TXN_REF = "vnp_TxnRef";
    private final LicensePlanRepository plans;
    private final SchoolPaymentRepository payments;
    private final SchoolRepository schools;
    private final UserRepository users;
    private final RoleRepository roles;
    private final PasswordEncoder passwords;
    private final CurrentUserService currentUser;
    private final AccountAccessService accountAccess;
    private final jakarta.persistence.EntityManager entityManager;
    private final VnpayProperties vnpay;
    private final SecurityProperties security;
    private final HttpClient http;
    private final ApplicationEventPublisher events;
    private final org.springframework.transaction.support.TransactionTemplate transactions;
    /** How long a payment VNPAY could not be asked about keeps being asked about before an administrator has to look. */
    private static final java.time.Duration ASKED_FOR = java.time.Duration.ofMinutes(30);
    private static final java.time.Duration BETWEEN_QUESTIONS = java.time.Duration.ofSeconds(8);
    private final Map<UUID, Instant> lastAsked = new java.util.concurrent.ConcurrentHashMap<>();
    private static final DateTimeFormatter DATE_FORMAT = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");

    @Transactional
    public Checkout checkout(SchoolRegistrationRequest request, String ip) {
        requireConfigured();
        if (request.password().getBytes(StandardCharsets.UTF_8).length > 72)
            throw ApiException.badRequest("Mật khẩu không được vượt quá 72 byte UTF-8.");
        var plan = plans.findById(request.planCode()).filter(LicensePlan::isActive)
            .orElseThrow(() -> ApiException.badRequest("Gói đăng ký không còn khả dụng."));
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        String code = request.schoolCode().trim().toUpperCase(Locale.ROOT);
        if (users.findByEmail(email).isPresent()) {
            throw ApiException.conflict("Email đã được sử dụng. Vui lòng đăng nhập hoặc dùng email khác.");
        }
        if (schools.existsByCode(code) || schools.findByNameKey(InputRules.nameKey(request.schoolName())).isPresent())
            throw ApiException.conflict("Trường đã đăng ký. Vui lòng liên hệ người quản lý trường.");
        var previous = payments.findFirstByRegistrationEmailIgnoreCaseOrderByCreatedAtDesc(email);
        if (previous.isPresent() && PENDING.equals(previous.get().getStatus())) {
            var pending = previous.get();
            if (code.equals(pending.getRegistrationSchoolCode())
                    && passwords.matches(request.password(), pending.getRegistrationPasswordHash()))
                return recoverInternal(new SchoolPaymentRecoveryRequest(email, request.password()), ip);
            throw ApiException.conflict(pendingMessage(pending));
        }
        if (payments.hasPendingRegistrationConflict(email, code, InputRules.name(request.schoolName())))
            throw ApiException.conflict("Trường này đang có một đăng ký chờ thanh toán VNPAY. Người đăng ký trước có thể dùng \"Tiếp tục đăng ký\"; "
                    + "nếu không thanh toán, đăng ký đó tự hết hạn sau khoảng 15 phút.");
        // checked only for a new registration, so one already waiting for payment can still be resumed
        PasswordPolicy.requireStrong(request.password());
        SchoolPayment payment = new SchoolPayment();
        payment.setRegistrationSchoolName(InputRules.name(request.schoolName())); payment.setRegistrationSchoolCode(code);
        payment.setRegistrationAddress(request.address().trim()); payment.setRegistrationManagerName(request.fullName().trim());
        payment.setRegistrationEmail(email); payment.setRegistrationPhoneNumber(request.phoneNumber().trim());
        payment.setRegistrationPasswordHash(passwords.encode(request.password()));
        payment.setPlanCode(plan.getCode()); payment.setAmountVnd(plan.getAnnualPriceVnd()); payment.setMonthlyTokenQuota(plan.getMonthlyTokenQuota());
        payment.setStudentQuota(plan.getStudentQuota());
        payment.setAnnualPriceVnd(plan.getAnnualPriceVnd());
        payments.save(payment);
        return new Checkout(payment.getId(), buildUrl(payment, ip));
    }

    /**
     * The conflicts a registration would meet at checkout, checked as soon as the form is filled so the registrant
     * learns of a used email or a registered school before the payment step. Field name → message; empty when free.
     */
    @Transactional(readOnly = true)
    public Map<String, String> registrationConflicts(String rawEmail, String rawCode, String rawName) {
        String email = rawEmail == null ? "" : rawEmail.trim().toLowerCase(Locale.ROOT);
        String code = rawCode == null ? "" : rawCode.trim().toUpperCase(Locale.ROOT);
        String name = rawName == null ? "" : rawName.trim();
        Map<String, String> conflicts = new LinkedHashMap<>();
        if (!email.isEmpty() && users.findByEmail(email).isPresent())
            conflicts.put("email", "Email đã được sử dụng. Vui lòng đăng nhập hoặc dùng email khác.");
        if (!code.isEmpty() && schools.existsByCode(code))
            conflicts.put("schoolCode", "Mã trường đã được đăng ký.");
        if (!name.isEmpty() && schools.findByNameKey(InputRules.nameKey(name)).isPresent())
            conflicts.put("schoolName", "Trường này đã đăng ký PhysLive. Vui lòng liên hệ người quản lý trường.");
        if (conflicts.isEmpty() && !email.isEmpty()) {
            var previous = payments.findFirstByRegistrationEmailIgnoreCaseOrderByCreatedAtDesc(email);
            // the same registrant resuming their own pending payment is let through: checkout recovers it
            if (previous.isPresent() && PENDING.equals(previous.get().getStatus()) && !code.equals(previous.get().getRegistrationSchoolCode()))
                conflicts.put("email", pendingMessage(previous.get()));
        }
        return conflicts;
    }

    /** Why a pending registration blocks this one, and for how long the VNPAY payment of it can still complete. */
    private static String pendingMessage(SchoolPayment pending) {
        long minutes = Math.max(1, (pending.getCreatedAt().plusSeconds(900).getEpochSecond() - Instant.now().getEpochSecond() + 59) / 60);
        boolean open = pending.getCreatedAt().plusSeconds(900).isAfter(Instant.now());
        // the check is public: it never says which school the email is registering
        return "Email này đang có một đăng ký chờ thanh toán VNPAY. "
                + "Hãy dùng \"Tiếp tục đăng ký\" với đúng email và mật khẩu đã nhập"
                + (open ? ", hoặc thử lại sau khoảng " + minutes + " phút khi giao dịch cũ hết hạn." : "; giao dịch cũ đang được đối soát với VNPAY.");
    }

    private void requireConfigured() {
        if (vnpay.tmnCode().isBlank() || vnpay.hashSecret().isBlank()
                || vnpay.paymentUrl().isBlank() || vnpay.returnUrl().isBlank()) throw ApiException.unavailable("VNPAY Sandbox chưa được cấu hình. Vui lòng liên hệ quản trị viên.");
    }

    String buildUrl(SchoolPayment payment, String ip) {
        // Each payment URL gets a fresh 15-minute window. Reusing the
        // registration record must not reuse the timestamp of an older bill.
        var now = ZonedDateTime.now(vnpay.zoneId());
        // VNPAY finds a payment again by the time written on its bill, which for a new one is when it was made
        if (payment.getCreatedAt() != null && payment.getCreatedAt().plusSeconds(30).isAfter(now.toInstant())) now = payment.getCreatedAt().atZone(vnpay.zoneId());
        var format = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");
        Map<String, String> params = new TreeMap<>();
        params.put("vnp_Version", "2.1.0"); params.put(VNP_COMMAND, "pay"); params.put(VNP_TMN_CODE, vnpay.tmnCode());
        params.put(VNP_AMOUNT, Long.toString(Math.multiplyExact(payment.getAmountVnd(), 100)));
        params.put("vnp_CurrCode", "VND"); params.put("vnp_Locale", "vn"); params.put("vnp_OrderType", "other");
        // VNPAY accepts an alphanumeric merchant reference only. Keep the
        // internal UUID mapping while removing hyphens from the provider ref.
        params.put(VNP_TXN_REF, providerTxnRef(payment.getId())); params.put(VNP_ORDER_INFO, "PhysLive" + payment.getPlanCode());
        params.put("vnp_ReturnUrl", returnUrl()); params.put("vnp_IpAddr", clientIp(ip));
        params.put("vnp_CreateDate", now.format(format)); params.put("vnp_ExpireDate", now.plusMinutes(15).format(format));
        String query = canonical(params);
        return vnpay.paymentUrl() + "?" + query + "&" + VNP_SECURE_HASH + "=" + sign(query);
    }

    /**
     * Where VNPAY sends the browser back: the result page on the web origin that asked for the payment, when that
     * origin is one the API serves, so a payment started on the deployed site does not land on localhost.
     * Without such an origin (the mobile app, a server call) the configured page is used.
     */
    private String returnUrl() {
        String configured = vnpay.returnUrl();
        if (!(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes)) return configured;
        String origin = attributes.getRequest().getHeader("Origin");
        if (origin == null || !security.allowedOrigins().contains(origin)) return configured;
        return origin + URI.create(configured).getRawPath();
    }

    static String canonical(Map<String, String> fields) {
        return new TreeMap<>(fields).entrySet().stream()
            .filter(e -> e.getKey().startsWith("vnp_") && !e.getKey().equals(VNP_SECURE_HASH) && !e.getKey().equals("vnp_SecureHashType") && e.getValue() != null && !e.getValue().isEmpty())
            .map(e -> URLEncoder.encode(e.getKey(), StandardCharsets.US_ASCII) + "=" + URLEncoder.encode(e.getValue(), StandardCharsets.US_ASCII))
            .collect(Collectors.joining("&"));
    }

    /** VNPAY's Java IPN example hashes decoded request values without URL encoding. */
    static String canonicalIpn(Map<String, String> fields) {
        return new TreeMap<>(fields).entrySet().stream()
            .filter(e -> e.getKey().startsWith("vnp_") && !e.getKey().equals(VNP_SECURE_HASH)
                && !e.getKey().equals("vnp_SecureHashType") && e.getValue() != null && !e.getValue().isEmpty())
            .map(e -> e.getKey() + "=" + e.getValue())
            .collect(Collectors.joining("&"));
    }

    String sign(String input) {
        try {
            Mac mac = Mac.getInstance("HmacSHA512");
            mac.init(new SecretKeySpec(vnpay.hashSecret().getBytes(StandardCharsets.UTF_8), "HmacSHA512"));
            return HexFormat.of().formatHex(mac.doFinal(input.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.GeneralSecurityException ex) { throw new IllegalStateException("Cannot sign VNPAY request", ex); }
    }

    @Transactional
    public Map<String, String> ipn(Map<String, String> fields) {
        if (!signedByProvider(fields)) return reply("97", "Invalid signature");
        if (!vnpay.tmnCode().equals(fields.get(VNP_TMN_CODE))) return reply("97", "Invalid merchant");
        UUID id = parsePaymentId(fields.get(VNP_TXN_REF)).orElse(null);
        if (id == null) return reply("01", ORDER_NOT_FOUND);
        var reference = payments.findById(id);
        if (reference.isEmpty()) return reply("01", ORDER_NOT_FOUND);
        if (reference.get().getSchool() != null) lockedSchool(reference.get().getSchool().getId());
        var found = payments.findLockedById(id);
        if (found.isEmpty()) return reply("01", ORDER_NOT_FOUND);
        var payment = found.get();
        // read again under the lock: the result page may have confirmed it while this call waited
        entityManager.refresh(payment);
        if (!Long.toString(payment.getAmountVnd() * 100).equals(fields.get(VNP_AMOUNT))) return reply("04", "Invalid amount");
        boolean success = "00".equals(fields.get(VNP_RESPONSE_CODE)) && "00".equals(fields.get(VNP_TRANSACTION_STATUS));
        // money that arrives late still opens the plan, whatever the payment was taken for in the meantime
        if (!open(payment) && !(FAILED.equals(payment.getStatus()) && success)) return reply("02", "Order already confirmed");
        if ("00".equals(fields.get(VNP_RESPONSE_CODE)) && "00".equals(fields.get(VNP_TRANSACTION_STATUS))) {
            activate(payment, fields.get(VNP_TRANSACTION_NO));
        } else if ("02".equals(fields.get(VNP_TRANSACTION_STATUS))) payment.setStatus(FAILED);
        return reply("00", "Confirm success");
    }

    /** VNPAY signs its call with the values as they are, and the address it sends the buyer back to with them encoded. */
    private boolean signedByProvider(Map<String, String> fields) {
        if (vnpay.hashSecret().isBlank()) return false;
        byte[] claimed = fields.getOrDefault(VNP_SECURE_HASH, "").toLowerCase(Locale.ROOT).getBytes(StandardCharsets.US_ASCII);
        return MessageDigest.isEqual(sign(canonicalIpn(fields)).getBytes(StandardCharsets.US_ASCII), claimed)
                || MessageDigest.isEqual(sign(canonical(fields)).getBytes(StandardCharsets.US_ASCII), claimed);
    }

    private static Map<String, String> reply(String code, String message) { return Map.of("RspCode", code, "Message", message); }

    private void activate(SchoolPayment payment, String transactionNo) {
        if (REGISTRATION.equals(payment.getPurpose()) && payment.getSchool() == null) {
            createPaidRegistration(payment, transactionNo);
            return;
        }
        var school = lockedSchool(payment.getSchool().getId());
        if ((REGISTRATION.equals(payment.getPurpose()) && school.getPlanCode() != null)
            || (!REGISTRATION.equals(payment.getPurpose()) && !Objects.equals(school.getPlanCode(), payment.getPreviousPlanCode()))
            || (!REGISTRATION.equals(payment.getPurpose()) && !matchesCurrentEntitlement(school, payment))
            || (payment.getStudentQuota() != null && users.countActiveStudents(school.getId()) > payment.getStudentQuota())) {
            payment.setStatus(REQUIRES_REVIEW); payment.setPaidAt(Instant.now()); payment.setProviderTransactionNo(transactionNo); return;
        }
        LocalDate start = payment.getLicenseStart() == null ? LocalDate.now(vnpay.zoneId()) : payment.getLicenseStart();
        LocalDate end = payment.getLicenseEnd() == null ? start.plusYears(1).minusDays(1) : payment.getLicenseEnd();
        if (REGISTRATION.equals(payment.getPurpose())) {
            school.setActive(true); payment.getManager().setActive(true);
        }
        school.setLicenseStart(start); school.setLicenseEnd(end);
        school.setMonthlyTokenQuota(payment.getMonthlyTokenQuota()); school.setStudentQuota(payment.getStudentQuota());
        school.setPlanCode(payment.getPlanCode()); school.setAnnualPriceVnd(payment.getAnnualPriceVnd() == null ? payment.getAmountVnd() : payment.getAnnualPriceVnd());
        school.setNextPlanCode(null);
        payment.setStatus("PAID"); payment.setPaidAt(Instant.now()); payment.setProviderTransactionNo(transactionNo);
    }

    /**
     * Gives a school without a plan its first one, on PhysLive's own word: a year from {@code from}, with the quotas and
     * the price of the plan. The sale is recorded as paid, outside VNPAY, under the operator who made it.
     */
    @Transactional
    public void assignPlan(School school, String planCode, LocalDate from) {
        LicensePlan plan = availablePlan(planCode);
        LocalDate today = LocalDate.now(vnpay.zoneId());
        LocalDate start = from == null ? today : from;
        LocalDate end = start.plusYears(1).minusDays(1);
        if (end.isBefore(today)) throw ApiException.badRequest("Gói bắt đầu từ ngày này đã hết hạn. Vui lòng chọn ngày bắt đầu muộn hơn.");
        if (start.isAfter(today.plusYears(1))) throw ApiException.badRequest("Ngày bắt đầu gói không được quá một năm kể từ hôm nay.");
        if (plan.getStudentQuota() != null && users.countActiveStudents(school.getId()) > plan.getStudentQuota())
            throw ApiException.conflict("Số học sinh đang hoạt động vượt hạn mức của gói này. Vui lòng chọn gói lớn hơn.");
        school.setPlanCode(plan.getCode()); school.setAnnualPriceVnd(plan.getAnnualPriceVnd());
        school.setStudentQuota(plan.getStudentQuota()); school.setMonthlyTokenQuota(plan.getMonthlyTokenQuota());
        school.setLicenseStart(start); school.setLicenseEnd(end); school.setNextPlanCode(null);

        SchoolPayment payment = new SchoolPayment();
        payment.setSchool(school); payment.setManager(currentUser.requireCurrentUser());
        payment.setPlanCode(plan.getCode()); payment.setAmountVnd(plan.getAnnualPriceVnd()); payment.setAnnualPriceVnd(plan.getAnnualPriceVnd());
        payment.setStudentQuota(plan.getStudentQuota()); payment.setMonthlyTokenQuota(plan.getMonthlyTokenQuota());
        payment.setLicenseStart(start); payment.setLicenseEnd(end);
        payment.setStatus("PAID"); payment.setPaidAt(Instant.now());
        payments.save(payment);
    }

    /** A school's own payments are made by its manager; one made by anyone else is PhysLive's record of a sale. */
    private static boolean byOperator(SchoolPayment payment) {
        User by = payment.getManager();
        return by != null && by.getRole() != null && RoleName.MANAGER.matches(by.getRole().getName());
    }

    private boolean matchesCurrentEntitlement(School school, SchoolPayment payment) {
        LocalDate today = LocalDate.now(vnpay.zoneId());
        if ("UPGRADE".equals(payment.getPurpose())) {
            return school.getLicenseStart() != null && school.getLicenseEnd() != null
                    && !school.getLicenseStart().isAfter(today) && !school.getLicenseEnd().isBefore(today)
                    && Objects.equals(school.getLicenseStart(), payment.getLicenseStart())
                    && Objects.equals(school.getLicenseEnd(), payment.getLicenseEnd())
                    && school.getAnnualPriceVnd() != null && payment.getAnnualPriceVnd() != null
                    && payment.getAnnualPriceVnd() > school.getAnnualPriceVnd()
                    && quotaAtLeast(payment.getStudentQuota(), school.getStudentQuota())
                    && quotaAtLeast(payment.getMonthlyTokenQuota(), school.getMonthlyTokenQuota());
        }
        if (!RENEWAL.equals(payment.getPurpose())) return false;
        if (school.getLicenseEnd() == null || school.getLicenseEnd().isBefore(today)) {
            return payment.getLicenseStart() != null && payment.getLicenseEnd() != null
                    && !payment.getLicenseEnd().isBefore(today);
        }
        // An active same-plan renewal extends exactly the period quoted. A
        // concurrent renewal or a manager's entitlement edit requires review.
        return Objects.equals(school.getPlanCode(), payment.getPlanCode())
                && Objects.equals(school.getLicenseStart(), payment.getLicenseStart())
                && Objects.equals(school.getLicenseEnd().plusYears(1), payment.getLicenseEnd());
    }

    private void createPaidRegistration(SchoolPayment payment, String transactionNo) {
        String email = payment.getRegistrationEmail();
        String code = payment.getRegistrationSchoolCode();
        if (email == null || code == null || payment.getRegistrationPasswordHash() == null
                || users.findByEmail(email).isPresent() || schools.existsByCode(code)
                || schools.findByNameKey(InputRules.nameKey(payment.getRegistrationSchoolName())).isPresent()) {
            payment.setStatus(REQUIRES_REVIEW); payment.setPaidAt(Instant.now());
            payment.setProviderTransactionNo(transactionNo); return;
        }
        School school = new School();
        school.setCode(code); school.setName(payment.getRegistrationSchoolName());
        school.setAddress(payment.getRegistrationAddress()); school.setContactEmail(email);
        school.setPhoneNumber(payment.getRegistrationPhoneNumber()); school.setActive(true);
        LocalDate start = LocalDate.now(vnpay.zoneId());
        school.setLicenseStart(start); school.setLicenseEnd(start.plusYears(1).minusDays(1));
        school.setMonthlyTokenQuota(payment.getMonthlyTokenQuota()); school.setStudentQuota(payment.getStudentQuota());
        school.setPlanCode(payment.getPlanCode());
        school.setAnnualPriceVnd(payment.getAnnualPriceVnd() == null ? payment.getAmountVnd() : payment.getAnnualPriceVnd());
        schools.save(school);

        User manager = new User(); manager.setEmail(email); manager.setFullName(payment.getRegistrationManagerName());
        manager.setPassword(payment.getRegistrationPasswordHash()); manager.setSchool(school); manager.setActive(true);
        manager.setRole(roles.findByName(RoleName.SCHOOL.name()).orElseThrow(() ->
            ApiException.unavailable("Role quản lý trường chưa được cấu hình.")));
        // the registrant chose this password on the signup form, so it is not an initial one to be replaced
        manager.setMustChangePassword(false);
        accountAccess.applyPermissions(manager, RoleName.SCHOOL.name(), null, null);
        users.save(manager);
        payment.setSchool(school); payment.setManager(manager);
        payment.setRegistrationPasswordHash(null);
        payment.setLicenseStart(start); payment.setLicenseEnd(start.plusYears(1).minusDays(1));
        payment.setStatus("PAID"); payment.setPaidAt(Instant.now()); payment.setProviderTransactionNo(transactionNo);
    }

    @Transactional
    public Checkout recover(SchoolPaymentRecoveryRequest credentials, String ip) {
        return recoverInternal(credentials, ip);
    }

    private Checkout recoverInternal(SchoolPaymentRecoveryRequest credentials, String ip) {
        requireConfigured();
        String email = credentials.email().trim().toLowerCase(Locale.ROOT);
        var registration = payments.findFirstByRegistrationEmailIgnoreCaseOrderByCreatedAtDesc(email)
            .filter(p -> p.getRegistrationPasswordHash() != null
                && passwords.matches(credentials.password(), p.getRegistrationPasswordHash()));
        if (registration.isPresent()) return recoverPayment(registration.get(), ip);
        var user = users.findByEmail(email)
            .filter(u -> passwords.matches(credentials.password(), u.getPassword()))
            .orElseThrow(() -> ApiException.unauthorized("Email hoặc mật khẩu không đúng."));
        if (user.getSchool() == null || user.getRole() == null || !RoleName.SCHOOL.matches(user.getRole().getName()))
            throw ApiException.forbidden("Tài khoản không có đăng ký trường cần thanh toán.");
        lockedSchool(user.getSchool().getId());
        var latest = payments.findFirstByManagerIdOrderByCreatedAtDesc(user.getId())
            .orElseThrow(() -> ApiException.notFound("Không tìm thấy đăng ký cần thanh toán."));
        return recoverPayment(latest, ip);
    }

    private Checkout recoverPayment(SchoolPayment latest, String ip) {
        var payment = payments.findLockedById(latest.getId()).orElseThrow();
        if ("PAID".equals(payment.getStatus())) return new Checkout(payment.getId(), null);
        if (PENDING.equals(payment.getStatus()) && !payment.getCreatedAt().plusSeconds(900).isAfter(Instant.now())) reconcile(payment);
        if ("PAID".equals(payment.getStatus())) return new Checkout(payment.getId(), null);
        if (REQUIRES_REVIEW.equals(payment.getStatus())) throw ApiException.conflict("Giao dịch cần admin đối soát. Vui lòng liên hệ hỗ trợ.");
        if (!REGISTRATION.equals(payment.getPurpose()) && FAILED.equals(payment.getStatus())) return new Checkout(payment.getId(), null);
        if (PENDING.equals(payment.getStatus())) {
            if (!payment.getCreatedAt().plusSeconds(900).isAfter(Instant.now()))
                throw ApiException.conflict("VNPAY đang xử lý giao dịch. Vui lòng kiểm tra lại trước khi thanh toán lần nữa.");
            return new Checkout(payment.getId(), buildUrl(payment, ip));
        }
        var retry = new SchoolPayment(); retry.setSchool(payment.getSchool()); retry.setManager(payment.getManager());
        retry.setPlanCode(payment.getPlanCode()); retry.setAmountVnd(payment.getAmountVnd()); retry.setAnnualPriceVnd(payment.getAnnualPriceVnd());
        retry.setMonthlyTokenQuota(payment.getMonthlyTokenQuota()); retry.setStudentQuota(payment.getStudentQuota());
        retry.setPurpose(payment.getPurpose()); retry.setLicenseStart(payment.getLicenseStart()); retry.setLicenseEnd(payment.getLicenseEnd());
        retry.setPreviousPlanCode(payment.getPreviousPlanCode());
        retry.setRegistrationSchoolName(payment.getRegistrationSchoolName()); retry.setRegistrationSchoolCode(payment.getRegistrationSchoolCode());
        retry.setRegistrationAddress(payment.getRegistrationAddress()); retry.setRegistrationManagerName(payment.getRegistrationManagerName());
        retry.setRegistrationEmail(payment.getRegistrationEmail()); retry.setRegistrationPhoneNumber(payment.getRegistrationPhoneNumber());
        retry.setRegistrationPasswordHash(payment.getRegistrationPasswordHash());
        payments.save(retry); return new Checkout(retry.getId(), buildUrl(retry, ip));
    }

    Map<String, String> queryProvider(SchoolPayment payment) {
        Map<String,String> fields = new LinkedHashMap<>();
        fields.put("vnp_RequestId", UUID.randomUUID().toString().replace("-", "")); fields.put("vnp_Version", "2.1.0");
        fields.put(VNP_COMMAND, "querydr"); fields.put(VNP_TMN_CODE, vnpay.tmnCode()); fields.put(VNP_TXN_REF, providerTxnRef(payment.getId()));
        fields.put("vnp_TransactionDate", payment.getCreatedAt().atZone(vnpay.zoneId()).format(DATE_FORMAT));
        fields.put("vnp_CreateDate", ZonedDateTime.now(vnpay.zoneId()).format(DATE_FORMAT)); fields.put("vnp_IpAddr", vnpay.serverIp());
        fields.put(VNP_ORDER_INFO, "Query PhysLive payment"); fields.put(VNP_SECURE_HASH, sign(String.join("|", fields.values())));
        try {
            var mapper = new ObjectMapper();
            var request = HttpRequest.newBuilder(URI.create(vnpay.queryUrl())).timeout(vnpay.requestTimeout())
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(fields))).build();
            var response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) throw new java.io.IOException("Query failed");
            return mapper.readValue(response.body(), new TypeReference<Map<String,String>>() { });
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt(); throw ApiException.unavailable("Truy vấn VNPAY bị gián đoạn.");
        } catch (java.io.IOException ex) { throw ApiException.unavailable("Không thể xác minh giao dịch với VNPAY. Vui lòng thử lại."); }
    }

    void reconcile(SchoolPayment payment) { settle(payment, queryProvider(payment)); }

    /** Acts on VNPAY's signed answer about a payment; one it does not know yet may still be on its way until the bill runs out. */
    private void settle(SchoolPayment payment, Map<String, String> fields) {
        String input = java.util.stream.Stream.of("vnp_ResponseId", VNP_COMMAND, VNP_RESPONSE_CODE, "vnp_Message", VNP_TMN_CODE, VNP_TXN_REF, VNP_AMOUNT, "vnp_BankCode", "vnp_PayDate", VNP_TRANSACTION_NO, "vnp_TransactionType", VNP_TRANSACTION_STATUS, VNP_ORDER_INFO, "vnp_PromotionCode", "vnp_PromotionAmount")
            .map(key -> Objects.toString(fields.get(key), "")).collect(Collectors.joining("|"));
        if (!MessageDigest.isEqual(sign(input).getBytes(StandardCharsets.US_ASCII), fields.getOrDefault(VNP_SECURE_HASH, "").toLowerCase(Locale.ROOT).getBytes(StandardCharsets.US_ASCII))
            || !vnpay.tmnCode().equals(fields.get(VNP_TMN_CODE))
            || !payment.getId().equals(parsePaymentId(fields.get(VNP_TXN_REF)).orElse(null)))
            throw ApiException.upstream("Phản hồi VNPAY không hợp lệ.");
        if ("91".equals(fields.get(VNP_RESPONSE_CODE))) {
            if (!payment.getCreatedAt().plusSeconds(900).isAfter(Instant.now())) payment.setStatus(FAILED);
            return;
        }
        if (!"00".equals(fields.get(VNP_RESPONSE_CODE)) || !Long.toString(payment.getAmountVnd() * 100).equals(fields.get(VNP_AMOUNT)))
            throw ApiException.upstream("VNPAY chưa xác minh được giao dịch.");
        if ("00".equals(fields.get(VNP_TRANSACTION_STATUS)) && "01".equals(fields.get("vnp_TransactionType"))) activate(payment, fields.get(VNP_TRANSACTION_NO));
        else if ("02".equals(fields.get(VNP_TRANSACTION_STATUS))) payment.setStatus(FAILED);
    }

    @Scheduled(fixedDelayString = "${VNPAY_RECONCILE_DELAY_MS}")
    public void reconcileExpiredPayments() {
        if (vnpay.tmnCode().isBlank() || vnpay.hashSecret().isBlank()) return;
        // two minutes, not the whole bill: someone who paid and closed the page is served even if VNPAY's call never came
        for (SchoolPayment payment : payments.findByStatusAndCreatedAtBefore(PENDING, Instant.now().minusSeconds(120))) {
            try { askProvider(payment.getId()); }
            catch (RuntimeException ex) {
                log.warn("Payment {} could not be checked with VNPAY: {}", payment.getId(), ex.getMessage());
                // one failed call says nothing about the payment, so it is asked about again; only a lasting silence needs a person
                if (payment.getCreatedAt().plus(ASKED_FOR).isBefore(Instant.now())) giveToAdministrator(payment.getId());
            }
        }
    }

    private void giveToAdministrator(UUID id) {
        transactions.executeWithoutResult(status -> locked(id).filter(payment -> PENDING.equals(payment.getStatus())).ifPresent(payment -> {
            payment.setStatus(REQUIRES_REVIEW);
            events.publishEvent(new RealtimeEvent.Change("/api/auth/payments/" + id, "scheduler"));
        }));
    }

    /**
     * Asks VNPAY about a payment whose outcome is open and acts on the answer. The question is asked outside any
     * transaction; the answer is applied under the same locks, taken in the same order, as VNPAY's own call, so the two
     * may arrive together and the plan is still opened once.
     */
    private void askProvider(UUID id) {
        SchoolPayment asked = payments.findById(id).orElseThrow(() -> ApiException.notFound("Không tìm thấy giao dịch."));
        if (!open(asked)) return;
        Map<String, String> answer = queryProvider(asked);
        transactions.executeWithoutResult(status -> locked(id).filter(SchoolPaymentService::open).ifPresent(payment -> {
            String before = payment.getStatus();
            settle(payment, answer);
            if (!Objects.equals(before, payment.getStatus()))
                events.publishEvent(new RealtimeEvent.Change("/api/auth/payments/" + id, "vnpay-query"));
        }));
    }

    /** Waiting for VNPAY, or set aside because VNPAY could not be asked; one already known as paid is not asked about again. */
    private static boolean open(SchoolPayment payment) {
        return PENDING.equals(payment.getStatus()) || REQUIRES_REVIEW.equals(payment.getStatus()) && payment.getPaidAt() == null;
    }

    /** The payment as it is now, held until the transaction ends; its school is taken first, as everywhere. */
    private Optional<SchoolPayment> locked(UUID id) {
        payments.findById(id).map(SchoolPayment::getSchool).ifPresent(school -> lockedSchool(school.getId()));
        return payments.findLockedById(id).map(payment -> { entityManager.refresh(payment); return payment; });
    }

    /**
     * The result page asks for its payment to be settled now, whether or not VNPAY's own call has come. What VNPAY wrote
     * on the address the buyer came back to is signed like that call and counts as much; VNPAY itself is asked only
     * without it, as it does not answer every server.
     */
    public String confirm(String providerRef, Map<String, String> returned) {
        UUID id = parsePaymentId(providerRef).orElseThrow(() -> ApiException.badRequest("Mã giao dịch không hợp lệ."));
        String before = statusOf(id);
        if (returned != null && id.equals(parsePaymentId(returned.get(VNP_TXN_REF)).orElse(null)) && signedByProvider(returned)) {
            transactions.executeWithoutResult(status -> ipn(returned));
            String after = statusOf(id);
            if (!before.equals(after)) events.publishEvent(new RealtimeEvent.Change("/api/auth/payments/" + id, "vnpay-return"));
            if (!PENDING.equals(after)) return after;
        }
        Instant now = Instant.now();
        if (lastAsked.size() > 1_000) lastAsked.values().removeIf(at -> at.plus(BETWEEN_QUESTIONS).isBefore(now));
        boolean[] ask = { false };
        // the page is public: however often it is asked, VNPAY is not asked more than once in a while about one payment
        lastAsked.compute(id, (key, last) -> {
            ask[0] = last == null || last.plus(BETWEEN_QUESTIONS).isBefore(now);
            return ask[0] ? now : last;
        });
        if (ask[0]) {
            try { askProvider(id); }
            catch (ApiException unavailable) {
                if (unavailable.getStatus() == org.springframework.http.HttpStatus.NOT_FOUND) throw unavailable;
                log.warn("Payment {} could not be checked with VNPAY yet: {}", id, unavailable.getMessage());
            }
        }
        return statusOf(id);
    }

    /** For an administrator, who is told why when VNPAY cannot be asked. */
    public String reconcilePayment(UUID id) {
        askProvider(id);
        return payments.findById(id).orElseThrow().getStatus();
    }

    @Transactional(readOnly = true)
    public List<AdminPaymentRow> adminPayments() {
        return adminPaymentRows(payments.findAllForAdmin());
    }

    @Transactional(readOnly = true)
    public List<AdminPaymentRow> adminPayments(Instant from, Instant to) {
        return adminPaymentRows(payments.findAllForAdminPeriod(from, to));
    }

    @Transactional(readOnly = true)
    public com.example.backend.common.dto.PageResponse<AdminPaymentRow> adminPaymentPage(Instant from, Instant to, int page, int size, String status, String search) {
        String needle = LikePattern.containing(search == null ? "" : SearchText.fold(search.trim()));
        var request = com.example.backend.common.dto.PageResponse.request(page, size, org.springframework.data.domain.Sort.unsorted());
        var result = payments.findAdminPage(from, to, status, needle, request);
        if (page > 0 && result.isEmpty() && result.getTotalElements() > 0)
            result = payments.findAdminPage(from, to, status, needle, request.withPage(result.getTotalPages() - 1));
        return new com.example.backend.common.dto.PageResponse<>(adminPaymentRows(result.getContent()), result.getTotalElements(), result.getTotalPages(), result.getNumber(), size);
    }

    private List<AdminPaymentRow> adminPaymentRows(List<SchoolPayment> source) {
        return source.stream()
                .map(payment -> new AdminPaymentRow(payment.getId(),
                    payment.getSchool() == null ? payment.getRegistrationSchoolName() : payment.getSchool().getName(),
                    payment.getManager() == null ? payment.getRegistrationEmail() : payment.getManager().getEmail(),
                    payment.getPlanCode(), payment.getPreviousPlanCode(), payment.getPurpose(), payment.getAmountVnd(), payment.getStatus(), payment.getCreatedAt(), payment.getPaidAt(), byOperator(payment))).toList();
    }

    private String statusOf(UUID id) {
        var payment = payments.findById(id).orElseThrow(() -> ApiException.notFound("Không tìm thấy giao dịch."));
        return PENDING.equals(payment.getStatus()) && !payment.getCreatedAt().plusSeconds(900).isAfter(Instant.now()) ? "EXPIRED" : payment.getStatus();
    }

    @Transactional(readOnly=true)
    public String status(String providerRef) {
        UUID id = parsePaymentId(providerRef)
            .orElseThrow(() -> ApiException.badRequest("Mã giao dịch không hợp lệ."));
        return statusOf(id);
    }

    static String providerTxnRef(UUID id) {
        return id.toString().replace("-", "");
    }

    private static Optional<UUID> parsePaymentId(String raw) {
        if (raw == null || raw.isBlank()) return Optional.empty();
        String value = raw.trim();
        if (value.matches("(?i)[0-9a-f]{32}")) {
            value = value.replaceFirst("(?i)([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})", "$1-$2-$3-$4-$5");
        }
        try { return Optional.of(UUID.fromString(value)); }
        catch (IllegalArgumentException ex) { return Optional.empty(); }
    }

    private static String clientIp(String ip) {
        if (ip == null || ip.isBlank() || "::1".equals(ip) || "0:0:0:0:0:0:0:1".equals(ip)) return "127.0.0.1";
        return ip;
    }

    private User manager() {
        var user = currentUser.requireCurrentUser();
        if (user.getSchool() == null || user.getRole() == null
                || !RoleName.SCHOOL.matches(user.getRole().getName()) || !user.getSchool().isActive())
            throw ApiException.forbidden("Chỉ quản lý trường đang hoạt động được quản lý gói.");
        return user;
    }

    private School lockedSchool(UUID id) {
        var school = schools.findByIdForUpdate(id).orElseThrow(() -> ApiException.notFound("Không tìm thấy trường"));
        entityManager.refresh(school, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
        return school;
    }

    @Transactional(readOnly=true)
    public Billing billing() { return billing(manager().getSchool()); }

    private Billing billing(School school) {
        long used = LocalDate.now(vnpay.zoneId()).withDayOfMonth(1).equals(school.getTokenUsageMonth()) && school.getUsedTokens() != null ? school.getUsedTokens() : 0;
        long studentsUsed = users.countActiveStudents(school.getId());
        List<PlanChoice> choices = plans.findByActiveTrueOrderByAnnualPriceVndAsc().stream().map(plan -> {
            try {
                Quote quote = quote(school, plan, studentsUsed);
                return new PlanChoice(plan.getCode(), true, quote.purpose(), null);
            } catch (ApiException ex) {
                return new PlanChoice(plan.getCode(), false, null, ex.getMessage());
            }
        }).toList();
        return new Billing(school.getPlanCode(), null, school.getLicenseStart(), school.getLicenseEnd(),
            school.getStudentQuota(), studentsUsed, school.getMonthlyTokenQuota(), used,
            payments.findBySchoolIdOrderByCreatedAtDesc(school.getId()).stream().map(p -> new PaymentRow(p.getId(), p.getPlanCode(), p.getPreviousPlanCode(), p.getPurpose(), p.getAmountVnd(),
                PENDING.equals(p.getStatus()) && p.getCreatedAt().plusSeconds(900).isBefore(Instant.now()) ? "EXPIRED" : p.getStatus(), p.getCreatedAt(), p.getPaidAt(), byOperator(p))).toList(), choices);
    }

    private LicensePlan availablePlan(String code) {
        return plans.findById(code).filter(LicensePlan::isActive).orElseThrow(() -> ApiException.badRequest("Gói không còn khả dụng."));
    }

    @Transactional(readOnly=true)
    public Quote quote(String code) { return quote(manager().getSchool(), availablePlan(code)); }

    private Quote quote(School school, LicensePlan plan) {
        return quote(school, plan, users.countActiveStudents(school.getId()));
    }

    private Quote quote(School school, LicensePlan plan, long studentsUsed) {
        LocalDate today = LocalDate.now(vnpay.zoneId());
        if (plan.getStudentQuota() != null && plan.getStudentQuota() < studentsUsed)
            throw ApiException.conflict("Số học sinh đang hoạt động vượt quota gói này. Vui lòng giảm số tài khoản trước khi đổi gói.");
        if (school.getLicenseEnd() == null || school.getLicenseEnd().isBefore(today))
            return new Quote(plan.getCode(), RENEWAL, plan.getAnnualPriceVnd(), today, today.plusYears(1).minusDays(1));
        if (school.getLicenseStart() != null && school.getLicenseStart().isAfter(today))
            throw ApiException.conflict("Gói của trường bắt đầu từ ngày " + DateTimeFormatter.ofPattern("dd/MM/yyyy").format(school.getLicenseStart()) + ". Từ ngày đó trường mới gia hạn hoặc nâng gói được.");
        if (school.getLicenseStart() == null || school.getAnnualPriceVnd() == null || school.getPlanCode() == null)
            throw ApiException.conflict("Gói hiện tại cần admin xác nhận thông tin trước khi đổi gói.");
        if (school.getPlanCode().equals(plan.getCode()))
            return new Quote(plan.getCode(), RENEWAL, plan.getAnnualPriceVnd(), school.getLicenseStart(), school.getLicenseEnd().plusYears(1));
        long difference = plan.getAnnualPriceVnd() - school.getAnnualPriceVnd();
        if (difference <= 0) throw ApiException.conflict("Không thể hạ gói khi gói hiện tại còn hiệu lực. Chỉ có thể gia hạn gói hiện tại hoặc nâng lên gói lớn hơn.");
        if (!quotaAtLeast(plan.getStudentQuota(), school.getStudentQuota())
                || !quotaAtLeast(plan.getMonthlyTokenQuota(), school.getMonthlyTokenQuota()))
            throw ApiException.conflict("Gói này giảm hạn mức học sinh hoặc token hiện tại nên không thể nâng cấp.");
        long remaining = ChronoUnit.DAYS.between(today, school.getLicenseEnd()) + 1;
        // Renewal can extend a license beyond a year. Price the remaining days
        // against an annual term instead of diluting the upgrade across the
        // complete historical license span.
        long duration = ChronoUnit.DAYS.between(school.getLicenseEnd().minusYears(1), school.getLicenseEnd());
        long amount = BigDecimal.valueOf(difference).multiply(BigDecimal.valueOf(remaining))
            .divide(BigDecimal.valueOf(duration), 0, RoundingMode.CEILING).longValueExact();
        return new Quote(plan.getCode(), "UPGRADE", amount, school.getLicenseStart(), school.getLicenseEnd());
    }

    private static boolean quotaAtLeast(Integer requested, Integer current) {
        return requested == null || current != null && requested >= current;
    }

    @Transactional
    public Checkout purchase(String code, Long expectedAmount, String ip) {
        requireConfigured(); var manager = manager();
        var school = lockedSchool(manager.getSchool().getId());
        var pending = payments.findBySchoolIdOrderByCreatedAtDesc(school.getId()).stream().filter(p -> PENDING.equals(p.getStatus())).findFirst();
        if (pending.isPresent()) {
            var payment = payments.findLockedById(pending.get().getId()).orElseThrow();
            if (!payment.getCreatedAt().plusSeconds(900).isAfter(Instant.now())) reconcile(payment);
            if (!PENDING.equals(payment.getStatus())) return new Checkout(payment.getId(), null);
            if (!payment.getPlanCode().equals(code) || !payment.getCreatedAt().plusSeconds(900).isAfter(Instant.now()))
                throw ApiException.conflict("Còn giao dịch đang xử lý. Vui lòng kiểm tra giao dịch đó trước.");
            if (!Objects.equals(expectedAmount, payment.getAmountVnd())) throw ApiException.conflict("Có giao dịch cũ với số tiền khác. Vui lòng kiểm tra lịch sử thanh toán.");
            return new Checkout(payment.getId(), buildUrl(payment, ip));
        }
        var plan = availablePlan(code);
        var quote = quote(school, plan);
        if (!Objects.equals(expectedAmount, quote.amountVnd())) throw ApiException.conflict("Báo giá đã thay đổi. Vui lòng lấy lại báo giá trước khi thanh toán.");
        var payment = new SchoolPayment(); payment.setSchool(school); payment.setManager(manager);
        payment.setPlanCode(code); payment.setPreviousPlanCode(school.getPlanCode()); payment.setPurpose(quote.purpose());
        payment.setAmountVnd(quote.amountVnd()); payment.setAnnualPriceVnd(plan.getAnnualPriceVnd());
        payment.setStudentQuota(plan.getStudentQuota()); payment.setMonthlyTokenQuota(plan.getMonthlyTokenQuota());
        payment.setLicenseStart(quote.licenseStart()); payment.setLicenseEnd(quote.licenseEnd());
        payments.save(payment); return new Checkout(payment.getId(), buildUrl(payment, ip));
    }

    @Transactional(readOnly=true)
    public List<Notification> notifications() {
        return payments.findTop20ByStatusInOrderByPaidAtDesc(List.of("PAID", REQUIRES_REVIEW)).stream()
            .map(p -> new Notification(p.getId(), p.getSchool() == null ? p.getRegistrationSchoolName() : p.getSchool().getName(),
                p.getPlanCode(), p.getAmountVnd(), p.getPaidAt(), p.getStatus())).toList();
    }
}
