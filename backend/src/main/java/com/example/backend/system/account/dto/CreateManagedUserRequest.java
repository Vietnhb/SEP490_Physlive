package com.example.backend.system.account.dto;

import com.example.backend.common.text.InputRules;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

public record CreateManagedUserRequest(
        @Email(regexp = InputRules.EMAIL) @NotBlank @Size(max = 254) String email,
        @NotBlank @Size(min = 8, max = 120) String password,
        @NotBlank @Size(max = 120) String fullName,
        @NotBlank String role,
        String institutionId,
        @PastOrPresent LocalDate dateOfBirth,
        @Size(max = 100_000) String avatarUrl,
        java.util.List<String> permissions) {
    public CreateManagedUserRequest(String email, String password, String fullName, String role, String institutionId) {
        this(email, password, fullName, role, institutionId, null, null, null);
    }

    public CreateManagedUserRequest(String email, String password, String fullName, String role,
                                    String institutionId, LocalDate dateOfBirth, String avatarUrl) {
        this(email, password, fullName, role, institutionId, dateOfBirth, avatarUrl, null);
    }
}
