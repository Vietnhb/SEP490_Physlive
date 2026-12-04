package com.example.backend.system.simulation.service;

/**
 * A reviewer changed what saved runs are checked against: approved a topic version, or decided a law gap (law added,
 * or no law needed). Published inside the reviewer's transaction; saved runs are checked again once it commits.
 */
public record CatalogueDecision(String reason) { }
