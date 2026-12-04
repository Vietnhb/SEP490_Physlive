package com.example.backend.system.school.controller;
import com.example.backend.system.school.service.CustomerContactService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/api/reports/customer-usage/{schoolId}/school")
@RequiredArgsConstructor
public class CustomerContactController {
 private final CustomerContactService service;
 @GetMapping public CustomerContactService.SchoolInfo school(@PathVariable UUID schoolId){return service.school(schoolId);}
}
