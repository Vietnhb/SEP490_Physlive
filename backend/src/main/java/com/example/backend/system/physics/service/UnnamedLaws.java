package com.example.backend.system.physics.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;

import static com.example.backend.system.physics.model.SpecKeys.STATUS;
import static com.example.backend.system.physics.model.SpecKeys.VALUE;

/**
 * A quantity its author gave no role ("other") is asked of the laws all the same: whether it is, with what is checked
 * already about its object, exactly what one of them says (a stress written F/S beside a checked force and area). A law
 * answers only where its units fit, the quantity obeys it far more closely than a law asks, and a slightly wrong value
 * would have broken it. What no law recognises stays unchecked; nothing is ever found wrong this way.
 */
final class UnnamedLaws {
    private static final double CLOSE = 1e-3;
    private static final double[] OFF = {1.05, 0.95};

    private final ObjectMapper json;
    private final SchemaEquationRuntime equations;
    private final JsonNode catalogue;
    private final List<LawChecks.Symbol> symbols;
    private final double[] time;
    private final double[] breaks;
    private final Map<String, boolean[]> active;
    private final Supplier<LawChecks> checks;
    private final Map<String, String> constants = new LinkedHashMap<>();

    /** A law with the variable the unnamed quantity would stand for. */
    private record Place(JsonNode law, String variable, String role) { }

    private final List<Place> places = new ArrayList<>();

    UnnamedLaws(ObjectMapper json, SchemaEquationRuntime equations, JsonNode catalogue, List<LawChecks.Symbol> symbols,
                double[] time, double[] breaks, Map<String, boolean[]> active, Supplier<LawChecks> checks) {
        this.json = json;
        this.equations = equations;
        this.catalogue = catalogue;
        this.symbols = symbols;
        this.time = time;
        this.breaks = breaks;
        this.active = active;
        this.checks = checks;
        catalogue.path("constants").fields().forEachRemaining(constant -> constants.put(constant.getKey(), equations.canonical(constant.getValue().path("unit").asText())));
        Set<String> present = new LinkedHashSet<>();
        for (LawChecks.Symbol symbol : symbols) present.add(symbol.get("role"));
        for (JsonNode law : catalogue.path("laws")) {
            if (!law.has("equal") || law.path("bind").size() < 2) continue;
            law.path("bind").fields().forEachRemaining(variable -> {
                if (variable.getValue().path("many").asBoolean()) return;
                boolean others = true;
                var all = law.path("bind").fields();
                while (all.hasNext()) {
                    var other = all.next();
                    if (!other.getKey().equals(variable.getKey()) && !present.contains(other.getValue().path("role").asText())) others = false;
                }
                if (others) places.add(new Place(law, variable.getKey(), variable.getValue().path("role").asText()));
            });
        }
    }

    /** The law an unnamed quantity obeys, in words for the teacher; null when none recognises it. */
    String how(String id, JsonNode quantity, Set<String> checked) {
        LawChecks.Symbol own = symbols.stream().filter(symbol -> symbol.id().equals(id) && !symbol.given()).findFirst().orElse(null);
        if (own == null || own.get("of") == null || !"other".equals(own.get("role")) || own.unit() == null) return null;
        // a bare number is not worked out from anything, however well it fits
        if (quantity.has(VALUE) && FreeModel.readsOf(quantity).isEmpty()) return null;
        double size = 0;
        for (double value : own.values()) size = Math.max(size, Math.abs(value));
        if (!(size > 0) || !Double.isFinite(size)) return null;
        for (Place place : places) {
            JsonNode result = asked(place, own, 1, id);
            if (result == null || !"PASSED".equals(result.path(STATUS).asText()) || !(Math.abs(result.path("relativeDeviation").asDouble(1)) <= CLOSE)) continue;
            if (!rests(result, id, checked) || !fitsUnits(place, own, result)) continue;
            boolean telling = true;
            for (double off : OFF) {
                JsonNode wrong = asked(place, own, off, id + "?");
                telling = telling && wrong != null && "FAILED".equals(wrong.path(STATUS).asText());
            }
            if (telling) return "đúng theo định luật «" + place.law().path("title").asText() + "»";
        }
        return null;
    }

    private JsonNode asked(Place place, LawChecks.Symbol own, double times, String id) {
        Map<String, String> attributes = new LinkedHashMap<>(own.attributes());
        attributes.put("role", place.role());
        place.law().path("bind").path(place.variable()).path("where").fields().forEachRemaining(filter -> {
            if (filter.getValue().isTextual() && !filter.getValue().asText().matches("[$*].*")) attributes.putIfAbsent(filter.getKey(), filter.getValue().asText());
        });
        double[] values = own.values().clone();
        for (int i = 0; i < values.length; i++) values[i] *= times;
        LawChecks.Symbol trial = new LawChecks.Symbol(id, own.label(), own.unit(), attributes, values, false);
        List<LawChecks.Symbol> all = new ArrayList<>();
        for (LawChecks.Symbol symbol : symbols) {
            boolean stoodFor = place.role().equals(symbol.get("role")) && own.get("of").equals(symbol.get("of"));
            if (!symbol.id().equals(own.id()) && !stoodFor) all.add(symbol);
        }
        all.add(trial);
        ObjectNode alone = json.createObjectNode();
        alone.set("constants", catalogue.path("constants"));
        alone.putArray("laws").add(place.law());
        ArrayNode results = checks.get().check(alone, all, time, breaks, active);
        JsonNode mine = null;
        for (JsonNode result : results) {
            boolean named = false;
            for (JsonNode bound : result.path("quantities")) named = named || bound.asText().equals(id);
            if (!named) continue;
            if (mine != null) return null;
            mine = result;
        }
        return mine;
    }

    /** Everything else the law was asked about is checked or set by the teacher. */
    private boolean rests(JsonNode result, String id, Set<String> checked) {
        for (JsonNode bound : result.path("quantities")) {
            String name = bound.asText();
            if (!name.equals(id) && !checked.contains(name) && symbols.stream().noneMatch(symbol -> symbol.given() && symbol.id().equals(name))) return false;
        }
        return result.path("quantities").size() > 1;
    }

    private boolean fitsUnits(Place place, LawChecks.Symbol own, JsonNode result) {
        Map<String, String> units = new LinkedHashMap<>(constants);
        result.path("symbols").fields().forEachRemaining(variable -> {
            String id = variable.getValue().path(0).path("id").asText();
            symbols.stream().filter(symbol -> symbol.id().equals(id)).findFirst().ifPresent(symbol -> units.put(variable.getKey(), symbol.unit()));
        });
        units.put(place.variable(), own.unit());
        return equations.balanced(place.law().path("equal"), units);
    }
}
