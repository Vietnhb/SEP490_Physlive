package com.example.backend.system.school.dto;

import com.example.backend.system.school.model.entity.LicensePlan;
import com.example.backend.common.text.InputRules;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Requests and responses for school operations. */
public final class SchoolPaymentContracts {
    private SchoolPaymentContracts() { }

    public record LicensePlanResponse(String code, String name, String description, Long annualPriceVnd,
                                      Integer studentQuota, Integer monthlyTokenQuota, boolean active) {
        public static LicensePlanResponse from(LicensePlan plan) {
            return new LicensePlanResponse(plan.getCode(), plan.getName(), plan.getDescription(), plan.getAnnualPriceVnd(),
                    plan.getStudentQuota(), plan.getMonthlyTokenQuota(), plan.isActive());
        }
    }

    public record SchoolRegistrationRequest(
            @NotBlank String planCode,
            @NotBlank @Size(max = 200) String schoolName,
            @NotBlank @Size(max = 80) @Pattern(regexp = InputRules.SCHOOL_CODE) String schoolCode,
            @NotBlank @Size(max = 300) String address,
            @NotBlank @Size(max = 200) String fullName,
            @NotBlank @Email(regexp = InputRules.EMAIL) @Size(max = 100) String email,
            @NotBlank @Size(max = 20) @Pattern(regexp = InputRules.PHONE, message = "Nhập số điện thoại Việt Nam, ví dụ 0901234567") String phoneNumber,
            @NotBlank @Size(min = 8, max = 72) String password) {
    }

    public record SchoolPaymentRecoveryRequest(
            @NotBlank @Email String email,
            @NotBlank String password) {
    }

    public record SchoolPaymentPlanChoiceRequest(
            @NotBlank String planCode,
            @Positive Long expectedAmountVnd) {
    }

    public record Checkout(UUID paymentId, String paymentUrl) { }
    public record Notification(UUID id, String schoolName, String planCode, Long amountVnd, Instant paidAt, String status) { }
    public record Quote(String planCode, String purpose, long amountVnd, LocalDate licenseStart, LocalDate licenseEnd) { }
    public record PaymentRow(UUID id, String planCode, String previousPlanCode, String purpose, Long amountVnd, String status, Instant createdAt, Instant paidAt, boolean byOperator) { }
    /** {@code byOperator}: recorded by PhysLive when it gave the school its plan, not paid through VNPAY. */
    public record AdminPaymentRow(UUID id, String schoolName, String managerEmail, String planCode, String previousPlanCode, String purpose, Long amountVnd, String status, Instant createdAt, Instant paidAt, boolean byOperator) { }

    public record PaymentKpis(long grossPaidVnd, long paidTransactions, long pendingTransactions,
                              long reviewTransactions, long failedTransactions, long totalTransactions) { }
    public record RevenuePoint(String key, String label, long revenueVnd, long transactions) { }
    public record PackageRevenue(String planCode, long revenueVnd, long transactions) { }
    public record PaymentStatusBreakdown(String status, long transactions) { }
    public record PaymentAnalytics(String period, int year, Integer month, Integer quarter, String timezone,
                                   Instant from, Instant to, PaymentKpis kpis, List<RevenuePoint> trend,
                                   List<PackageRevenue> packages, List<PaymentStatusBreakdown> statuses) { }
    public record PlanChoice(String planCode, boolean allowed, String purpose, String reason) { }
    public record Billing(String planCode, String nextPlanCode, LocalDate licenseStart, LocalDate licenseEnd,
        Integer studentQuota, long studentsUsed, Integer monthlyTokenQuota, long tokensUsed, List<PaymentRow> payments,
        List<PlanChoice> planChoices) { }
}
