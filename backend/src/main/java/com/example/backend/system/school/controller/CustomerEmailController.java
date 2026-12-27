package com.example.backend.system.school.controller;
import com.example.backend.system.school.service.CustomerEmailService;
import com.example.backend.system.school.dto.CustomerEmailContracts;
import java.util.UUID;import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
@RestController @RequiredArgsConstructor @RequestMapping("/api/reports/customer-usage/{schoolId}/emails")
public class CustomerEmailController {
 private final CustomerEmailService service;
 @GetMapping public CustomerEmailContracts.Page list(@PathVariable UUID schoolId,@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="10") int size){return service.list(schoolId,page,size);}
 @GetMapping("/{emailId}") public CustomerEmailContracts.Mail detail(@PathVariable UUID schoolId,@PathVariable UUID emailId){return service.detail(schoolId,emailId);}
}
