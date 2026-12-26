package com.example.backend.system.account.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.model.enums.PermissionCode;
import com.example.backend.system.account.model.enums.RoleName;
import com.example.backend.system.account.repository.UserRepository;
import com.example.backend.system.school.model.entity.ClassEnrollment;
import com.example.backend.system.school.model.entity.ClassTeacherAssignment;
import com.example.backend.system.school.model.entity.School;
import com.example.backend.system.school.model.entity.SchoolClass;
import com.example.backend.system.school.repository.ClassEnrollmentRepository;
import com.example.backend.system.school.repository.ClassTeacherAssignmentRepository;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * Service for validating role-school consistency rules.
 * Enforces business logic:
 * - Platform roles (ADMIN, MANAGER, REVIEWER) must have school_id = NULL
 * - School roles (SCHOOL, STAFF, STUDENT) must have school_id NOT NULL
 * - Only 1 SCHOOL per school
 */
@Service
@RequiredArgsConstructor
public class RoleValidationService {
    
    private final UserRepository userRepository;
    private final ClassTeacherAssignmentRepository classTeachers;
    private final ClassEnrollmentRepository enrollments;
    
    /**
     * Validate that role-school relationship is consistent.
     * Throws ApiException if validation fails.
     */
    public void validateRoleSchoolConsistency(String roleName, School school) {
        RoleName role = RoleName.from(roleName)
                .orElseThrow(() -> ApiException.badRequest("Vai trò không được hỗ trợ"));
        if (role.isPlatformRole()) {
            if (school != null) {
                throw ApiException.badRequest(String.format("Vai trò hệ thống %s không được gán vào trường", roleName)
                );
            }
        } else {
            if (school == null) {
                throw ApiException.badRequest(String.format("Vai trò %s phải được gán vào một trường", roleName)
                );
            }
        }
    }
    
    /**
     * Validate that only 1 SCHOOL exists per school.
     * Throws ApiException if another active manager exists.
     * 
     * @param schoolId School to check
     * @param excludeUserId User ID to exclude from check (for updates)
     */
    public void validateSingleSchoolManager(UUID schoolId, Integer excludeUserId) {
        if (schoolId == null) {
            return;
        }
        
        long managerCount = userRepository.countBySchoolIdAndRoleNameAndActive(
            schoolId,
            RoleName.SCHOOL.name(),
            true
        );
        
        // If updating existing user, subtract 1 from count
        if (excludeUserId != null) {
            User existingUser = userRepository.findById(excludeUserId).orElse(null);
            if (existingUser != null 
                && existingUser.getSchool() != null 
                && existingUser.getSchool().getId().equals(schoolId)
                && existingUser.getRole() != null
                && RoleName.SCHOOL.matches(existingUser.getRole().getName())
                && Boolean.TRUE.equals(existingUser.getActive())) {
                managerCount--;
            }
        }
        
        if (managerCount > 0) {
            throw ApiException.badRequest("Trường đã có tài khoản quản lý đang hoạt động. Mỗi trường chỉ được có một quản lý."
            );
        }
    }
    
    /**
     * An account leaves its classes before it stops being what they need: a class would otherwise keep a teacher who
     * may no longer teach, or a student of another school.
     */
    public void validateNoClassLeftBehind(User user) {
        String role = user.getRole().getName();
        UUID school = user.getSchool() == null ? null : user.getSchool().getId();
        String taught = classNames(classTeachers.findActiveByTeacherId(user.getId()).stream().map(ClassTeacherAssignment::getSchoolClass)
                .filter(item -> !RoleName.STAFF.matches(role) || !user.hasPermission(PermissionCode.TEACH) || !item.getSchool().getId().equals(school)));
        if (!taught.isEmpty())
            throw ApiException.conflict("Tài khoản đang phụ trách lớp " + taught + ". Hãy giao lớp cho giáo viên khác trước khi thay đổi vai trò, quyền hoặc trường.");
        String joined = classNames(enrollments.findActiveEnrollmentsByStudentId(user.getId()).stream().map(ClassEnrollment::getSchoolClass)
                .filter(item -> !RoleName.STUDENT.matches(role) || !item.getSchool().getId().equals(school)));
        if (!joined.isEmpty())
            throw ApiException.conflict("Tài khoản đang học lớp " + joined + ". Hãy đưa học sinh ra khỏi lớp trước khi thay đổi vai trò hoặc trường.");
    }

    private static String classNames(java.util.stream.Stream<SchoolClass> classes) {
        return classes.map(item -> item.getName() + " (" + item.getSchoolYear() + ")").distinct().collect(java.util.stream.Collectors.joining(", "));
    }

    /**
     * Check if user has permission to perform action on school.
     */
    public boolean canManageSchool(User user, UUID targetSchoolId) {
        if (user == null || !Boolean.TRUE.equals(user.getActive()) || targetSchoolId == null) {
            return false;
        }
        
        String roleName = user.getRole() != null ? user.getRole().getName() : null;
        
        // MANAGER can manage all schools
        if (RoleName.MANAGER.matches(roleName)) {
            return true;
        }
        
        // SCHOOL can only manage their own school
        if (RoleName.SCHOOL.matches(roleName)) {
            return user.getSchool() != null && user.getSchool().getId().equals(targetSchoolId);
        }
        
        return false;
    }
}
