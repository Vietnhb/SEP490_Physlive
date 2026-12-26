package com.example.backend.system.library.controller;

import com.example.backend.system.library.dto.LibraryItemResponse;
import com.example.backend.system.library.dto.LibraryModeration;
import com.example.backend.system.library.model.enums.LibraryModerationStatus;
import com.example.backend.system.library.service.LibraryModerationService;
import com.example.backend.system.simulation.service.SimulationService;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/reviewer/library")
@RequiredArgsConstructor
public class LibraryModerationController {
    private final LibraryModerationService service;
    private final SimulationService simulations;

    @GetMapping("/counts")
    public java.util.Map<LibraryModerationStatus, Long> counts() { return service.counts(); }

    @GetMapping
    public List<LibraryItemResponse> queue(@RequestParam(required = false) LibraryModerationStatus status) { return service.queue(status); }

    @GetMapping("/page")
    public LibraryModeration.Page page(@RequestParam(required = false) LibraryModerationStatus status,
                                                  @RequestParam(required = false) String topic,
                                                  @RequestParam(required = false) String q,
                                                  @RequestParam(defaultValue = "false") boolean assignedToMe,
                                                  @RequestParam(defaultValue = "false") boolean unassignedOnly,
                                                  @RequestParam(required = false) Integer slaHours,
                                                  @PageableDefault(size = 25, sort = "createdAt", direction = Sort.Direction.ASC) Pageable pageable) {
        return service.page(status, topic, q, assignedToMe, unassignedOnly, slaHours, pageable);
    }

    @PutMapping("/{id}")
    public LibraryItemResponse moderate(@PathVariable UUID id, @Valid @RequestBody LibraryModeration.Request request) {
        return service.moderate(id, request.status(), request.comment(), request.expectedStatus());
    }

    @PostMapping("/{id}/claim")
    public LibraryItemResponse claim(@PathVariable UUID id,
                                     @RequestParam(defaultValue = "false") boolean release,
                                     @RequestParam(defaultValue = "false") boolean force) {
        return service.claim(id, release, force);
    }

    /** The sliders of a shared simulation while it is being reviewed (the solver only: no AI call, nothing saved). */
    @PostMapping("/simulations/{simulationId}/compute")
    public ObjectNode compute(@PathVariable UUID simulationId, @RequestBody Map<String, Double> parameters) {
        return simulations.recomputeShared(simulationId, parameters);
    }

    @GetMapping("/{id}/history")
    public List<LibraryModeration.Audit> history(@PathVariable UUID id) { return service.history(id); }
}
