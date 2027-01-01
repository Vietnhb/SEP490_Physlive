package com.example.backend.system.school.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.model.enums.RoleName;
import com.example.backend.system.school.dto.LicenseStatusResponse;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class LicenseCheckService {
    @Value("${physlive.license.warning-days}")
    private int warningDays;

    public boolean isLicenseActive(User user) {
        if (user == null || !Boolean.TRUE.equals(user.getActive()) || user.getRole() == null) return false;
        String role = user.getRole().getName();
        RoleName roleName = RoleName.from(role).orElse(null);
        if (roleName == null) return false;
        if (roleName.isPlatformRole()) return user.getSchool() == null;
        return roleName.isSchoolRole() && user.getSchool() != null
                && user.getSchool().isActive() && user.getSchool().isLicenseActive();
    }

    /** The day the plan of the person's school begins, while that day is still to come; null otherwise. */
    public LocalDate startsOn(User user) {
        LocalDate start = user == null || user.getSchool() == null ? null : user.getSchool().getLicenseStart();
        return start != null && start.isAfter(LocalDate.now()) ? start : null;
    }

    public boolean isInGraceMode(User user) {
        if (user == null || user.getSchool() == null || !Boolean.TRUE.equals(user.getActive())) return false;
        var school = user.getSchool();
        return school.isActive() && school.getLicenseEnd() != null
                && school.getLicenseEnd().isBefore(LocalDate.now());
    }

    public boolean shouldShowRenewalBanner(User user) {
        return user != null && user.getSchool() != null && user.getSchool().getLicenseEnd() != null
                && ChronoUnit.DAYS.between(LocalDate.now(), user.getSchool().getLicenseEnd()) <= warningDays;
    }

    public boolean canPerformWriteOperations(User user) {
        return isLicenseActive(user);
    }

    /** Managing a school waits for its plan; a department head placing people in classes is teaching work and does not. */
    public void requireWriteAccess(User user) {
        boolean staff = user != null && Boolean.TRUE.equals(user.getActive()) && user.getRole() != null && RoleName.STAFF.matches(user.getRole().getName());
        if (!staff && !canPerformWriteOperations(user))
            throw ApiException.forbidden("Trường cần có gói sử dụng còn hiệu lực để thực hiện thao tác này");
    }

    public LicenseStatusResponse status(User user) {
        var end = user.getSchool() == null ? null : user.getSchool().getLicenseEnd();
        var start = startsOn(user);
        return new LicenseStatusResponse(isLicenseActive(user), isInGraceMode(user),
                shouldShowRenewalBanner(user), end == null ? 0 : ChronoUnit.DAYS.between(LocalDate.now(), end),
                canPerformWriteOperations(user), end == null ? null : end.toString(), start == null ? null : start.toString());
    }
}
