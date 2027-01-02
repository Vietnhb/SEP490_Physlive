package com.example.backend.system.school.controller;

import com.example.backend.system.account.dto.CreateManagedUserRequest;
import com.example.backend.system.account.dto.ResetManagedPasswordRequest;
import com.example.backend.system.account.dto.UpdateManagedUserRequest;
import com.example.backend.system.account.dto.UserStatusResponse;
import com.example.backend.system.account.service.AdminService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/schools/{schoolId}/users")
@RequiredArgsConstructor
public class SchoolManagementController {
    private final AdminService adminService;
    private final com.example.backend.system.school.service.SchoolAccountProfileService profileService;

    @GetMapping("/{userId}/profile")
    public com.example.backend.system.school.dto.SchoolAccountProfile profile(@PathVariable UUID schoolId,
            @PathVariable Integer userId) {
        return profileService.profile(schoolId, userId);
    }

    @GetMapping("/page")
    public AdminService.UserPage page(@PathVariable UUID schoolId,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "0") int page,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "10") int size,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "") String query,
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "ALL") String role) {
        return adminService.usersPage(schoolId, page, size, query, role, "ALL", "");
    }

    /** {@code id} is null while the school has no department head. */
    public record DepartmentHead(Integer id) { }

    @GetMapping("/department-head")
    public DepartmentHead departmentHead(@PathVariable UUID schoolId) {
        return new DepartmentHead(adminService.departmentHead(schoolId));
    }

    @GetMapping
    public List<UserStatusResponse> list(@PathVariable UUID schoolId) {
        return adminService.usersForSchool(schoolId);
    }

    @PostMapping
    public UserStatusResponse create(@PathVariable UUID schoolId,
                                     @Valid @RequestBody CreateManagedUserRequest request) {
        return adminService.createUserForSchool(schoolId, request);
    }

    @PutMapping("/{userId}")
    public UserStatusResponse update(@PathVariable UUID schoolId, @PathVariable Integer userId,
                                     @Valid @RequestBody UpdateManagedUserRequest request) {
        return adminService.updateUserForSchool(schoolId, userId, request);
    }

    @PostMapping("/{userId}/reset-password")
    public UserStatusResponse resetPassword(@PathVariable UUID schoolId, @PathVariable Integer userId,
                                           @Valid @RequestBody ResetManagedPasswordRequest request) {
        return adminService.resetPasswordForSchool(schoolId, userId, request.newPassword());
    }

    @PutMapping("/{userId}/suspend")
    public UserStatusResponse suspend(@PathVariable UUID schoolId, @PathVariable Integer userId, @Valid @RequestBody com.example.backend.system.account.dto.SuspendAccountRequest request) {
        return adminService.suspendForSchool(schoolId, userId, request.reason());
    }

    @PutMapping("/{userId}/restore")
    public UserStatusResponse restore(@PathVariable UUID schoolId, @PathVariable Integer userId) {
        return adminService.setActiveForSchool(schoolId, userId, true);
    }
}
