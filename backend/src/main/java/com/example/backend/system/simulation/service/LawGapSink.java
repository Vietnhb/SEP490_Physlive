package com.example.backend.system.simulation.service;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.Set;

/** Where the creation flow reports what the law catalogues could not check, for the reviewers who maintain them. */
public interface LawGapSink {
    /** Records the gaps of one checked model; returns how many kinds of gap it had. Never throws. */
    int recordGaps(String schemaId, String topic, String description, JsonNode spec, JsonNode validation);

    /** Keys ({@link GapKeys}) of the gaps a reviewer decided need no law; what they cover no longer counts against a run. */
    default Set<String> dismissedKeys() {
        return Set.of();
    }
}
