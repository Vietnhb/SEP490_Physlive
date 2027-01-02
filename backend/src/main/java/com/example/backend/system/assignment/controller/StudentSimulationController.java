package com.example.backend.system.assignment.controller;

import com.example.backend.system.assignment.service.AssignmentService;
import com.example.backend.system.simulation.service.AIService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The sliders of an assigned simulation for the student who was given it. */
@RestController
@RequestMapping("/api/assignments")
@RequiredArgsConstructor
public class StudentSimulationController {
    private final AssignmentService assignments;
    private final AIService simulations;

    /** Solves the assigned simulation again with the student's slider values (the solver only, no AI call). */
    @PostMapping("/{id}/simulation/compute")
    public ObjectNode compute(@PathVariable UUID id, @RequestBody JsonNode request) {
        ObjectNode asked = assignments.studentComputeRequest(id, request.path("parameters"));
        return request.path("picture").asBoolean() ? simulations.computePicture(asked) : simulations.computeStored(asked);
    }
}
