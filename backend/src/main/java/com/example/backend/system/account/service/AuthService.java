package com.example.backend.system.account.service;

import com.example.backend.exception.ApiException;
import com.example.backend.security.JwtUtil;
import com.example.backend.security.PasswordPolicy;
import com.example.backend.system.account.dto.LoginResponse;
import com.example.backend.system.account.dto.UserResponse;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.model.enums.RoleName;
import com.example.backend.system.account.repository.UserRepository;
import com.example.backend.system.school.dto.SchoolPaymentContracts.LicensePlanResponse;
import com.example.backend.system.school.repository.LicensePlanRepository;
import com.example.backend.system.school.service.LicenseCheckService;
import java.util.List;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class AuthService {
    private final UserRepository userRepository;
    private final JwtUtil jwtUtil;
    private final PasswordEncoder passwordEncoder;
    private final LicensePlanRepository licensePlanRepository;
    private final LicenseCheckService licenseCheckService;
    private final GoogleIdentityService google;
    private final IdentityLinkService identities;

    @Transactional(readOnly = true)
    public List<LicensePlanResponse> plans() {
        return licensePlanRepository.findByActiveTrueOrderByAnnualPriceVndAsc().stream()
                .map(LicensePlanResponse::from).toList();
    }

    @Transactional
    public LoginResponse login(String email, String password) {
        String normalizedEmail = email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
        User user = userRepository.findByEmail(normalizedEmail)
                .orElseThrow(() -> ApiException.unauthorized("Email hoặc mật khẩu không đúng"));

        if (!PasswordPolicy.matches(password, user.getPassword(), passwordEncoder)) {
            throw ApiException.unauthorized("Email hoặc mật khẩu không đúng");
        }
        // Upgrade legacy credentials on successful authentication; never persist raw passwords again.
        if (!user.getPassword().startsWith("$2")) {
            PasswordPolicy.requireEncodable(password);
            user.setPassword(passwordEncoder.encode(password));
            user.setMustChangePassword(true);
        }
        return issue(user);
    }

    /** Where the browser goes to sign in with Google, coming back to the given web origin. */
    public java.util.Map<String, String> googleStart(String origin) {
        return java.util.Map.of("url", google.authorizeUrl(origin));
    }

    /**
     * Signs in with the Google account behind a Supabase access token: the PhysLive account it is linked to, or else the
     * account whose email is that Google address, once Google has confirmed it (that account is then linked to it).
     * Accounts are handed out by schools and PhysLive, so an unknown Google account opens nothing.
     */
    @Transactional
    public LoginResponse loginWithGoogle(String accessToken) {
        GoogleIdentityService.GoogleAccount account = google.verify(accessToken);
        java.util.Optional<User> linked = identities.owner(account.subject()).flatMap(userRepository::findById);
        User user = linked.or(() -> account.emailVerified() ? userRepository.findByEmail(account.email()) : java.util.Optional.empty())
                .orElseThrow(() -> ApiException.unauthorized("Tài khoản Google này chưa liên kết với tài khoản PhysLive nào. "
                        + "Hãy đăng nhập bằng mật khẩu rồi liên kết Google trong Hồ sơ cá nhân."));
        LoginResponse response = issue(user);
        if (linked.isEmpty()) identities.link(user.getId(), account);
        identities.used(account.subject());
        return response;
    }

    /** The checks every way of signing in shares once the person is known, then the PhysLive token. */
    private LoginResponse issue(User user) {
        // Explicitly suspended accounts may authenticate only to access the appeal portal.
        // JwtFilter restricts their token on every request; unknown legacy active flags stay blocked.
        if (user.getActive() == null) {
            throw ApiException.forbidden("Tài khoản đang bị khóa. Vui lòng liên hệ quản trị viên.");
        }
        boolean suspended = user.isSuspendedReadOnly();

        // Check if school is deactivated
        if (!suspended && user.getSchool() != null && Boolean.FALSE.equals(user.getSchool().isActive())) {
            throw ApiException.forbidden("Tài khoản trường đã bị vô hiệu hóa. Vui lòng liên hệ quản trị viên.");
        }

        String role = user.getRole() == null ? null : user.getRole().getName();
        RoleName roleName = RoleName.from(role)
                .orElseThrow(() -> ApiException.forbidden("Tài khoản chưa được thiết lập vai trò"));
        if (!suspended && !user.isMustChangePassword() && (roleName == RoleName.STAFF || roleName == RoleName.STUDENT)
                && !licenseCheckService.isLicenseActive(user)) {
            throw ApiException.forbidden("Gói của trường chưa có hiệu lực. Vui lòng liên hệ quản lý trường.");
        }

        user.setLastLogin(java.time.Instant.now());
        userRepository.save(user);

        boolean billingRequired = roleName == RoleName.SCHOOL
                && !licenseCheckService.isLicenseActive(user);
        return new LoginResponse(jwtUtil.generateToken(user.getEmail(), role),
                UserResponse.from(user, billingRequired));
    }

}
