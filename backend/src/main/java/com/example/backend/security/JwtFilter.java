package com.example.backend.security;

import com.example.backend.base.web.dto.ErrorResponse;
import com.example.backend.system.account.model.enums.RoleName;
import com.example.backend.system.account.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@RequiredArgsConstructor
public class JwtFilter extends OncePerRequestFilter {
    private static final String CURRENT_USER_ROUTE = "/api/user/me";
    private static final String SCHOOL_DISABLED_MESSAGE =
            "Trường đã bị vô hiệu hóa. Vui lòng liên hệ quản trị viên.";
    private static final List<String> AI_ROUTES = List.of("/api/simulation/understand", "/api/simulation/revise", "/api/simulation/generate");
    private static final String AI_NEEDS_PLAN_MESSAGE =
            "Gói của trường đã hết hiệu lực nên chưa tạo được mô phỏng bằng AI. Các chức năng khác vẫn dùng bình thường.";
    private static final String MANAGING_NEEDS_PLAN_MESSAGE =
            "Gói của trường đã hết hiệu lực nên hiện chỉ xem được. Vui lòng gia hạn gói để thêm hoặc sửa.";

    private static final java.time.format.DateTimeFormatter DAY = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final JwtUtil jwtUtil;
    private final UserRepository userRepository;
    private final com.example.backend.system.school.service.LicenseCheckService licenseCheckService;
    private final ObjectMapper objectMapper;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String authHeader = request.getHeader("Authorization");
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            Claims claims;
            try {
                claims = jwtUtil.extractClaims(authHeader.substring(7));
            } catch (JwtException | IllegalArgumentException ignored) {
                SecurityContextHolder.clearContext();
                filterChain.doFilter(request, response);
                return;
            }
            if (!signIn(claims, request, response)) return;
        }
        filterChain.doFilter(request, response);
    }

    /** Signs the token's account in for this request; false when a refusal was written and the request stops here. */
    private boolean signIn(Claims claims, HttpServletRequest request, HttpServletResponse response) throws IOException {
        String email = claims.getSubject();
        var currentUser = userRepository.findByEmail(email);
        if (currentUser.isEmpty()) return true;
        var user = currentUser.get();
        // signed in before the password was changed or reset: treated as not signed in
        if (jwtUtil.outdated(claims, user.getPassword())) return true;
        String path = request.getRequestURI().substring(request.getContextPath().length());
        if (user.isSuspendedReadOnly()) return signInSuspended(user, email, request.getMethod(), path, response);
        if (user.getSchool() != null && !user.getSchool().isActive()) {
            writeForbidden(response, SCHOOL_DISABLED_MESSAGE);
            return false;
        }
        if (user.getRole() == null) return true;
        RoleName currentRole = RoleName.from(user.getRole().getName()).orElse(null);
        if (currentRole == null) {
            writeForbidden(response, "Tài khoản chưa được thiết lập vai trò");
            return false;
        }
        if (!allowedByAccountState(user, currentRole.name(), request.getMethod(), path, response)) return false;
        UsernamePasswordAuthenticationToken authentication =
                new UsernamePasswordAuthenticationToken(email, null,
                        List.of(new SimpleGrantedAuthority(currentRole.authority())));
        SecurityContextHolder.getContext().setAuthentication(authentication);
        request.setAttribute(com.example.backend.system.realtime.dto.RealtimeViewer.USER_ATTRIBUTE, user);
        return true;
    }

    /** A suspended account may only use its appeal pages; anything else gets the suspension notice. */
    private boolean signInSuspended(com.example.backend.system.account.model.entity.User user, String email, String method, String path,
                                    HttpServletResponse response) throws IOException {
        if (!isSuspendedPortalPath(method, path)) {
            String reason = user.getSuspensionReason() == null ? "" : user.getSuspensionReason().trim();
            // the reason is free text: close it as a sentence so the next one does not run into it
            String reasonMsg = reason.isEmpty() ? "" : " Lý do: " + reason + (reason.matches(".*[.!?…]$") ? "" : ".");
            writeForbidden(response, "Tài khoản đang bị tạm khóa." + reasonMsg + " Bạn chỉ có thể gửi và theo dõi khiếu nại tài khoản.");
            return false;
        }
        RoleName role = user.getRole() == null ? null : RoleName.from(user.getRole().getName()).orElse(null);
        if (role == null) {
            writeForbidden(response, "Tài khoản chưa được thiết lập vai trò");
            return false;
        }
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(email, null,
                List.of(new SimpleGrantedAuthority(role.authority()))));
        return true;
    }

    /** The first password change and the school's licence gate what an active account may do. */
    private boolean allowedByAccountState(com.example.backend.system.account.model.entity.User user, String role, String method, String path,
                                          HttpServletResponse response) throws IOException {
        boolean passwordLifecyclePath = isPasswordLifecyclePath(method, path);
        if (user.isMustChangePassword() && !passwordLifecyclePath) {
            SecurityContextHolder.clearContext();
            writePasswordChangeRequired(response);
            return false;
        }
        boolean write = !List.of("GET", "HEAD", "OPTIONS").contains(method);
        if (!write || passwordLifecyclePath) return true;
        if (RoleName.from(role).filter(RoleName::isSchoolRole).isPresent() && changesSchoolWork(path)) {
            java.time.LocalDate start = licenseCheckService.startsOn(user);
            if (start != null) {
                writeForbidden(response, "Gói của trường bắt đầu từ ngày " + DAY.format(start) + ". Trước ngày đó chỉ xem được, chưa thêm hoặc sửa được.");
                return false;
            }
        }
        // only a request the plan decides about has to look at the plan
        String refusal = null;
        if (RoleName.SCHOOL.matches(role) && changesSchoolWork(path)) refusal = MANAGING_NEEDS_PLAN_MESSAGE;
        else if (RoleName.STAFF.matches(role) && AI_ROUTES.contains(path)) refusal = AI_NEEDS_PLAN_MESSAGE;
        if (refusal == null || licenseCheckService.isLicenseActive(user)) return true;
        writeForbidden(response, refusal);
        return false;
    }

    /**
     * What waits for the plan: any change but one's own settings, renewing the plan and asking for support. Before the
     * plan begins this holds for everyone of the school. After it has ended it holds for the school's own account;
     * teaching goes on, and only making simulations with AI waits.
     */
    private static boolean changesSchoolWork(String path) {
        return path.startsWith("/api/") && !path.startsWith("/api/auth/") && !path.startsWith("/api/user/me/")
                && !path.startsWith("/api/notifications/read") && !path.startsWith("/api/support/")
                && !path.startsWith("/api/school/billing/") && !path.endsWith("/compute") && !path.endsWith("/compute/runs");
    }

    private static boolean isSuspendedPortalPath(String method, String path) {
        return "GET".equals(method) && (List.of(CURRENT_USER_ROUTE, "/api/appeals/my", "/api/support/mine").contains(path)
                || path.matches("/api/appeals/[0-9a-fA-F-]{36}/evidence(?:/[0-9a-fA-F-]{36})?"))
                || "POST".equals(method) && List.of("/api/appeals", "/api/auth/logout").contains(path);
    }

    private static boolean isPasswordLifecyclePath(String method, String path) {
        return "GET".equals(method) && CURRENT_USER_ROUTE.equals(path)
                || "PUT".equals(method) && "/api/user/me/password".equals(path)
                || "POST".equals(method) && "/api/auth/logout".equals(path);
    }

    private void writePasswordChangeRequired(HttpServletResponse response) throws IOException {
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType(org.springframework.http.MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        objectMapper.writeValue(response.getOutputStream(), new ErrorResponse(HttpServletResponse.SC_FORBIDDEN,
                "Vui lòng đổi mật khẩu khởi tạo trước khi sử dụng hệ thống.", "PASSWORD_CHANGE_REQUIRED", null));
    }

    private void writeForbidden(HttpServletResponse response, String message) throws IOException {
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType(org.springframework.http.MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        objectMapper.writeValue(response.getOutputStream(), new ErrorResponse(
                HttpServletResponse.SC_FORBIDDEN, message));
    }
}
