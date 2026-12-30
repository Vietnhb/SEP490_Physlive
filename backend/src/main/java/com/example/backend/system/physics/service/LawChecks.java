package com.example.backend.system.physics.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import static com.example.backend.system.physics.model.SpecKeys.ATTRIBUTES;
import static com.example.backend.system.physics.model.SpecKeys.CONTENTS;
import static com.example.backend.system.physics.model.SpecKeys.SCOPE;
import static com.example.backend.system.physics.model.SpecKeys.STATUS;
import static com.example.backend.system.physics.model.SpecKeys.STRANDS;
import static com.example.backend.system.physics.model.SpecKeys.TITLE;
import static com.example.backend.system.physics.model.SpecKeys.VALUE;

/**
 * Checks a computed run against the laws of the curriculum. A law is data (schemas/laws): it names the
 * roles it relates (mass, velocity, the forces on a body…) and the relation that must hold at every instant.
 * Which laws apply to a model follows from the roles its quantities declare, never from the kind of situation.
 */
public final class LawChecks {
    private static final String RELATION = "relation";
    private static final String EQUAL = "equal";
    private static final String AT_MOST = "atMost";
    private static final String TOLERANCE = "tolerance";
    private static final String QUANTITIES = "quantities";
    private static final String LABEL = "label";
    private static final String RATE_PREFIX = "d/dt ";
    private static final String AMBIGUOUS = "\u0000ambiguous";
    /** System property that changes how far the two sides of a law may differ, for the research ablation only. */
    public static final String RELATIVE_TOLERANCE = "physlive.laws.relativeTolerance";
    private static final double RELATIVE = Double.parseDouble(System.getProperty(RELATIVE_TOLERANCE, "0.02"));
    private static final double FRACTION = 0;
    /** System property that switches starting-value disambiguation off, for the research ablation only. */
    public static final String ROLE_DISAMBIGUATION = "physlive.laws.roleDisambiguation";

    /** One quantity of the model over the run, with the role attributes laws match on; given: a slider or constant. */
    public record Symbol(String id, String label, String unit, Map<String, String> attributes, double[] values, boolean given) {
        String get(String attribute) { return attributes.get(attribute); }

        @Override
        public boolean equals(Object other) {
            return other instanceof Symbol(String otherId, String otherLabel, String otherUnit, Map<String, String> otherAttributes,
                    double[] otherValues, boolean otherGiven)
                    && given == otherGiven && java.util.Objects.equals(id, otherId)
                    && java.util.Objects.equals(label, otherLabel) && java.util.Objects.equals(unit, otherUnit)
                    && java.util.Objects.equals(attributes, otherAttributes) && java.util.Arrays.equals(values, otherValues);
        }

        @Override
        public int hashCode() {
            return 31 * java.util.Objects.hash(id, label, unit, attributes, given) + java.util.Arrays.hashCode(values);
        }

        @Override
        public String toString() {
            return "Symbol[id=" + id + ", label=" + label + ", unit=" + unit + ", attributes=" + attributes
                    + ", values=" + java.util.Arrays.toString(values) + ", given=" + given + "]";
        }
    }

    private final ObjectMapper json;
    private final Map<String, Double> worth = new LinkedHashMap<>();
    /** Universal constants the catalogue names (G, k, R, h…), usable in any law. */
    private JsonNode constants = com.fasterxml.jackson.databind.node.MissingNode.getInstance();
    /** Samples at which a new smooth piece of the run begins. */
    private boolean[] starts = new boolean[0];
    /** Per object that has an end of its own: the samples at which it is still under way. Laws hold while it is. */
    private Map<String, boolean[]> active = Map.of();

    /** Per quantity id: how far each sample can be off by chance, for a model that draws random numbers. */
    private Map<String, double[]> noise = Map.of();

    public LawChecks(ObjectMapper json) { this.json = json; }

    /** Instants at which quantities jumped, with the objects they belong to. */
    private Map<Double, Set<String>> impacts = Map.of();

    /** The exact rate of a quantity at each sample, by its id (NaN where it has none); null when the equations do not tell it. */
    private java.util.function.Function<String, double[]> rates = id -> null;

    public LawChecks rates(java.util.function.Function<String, double[]> rates) { this.rates = rates; return this; }

    /** The members of a crowd that are not reported one by one, asked for with the first member's quantity; none by default. */
    private java.util.function.Function<Symbol, List<Symbol>> crowd = first -> List.of();

    public LawChecks crowd(java.util.function.Function<Symbol, List<Symbol>> crowd) { this.crowd = crowd; return this; }

    /**
     * A law about the whole (a system's momentum, the sum of its parts') takes in every member of a crowd, those not
     * reported too. They count as given: the whole is told over all of them, there or not.
     */
    private Map<String, List<Symbol>> withCrowds(JsonNode law, Map<String, List<Symbol>> bound) {
        for (JsonNode attribute : law.path(SCOPE)) if (attribute.asText().equals("of")) return bound;
        Map<String, List<Symbol>> whole = new LinkedHashMap<>(bound);
        whole.replaceAll((name, list) -> !law.path("bind").path(name).path("many").asBoolean() ? list
                : list.stream().flatMap(symbol -> java.util.stream.Stream.concat(java.util.stream.Stream.of(symbol), crowd.apply(symbol).stream())).toList());
        whole.values().forEach(list -> list.forEach(symbol -> {
            if (owners.putIfAbsent(symbol.values(), symbol.id()) == null) worth.put("own " + symbol.id(), largest(symbol.values()));
        }));
        return law.path("sumOver").asText().equals("present") ? overPresent(law, whole) : whole;
    }

    /** When each object is not there at all (before it appears, after it is gone); null for one that is always there. */
    private java.util.function.Function<String, boolean[]> absence = of -> null;

    public LawChecks absence(java.util.function.Function<String, boolean[]> absence) { this.absence = absence; return this; }

    /** When the object whose masked values these are is away. */
    private final Map<double[], boolean[]> away = new java.util.IdentityHashMap<>();

    /**
     * The parts of a sum that is over what is there: a grenade counts until it bursts, its pieces from then on. While
     * none of them is there, there is nothing to say.
     */
    private Map<String, List<Symbol>> overPresent(JsonNode law, Map<String, List<Symbol>> whole) {
        List<Symbol> parts = whole.entrySet().stream().filter(entry -> law.path("bind").path(entry.getKey()).path("many").asBoolean()).flatMap(entry -> entry.getValue().stream()).toList();
        Map<String, boolean[]> gone = new HashMap<>();
        for (Symbol part : parts) if (part.get("of") != null) gone.computeIfAbsent(part.get("of"), absence);
        if (gone.isEmpty()) return whole;
        boolean always = parts.stream().anyMatch(part -> !gone.containsKey(part.get("of")));
        Map<String, List<Symbol>> there = new LinkedHashMap<>(whole);
        there.replaceAll((name, list) -> !law.path("bind").path(name).path("many").asBoolean() ? list : list.stream().map(part -> {
            boolean[] off = gone.get(part.get("of"));
            if (off == null) return part;
            double[] values = part.values().clone();
            for (int i = 0; i < values.length; i++) {
                int at = i;
                if (off[i]) values[i] = always || gone.values().stream().anyMatch(other -> !other[at]) ? 0 : Double.NaN;
            }
            away.put(values, off);
            return new Symbol(part.id(), part.label(), part.unit(), part.attributes(), values, part.given());
        }).toList());
        return there;
    }

    /** Whose values an array holds: a rate is asked of the quantity itself wherever a law reads one. */
    private final Map<double[], String> owners = new java.util.IdentityHashMap<>();

    public LawChecks impacts(Map<Double, Set<String>> impacts) { this.impacts = impacts; return this; }

    private double[] noiseOf(Symbol symbol, int count) { double[] own = noise.get(symbol.id()); return own == null ? new double[count] : own; }

    /**
     * Adds the evidence to law checks saved before runs carried it: the relation from the catalogue (looked up by the
     * law's id) and, where each of the law's names has its own role, which of the run's quantities it stood for.
     * Verdicts and deviations are left as they were saved.
     */
    public static void explain(JsonNode checks, JsonNode catalogue, JsonNode quantities) {
        if (!checks.isArray()) return;
        Map<String, JsonNode> laws = new HashMap<>();
        catalogue.path("laws").forEach(law -> laws.putIfAbsent(law.path("id").asText(), law));
        Map<String, JsonNode> byId = new HashMap<>();
        quantities.forEach(quantity -> byId.put(quantity.path("id").asText(), quantity));
        for (JsonNode node : checks) {
            if (node instanceof ObjectNode check && !check.has(RELATION)) explainCheck(check, laws, byId);
        }
    }

    private static void explainCheck(ObjectNode check, Map<String, JsonNode> laws, Map<String, JsonNode> byId) {
        JsonNode law = laws.get(check.path("law").asText());
        if (law == null) return;
        boolean equal = law.has(EQUAL);
        check.put("relationKind", equal ? EQUAL : AT_MOST).set(RELATION, law.path(equal ? EQUAL : AT_MOST).deepCopy());
        if (!check.has(TOLERANCE)) check.put(TOLERANCE, RELATIVE);
        // a quantity goes to the name whose role it plays; two names of one role cannot be told apart afterwards
        Map<String, Integer> roles = new HashMap<>();
        law.path("bind").forEach(variable -> roles.merge(variable.path("role").asText(), 1, Integer::sum));
        ObjectNode stood = com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.objectNode();
        law.path("bind").fields().forEachRemaining(variable -> {
            String role = variable.getValue().path("role").asText();
            if (roles.getOrDefault(role, 0) != 1) return;
            ArrayNode named = stood.putArray(variable.getKey());
            check.path(QUANTITIES).forEach(id -> {
                JsonNode quantity = byId.get(id.asText());
                if (quantity != null && role.equals(quantity.path("role").asText()))
                    named.addObject().put("id", id.asText()).put(LABEL, quantity.path(LABEL).asText(null)).put("unit", quantity.path("unit").asText(null));
            });
            if (named.isEmpty()) stood.remove(variable.getKey());
        });
        if (!stood.isEmpty()) check.set("symbols", stood);
    }

    /** The catalogues of several strands as one: their roles, kinds, attributes, constants and laws together. */
    public static ObjectNode merge(ObjectMapper json, Iterable<JsonNode> catalogues) {
        ObjectNode all = json.createObjectNode();
        all.putArray("laws");
        all.putArray(STRANDS);
        for (JsonNode catalogue : catalogues) mergeOne(json, all, catalogue);
        return all;
    }

    /** One catalogue into the merge; whatever an earlier catalogue already named is kept as it was. */
    private static void mergeOne(ObjectMapper json, ObjectNode all, JsonNode catalogue) {
        ArrayNode laws = (ArrayNode) all.get("laws");
        ArrayNode strands = (ArrayNode) all.get(STRANDS);
        // a catalogue may itself be a merge (the catalogue of a topic): its strands and contents carry over
        for (JsonNode strand : strandsOf(json, catalogue)) addIfNew(strands, strand, node -> node.path("id"));
        for (JsonNode content : catalogue.path(CONTENTS)) addIfNew(all.withArray(CONTENTS), content, node -> node.path("name"));
        for (String part : List.of("roles", "kinds", "forceKinds", "constants")) putMissing(all, part, catalogue.path(part));
        for (JsonNode attribute : catalogue.path(ATTRIBUTES)) addIfNew(all.withArray(ATTRIBUTES), attribute, node -> node);
        if (catalogue.hasNonNull("axes") && !all.has("axes")) all.set("axes", catalogue.path("axes"));
        for (JsonNode law : catalogue.path("laws")) {
            if (!containsBy(laws, law, node -> node.path("id")))
                laws.add(law.has("strand") ? law : ((ObjectNode) law.deepCopy()).put("strand", catalogue.path("id").asText()));
        }
    }

    /** A merged catalogue's own strands, or the catalogue itself as one strand. */
    private static Iterable<JsonNode> strandsOf(ObjectMapper json, JsonNode catalogue) {
        if (catalogue.has(STRANDS)) return catalogue.path(STRANDS);
        return List.of((JsonNode) json.createObjectNode()
                .put("id", catalogue.path("id").asText()).put(TITLE, catalogue.path(TITLE).asText()).put("source", catalogue.path("source").asText()));
    }

    private static boolean containsBy(ArrayNode into, JsonNode item, java.util.function.UnaryOperator<JsonNode> key) {
        for (JsonNode existing : into) if (key.apply(existing).equals(key.apply(item))) return true;
        return false;
    }

    private static void addIfNew(ArrayNode into, JsonNode item, java.util.function.UnaryOperator<JsonNode> key) {
        if (!containsBy(into, item, key)) into.add(item);
    }

    /** Entries of the part the merge does not have yet; the first catalogue to name one keeps it. */
    private static void putMissing(ObjectNode all, String part, JsonNode source) {
        source.fields().forEachRemaining(entry -> { if (!all.withObject("/" + part).has(entry.getKey())) all.withObject("/" + part).set(entry.getKey(), entry.getValue()); });
    }

    /** Every law of the catalogue against the run: PASSED, FAILED (with where and by how much) or not applicable (left out). */
    public ArrayNode check(JsonNode catalogue, List<Symbol> symbols, double[] time, double[] breaks, Map<String, boolean[]> active) {
        this.active = active;
        ArrayNode results = json.createArrayNode();
        constants = catalogue.path("constants");
        // what quantities of each unit are worth in this run: the yardstick for "differs by little"
        worth.clear();
        away.clear();
        constants.fields().forEachRemaining(constant -> worth.put("constant " + constant.getKey(), Math.abs(constant.getValue().path(VALUE).asDouble())));
        worth.put("constant t", time.length > 0 ? time[time.length - 1] : 0);
        starts = stageStarts(time, breaks);
        double span = time.length > 1 ? time[time.length - 1] - time[0] : 0;
        owners.clear();
        for (Symbol symbol : symbols) if (!symbol.given()) owners.put(symbol.values(), symbol.id());
        for (Symbol symbol : symbols) measureWorth(symbol, time, span);
        // on by default; switched off only to measure what it changes (research ablation)
        Set<String> evolving = Boolean.parseBoolean(System.getProperty(ROLE_DISAMBIGUATION, "true")) ? evolvingRoles(catalogue) : null;
        JsonNode tiltedWeight = tiltedWeight();
        Set<String> tilted = new LinkedHashSet<>();
        Set<String> named = new java.util.HashSet<>();
        constants.fieldNames().forEachRemaining(named::add);
        for (JsonNode law : catalogue.path("laws")) {
            // a law its author has not finished (a draft being tried out) checks nothing yet
            if (LawWriting.formulaFault(law, named) != null) continue;
            List<String> scope = new ArrayList<>();
            law.path(SCOPE).forEach(attribute -> scope.add(attribute.asText()));
            boolean upright = upright(law);
            for (Map<String, String> where : scopes(scope, symbols)) {
                if (upright && tilted(where.get("of"), symbols) && weighable(tiltedWeight, where.get("of"), symbols, evolving)) {
                    tilted.add(where.get("of"));
                    continue;
                }
                checkScope(law, scope, where, symbols, evolving, time, results);
            }
        }
        for (String of : tilted) checkScope(tiltedWeight, List.of("of"), Map.of("of", of), symbols, evolving, time, results);
        return results;
    }

    /**
     * Gravity told by its direction on a named axis (straight down on y, nothing on x) assumes the upright axes of
     * the catalogue. An object whose weight the model splits along a slope (one part along it, one across) chose
     * tilted axes, which is just as right: there the weight is checked by its size, its parts together being m·g.
     */
    private JsonNode tiltedWeight() {
        ObjectNode law = json.createObjectNode().put("id", "weight_magnitude_tilted_axes")
                .put(TITLE, "Trọng lực có độ lớn P = m·g (trục chọn nghiêng theo mặt phẳng)")
                .put("curriculum", "Động lực học – Ba định luật Newton, phân tích lực");
        law.putArray(SCOPE).add("of");
        ObjectNode bind = law.putObject("bind");
        bind.putObject("m").put("role", "mass");
        bind.putObject("g").put("role", "gravitational_acceleration");
        bind.putObject("P").put("role", "force").put("many", true).put("min", 2).putObject("where").put("kind", "gravity").put("axis", "*");
        ArrayNode equal = law.putArray(EQUAL);
        equal.addArray().add("sum").addArray().add("pow").add("P").add(2);
        equal.addArray().add("pow").add(json.createArrayNode().add("mul").add("m").add("g")).add(2);
        return law;
    }

    /** Whether a law speaks of gravity on one named axis: true only with the catalogue's upright axes. */
    private static boolean upright(JsonNode law) {
        for (JsonNode variable : law.path("bind")) {
            JsonNode filter = variable.path("where");
            String axis = filter.path("axis").asText("");
            if ("gravity".equals(filter.path("kind").asText()) && !axis.isEmpty() && !axis.equals("*") && !axis.startsWith("$")) return true;
        }
        return false;
    }

    /** Whether the model splits the object's weight over two or more axes, each part of real size. */
    private static boolean tilted(String of, List<Symbol> symbols) {
        if (of == null) return false;
        Map<String, Double> parts = new LinkedHashMap<>();
        for (Symbol symbol : symbols) {
            if (!"force".equals(symbol.get("role")) || !"gravity".equals(symbol.get("kind")) || !of.equals(symbol.get("of")) || symbol.get("axis") == null) continue;
            parts.merge(symbol.get("axis"), largest(symbol.values()), Math::max);
        }
        double total = parts.values().stream().mapToDouble(Double::doubleValue).sum();
        return total > 0 && parts.values().stream().filter(size -> size > 1e-6 * total).count() >= 2;
    }

    /** Whether the size of the object's weight can be checked here: its mass, g and the parts of its weight are all known. */
    private static boolean weighable(JsonNode law, String of, List<Symbol> symbols, Set<String> evolving) {
        java.util.Optional<Map<String, List<Symbol>>> binding = bind(law, List.of("of"), Map.of("of", of), symbols, evolving);
        return binding.isPresent() && !binding.get().containsKey(AMBIGUOUS);
    }

    /** The first frame of each stage. */
    private static boolean[] stageStarts(double[] time, double[] breaks) {
        boolean[] first = new boolean[time.length];
        for (double at : breaks) {
            for (int i = 0; i < time.length; i++) {
                if (time[i] == at) {
                    first[i] = true;
                    break;
                }
            }
        }
        return first;
    }

    /**
     * A value is measured against the quantity itself; a rate against how fast quantities of that kind
     * of the same object change (the energies of one body exchange while their sum stays still).
     */
    private void measureWorth(Symbol symbol, double[] time, double span) {
        double[] values = symbol.values();
        String rate = RATE_PREFIX + symbol.unit() + "@" + symbol.get("of");
        double low = Double.POSITIVE_INFINITY;
        double high = Double.NEGATIVE_INFINITY;
        for (int i = 0; i < values.length; i++) {
            worth.merge("own " + symbol.id(), Math.abs(values[i]), Math::max);
            if (!Double.isNaN(values[i])) { low = Math.min(low, values[i]); high = Math.max(high, values[i]); }
            // a step across a jump (a bounce, a new stage) is no rate: counted, it makes the yardstick so large that no law of rates can fail
            if (i > 0 && time[i] > time[i - 1] && !starts[i] && !jumpsBetween(time[i - 1], time[i]))
                worth.merge(rate, Math.abs(values[i] - values[i - 1]) / (time[i] - time[i - 1]), Math::max);
        }
        // how far the quantity moved over the run, not how far from zero it sits: a car a kilometre from the origin
        // watched for one second (or a gas at 300 K warming by a tenth of a kelvin) must not make every rate of its
        // unit look negligible; the distance from zero only allows for rounding
        if (span > 0 && high >= low)
            worth.merge(rate, (high - low) / span + ROUNDING * Math.max(Math.abs(low), Math.abs(high)) / span, Math::max);
    }

    /** Slower than this (m/s) all through a run is rounding, not motion. */
    private static final double AT_REST = 1e-9;

    /** The share of a value's size that rounding may move it by, as a rate over the run. */
    private static final double ROUNDING = 1e-6;

    /** Whether some quantity jumps at an instant from one frame to the next (both ends included). */
    private boolean jumpsBetween(double from, double to) {
        for (double at : impacts.keySet()) {
            if (at >= from && at <= to) return true;
        }
        return false;
    }

    /** Checks one law within one scope (one object, or one pair of objects) and adds what it found to the results. */
    private void checkScope(JsonNode law, List<String> scope, Map<String, String> where, List<Symbol> symbols,
                            Set<String> evolving, double[] time, ArrayNode results) {
        java.util.Optional<Map<String, List<Symbol>>> binding = bind(law, scope, where, symbols, evolving);
        if (binding.isEmpty()) return;
        Map<String, List<Symbol>> bound = binding.get();
        // One object, several parts of it told apart by "kind" (the primary and the secondary coil of a
        // transformer): a law that does not name the kind holds for each part on its own, with the kind-less
        // quantities (the angular frequency) shared. Check it per part instead of calling it ambiguous.
        if (bound.containsKey(AMBIGUOUS) && !scope.contains("kind") && splitByKind(law, scope, where, symbols, evolving, time, results)) return;
        // Bound without doubt but across parts (the secondary's rms voltage with the primary's amplitude): a law
        // that does not name the kind never relates two parts, so check it per part, or not at all.
        if (!bound.containsKey(AMBIGUOUS) && !scope.contains("kind") && !namesKinds(law) && mixesKinds(law, bound)) {
            splitByKind(law, scope, where, symbols, evolving, time, results);
            return;
        }
        // A law about one quantity alone (a resistance is never negative) holds for each candidate on its own.
        if (bound.containsKey(AMBIGUOUS) && law.path("bind").size() == 1) {
            String variable = law.path("bind").fieldNames().next();
            for (Symbol each : bound.get(AMBIGUOUS)) {
                ObjectNode result = evaluate(law, where, Map.of(variable, List.of(each)), time);
                if (result != null) results.add(result);
            }
            return;
        }
        if (bound.containsKey(AMBIGUOUS)) {
            ObjectNode note = results.addObject().put("law", law.path("id").asText()).put(TITLE, law.path(TITLE).asText()).put(STATUS, "AMBIGUOUS");
            where.forEach(note.putObject(SCOPE)::put);
            bound.get(AMBIGUOUS).forEach(symbol -> note.withArray(QUANTITIES).add(symbol.id()));
        } else {
            ObjectNode result = evaluate(law, where, bound, time);
            if (result != null) results.add(result);
        }
    }

    /**
     * Binds an ambiguous law once per "kind" found among its candidates, each time with only the quantities of that
     * kind and those of no kind. Done only when every part then binds without doubt; otherwise nothing is added.
     */
    private boolean splitByKind(JsonNode law, List<String> scope, Map<String, String> where, List<Symbol> symbols,
                                Set<String> evolving, double[] time, ArrayNode results) {
        Set<String> kinds = kindsWithin(symbols, where);
        if (kinds.size() < 2) return false;
        List<ObjectNode> checked = new ArrayList<>();
        for (String kind : kinds) {
            List<Symbol> part = symbols.stream().filter(s -> s.get("kind") == null || kind.equals(s.get("kind"))).toList();
            java.util.Optional<Map<String, List<Symbol>>> binding = bind(law, scope, where, part, evolving);
            if (binding.isPresent() && binding.get().containsKey(AMBIGUOUS)) return false;
            // a part that only shares kind-less quantities says nothing of its own
            if (binding.isPresent() && binding.get().values().stream().flatMap(List::stream).anyMatch(s -> kind.equals(s.get("kind")))) {
                Map<String, String> partWhere = new LinkedHashMap<>(where);
                partWhere.put("kind", kind);
                ObjectNode result = evaluate(law, partWhere, binding.get(), time);
                if (result != null) checked.add(result);
            }
        }
        if (checked.isEmpty()) return false;
        checked.forEach(results::add);
        return true;
    }

    /** The kinds of the scope's object (of every object when the scope names none). */
    private static Set<String> kindsWithin(List<Symbol> symbols, Map<String, String> where) {
        Set<String> kinds = new LinkedHashSet<>();
        for (Symbol symbol : symbols)
            if (symbol.get("kind") != null && (where.get("of") == null || where.get("of").equals(symbol.get("of")))) kinds.add(symbol.get("kind"));
        return kinds;
    }

    /** Whether the law itself says which part each quantity belongs to (the transformer's U1 primary, U2 secondary). */
    private static boolean namesKinds(JsonNode law) {
        for (JsonNode variable : law.path("bind")) if (variable.path("where").has("kind")) return true;
        return false;
    }

    /**
     * Whether the single quantities bound to one law come from more than one part (kind) of an object. Variables that
     * gather many quantities (the forces Newton's law adds up, each of its own kind) are meant to span kinds.
     */
    private static boolean mixesKinds(JsonNode law, Map<String, List<Symbol>> bound) {
        return bound.entrySet().stream().filter(entry -> !law.path("bind").path(entry.getKey()).path("many").asBoolean())
                .flatMap(entry -> entry.getValue().stream()).map(symbol -> symbol.get("kind"))
                .filter(java.util.Objects::nonNull).distinct().count() > 1;
    }

    private static Set<Map<String, String>> scopes(List<String> scope, List<Symbol> symbols) {
        Set<Map<String, String>> all = new LinkedHashSet<>();
        if (scope.isEmpty()) { all.add(Map.of()); return all; }
        for (Symbol symbol : symbols) {
            Map<String, String> values = new LinkedHashMap<>();
            for (String attribute : scope) if (symbol.get(attribute) != null) values.put(attribute, symbol.get(attribute));
            if (values.size() == scope.size()) all.add(values);
        }
        return all;
    }

    private static boolean matches(Symbol symbol, JsonNode rule, List<String> scope, Map<String, String> where) {
        if (!symbol.get("role").equals(rule.path("role").asText())) return false;
        // "scope": false binds across scopes; the variable then says itself how it relates to the scope ("$by")
        boolean scoped = !(rule.path(SCOPE).isBoolean() && !rule.path(SCOPE).asBoolean());
        boolean anyKind = rule.path("anyKind").asBoolean();
        for (String attribute : scope) {
            String own = symbol.get(attribute);
            boolean ignored = !scoped || attribute.equals("kind") && anyKind;
            if (!ignored && own != null && !own.equals(where.get(attribute))) return false;
            if (!ignored && own == null && attribute.equals("of") && isTotal(symbol)) return false;
        }
        var filters = rule.path("where").fields();
        while (filters.hasNext()) {
            var filter = filters.next();
            if (!fits(symbol.get(filter.getKey()), filter.getValue(), where)) return false;
        }
        return true;
    }

    /**
     * Whether a quantity is that of a whole group of elements (in_series_total, in_parallel_total). Written without
     * an object it belongs to the group, so unlike a shared g it never stands for the value of one element.
     */
    private static boolean isTotal(Symbol symbol) {
        return symbol.attributes().keySet().stream().anyMatch(attribute -> attribute.endsWith("_total"));
    }

    /** Whether a symbol's own attribute value is what a "where" filter of a law asks for. */
    private static boolean fits(String own, JsonNode wanted, Map<String, String> where) {
        if (wanted.isNull()) return own == null;
        if (wanted.isArray()) {
            for (JsonNode option : wanted) {
                if (option.asText().equals(own)) return true;
            }
            return false;
        }
        if (wanted.asText().equals("*")) return own != null;
        if (wanted.asText().startsWith("$")) return own != null && own.equals(where.get(wanted.asText().substring(1)));
        return wanted.asText().equals(own);
    }

    /** The roles a law takes the rate of (a position, a velocity, a charge): what changes over a run, never a fixed setting. */
    public static Set<String> evolvingRoles(JsonNode catalogue) {
        Set<String> roles = new LinkedHashSet<>();
        for (JsonNode law : catalogue.path("laws")) {
            Set<String> varied = new LinkedHashSet<>();
            differentiated(law, varied);
            law.path("bind").fields().forEachRemaining(variable -> { if (varied.contains(variable.getKey())) roles.add(variable.getValue().path("role").asText()); });
        }
        return roles;
    }

    private static void differentiated(JsonNode node, Set<String> into) {
        if (node.isArray() && node.size() == 2 && "ddt".equals(node.get(0).asText()) && node.get(1).isTextual()) into.add(node.get(1).asText());
        for (JsonNode child : node) differentiated(child, into);
    }

    /**
     * A slider or constant beside a quantity the model computes, with the same role for the same thing, is where that
     * quantity starts or what it is set from (v0 beside v, T0 beside T): a law about one such quantity is about the
     * computed one. A law that adds them up (the components of a velocity) leaves out such a value of a role laws take
     * the rate of change of; given values of other roles (a force set by a slider) are real and stay in the sum.
     */
    private static List<Symbol> withoutStartingValues(List<Symbol> found, boolean many, Set<String> evolving) {
        List<Symbol> computed = found.stream().filter(symbol -> !symbol.given()).toList();
        if (!many) {
            List<Symbol> apart = withoutRepeats(computed);
            return apart.size() == 1 ? apart : withoutRepeats(found);
        }
        List<Symbol> told = new ArrayList<>();
        return found.stream().filter(symbol -> {
            if (!symbol.given()) return toldOnce(symbol, told);
            List<Symbol> beside = computed.stream().filter(other -> other.attributes().entrySet().containsAll(symbol.attributes().entrySet())).toList();
            if (beside.isEmpty()) return true;
            if (evolving.contains(symbol.get("role"))) return false;
            // a set value the model also writes as its own quantity, equal at every instant (F_x = F), is one force, not two
            return beside.stream().noneMatch(other -> sameSeries(other.values(), symbol.values()));
        }).toList();
    }

    /**
     * A body has one velocity along an axis: a boat's against the water and against the bank, equal while the water is
     * still, are one part of its speed, not two. Forces of one size are each their own and are never left out.
     */
    private static boolean toldOnce(Symbol symbol, List<Symbol> told) {
        if (!"velocity".equals(symbol.get("role")) || symbol.get("of") == null) return true;
        if (told.stream().anyMatch(other -> other.attributes().equals(symbol.attributes()) && sameSeries(other.values(), symbol.values()))) return false;
        return told.add(symbol);
    }

    /**
     * One quantity written more than once (g for each of three pendulums, one current under two names, an energy in
     * joules and in electronvolts) is one quantity: equal at every instant, whichever a law reads it says the same.
     * What two different things cause (the masses of two planets that happen to be equal) stays two.
     */
    private static List<Symbol> withoutRepeats(List<Symbol> found) {
        List<Symbol> apart = new ArrayList<>();
        for (Symbol symbol : found) {
            if (apart.stream().noneMatch(other -> java.util.Objects.equals(other.get("kind"), symbol.get("kind"))
                    && (other.get("by") == null || symbol.get("by") == null || other.get("by").equals(symbol.get("by"))) && sameSeries(other.values(), symbol.values())))
                apart.add(symbol);
        }
        return apart;
    }

    /** Whether two quantities are equal at every instant, to within the rounding of numbers of their size. */
    private static boolean sameSeries(double[] a, double[] b) {
        if (a.length != b.length) return false;
        double rounding = 1e-9 * Math.max(largest(a), largest(b));
        for (int i = 0; i < a.length; i++)
            if (Double.isNaN(a[i]) != Double.isNaN(b[i]) || Math.abs(a[i] - b[i]) > rounding) return false;
        return true;
    }

    /** The law's exceptions ("unless"), however many were written. */
    private static Iterable<JsonNode> exceptions(JsonNode law) {
        JsonNode unless = law.path("unless");
        if (unless.isArray()) return unless;
        return unless.isObject() ? List.of(unless) : List.of();
    }

    /**
     * The quantities each variable of the law stands for here; empty where the law does not apply: one of its
     * exceptions is met, or a quantity it needs is missing.
     */
    private static java.util.Optional<Map<String, List<Symbol>>> bind(JsonNode law, List<String> scope, Map<String, String> where, List<Symbol> symbols, Set<String> evolving) {
        if (excepted(law, scope, where, symbols)) return java.util.Optional.empty();
        Map<String, List<Symbol>> bound = new LinkedHashMap<>();
        List<Symbol> unclear = null;
        var variables = law.path("bind").fields();
        while (variables.hasNext()) {
            var variable = variables.next();
            boolean many = variable.getValue().path("many").asBoolean();
            List<Symbol> found = candidates(variable.getValue(), many, scope, where, symbols, evolving);
            if (!enough(found, variable.getValue(), many)) return java.util.Optional.empty();
            if (!many && found.size() > 1) unclear = found;
            bound.put(variable.getKey(), found);
        }
        // every quantity the law needs is there, but one of them more than once: the law cannot tell which is meant
        if (unclear != null) {
            bound.clear();
            bound.put(AMBIGUOUS, unclear);
        }
        return java.util.Optional.of(bound);
    }

    /** Whether a quantity here meets one of the law's exceptions in full. */
    private static boolean excepted(JsonNode law, List<String> scope, Map<String, String> where, List<Symbol> symbols) {
        for (JsonNode exception : exceptions(law)) {
            for (Symbol symbol : symbols) {
                if (matches(symbol, exception, scope, where) && placed(symbol, scope, symbols)) return true;
            }
        }
        return false;
    }

    /**
     * Whether a quantity that meets an exception belongs to this scope: it names every attribute of the scope, or
     * leaves one out that no other computed quantity of its role on its object uses (a car's velocity written without
     * an axis, where the car moves along one line, is still the velocity on that line). It always names its object.
     */
    private static boolean placed(Symbol symbol, List<String> scope, List<Symbol> symbols) {
        for (String attribute : scope) {
            if (symbol.get(attribute) != null) continue;
            if (attribute.equals("of")) return false;
            boolean split = symbols.stream().anyMatch(other -> other != symbol && !other.given()
                    && java.util.Objects.equals(symbol.get("role"), other.get("role"))
                    && java.util.Objects.equals(symbol.get("of"), other.get("of")) && other.get(attribute) != null);
            if (split) return false;
        }
        return true;
    }

    /** The quantities that can stand for one variable of a law. */
    private static List<Symbol> candidates(JsonNode variable, boolean many, List<String> scope, Map<String, String> where, List<Symbol> symbols, Set<String> evolving) {
        List<Symbol> found = new ArrayList<>();
        for (Symbol symbol : symbols) {
            if (matches(symbol, variable, scope, where)) found.add(symbol);
        }
        // the signal's own frequency is not that of the wave in some other place, which names no object
        if (!many && found.stream().anyMatch(symbol -> symbol.get("of") != null)) found.removeIf(symbol -> symbol.get("of") == null && isElsewhere(symbol, variable, scope));
        return evolving == null ? found : new ArrayList<>(withoutStartingValues(found, many, evolving));
    }

    /** Whether a quantity says it is that of some place ("in", "in_loop"…) the law does not speak of. */
    private static boolean isElsewhere(Symbol symbol, JsonNode variable, List<String> scope) {
        return symbol.attributes().keySet().stream().anyMatch(attribute -> attribute.startsWith("in") && !scope.contains(attribute) && !variable.path("where").has(attribute));
    }

    /** Whether enough quantities stand for a variable: its least number when it takes many, else at least one. */
    private static boolean enough(List<Symbol> found, JsonNode variable, boolean many) {
        return many ? found.size() >= variable.path("min").asInt(0) : !found.isEmpty();
    }

    private ObjectNode evaluate(JsonNode law, Map<String, String> where, Map<String, List<Symbol>> reported, double[] time) {
        boolean equal = law.has(EQUAL);
        JsonNode sides = law.path(equal ? EQUAL : AT_MOST);
        ObjectNode result = describe(law, where, reported, equal, sides);
        Map<String, List<Symbol>> bound = withCrowds(law, reported);
        Checked checked = new Checked(law, where, bound, time, (ArrayNode) result.get(QUANTITIES));
        Map<String, double[][]> single = new LinkedHashMap<>();
        double[][] leftSide = series(sides.get(0), bound, single, time);
        double[][] rightSide = series(sides.get(1), bound, single, time);
        double[] left = leftSide[0];
        double[] right = rightSide[0];
        double[] mask = law.has("when") ? series(law.path("when"), bound, single, time)[0] : null;
        // rounding of a conserved quantity against an exact zero is measured against what such quantities are worth here
        double floor = 1e-3 * Math.max(size(sides.get(0), bound, worth), size(sides.get(1), bound, worth));
        double scale = largestPair(left, right, time.length);
        // a body held at rest keeps a velocity of rounding size: a law about moving bodies does not speak of it
        boolean resting = mask != null && bound.values().stream().flatMap(List::stream).anyMatch(symbol -> "velocity".equals(symbol.get("role")))
                && bound.values().stream().flatMap(List::stream).filter(symbol -> "velocity".equals(symbol.get("role"))).allMatch(symbol -> largestOf(symbol.values(), time.length) < AT_REST);
        if (resting) return null;
        // nor does it speak of two bodies that go along together, whose velocities differ by rounding alone
        double maskScale = mask == null ? 0 : Math.max(largestOf(mask, time.length), 20 * ROUNDING * size(law.path("when"), bound, worth));
        Tally tally = tally(checked, leftSide, rightSide, mask, maskScale, equal, RELATIVE * scale + floor);
        if (tally.counted() == 0) return null;
        result.put("samples", tally.counted()).put(TOLERANCE, RELATIVE);
        boolean passed = tally.off() <= FRACTION * tally.counted();
        // "the rate of X is Y" also says that X does not jump. Where several of the law's objects jump at one instant
        // (they act on each other there), X just after must be X just before; one object jumping alone met something
        // outside the model, and the law does not speak of that instant.
        JsonNode rated = equal ? ratedQuantity(sides) : null;
        if (passed && rated != null && !(impacts.isEmpty() && away.isEmpty())) {
            double[] kept = series(rated, bound, single, time)[0];
            double[] rate = sides.get(0).get(1) == rated ? right : left;
            if (failedByJump(checked, result, kept, rate, size(rated, bound, worth))) return result;
        }
        result.put(STATUS, passed ? "PASSED" : "FAILED");
        result.put("relativeDeviation", scale == 0 ? 0 : tally.worstBy() / scale);
        if (!passed) describeFailure(result, checked, tally.worst(), left, right, equal);
        return result;
    }

    /** Where a law fails worst: the instant, both sides there, and a message naming what was checked. */
    private static void describeFailure(ObjectNode result, Checked checked, int worst, double[] left, double[] right, boolean equal) {
        double[] time = checked.time();
        result.put("at", time[worst]).put("left", left[worst]).put("right", right[worst]);
        result.put("message", checked.law().path(TITLE).asText() + " không được thoả"
                + whereNote(checked.where()) + ": tại t = " + time[worst] + " s vế trái là "
                + left[worst] + (equal ? " còn vế phải là " : " nhưng không được vượt quá ") + right[worst]
                + ". Các đại lượng được kiểm: " + String.join(", ", iterable(checked.uses())) + ".");
    }

    /** The largest size either side reaches where both are defined. */
    private static double largestPair(double[] left, double[] right, int count) {
        double scale = 0;
        for (int i = 0; i < count; i++)
            if (!Double.isNaN(left[i]) && !Double.isNaN(right[i])) scale = Math.max(scale, Math.max(Math.abs(left[i]), Math.abs(right[i])));
        return scale;
    }

    private static double largestOf(double[] values, int count) {
        double largest = 0;
        for (int i = 0; i < count; i++) largest = Math.max(largest, Math.abs(values[i]));
        return largest;
    }

    /** One law checked in one scope: what it was bound to, over which times, and the quantities named in its result. */
    private static final class Checked {
        private final JsonNode law;
        private final Map<String, String> where;
        private final Map<String, List<Symbol>> bound;
        private final double[] time;
        private final ArrayNode uses;

        Checked(JsonNode law, Map<String, String> where, Map<String, List<Symbol>> bound, double[] time, ArrayNode uses) {
            this.law = law;
            this.where = where;
            this.bound = bound;
            this.time = time;
            this.uses = uses;
        }

        JsonNode law() { return law; }
        Map<String, String> where() { return where; }
        Map<String, List<Symbol>> bound() { return bound; }
        double[] time() { return time; }
        ArrayNode uses() { return uses; }
    }

    /** How many instants were checked, how many were off, and the worst of them. */
    private record Tally(int counted, int off, int worst, double worstBy) { }

    /**
     * The evidence behind the verdict, so a reader sees the relation that was tested and on which quantities,
     * not only the law's name: the two sides as written in the catalogue and what each name stood for here.
     */
    private ObjectNode describe(JsonNode law, Map<String, String> where, Map<String, List<Symbol>> bound, boolean equal, JsonNode sides) {
        ObjectNode result = json.createObjectNode();
        result.put("law", law.path("id").asText()).put(TITLE, law.path(TITLE).asText()).put("curriculum", law.path("curriculum").asText());
        ObjectNode about = result.putObject(SCOPE);
        where.forEach(about::put);
        ArrayNode uses = result.putArray(QUANTITIES);
        bound.values().forEach(list -> list.forEach(symbol -> uses.add(symbol.id())));
        result.put("relationKind", equal ? EQUAL : AT_MOST).set(RELATION, sides.deepCopy());
        ObjectNode stood = result.putObject("symbols");
        bound.forEach((name, list) -> {
            ArrayNode named = stood.putArray(name);
            list.forEach(symbol -> named.addObject().put("id", symbol.id()).put(LABEL, symbol.label()).put("unit", symbol.unit()));
        });
        return result;
    }

    private Tally tally(Checked checked, double[][] leftSide, double[][] rightSide, double[] mask, double maskScale, boolean equal, double limit) {
        int counted = 0;
        int off = 0;
        int worst = -1;
        double worstBy = 0;
        for (int i = 0; i < checked.time().length; i++) {
            double left = leftSide[0][i];
            double right = rightSide[0][i];
            if (!checkedAt(i, mask, maskScale, left, right, checked.bound())) continue;
            counted++;
            double by = (equal ? Math.abs(left - right) : left - right) - 2 * (leftSide[1][i] + rightSide[1][i]);
            if (by > limit) off++;
            if (by > worstBy) { worstBy = by; worst = i; }
        }
        return new Tally(counted, off, worst, worstBy);
    }

    /** Fails the law where its kept quantity jumps while several of its objects change together; false when none does. */
    private boolean failedByJump(Checked checked, ObjectNode result, double[] kept, double[] rate, double worth) {
        double[] time = checked.time();
        // a sum that cancels to zero is measured against its parts, not against its own rounding
        double size = Math.max(largest(kept), worth);
        Set<String> own = owners(checked.bound());
        int i = jumpAt(kept, rate, time, own, size);
        if (i <= 0) return false;
        double step = Math.abs(kept[i] - kept[i - 1]);
        result.put(STATUS, "FAILED").put("relativeDeviation", size == 0 ? 0 : step / size).put("at", time[i]).put("left", kept[i - 1]).put("right", kept[i]);
        result.put("message", checked.law().path(TITLE).asText() + " không được thoả" + whereNote(checked.where())
                + ": tại t = " + time[i] + " s các đối tượng " + String.join(", ", together(i, time, own)) + " cùng đổi đột ngột, và đại lượng phải giữ nguyên qua thời điểm đó lại nhảy từ "
                + kept[i - 1] + " sang " + kept[i] + ". Các đại lượng được kiểm: " + String.join(", ", iterable(checked.uses())) + ".");
        return true;
    }

    /** Where a law was checked, as it is named after the law in a message; empty for everywhere. */
    private static String whereNote(Map<String, String> where) {
        return where.isEmpty() ? "" : " (" + String.join(", ", where.values()) + ")";
    }

    /** The largest size of the defined values. */
    private static double largest(double[] values) {
        double size = 0;
        for (double value : values) {
            if (!Double.isNaN(value)) size = Math.max(size, Math.abs(value));
        }
        return size;
    }

    /** The objects the quantities bound to a law belong to. */
    private static Set<String> owners(Map<String, List<Symbol>> bound) {
        Set<String> own = new LinkedHashSet<>();
        for (List<Symbol> list : bound.values()) {
            for (Symbol symbol : list) {
                if (symbol.get("of") != null) own.add(symbol.get("of"));
            }
        }
        return own;
    }

    /** Which of the given objects jump at an instant. */
    private Set<String> together(int i, double[] time, Set<String> own) {
        Set<String> together = new LinkedHashSet<>(impacts.getOrDefault(time[i], Set.of()));
        together.retainAll(own);
        // what bursts and the pieces that appear in its place change together as well
        for (String object : own) {
            boolean[] off = away.isEmpty() ? null : absence.apply(object);
            if (off != null && off[i] != off[i - 1]) together.add(object);
        }
        return together;
    }

    /**
     * The first sample where a quantity that must be kept through an instant at which several of the law's objects
     * jump together changes by more than its rate allows; -1 for none.
     */
    private int jumpAt(double[] kept, double[] rate, double[] time, Set<String> own, double size) {
        for (int i = 1; i < time.length; i++) {
            if (together(i, time, own).size() < 2 || Double.isNaN(kept[i]) || Double.isNaN(kept[i - 1])) continue;
            double step = Math.abs(kept[i] - kept[i - 1]);
            double drift = (Double.isNaN(rate[i - 1]) ? 0 : Math.abs(rate[i - 1])) * (time[i] - time[i - 1]);
            if (step - drift > RELATIVE * size) return i;
        }
        return -1;
    }

    /** In "the rate of X is Y", the X whose rate it is: the operand of the side written as ["ddt", X]; null for none. */
    private static JsonNode ratedQuantity(JsonNode sides) {
        for (int side = 0; side < 2; side++) {
            JsonNode written = sides.get(side);
            if (written.isArray() && written.get(0).asText().equals("ddt")) return written.get(1);
        }
        return null;
    }

    /**
     * Whether the law is checked at sample i: where its condition ("when") holds clearly (more than a twentieth of
     * its largest value; an undefined condition does not), both sides are defined, and every object whose computed
     * quantities it speaks of is there and under way.
     */
    private boolean checkedAt(int i, double[] mask, double maskScale, double left, double right, Map<String, List<Symbol>> bound) {
        if (mask != null) {
            boolean holds = Math.abs(mask[i]) > 0.05 * maskScale; // NaN compares false
            if (!holds) return false;
        }
        if (Double.isNaN(left) || Double.isNaN(right)) return false;
        for (List<Symbol> list : bound.values()) {
            for (Symbol symbol : list) {
                boolean[] running = symbol.get("of") == null ? null : active.get(symbol.get("of"));
                // a setting (the mass of a nucleus that has decayed) is what it is whether or not its object is there now
                boolean[] off = away.get(symbol.values());
                if (running != null && !running[i] && !symbol.given() && (off == null || !off[i])) return false;
            }
        }
        return true;
    }

    private static List<String> iterable(ArrayNode node) { List<String> list = new ArrayList<>(); node.forEach(item -> list.add(item.asText())); return list; }

    /** Slope at sample i of the parabola through three samples of a smooth piece. */
    private static double slope(double[] a, double[] time, int first, int i) {
        double x0 = time[first];
        double x1 = time[first + 1];
        double x2 = time[first + 2];
        double x = time[i];
        return a[first] * (2 * x - x1 - x2) / ((x0 - x1) * (x0 - x2)) + a[first + 1] * (2 * x - x0 - x2) / ((x1 - x0) * (x1 - x2))
                + a[first + 2] * (2 * x - x0 - x1) / ((x2 - x0) * (x2 - x1));
    }

    /**
     * A law expression over the bound quantities: one value per sample and how far that value can be off.
     * Only a rate of change read from the samples is uncertain; where the samples are too coarse to follow a
     * quantity, its rate is weak evidence and is weighed as such instead of being taken for a violation.
     */
    private double[][] series(JsonNode ast, Map<String, List<Symbol>> bound, Map<String, double[][]> current, double[] time) {
        int count = time.length;
        if (ast.isNumber()) return constantSeries(ast.asDouble(), count);
        if (ast.isTextual()) return nameSeries(ast.asText(), bound, current, time);
        String op = ast.get(0).asText();
        if (op.equals("sum")) return sumSeries(ast, bound, current, time);
        if (op.equals("abs") && ast.get(1).path(0).asText().equals("sum") && ast.get(1).path(1).isTextual() && bound.containsKey(ast.get(1).path(1).asText()))
            return togetherSize(oncePerVector(bound.get(ast.get(1).path(1).asText()), List.of()), count);
        double[][] left = series(ast.get(1), bound, current, time);
        if (op.equals("ddt")) {
            List<Symbol> together = ast.get(1).isTextual() && !current.containsKey(ast.get(1).asText()) ? bound.get(ast.get(1).asText()) : null;
            return together == null || together.size() < 2 ? rateSeries(left[0], time) : togetherSeries(together, time);
        }
        double[][] right = ast.size() > 2 ? series(ast.get(2), bound, current, time) : null;
        return combine(op, left, right, count);
    }

    private static double[][] constantSeries(double value, int count) {
        double[] out = new double[count];
        java.util.Arrays.fill(out, value);
        return new double[][]{out, new double[count]};
    }

    /** A name: as given for the term being formed, the time, a catalogue constant, or the sum of what it was bound to. */
    private double[][] nameSeries(String name, Map<String, List<Symbol>> bound, Map<String, double[][]> current, double[] time) {
        int count = time.length;
        if (current.containsKey(name)) return current.get(name);
        List<Symbol> list = bound.get(name);
        if (list == null && name.equals("t")) return new double[][]{time, new double[count]};
        if (list == null && constants.path(name).path(VALUE).isNumber()) return constantSeries(constants.path(name).path(VALUE).asDouble(), count);
        if (list == null) throw new IllegalStateException("Law uses an unbound quantity: " + name);
        if (list.size() == 1) return new double[][]{list.get(0).values(), noiseOf(list.get(0), count)};
        double[] out = new double[count];
        double[] doubt = new double[count];
        for (Symbol symbol : list) { double[] own = noiseOf(symbol, count); for (int i = 0; i < count; i++) { out[i] += symbol.values()[i]; doubt[i] += own[i]; } }
        return new double[][]{out, doubt};
    }

    /**
     * |ΣF|: the length of the vector that directed quantities add up to. The pulls of two charges on a third are added
     * along each axis first; two that oppose each other leave nothing.
     */
    private double[][] togetherSize(List<Symbol> list, int count) {
        double[] doubt = new double[count];
        for (Symbol symbol : list) { double[] own = noiseOf(symbol, count); for (int i = 0; i < count; i++) doubt[i] += own[i]; }
        return new double[][]{sizes(list), doubt};
    }

    /** The rate of several quantities bound to one name: their rates together. */
    private double[][] togetherSeries(List<Symbol> list, double[] time) {
        double[][] all = new double[2][time.length];
        for (Symbol symbol : list) {
            double[][] own = rateSeries(symbol.values(), time);
            for (int i = 0; i < time.length; i++) { all[0][i] += own[0][i]; all[1][i] += own[1][i]; }
        }
        return all;
    }

    /** Terms are formed per item of the first list; items of the other lists join it on the same axis. */
    private double[][] sumSeries(JsonNode ast, Map<String, List<Symbol>> bound, Map<String, double[][]> current, double[] time) {
        int count = time.length;
        List<String> lists = new ArrayList<>();
        names(ast.get(1), lists);
        lists.removeIf(name -> current.containsKey(name) || !bound.containsKey(name));
        if (lists.isEmpty()) return series(ast.get(1), bound, current, time);
        double[] out = new double[count];
        double[] doubt = new double[count];
        String primary = lists.get(0);
        for (Symbol item : oncePerVector(bound.get(primary), lists.subList(1, lists.size()).stream().flatMap(other -> bound.get(other).stream()).toList())) {
            Map<String, double[][]> inner = new LinkedHashMap<>(current);
            inner.put(primary, new double[][]{item.values(), noiseOf(item, count)});
            for (String other : lists.subList(1, lists.size())) inner.put(other, new double[][]{partnerOf(item, bound.get(other), count), new double[count]});
            double[][] term = series(ast.get(1), bound, inner, time);
            for (int i = 0; i < count; i++) { out[i] += term[0][i]; doubt[i] += term[1][i]; }
        }
        return new double[][]{out, doubt};
    }

    /** The ground's axes, by the catalogue's convention; any other name is an axis the model chose (s along a slope). */
    private static final Set<String> GROUND_AXES = Set.of("x", "y", "z");
    /** How closely two sets of components have to give one size to be the same vector; each may be integrated on its own. */
    private static final double SAME_VECTOR = 1e-4;

    /**
     * A vector the model tells twice, by its parts along the ground's axes and by its parts along axes of its own (the
     * velocity down a slope beside its horizontal and vertical parts), is one vector: its parts are added up over one of
     * the two sets, the one the partners of the sum are written along. Two sets that differ in size are not one vector.
     */
    private static List<Symbol> oncePerVector(List<Symbol> items, List<Symbol> partners) {
        Map<Map<String, String>, List<Symbol>> vectors = new LinkedHashMap<>();
        for (Symbol item : items) {
            Map<String, String> what = new HashMap<>(item.attributes());
            what.remove("axis");
            vectors.computeIfAbsent(what, key -> new ArrayList<>()).add(item);
        }
        Set<Symbol> spare = java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<>());
        for (List<Symbol> vector : vectors.values()) {
            List<Symbol> ground = vector.stream().filter(part -> part.get("axis") != null && GROUND_AXES.contains(part.get("axis"))).toList();
            List<Symbol> own = vector.stream().filter(part -> part.get("axis") != null && !GROUND_AXES.contains(part.get("axis"))).toList();
            if (ground.isEmpty() || own.isEmpty() || !sameSize(ground, own)) continue;
            spare.addAll(paired(ground, partners) > paired(own, partners) ? own : ground);
        }
        return spare.isEmpty() ? items : items.stream().filter(item -> !spare.contains(item)).toList();
    }

    /** How many of the partners lie along an axis of these parts. */
    private static long paired(List<Symbol> parts, List<Symbol> partners) {
        return partners.stream().filter(partner -> parts.stream().anyMatch(part -> part.get("axis").equals(partner.get("axis")))).count();
    }

    /** Whether two sets of components give a vector of one size at every instant. */
    private static boolean sameSize(List<Symbol> first, List<Symbol> second) {
        double[] a = sizes(first);
        double[] b = sizes(second);
        double allowed = SAME_VECTOR * Math.max(largest(a), largest(b));
        for (int i = 0; i < a.length; i++)
            if (Double.isNaN(a[i]) != Double.isNaN(b[i]) || Math.abs(a[i] - b[i]) > allowed) return false;
        return true;
    }

    private static double[] sizes(List<Symbol> parts) {
        Map<String, double[]> along = new LinkedHashMap<>();
        for (Symbol part : parts) {
            double[] total = along.computeIfAbsent(part.get("axis"), axis -> new double[part.values().length]);
            for (int i = 0; i < total.length; i++) total[i] += part.values()[i];
        }
        double[] size = new double[parts.get(0).values().length];
        for (double[] component : along.values()) for (int i = 0; i < size.length; i++) size[i] = Math.hypot(size[i], component[i]);
        return size;
    }

    /**
     * The other list's quantities on the item's axis. A product of two directed quantities needs their directions:
     * a magnitude given without an axis cannot be paired, and the law then says nothing about this model (NaN).
     * Quantities that have no direction at all (a latent heat and the mass that melts) pair as they are.
     */
    private static double[] partnerOf(Symbol item, List<Symbol> candidates, int count) {
        double[] partner = new double[count];
        if (item.get("axis") == null && candidates.stream().allMatch(candidate -> candidate.get("axis") == null)) {
            // a single partner is passed on as it is, so that its rate is still the one its own equation gives
            if (candidates.size() == 1) return candidates.get(0).values();
            for (Symbol candidate : candidates)
                for (int i = 0; i < count; i++) partner[i] += candidate.values()[i];
            return partner;
        }
        boolean directed = item.get("axis") != null;
        for (Symbol candidate : candidates) {
            directed &= candidate.get("axis") != null;
            if (java.util.Objects.equals(candidate.get("axis"), item.get("axis")))
                for (int i = 0; i < count; i++) partner[i] += candidate.values()[i];
        }
        if (!directed) java.util.Arrays.fill(partner, Double.NaN);
        return partner;
    }

    /**
     * The rate of change: the one the model's own equations give where they tell it, else read from the samples
     * within each smooth stage, with how well they resolve it.
     */
    private double[][] rateSeries(double[] values, double[] time) {
        String id = owners.get(values);
        double[] known = id == null ? null : rates.apply(id);
        if (known == null || java.util.Arrays.stream(known).filter(Double::isFinite).count() * 2 < time.length) return readRate(values, time);
        return new double[][]{java.util.Arrays.stream(known).map(rate -> Double.isFinite(rate) ? rate : Double.NaN).toArray(), new double[time.length]};
    }

    private double[][] readRate(double[] a, double[] time) {
        int count = time.length;
        double[] out = new double[count];
        double[] doubt = new double[count];
        for (int i = 0; i < count; i++) {
            int from = i;
            int to = i;
            while (from > 0 && !starts[from]) from--;
            while (to + 1 < count && !starts[to + 1]) to++;
            // a rate needs three samples of one smooth piece over a span of time (NaN compares false)
            boolean spanned = time[to] > time[from];
            if (to - from < 2 || !spanned) {
                out[i] = Double.NaN;
                continue;
            }
            int centred = Math.clamp(i - 1L, from, to - 2); // from <= to - 2 here
            out[i] = slope(a, time, centred, i);
            // second readings from the neighbouring triples tell how well the samples resolve the rate here; both are
            // taken, since on a curve one of the two can agree by chance
            boolean next = centred + 1 <= to - 2;
            boolean previous = centred - 1 >= from;
            if (next) doubt[i] = Math.abs(out[i] - slope(a, time, centred + 1, i));
            if (previous) doubt[i] = Math.max(doubt[i], Math.abs(out[i] - slope(a, time, centred - 1, i)));
            if (!next && !previous) doubt[i] = Math.abs(out[i]);
            // at an end of the stage the rate is read from one side only: it is known no better than it changes by the next sample
            if ((i == from || i == to) && to - from >= 4) doubt[i] = Math.max(doubt[i], Math.abs(out[i] - slope(a, time, centred, i == from ? i + 1 : i - 1)));
        }
        return new double[][]{out, doubt};
    }

    /** An operation sample by sample, carrying each side's doubt through it. */
    private static double[][] combine(String op, double[][] left, double[][] right, int count) {
        if (right == null || !TWO_SIDED.contains(op)) return unary(op, left, count);
        double[] a = left[0];
        double[] da = left[1];
        double[] b = right[0];
        double[] db = right[1];
        double[] out = new double[count];
        double[] doubt = new double[count];
        for (int i = 0; i < count; i++) {
            switch (op) {
                case "add" -> { out[i] = a[i] + b[i]; doubt[i] = da[i] + db[i]; }
                case "sub" -> { out[i] = a[i] - b[i]; doubt[i] = da[i] + db[i]; }
                case "mul" -> { out[i] = a[i] * b[i]; doubt[i] = Math.abs(a[i]) * db[i] + Math.abs(b[i]) * da[i]; }
                case "div" -> { out[i] = a[i] / b[i]; doubt[i] = da[i] / Math.abs(b[i]) + Math.abs(a[i]) * db[i] / (b[i] * b[i]); }
                case "pow" -> { out[i] = Math.pow(a[i], b[i]); doubt[i] = da[i] == 0 ? 0 : Math.abs(b[i] * Math.pow(a[i], b[i] - 1)) * da[i]; }
                case "min" -> { out[i] = Math.min(a[i], b[i]); doubt[i] = Math.max(da[i], db[i]); }
                default -> { out[i] = Math.max(a[i], b[i]); doubt[i] = Math.max(da[i], db[i]); }
            }
        }
        return new double[][]{out, doubt};
    }

    static final Set<String> TWO_SIDED = Set.of("add", "sub", "mul", "div", "pow", "min", "max");

    private static double[][] unary(String op, double[][] left, int count) {
        double[] a = left[0];
        double[] da = left[1];
        double[] out = new double[count];
        double[] doubt = new double[count];
        for (int i = 0; i < count; i++) {
            switch (op) {
                case "neg" -> { out[i] = -a[i]; doubt[i] = da[i]; }
                case "abs" -> { out[i] = Math.abs(a[i]); doubt[i] = da[i]; }
                case "sqrt" -> { out[i] = Math.sqrt(a[i]); doubt[i] = da[i] == 0 ? 0 : da[i] / (2 * Math.sqrt(Math.abs(a[i]))); }
                case "sin" -> { out[i] = Math.sin(a[i]); doubt[i] = da[i]; }
                case "cos" -> { out[i] = Math.cos(a[i]); doubt[i] = da[i]; }
                case "exp" -> { out[i] = Math.exp(a[i]); doubt[i] = out[i] * da[i]; }
                case "log" -> { out[i] = Math.log(a[i]); doubt[i] = da[i] == 0 ? 0 : da[i] / Math.abs(a[i]); }
                default -> throw new IllegalStateException("Law uses an unknown operation: " + op);
            }
        }
        return new double[][]{out, doubt};
    }

    /**
     * What the quantities of an expression are worth over the run. A relation holds when the two sides differ by
     * little against this, so rounding of a conserved quantity against an exact zero is not read as a violation.
     */
    private static double size(JsonNode ast, Map<String, List<Symbol>> bound, Map<String, Double> worth) {
        return size(ast, bound, worth, "");
    }

    /** prefix "" measures values; "d/dt " measures how fast quantities of that unit change in this run. */
    private static double size(JsonNode ast, Map<String, List<Symbol>> bound, Map<String, Double> worth, String prefix) {
        if (ast.isNumber()) return prefix.isEmpty() ? Math.abs(ast.asDouble()) : 0;
        if (ast.isTextual()) return nameSize(ast.asText(), bound, worth, prefix);
        String op = ast.get(0).asText();
        if (op.equals("ddt")) return size(ast.get(1), bound, worth, RATE_PREFIX);
        double a = size(ast.get(1), bound, worth, prefix);
        double b = ast.size() > 2 ? size(ast.get(2), bound, worth, prefix) : 0;
        if (!prefix.isEmpty() && (op.equals("mul") || op.equals("div")))
            return size(ast.get(1), bound, worth, "") * b + a * size(ast.get(2), bound, worth, "");
        return switch (op) {
            case "mul" -> a * b;
            case "div" -> b > 0 ? a / b : 0;
            case "pow" -> Math.pow(a, ast.get(2).asDouble(1));
            case "sqrt" -> Math.sqrt(a);
            case "add", "sub", "min", "max" -> Math.max(a, b);
            case "sin", "cos" -> 1;
            case "exp", "log" -> 1;
            default -> a;
        };
    }

    /** The largest worth among the quantities a name was bound to; a constant's own worth when it was bound to none. */
    private static double nameSize(String name, Map<String, List<Symbol>> bound, Map<String, Double> worth, String prefix) {
        if (!bound.containsKey(name)) return prefix.isEmpty() ? worth.getOrDefault("constant " + name, 0.0) : 0;
        double largest = 0;
        for (Symbol symbol : bound.get(name)) {
            String key = prefix.isEmpty() ? "own " + symbol.id() : prefix + symbol.unit() + "@" + symbol.get("of");
            largest = Math.max(largest, worth.getOrDefault(key, 0.0));
        }
        return largest;
    }

    private static void names(JsonNode ast, List<String> into) {
        if (ast.isTextual()) { if (!into.contains(ast.asText())) into.add(ast.asText()); }
        else if (ast.isArray()) for (int i = 1; i < ast.size(); i++) names(ast.get(i), into);
    }
}
