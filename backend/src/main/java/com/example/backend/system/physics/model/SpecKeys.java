package com.example.backend.system.physics.model;

/**
 * Names of the parts of a simulation spec, its model, its timeline and the topic catalogue, as they are
 * written in JSON. One spelling for the code that reads and writes them.
 */
public final class SpecKeys {
    public static final String ALIASES = "aliases";
    public static final String ALONG = "along";
    public static final String APPLIES_TO = "appliesTo";
    public static final String ASSUMPTIONS = "assumptions";
    public static final String ATTRIBUTES = "attributes";
    public static final String BINDINGS = "bindings";
    public static final String CANONICAL = "canonical";
    public static final String CANONICAL_INPUTS = "canonicalInputs";
    public static final String CAPABILITIES = "capabilities";
    public static final String CAPABILITY_ID = "capabilityId";
    public static final String CLOSED_FORM = "closedForm";
    public static final String CONSTANTS = "constants";
    public static final String CONTENTS = "contents";
    public static final String COUNT = "count";
    public static final String CURRICULUM = "curriculum";
    public static final String DESCRIPTION = "description";
    public static final String DURATION = "duration";
    public static final String DURATION_PARAMETER = "durationParameter";
    public static final String DURATION_SECONDS = "durationSeconds";
    public static final String EXECUTION = "execution";
    public static final String EXPECTED = "expected";
    public static final String EXPECTED_OUTPUTS = "expectedOutputs";
    public static final String EXPLANATION = "explanation";
    public static final String FRAMES = "frames";
    public static final String GRADE = "grade";
    public static final String INITIAL = "initial";
    public static final String INVARIANTS = "invariants";
    public static final String JUMPS = "jumps";
    /** The reported values that change by steps only (a count, a switch): each stays what it is until the next instant. */
    public static final String HELD = "held";
    public static final String LABEL = "label";
    public static final String LAW_CATALOGUE = "lawCatalogue";
    public static final String MEMBERS = "members";
    public static final String MESSAGE = "message";
    public static final String MODEL = "model";
    public static final String OBJECT = "object";
    public static final String OBJECTS = "objects";
    public static final String OBJECT_TYPES = "objectTypes";
    public static final String OBSERVABLES = "observables";
    public static final String OUTPUTS = "outputs";
    public static final String PARAMETERS = "parameters";
    public static final String PARTICIPANT_ID = "participantId";
    public static final String PARTICIPANT_LABEL = "participantLabel";
    public static final String PLAN_SIGNATURE = "planSignature";
    public static final String PRESENT = "present";
    public static final String PRESENTATION = "presentation";
    public static final String QUANTITIES = "quantities";
    public static final String QUANTITY = "quantity";
    public static final String RATES = "rates";
    public static final String RELATED_SCHEMAS = "relatedSchemas";
    public static final String RELATIONS = "relations";
    public static final String RELATION_TYPES = "relationTypes";
    public static final String RENDER_DIAGNOSTICS = "renderDiagnostics";
    public static final String SCHEMA_ID = "schemaId";
    public static final String SCHEMA_VERSION = "schemaVersion";
    public static final String SCOPE = "scope";
    public static final String SESSION_ID = "sessionId";
    public static final String SIMULATION_SPEC = "simulationSpec";
    public static final String SOLVER_FIELD_META = "solverFieldMeta";
    public static final String SOLVER_TIMELINE = "solverTimeline";
    public static final String SOURCE = "source";
    public static final String STAGE = "stage";
    public static final String STATUS = "status";
    public static final String STRANDS = "strands";
    public static final String SYMBOL = "symbol";
    public static final String TITLE = "title";
    public static final String TOPIC = "topic";
    public static final String TOPIC_VERSION = "topicVersion";
    public static final String UNTIL = "until";
    public static final String VALIDATION = "validation";
    public static final String VALUE = "value";
    public static final String VALUES = "values";
    public static final String VISUAL_DESIGN = "visualDesign";
    public static final String VISUAL_PROGRAM = "visualProgram";

    private SpecKeys() {
    }
}
