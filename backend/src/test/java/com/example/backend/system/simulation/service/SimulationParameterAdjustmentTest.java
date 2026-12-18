package com.example.backend.system.simulation.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.backend.system.account.service.AccountAccessService;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.library.repository.LibraryItemRepository;
import com.example.backend.system.problem.model.entity.Specification;
import com.example.backend.system.simulation.dto.SimulationResponse;
import com.example.backend.system.simulation.model.entity.Simulation;
import com.example.backend.system.simulation.model.entity.SimulationRun;
import com.example.backend.system.simulation.repository.SimulationRepository;
import com.example.backend.system.simulation.repository.SimulationRunRepository;
import com.example.backend.system.support.repository.SupportItemRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class SimulationParameterAdjustmentTest {
    private final ObjectMapper json = new ObjectMapper();

    @Test
    void exposesGeneratedParametersAndRecomputesAnAdjustedPreview() throws Exception {
        UUID simulationId = UUID.randomUUID();
        UUID runId = UUID.randomUUID();
        Simulation simulation = new Simulation();
        simulation.setId(simulationId);
        simulation.setSchemaId("projectile-motion");
        Specification specification = new Specification();
        specification.setId(UUID.randomUUID());
        simulation.setSpecification(specification);

        SimulationRun run = new SimulationRun();
        run.setId(runId);
        run.setSimulation(simulation);
        run.setValidationPassed(true);
        run.setResult(json.readTree("""
                {
                  "schemaId":"projectile-motion",
                  "schemaVersion":"1",
                  "description":"Ném ngang",
                  "planSignature":"signed-plan",
                  "parameters":[
                    {"name":"initialSpeed","label":"Vận tốc đầu","value":15,"unit":"m/s","min":1,"max":30,"step":1}
                  ],
                  "savedParameters":{"initialSpeed":15},
                  "simulationSpec":{"parameters":[
                    {"name":"initialSpeed","label":"Vận tốc đầu","value":15,"unit":"m/s","min":1,"max":30,"step":1}
                  ],"solverTimeline":{"frames":[]}},
                  "validation":{"status":"VERIFIED_BY_LAWS"}
                }
                """));

        SimulationRunRepository runs = mock(SimulationRunRepository.class);
        when(runs.findForAdjustment(runId)).thenReturn(Optional.of(run));
        AIService ai = mock(AIService.class);
        ObjectNode computed = json.createObjectNode();
        computed.set("solverTimeline", json.readTree("{\"frames\":[{\"time\":0,\"values\":{}}]}"));
        computed.set("validation", json.readTree("{\"status\":\"VERIFIED_BY_LAWS\"}"));
        computed.set("presentation", json.createObjectNode());
        when(ai.computeStored(org.mockito.ArgumentMatchers.any(JsonNode.class),
                org.mockito.ArgumentMatchers.any(ObjectNode.class))).thenReturn(computed);

        SimulationService service = new SimulationService(mock(SimulationRepository.class), runs,
                mock(LibraryItemRepository.class), mock(CurrentUserService.class), json,
                mock(AccountAccessService.class), mock(SupportItemRepository.class), ai);

        SimulationResponse response = service.previewAdjustment(simulation, runId, Map.of("initialSpeed", 20d));

        assertThat(response.adjustableParams()).containsEntry("initialSpeed", 20d);
        assertThat(response.visualization().path("controls").get(0).path("key").asText()).isEqualTo("initialSpeed");
        assertThat(response.visualization().path("controls").get(0).path("min").asDouble()).isEqualTo(1d);
        assertThat(response.rawResult().path("savedParameters").path("initialSpeed").asDouble()).isEqualTo(20d);
        assertThat(response.rawResult().path("simulationSpec").path("solverTimeline").path("frames").size()).isEqualTo(1);
        assertThat(run.getResult().path("savedParameters").path("initialSpeed").asDouble()).isEqualTo(15d);

        ArgumentCaptor<ObjectNode> parameters = ArgumentCaptor.forClass(ObjectNode.class);
        verify(ai).computeStored(org.mockito.ArgumentMatchers.same(run.getResult()), parameters.capture());
        assertThat(parameters.getValue().path("initialSpeed").asDouble()).isEqualTo(20d);
    }
}
