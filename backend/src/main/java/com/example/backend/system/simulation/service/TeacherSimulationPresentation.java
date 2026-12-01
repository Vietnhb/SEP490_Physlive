package com.example.backend.system.simulation.service;

import com.example.backend.exception.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import static com.example.backend.system.physics.model.SpecKeys.FRAMES;
import static com.example.backend.system.physics.model.SpecKeys.LABEL;
import static com.example.backend.system.physics.model.SpecKeys.OBJECT;
import static com.example.backend.system.physics.model.SpecKeys.PARAMETERS;
import static com.example.backend.system.physics.model.SpecKeys.PARTICIPANT_ID;
import static com.example.backend.system.physics.model.SpecKeys.QUANTITY;
import static com.example.backend.system.physics.model.SpecKeys.SYMBOL;

/** Server-owned presentation contract for the teacher creation workspace only. */
final class TeacherSimulationPresentation {
    private TeacherSimulationPresentation() { }

    static ObjectNode create(ObjectNode timeline, JsonNode spec, JsonNode metadata, JsonNode overrides) {
        if (!timeline.path(FRAMES).isArray() || timeline.path(FRAMES).isEmpty())
            throw ApiException.unprocessable("Mô phỏng thiếu mẫu dữ liệu từ máy chủ");
        ObjectNode result = timeline.objectNode().put("version", 1);
        try {
            result.put("frameResolver", new ClassPathResource("prompts/teacher-frame-resolver.js")
                    .getContentAsString(StandardCharsets.UTF_8));
        } catch (java.io.IOException error) { throw new IllegalStateException("Teacher frame contract unavailable", error); }
        ObjectNode ranges = result.putObject("fieldRanges");
        recordRanges(timeline, ranges);
        putParameters(result.putObject(PARAMETERS), spec, overrides);
        result.set("initialFrame", timeline.path(FRAMES).path(0).deepCopy());
        ObjectNode descriptor = result.putObject("scene");
        descriptor.set("durationSeconds", timeline.path("durationSeconds"));
        ObjectNode fields = descriptor.putObject("fields");
        ObjectNode constants = descriptor.putObject("constants");
        Map<String, String> participants = new LinkedHashMap<>();
        metadata.fields().forEachRemaining(entry -> describeField(entry.getKey(), entry.getValue(), ranges, fields, constants, participants));
        addUnnamedFields(ranges, fields, participants);
        var people = descriptor.putArray("participants");
        participants.forEach((id, label) -> people.addObject().put("id", id).put(LABEL, label).put("colorIndex", people.size()));
        var observables = descriptor.putArray("observables");
        for (JsonNode observable : spec.path("observables")) markObservable(observable, fields, observables);
        ObjectNode controls = descriptor.putObject(PARAMETERS);
        for (JsonNode parameter : spec.path(PARAMETERS)) {
            String name = parameter.path("name").asText();
            controls.putObject(name).put(LABEL, parameter.path(LABEL).asText(name)).put("unit", parameter.path("unit").asText());
        }
        return result;
    }

    /** Each frame's step from the one before, and every field's range over the run. */
    private static void recordRanges(ObjectNode timeline, ObjectNode ranges) {
        double previous = 0;
        boolean first = true;
        for (JsonNode item : timeline.path(FRAMES)) {
            ObjectNode frame = (ObjectNode) item;
            double t = frame.path("t").asDouble();
            frame.put("dt", first ? 0 : t - previous);
            previous = t; first = false;
            frame.path("values").fields().forEachRemaining(entry -> {
                double value = entry.getValue().asDouble();
                ObjectNode range = ranges.has(entry.getKey()) ? (ObjectNode) ranges.get(entry.getKey()) : ranges.putObject(entry.getKey()).put("min", value).put("max", value);
                range.put("min", Math.min(range.path("min").asDouble(), value));
                range.put("max", Math.max(range.path("max").asDouble(), value));
            });
        }
    }

    /** The authored value of each parameter, or the teacher's override. */
    private static void putParameters(ObjectNode parameters, JsonNode spec, JsonNode overrides) {
        for (JsonNode parameter : spec.path(PARAMETERS)) {
            String name = parameter.path("name").asText();
            parameters.set(name, overrides != null && overrides.has(name) ? overrides.get(name) : parameter.path("value"));
        }
    }

    /** A constant is listed with its value; a field that ran gets its names, unit, range and renderer role. */
    private static void describeField(String key, JsonNode meta, ObjectNode ranges, ObjectNode fields, ObjectNode constants,
                                      Map<String, String> participants) {
        String participant = meta.path(PARTICIPANT_ID).asText("");
        if (meta.has("constant")) {
            constants.putObject(key).put(LABEL, meta.path(LABEL).asText(key)).put("unit", meta.path("unit").asText()).set("value", meta.get("constant"));
        }
        if (!ranges.has(key)) return;
        participants.putIfAbsent(participant, meta.path("participantLabel").asText(participant));
        ObjectNode field = fields.putObject(key).put("key", key).put(PARTICIPANT_ID, participant)
                .put(QUANTITY, meta.path(QUANTITY).asText(key)).put(LABEL, meta.path(LABEL).asText(key))
                .put(SYMBOL, meta.path(SYMBOL).asText(meta.path(LABEL).asText(key))).put("unit", meta.path("unit").asText());
        field.set("min", ranges.path(key).path("min")); field.set("max", ranges.path(key).path("max"));
        if (meta.has("rendererRole")) field.set("role", meta.get("rendererRole"));
    }

    /** Fields the backend sent no names for are shown under their keys, in a participant of their own. */
    private static void addUnnamedFields(ObjectNode ranges, ObjectNode fields, Map<String, String> participants) {
        ranges.fields().forEachRemaining(entry -> {
            String key = entry.getKey();
            if (fields.has(key)) return;
            participants.putIfAbsent("_", "_");
            ObjectNode field = fields.putObject(key).put("key", key).put(PARTICIPANT_ID, "_")
                    .put(QUANTITY, key).put(LABEL, key).put(SYMBOL, key).put("unit", "");
            field.set("min", entry.getValue().path("min"));
            field.set("max", entry.getValue().path("max"));
        });
    }

    private static void markObservable(JsonNode observable, ObjectNode fields, com.fasterxml.jackson.databind.node.ArrayNode observables) {
        String key = observable.path("field").asText();
        if (!fields.has(key)) return;
        observables.add(key); ObjectNode field = (ObjectNode) fields.get(key);
        if (observable.has(LABEL)) field.set("caption", observable.get(LABEL));
        if (observable.has(OBJECT)) field.set(OBJECT, observable.get(OBJECT));
    }
}
