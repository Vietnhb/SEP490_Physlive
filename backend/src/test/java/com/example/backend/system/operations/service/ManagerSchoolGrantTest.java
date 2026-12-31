package com.example.backend.system.operations.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.Role;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.school.dto.SchoolContracts;
import com.example.backend.system.school.model.entity.LicensePlan;
import com.example.backend.system.school.model.entity.School;
import com.example.backend.system.school.repository.LicensePlanRepository;
import com.example.backend.system.school.repository.SchoolRepository;
import com.example.backend.system.school.service.LicenseCheckService;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ManagerSchoolGrantTest {
    private final SchoolRepository schools = mock(SchoolRepository.class);
    private final LicensePlanRepository plans = mock(LicensePlanRepository.class);
    private final CurrentUserService current = mock(CurrentUserService.class);
    private final AdminOperationsService service = new AdminOperationsService(schools, null, null, plans, null, null, current);
    private final LicensePlan plan = new LicensePlan();
    private final UUID id = UUID.randomUUID();
    private School saved;

    @BeforeEach
    void setup() {
        plan.setCode("PRO");
        plan.setStudentQuota(650);
        plan.setAnnualPriceVnd(9000000L);
        plan.setMonthlyTokenQuota(null);
        when(plans.findById("PRO")).thenReturn(Optional.of(plan));
        User manager = new User();
        manager.setId(12);
        when(current.requireCurrentUser()).thenReturn(manager);
        when(schools.save(any())).thenAnswer(call -> {
            saved = call.getArgument(0);
            saved.setId(id);
            return saved;
        });
        when(schools.recordInitialGrant(id, 12)).thenReturn(1);
    }

    private SchoolContracts.Save request(LocalDate start, String code) {
        return new SchoolContracts.Save("TH01", "Trường A", "Hà Nội", true, start, code);
    }

    @Test
    void grantsAnnualAccessWithoutAPaymentAndPreservesTermsOnEdit() {
        var today = LocalDate.now();
        var result = service.createSchool(request(today, "PRO"));
        assertEquals(today.plusYears(1).minusDays(1), result.licenseEnd());
        assertEquals("ACTIVE", result.subscriptionStatus());
        assertEquals(650, result.studentQuota());
        assertEquals(9000000L, result.annualPriceVnd());
        assertNull(result.monthlyTokenQuota());
        var account = new User();
        var role = new Role();
        role.setName("SCHOOL");
        account.setRole(role);
        account.setSchool(saved);
        account.setActive(true);
        assertTrue(new LicenseCheckService().canPerformWriteOperations(account));
        when(schools.findByIdForUpdate(id)).thenReturn(Optional.of(saved));
        plan.setStudentQuota(1);
        var edit = service.updateSchool(id, new SchoolContracts.Save("TH01", "Trường A", "Huế", false, today.plusDays(60), "OTHER"));
        assertEquals(result.licenseStart(), edit.licenseStart());
        assertEquals(result.licenseEnd(), edit.licenseEnd());
        assertEquals("PRO", edit.planCode());
        assertEquals(650, edit.studentQuota());
        assertEquals("SUSPENDED", edit.subscriptionStatus());
        verify(schools).recordInitialGrant(id, 12);
    }

    @Test
    void futurePlanIsScheduledAndHasNoEarlyWriteAccess() {
        plan.setMonthlyTokenQuota(400);
        var start = LocalDate.of(LocalDate.now().getYear()+1, 9, 1);
        var result = service.createSchool(request(start, "PRO"));
        assertEquals("UPCOMING", result.subscriptionStatus());
        assertEquals(400, result.monthlyTokenQuota());
        assertEquals(LocalDate.of(start.getYear()+1, 8, 31), result.licenseEnd());
        var user = new User();
        user.setSchool(saved);
        var status = new LicenseCheckService().status(user);
        assertEquals(start, status.getUpcomingStart());
        assertFalse(status.isCanPerformWriteOperations());
    }

    @Test
    void refusesMissingInactiveOrExpiredGrantsBeforeSaving() {
        assertThrows(ApiException.class, () -> service.createSchool(request(null, "PRO")));
        assertThrows(ApiException.class, () -> service.createSchool(request(LocalDate.now(), null)));
        assertThrows(ApiException.class, () -> service.createSchool(request(LocalDate.now(), "UNKNOWN")));
        assertThrows(ApiException.class, () -> service.createSchool(request(LocalDate.now().minusYears(2), "PRO")));
        plan.setActive(false);
        assertThrows(ApiException.class, () -> service.createSchool(request(LocalDate.now(), "PRO")));
        verify(schools, never()).save(any());
    }
}
