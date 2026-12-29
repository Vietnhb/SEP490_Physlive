package com.example.backend.system.simulation.repository;

import com.example.backend.system.simulation.model.entity.Simulation;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SimulationRepository extends JpaRepository<Simulation, UUID> {
    Optional<Simulation> findByIdAndOwnerId(UUID id, Integer ownerId);
}
