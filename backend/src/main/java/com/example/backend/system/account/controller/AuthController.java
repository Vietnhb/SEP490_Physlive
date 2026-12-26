package com.example.backend.system.account.controller;

import com.example.backend.system.account.dto.LoginRequest;
import com.example.backend.system.account.dto.LoginResponse;
import com.example.backend.system.account.service.AuthService;
import com.example.backend.system.school.dto.SchoolPaymentContracts.LicensePlanResponse;
import jakarta.validation.Valid;
import java.util.List;
import lombok.AllArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth/")
@AllArgsConstructor
public class AuthController {
    private final AuthService authService;
    private final com.example.backend.security.SignInAttempts attempts;

    @GetMapping("plans")
    public List<LicensePlanResponse> plans() {
        return authService.plans();
    }

    @PostMapping("login")
    public LoginResponse login(@Valid @RequestBody LoginRequest request, jakarta.servlet.http.HttpServletRequest http) {
        return attempts.guard(request.getEmail(), http.getRemoteAddr(), () -> authService.login(request.getEmail(), request.getPassword()));
    }

    @GetMapping("google/start")
    public java.util.Map<String, String> googleStart(@org.springframework.web.bind.annotation.RequestParam String origin) {
        return authService.googleStart(origin);
    }

    @PostMapping("google")
    public LoginResponse google(@RequestBody com.example.backend.system.account.service.IdentityLinkService.TokenRequest request) {
        return authService.loginWithGoogle(request == null ? null : request.accessToken());
    }

    @PostMapping("logout")
    public ResponseEntity<Void> logout() {
        org.springframework.security.core.context.SecurityContextHolder.clearContext();
        return ResponseEntity.noContent().build();
    }
}
