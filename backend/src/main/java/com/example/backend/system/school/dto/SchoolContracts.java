package com.example.backend.system.school.dto;

import com.example.backend.system.school.model.entity.School;
import com.example.backend.common.text.InputRules;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import java.util.List;

/** Platform school-management inputs and detached school details. */
public final class SchoolContracts {
    private SchoolContracts() { }

    public record Save(@NotBlank @Size(max = 80) @Pattern(regexp = InputRules.SCHOOL_CODE, message = "Chỉ gồm chữ không dấu, số, dấu gạch ngang hoặc gạch dưới") String code,
                       @NotBlank @Size(max = 200) String name,
                       @Size(max = 300) String address, boolean active,
                       LocalDate licenseStart, @Size(max = 40) String planCode) { }

    public record Response(UUID id, String name, String code, String shortName, String address,
                           String provinceCity, String phoneNumber, String contactEmail,
                           LocalDate licenseStart, LocalDate licenseEnd, boolean active,
                           Integer monthlyTokenQuota, Integer studentQuota, String planCode,
                           Long annualPriceVnd, String nextPlanCode, Long usedTokens,
                           LocalDate tokenUsageMonth, Instant createdAt, Instant updatedAt,
                           boolean licenseActive, String subscriptionStatus) {
        public static Response from(School school) {
            return new Response(school.getId(), school.getName(), school.getCode(), school.getShortName(),
                    school.getAddress(), school.getProvinceCity(), school.getPhoneNumber(), school.getContactEmail(),
                    school.getLicenseStart(), school.getLicenseEnd(), school.isActive(), school.getMonthlyTokenQuota(),
                    school.getStudentQuota(), school.getPlanCode(), school.getAnnualPriceVnd(), school.getNextPlanCode(),
                    school.getUsedTokens(), school.getTokenUsageMonth(), school.getCreatedAt(), school.getUpdatedAt(),
                    school.isLicenseActive(), subscriptionStatus(school));
        }

        private static String subscriptionStatus(School school) {
            if (!school.isActive()) return "SUSPENDED";
            if (school.getLicenseStart() == null || school.getLicenseEnd() == null) return "UNLICENSED";
            if (school.getLicenseEnd().isBefore(LocalDate.now())) return "EXPIRED";
            if (school.getLicenseStart().isAfter(LocalDate.now())) return "UPCOMING";
            return "ACTIVE";
        }
    }

    public record ManagerAccount(Integer id, String fullName, String email, boolean active) { }
    public record InitialGrant(Integer grantedBy, Instant grantedAt, String planCode, LocalDate licenseStart, LocalDate licenseEnd) { }
    public record Subscription(Response school, String planName, List<ManagerAccount> managers,
                               long studentsUsed, long tokensUsed, LocalDate usageMonth, InitialGrant initialGrant) { }
}
