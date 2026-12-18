package com.example.backend.system.physics.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.example.backend.base.crud.model.enums.LifecycleStatus;
import com.example.backend.system.curriculum.repository.TopicRepository;
import com.example.backend.system.physics.model.entity.SchemaVersion;
import com.example.backend.system.physics.repository.SchemaVersionRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class SchemaDefinitionPinnedVersionTest {
    @Test
    void loadsAnExistingPinnedVersionEvenAfterItIsNoLongerCurrent() {
        SchemaVersionRepository schemas = mock(SchemaVersionRepository.class);
        SchemaVersion historical = new SchemaVersion();
        historical.setSchemaId("collision");
        historical.setVersion("1");
        historical.setTopic("mechanics");
        historical.setLifecycleStatus(LifecycleStatus.RETIRED);
        historical.setDefinition(new ObjectMapper().createObjectNode());
        when(schemas.findFirstBySchemaIdAndVersion("collision", "1")).thenReturn(Optional.of(historical));

        var service = new SchemaDefinitionService(schemas, mock(TopicRepository.class), new ObjectMapper());

        assertThat(service.requireRecordedVersion("collision", "1")).isSameAs(historical);
    }
}
