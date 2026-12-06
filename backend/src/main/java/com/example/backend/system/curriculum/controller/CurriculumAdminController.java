package com.example.backend.system.curriculum.controller;

import com.example.backend.system.curriculum.dto.CurriculumNodeRequest;
import com.example.backend.system.curriculum.dto.CurriculumTopicRequest;
import com.example.backend.system.curriculum.dto.CurriculumTreeResponse;
import com.example.backend.system.curriculum.service.CurriculumAdminService;
import jakarta.validation.Valid;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/curriculum")
@RequiredArgsConstructor
public class CurriculumAdminController {
    private final CurriculumAdminService service;

    @PostMapping("/topics")
    public CurriculumTreeResponse topic(@Valid @RequestBody CurriculumTopicRequest request) {
        return service.createTopic(request);
    }

    @PostMapping("/topics/{topicId}/modules")
    public CurriculumTreeResponse module(@PathVariable UUID topicId, @Valid @RequestBody CurriculumNodeRequest request) {
        return service.createModule(topicId, request);
    }

    @PostMapping("/modules/{moduleId}/levels")
    public CurriculumTreeResponse level(@PathVariable UUID moduleId, @Valid @RequestBody CurriculumNodeRequest request) {
        return service.createLevel(moduleId, request);
    }

    @PostMapping("/levels/{levelId}/lessons")
    public CurriculumTreeResponse lesson(@PathVariable UUID levelId, @Valid @RequestBody CurriculumNodeRequest request) {
        return service.createLesson(levelId, request);
    }
}
