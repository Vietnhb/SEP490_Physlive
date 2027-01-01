package com.example.backend.system.simulation.controller;

import com.example.backend.system.simulation.dto.SimulationResponse;
import com.example.backend.system.simulation.service.SimulationService;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/simulations")
@RequiredArgsConstructor
public class SimulationController {
    private final SimulationService simulationService;

    @GetMapping("/{id}")
    public SimulationResponse get(@PathVariable UUID id) {
        return simulationService.get(id);
    }

    /** Same access as the plain shared read; returns the author's full scene instead of the solver series. */
    @GetMapping(value = "/shared/{id}", params = "view=generated")
    public com.fasterxml.jackson.databind.JsonNode getSharedGenerated(@PathVariable UUID id) {
        return simulationService.getSharedGenerated(id);
    }
    @GetMapping("/shared/{id}")
    public SimulationResponse getShared(@PathVariable UUID id) {
        return simulationService.getShared(id);
    }

    /** The sliders of a shared simulation for anyone signed in who may open it: solved again (no AI call), never saved. */
    @PostMapping("/shared/{id}/compute")
    public ObjectNode compute(@PathVariable UUID id, @RequestBody Map<String, Double> parameters) {
        return simulationService.recomputeShared(id, parameters);
    }
}
