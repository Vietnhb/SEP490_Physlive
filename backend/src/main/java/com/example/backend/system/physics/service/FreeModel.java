package com.example.backend.system.physics.service;

import com.example.backend.exception.ApiException;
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
import static com.example.backend.system.physics.model.SpecKeys.ALONG;
import static com.example.backend.system.physics.model.SpecKeys.ASSUMPTIONS;
import static com.example.backend.system.physics.model.SpecKeys.BINDINGS;
import static com.example.backend.system.physics.model.SpecKeys.CANONICAL;
import static com.example.backend.system.physics.model.SpecKeys.CAPABILITY_ID;
import static com.example.backend.system.physics.model.SpecKeys.CONSTANTS;
import static com.example.backend.system.physics.model.SpecKeys.COUNT;
import static com.example.backend.system.physics.model.SpecKeys.DURATION;
import static com.example.backend.system.physics.model.SpecKeys.DURATION_PARAMETER;
import static com.example.backend.system.physics.model.SpecKeys.DURATION_SECONDS;
import static com.example.backend.system.physics.model.SpecKeys.EXPECTED;
import static com.example.backend.system.physics.model.SpecKeys.FRAMES;
import static com.example.backend.system.physics.model.SpecKeys.HELD;
import static com.example.backend.system.physics.model.SpecKeys.INITIAL;
import static com.example.backend.system.physics.model.SpecKeys.JUMPS;
import static com.example.backend.system.physics.model.SpecKeys.LABEL;
import static com.example.backend.system.physics.model.SpecKeys.MEMBERS;
import static com.example.backend.system.physics.model.SpecKeys.MODEL;
import static com.example.backend.system.physics.model.SpecKeys.OBJECTS;
import static com.example.backend.system.physics.model.SpecKeys.OBSERVABLES;
import static com.example.backend.system.physics.model.SpecKeys.PARAMETERS;
import static com.example.backend.system.physics.model.SpecKeys.PRESENT;
import static com.example.backend.system.physics.model.SpecKeys.QUANTITIES;
import static com.example.backend.system.physics.model.SpecKeys.QUANTITY;
import static com.example.backend.system.physics.model.SpecKeys.SOLVER_TIMELINE;
import static com.example.backend.system.physics.model.SpecKeys.SOURCE;
import static com.example.backend.system.physics.model.SpecKeys.STATUS;
import static com.example.backend.system.physics.model.SpecKeys.UNTIL;
import static com.example.backend.system.physics.model.SpecKeys.VALUE;
import static com.example.backend.system.physics.model.SpecKeys.VALUES;

/**
 * A model written for one description: its quantities, each with a unit, a role and an equation. The equation
 * solver computes it exactly as it computes an approved law, and the curriculum's laws then check the result.
 * Nothing here knows any particular situation.
 */
public final class FreeModel {
    private static final String AXIS_MESSAGE = "Trục ";
    private static final String POINTS = "points";
    private static final String BOOKKEEPING = "bookkeeping";
    private static final String INDEX_NAME = "index";
    private static final String OP_LARGEST = "largest";
    private static final String OP_MEMBER = "member";
    private static final String OP_SMALLEST = "smallest";
    private static final String OTHER_ROLE = "other";
    private static final String QUANTITY_MESSAGE = "Đại lượng ";
    private static final String RISING = "rising";
    private static final String SHARED_LABEL = "Chung";
    private static final String STOPPED_PREFIX = "stopped_";
    /** Seconds since the run began, in every expression. */
    private static final String TIME = "t";
    private static final String UNSAMPLED = "unsampled";
    /** In the validation: the model declares how its run ends, and that did not happen. */
    public static final String END_NOT_REACHED = "endNotReached";
    /** The participant id under which the model's quantities appear in the timeline ("model.x"). */
    public static final String ID = "model";
    private static final List<String> ATTRIBUTES = List.of("role", "of", "axis", "kind", "by");

    private final ObjectMapper json;
    private final SchemaEquationRuntime equations;

    public FreeModel(ObjectMapper json, SchemaEquationRuntime equations) {
        this.json = json;
        this.equations = equations;
    }

    /** The operator that folds a group quantity across its members. */
    private static String foldOperator(String op) {
        if (op.equals(OP_LARGEST)) return "max";
        if (op.equals(OP_SMALLEST)) return "min";
        return "add";
    }

    /** Solves the model of a plan and checks the run against the catalogue's laws. */
    public ObjectNode compute(JsonNode catalogue, JsonNode authored, JsonNode overrides) {
        require(authored.path(MODEL).path(QUANTITIES).isArray() && !authored.path(MODEL).path(QUANTITIES).isEmpty(), "Mô hình chưa có đại lượng nào: simulationSpec.model.quantities phải là một danh sách, mỗi phần tử có id, label, unit, role và value (hoặc initial và rate)");
        for (JsonNode object : authored.path(OBJECTS))
            require(object.path("id").asText().matches("[A-Za-z_]\\w{0,31}") && !object.path("id").asText().equals(ID),
                    "Mỗi đối tượng cần một id riêng gồm chữ, số, gạch dưới (không dùng \"" + ID + "\"): " + object.path("id").asText());
        boolean[] random = {false};
        Run run = solve(catalogue, plain(authored, 0, random), overrides, null);
        Chance chance = new Chance(0, 0, new LinkedHashMap<>(), new LinkedHashMap<>());
        boolean expects = false;
        for (JsonNode quantity : authored.path(MODEL).path(QUANTITIES)) expects |= quantity.hasNonNull(EXPECTED);
        if (random[0] && expects) {
            chance = measureChance(catalogue, authored, overrides, run, EXTRA_DRAWS, 4);
            // a few draws that happen to lie close together tell their spread too small: many more decide
            if (strays(run, chance)) chance = measureChance(catalogue, authored, overrides, run, DECIDING_DRAWS, 5);
        }
        return verdict(catalogue, run, chance, inputsOf(authored));
    }

    /** What several draws of the random numbers gave: how many beside the run itself, the standard errors allowed, each drawn quantity's mean and how far chance may take it. */
    private record Chance(int extraDraws, double errors, Map<String, double[]> noise, Map<String, double[]> means) {
        int draws() { return extraDraws + 1; }
    }

    private static Map<String, LawChecks.Symbol> symbolsById(Run run) {
        Map<String, LawChecks.Symbol> byId = new LinkedHashMap<>();
        for (LawChecks.Symbol symbol : run.symbols) byId.putIfAbsent(symbol.id(), symbol);
        return byId;
    }

    private boolean strays(Run run, Chance chance) {
        ArrayNode checks = json.createArrayNode();
        checkExpected(checks, run, symbolsById(run), chance);
        for (JsonNode check : checks) if (check.path(STATUS).asText().equals("FAILED")) return true;
        return false;
    }

    /** A count of random events follows its law only on average: it is held to the quantity it is expected to follow. */
    private void checkExpected(ArrayNode checks, Run run, Map<String, LawChecks.Symbol> byId, Chance chance) {
        // (of a large group only the first members are looked at)
        for (JsonNode quantity : run.model.path(QUANTITIES))
            if (quantity.hasNonNull(EXPECTED) && !quantity.has(UNSAMPLED)) checkExpected(checks, quantity, run, byId, chance);
    }

    /** The sliders and the model's fixed values, each with its unit: what the teacher sets, never anything to check. */
    private Map<String, String> inputsOf(JsonNode authored) {
        Map<String, String> inputs = new LinkedHashMap<>();
        for (JsonNode parameter : authored.path(PARAMETERS))
            inputs.put(parameter.path("name").asText(parameter.path("id").asText()), equations.canonical(parameter.path("unit").asText()));
        for (JsonNode constant : authored.path(MODEL).path(CONSTANTS))
            inputs.put(constant.path("id").asText(), equations.canonical(constant.path("unit").asText()));
        inputs.remove("");
        return inputs;
    }

    /** A model that draws random numbers is run again with other draws: what differs between the runs is chance. */
    private Chance measureChance(JsonNode catalogue, JsonNode authored, JsonNode overrides, Run run, int extraDraws, double errors) {
        Chance chance = new Chance(extraDraws, errors, new LinkedHashMap<>(), new LinkedHashMap<>());
        List<Draw> others = java.util.stream.IntStream.rangeClosed(1, extraDraws).parallel()
                .mapToObj(draw -> again(catalogue, plain(authored, draw, new boolean[1]), overrides, run)).toList();
        for (int index = 0; index < run.symbols.size(); index++) {
            LawChecks.Symbol symbol = run.symbols.get(index);
            if (!run.chancy.contains(symbol.id())) continue;
            double[][] spread = spread(run, others, index, errors);
            chance.noise().putIfAbsent(symbol.id(), spread[1]);
            chance.means().putIfAbsent(symbol.id(), spread[0]);
        }
        return chance;
    }

    /**
     * The model with other draws, wanted only for its values at the instants of the run it is held against: one pass
     * over that run's own steps, which proved fine enough for it. Where those do not hold, it is solved in full.
     */
    private Draw again(JsonNode catalogue, JsonNode spec, JsonNode overrides, Run like) {
        Run run;
        try { run = solve(catalogue, spec, overrides, like); }
        catch (ApiException tooCoarse) { run = solve(catalogue, spec, overrides, null); }
        return new Draw(run.time, run.symbols);
    }

    /** What is kept of a run with other draws: its instants and values. Its frames would fill the memory many times over. */
    private record Draw(double[] time, List<LawChecks.Symbol> symbols) {
        @Override
        public boolean equals(Object other) { return this == other; }

        @Override
        public int hashCode() { return System.identityHashCode(this); }

        @Override
        public String toString() { return "Draw of " + symbols.size() + " quantities"; }
    }

    /**
     * The mean over the draws, and how far a mean of that many draws can be off by chance (so many standard
     * errors, the spread pooled over neighbouring instants: few draws tell the spread of one instant poorly).
     */
    private static double[][] spread(Run run, List<Draw> others, int index, double errors) {
        double[] values = run.symbols.get(index).values();
        int count = others.size() + 1;
        int length = run.time.length;
        int reach = Math.max(1, length / 10);
        double[] mean = new double[length];
        double[] variance = new double[length];
        double[] chance = new double[length];
        for (int i = 0; i < length; i++) {
            double sum = values[i];
            double squares = sum * sum;
            for (Draw other : others) { double value = at(other.time(), other.symbols().get(index).values(), run.time[i]); sum += value; squares += value * value; }
            mean[i] = sum / count;
            variance[i] = Math.max(0, (squares - sum * sum / count) / (count - 1));
        }
        for (int i = 0; i < length; i++) {
            double pooled = 0;
            int from = Math.max(0, i - reach);
            int to = Math.min(length - 1, i + reach);
            for (int k = from; k <= to; k++) pooled += variance[k];
            chance[i] = errors * Math.sqrt(pooled / (to - from + 1) / count);
        }
        return new double[][]{mean, chance};
    }

    private static final int EXTRA_DRAWS = 5;
    private static final int DECIDING_DRAWS = 24;
    /** Fewer expected events than this in all the draws together are too few to measure their spread. */
    private static final int RARE = 5;
    private static final int MAX_MEMBERS = 400;
    private static final int MAX_EXPANDED = 1200;
    private static final int SAMPLED_MEMBERS = 4;
    private static final int MAX_FIELD_CELLS = 2500;
    private static final int MAX_FIELD_VALUES = 150_000;
    private static final int MAX_REPORTED_VALUES = 120_000;
    private static final Set<String> OVER_GROUP = Set.of("total", "mean", OP_LARGEST, OP_SMALLEST);

    /** What one solve of a model gave: held together while its draws are compared and its laws checked, never compared itself. */
    private static final class Run {
        final JsonNode model;
        final ObjectNode computed;
        final List<LawChecks.Symbol> symbols;
        final double[] time;
        final Map<String, boolean[]> active;
        final Set<String> stopping;
        final Set<String> chancy;
        final Map<Double, Set<String>> impacts;
        final ExactRates rates;
        /** The quantities over space, and the fixed values their formulas may name. */
        Map<String, JsonNode> fields = Map.of();
        Map<String, Double> fixed = Map.of();
        /** The sliders, whose names an axis of a graph may stand for. */
        JsonNode parameters = com.fasterxml.jackson.databind.node.MissingNode.getInstance();

        Run(JsonNode model, ObjectNode computed, List<LawChecks.Symbol> symbols, double[] time, Map<String, boolean[]> active, Marks marks) {
            this.model = model;
            this.computed = computed;
            this.symbols = symbols;
            this.time = time;
            this.active = active;
            this.stopping = marks.stopping();
            this.chancy = marks.chancy();
            this.impacts = marks.impacts();
            this.rates = marks.rates();
        }
    }

    /** What a run marks about its quantities: those that end it, those that depend on a draw, who jumps together when, and how fast each goes. */
    private record Marks(Set<String> stopping, Set<String> chancy, Map<Double, Set<String>> impacts, ExactRates rates) {}

    private static double at(double[] time, double[] values, double t) {
        if (time.length == 0) return 0;
        int high = java.util.Arrays.binarySearch(time, t);
        if (high >= 0) return values[high];
        high = -high - 1;
        if (high == 0) return values[0];
        if (high >= time.length) return values[time.length - 1];
        double share = (t - time[high - 1]) / (time[high] - time[high - 1]);
        return values[high - 1] + share * (values[high] - values[high - 1]);
    }

    private static String safe(String object) { return object.replaceAll("\\W", "_"); }

    /**
     * The authored model written out in full: every quantity of a group once per member, a group read from outside
     * as a sum, a mean or an extreme, each random draw as a fixed number of this run, and whether an object is
     * there as a quantity of its own. What is left is a model of plain quantities.
     */
    private ObjectNode plain(JsonNode authored, int draw, boolean[] random) {
        ObjectNode spec = (ObjectNode) authored.deepCopy();
        ObjectNode model = (ObjectNode) spec.path(MODEL);
        Map<String, Integer> groups = new LinkedHashMap<>();
        for (JsonNode object : authored.path(OBJECTS)) if (object.path(MEMBERS).asInt(1) > 1) {
            require(object.path(MEMBERS).asInt() <= MAX_MEMBERS, "Nhóm " + object.path("id").asText() + " có quá nhiều phần tử (tối đa " + MAX_MEMBERS + ")");
            groups.put(object.path("id").asText(), object.path(MEMBERS).asInt());
        }
        Map<String, String> memberOf = new LinkedHashMap<>();
        int expanded = 0;
        for (JsonNode quantity : authored.path(MODEL).path(QUANTITIES)) if (groups.containsKey(quantity.path("of").asText(""))) {
            memberOf.put(quantity.path("id").asText(), quantity.path("of").asText());
            expanded += groups.get(quantity.path("of").asText());
        }
        require(expanded <= MAX_EXPANDED, "Các nhóm có quá nhiều đại lượng theo từng phần tử (" + expanded + ", tối đa " + MAX_EXPANDED + "): hãy giảm số phần tử hoặc số đại lượng của mỗi phần tử");
        GroupWriter writer = new GroupWriter(groups, memberOf, authored.path(MODEL).path("seed").asLong(1), draw, random);
        ArrayNode objects = spec.putArray(OBJECTS);
        ArrayNode quantities = model.putArray(QUANTITIES);
        List<ObjectNode> presence = new ArrayList<>();
        for (JsonNode object : authored.path(OBJECTS)) writeObject(object, writer, objects, presence);
        for (JsonNode quantity : authored.path(MODEL).path(QUANTITIES)) writeQuantity(quantity, writer, quantities);
        presence.forEach(quantities::add);
        ArrayNode untils = json.createArrayNode();
        for (JsonNode until : listOf(authored.path(MODEL).path(UNTIL))) writeUntil(until, writer, untils);
        if (!untils.isEmpty()) model.set(UNTIL, untils);
        if (model.has(DURATION)) model.set(DURATION, writer.write(model.get(DURATION), null, 0));
        ArrayNode constants = model.withArray(CONSTANTS);
        writer.draws.forEach((name, value) -> constants.addObject().put("id", name).put(LABEL, name).put(VALUE, value).put("unit", "1"));
        return spec;
    }

    /** An object once per member, and whether it is there as a quantity of its own. */
    private void writeObject(JsonNode object, GroupWriter writer, ArrayNode objects, List<ObjectNode> presence) {
        String id = object.path("id").asText();
        boolean member = writer.groups.containsKey(id);
        for (int i = 0; i < writer.groups.getOrDefault(id, 1); i++) {
            ObjectNode one = objects.addObject().put("id", member ? id + "[" + i + "]" : id).put(LABEL, object.path(LABEL).asText(id) + (member ? " " + (i + 1) : ""));
            if (!object.has(PRESENT)) continue;
            ObjectNode there = json.createObjectNode().put("id", "present_" + safe(one.path("id").asText())).put(LABEL, "có mặt").put("unit", "1").put("role", OTHER_ROLE)
                    .put("of", one.path("id").asText()).put("key", one.path("id").asText() + ".present").put(BOOKKEEPING, true);
            there.set(VALUE, json.createArrayNode().add("if").add(writer.write(object.path(PRESENT), member ? id : null, i)).add(1).add(0));
            presence.add(there);
        }
    }

    /** A quantity once per member of its group; members past the first few are not reported. */
    private static void writeQuantity(JsonNode quantity, GroupWriter writer, ArrayNode quantities) {
        String group = writer.memberOf.get(quantity.path("id").asText());
        for (int i = 0; i < (group == null ? 1 : writer.groups.get(group)); i++) {
            ObjectNode one = (ObjectNode) quantity.deepCopy();
            if (group != null) {
                one.put("id", quantity.path("id").asText() + "__" + i).put("of", group + "[" + i + "]").put("key", group + "[" + i + "]." + quantity.path("id").asText())
                        .put(SOURCE, quantity.path("id").asText());
                if (i >= SAMPLED_MEMBERS) one.put(UNSAMPLED, true);
            }
            writer.parts(one, group, i);
            quantities.add(one);
        }
    }

    /** An "until" of a group's quantity (or of a group) holds for each member. */
    private static void writeUntil(JsonNode until, GroupWriter writer, ArrayNode untils) {
        String group = writer.memberOf.get(until.path(QUANTITY).asText());
        if (group == null && writer.groups.containsKey(until.path("of").asText(""))) group = until.path("of").asText();
        for (int i = 0; i < (group == null ? 1 : writer.groups.get(group)); i++) {
            ObjectNode one = (ObjectNode) until.deepCopy();
            if (group != null) {
                if (writer.memberOf.containsKey(until.path(QUANTITY).asText())) one.put(QUANTITY, until.path(QUANTITY).asText() + "__" + i);
                one.put("of", group + "[" + i + "]");
            }
            untils.add(one);
        }
    }

    /** Writes an equation of one member: its group's names per member, groups read from outside folded, draws fixed. */
    private final class GroupWriter {
        final Map<String, Integer> groups;
        final Map<String, String> memberOf;
        final Map<String, Double> draws = new LinkedHashMap<>();
        private final long seed;
        private final int draw;
        private final boolean[] random;

        GroupWriter(Map<String, Integer> groups, Map<String, String> memberOf, long seed, int draw, boolean[] random) {
            this.groups = groups;
            this.memberOf = memberOf;
            this.seed = seed;
            this.draw = draw;
            this.random = random;
        }

        JsonNode write(JsonNode ast, String group, int index) {
            if (ast.isTextual()) return name(ast, group, index);
            if (!ast.isArray() || ast.isEmpty()) return ast;
            String op = ast.get(0).asText();
            if (op.equals("random")) return randomDraw(ast, group, index);
            if (OVER_GROUP.contains(op) || op.equals(OP_MEMBER)) return overGroup(ast, op);
            ArrayNode copy = json.createArrayNode().add(op);
            for (int i = 1; i < ast.size(); i++) copy.add(write(ast.get(i), group, index));
            return copy;
        }

        private JsonNode name(JsonNode ast, String group, int index) {
            String name = ast.asText();
            if (name.equals(INDEX_NAME) || name.equals(MEMBERS)) {
                require(group != null, "\"" + name + "\" chỉ dùng được trong đại lượng của một nhóm (đối tượng có members)");
                return json.getNodeFactory().numberNode(name.equals(INDEX_NAME) ? index : groups.get(group));
            }
            if (!memberOf.containsKey(name)) return ast;
            require(memberOf.get(name).equals(group), QUANTITY_MESSAGE + name + " thuộc từng phần tử của nhóm " + memberOf.get(name)
                    + ": từ bên ngoài nhóm hãy đọc nó bằng total, mean, largest, smallest hoặc [\"member\", \"" + name + "\", số thứ tự]");
            return json.getNodeFactory().textNode(name + "__" + index);
        }

        private JsonNode randomDraw(JsonNode ast, String group, int index) {
            require(ast.size() == 2 && ast.get(1).isInt() && ast.get(1).asInt() >= 0 && ast.get(1).asInt() < 16, "random cần một số thứ tự nguyên từ 0 đến 15");
            String name = "rnd_" + (group == null ? "" : group + "_") + ast.get(1).asInt() + (group == null ? "" : "__" + index);
            random[0] = true;
            draws.computeIfAbsent(name, key -> {
                // every (seed, draw, name) gets a number of its own, unrelated to its neighbours'
                long z = seed * 0x9E3779B97F4A7C15L + draw * 0xBF58476D1CE4E5B9L + key.hashCode() * 0x94D049BB133111EBL;
                for (int round = 0; round < 2; round++) { z = (z ^ (z >>> 30)) * 0xBF58476D1CE4E5B9L; z = (z ^ (z >>> 27)) * 0x94D049BB133111EBL; z ^= z >>> 31; }
                double value = (z >>> 11) * 0x1.0p-53;
                return value <= 0 ? Double.MIN_NORMAL : value;
            });
            return json.getNodeFactory().textNode(name);
        }

        /** One member by its number, or the whole group as a sum, a mean or an extreme. */
        private JsonNode overGroup(JsonNode ast, String op) {
            require(ast.size() >= 2 && ast.get(1).isTextual() && memberOf.containsKey(ast.get(1).asText()), op + " cần tên một đại lượng của nhóm (đối tượng có members)");
            String name = ast.get(1).asText();
            int size = groups.get(memberOf.get(name));
            if (op.equals(OP_MEMBER)) {
                require(ast.size() == 3 && ast.get(2).isInt() && ast.get(2).asInt() >= 0 && ast.get(2).asInt() < size, "member cần số thứ tự nguyên từ 0 đến " + (size - 1));
                return json.getNodeFactory().textNode(name + "__" + ast.get(2).asInt());
            }
            require(ast.size() == 2, op + " cần đúng một tên đại lượng");
            JsonNode all = fold(foldOperator(op), name, 0, size);
            return op.equals("mean") ? json.createArrayNode().add("div").add(all).add(size) : all;
        }

        JsonNode fold(String op, String name, int from, int to) {
            if (to - from == 1) return json.getNodeFactory().textNode(name + "__" + from);
            int middle = (from + to) / 2;
            return json.createArrayNode().add(op).add(fold(op, name, from, middle)).add(fold(op, name, middle, to));
        }

        void parts(ObjectNode quantity, String group, int index) {
            for (String part : List.of(VALUE, INITIAL, "rate")) if (quantity.has(part)) quantity.set(part, write(quantity.get(part), group, index));
            for (JsonNode jump : quantity.path(JUMPS)) for (String part : List.of("when", "to")) ((ObjectNode) jump).set(part, write(jump.path(part), group, index));
        }
    }

    /** Fewer frames than this over a run that ended early is too coarse to draw it or to read any rate from it. */
    private static final int FEW_FRAMES = 100;

    /**
     * The solver's step follows durationSeconds, the longest the run may take. A run that ends far sooner — at its
     * "duration" or "until" (an electron crossing a capacitor in nanoseconds, with seconds allowed) — would keep only
     * a handful of frames, too few for any law of rates to be checked or to follow a fast oscillation. Such a run is
     * solved again over its own span. Where that step is so long that the run does not even settle (a rod braked in a
     * tenth of a second, with a minute allowed), shorter spans are tried until one holds the whole run. And where a
     * slider makes the declared end come later than the time allowed (a car braked very gently), longer spans are
     * tried, so the run is not cut off before the end it was asked to reach.
     */
    private ObjectNode overItsOwnSpan(ObjectNode definition, ObjectNode solverSpec, JsonNode overrides, boolean ends, double onClock) {
        // of a run with an end of its own the time allowed is only a bound, and asking for more than can be run asks for all of it
        if (ends && solverSpec.path(DURATION_SECONDS).asDouble(0) > equations.longestRun()) solverSpec.put(DURATION_SECONDS, equations.longestRun());
        ObjectNode computed = null;
        ApiException refused = null;
        try { computed = equations.compute(definition, solverSpec, overrides); }
        catch (ApiException undefined) {
            if (!ends || solverSpec.has(DURATION_PARAMETER)) throw undefined;
            refused = undefined;
        }
        if (solverSpec.has(DURATION_PARAMETER)) return computed;
        double allowed = solverSpec.path(DURATION_SECONDS).asDouble(0);
        ObjectNode found = computed;
        for (int i = 0; ends && !settled(found) && i < SHORTER_SPANS; i++) {
            allowed /= 8;
            try {
                ObjectNode tried = over(allowed, definition, solverSpec, overrides);
                if (settled(tried) && ended(tried, allowed)) found = tried;
            } catch (ApiException stillUndefined) {
                // the next, shorter span may hold; if none does, the first refusal is what is told
            }
        }
        if (!settled(found)) {
            if (computed == null) throw refused;
            return computed;
        }
        double longer = allowed;
        for (int i = 0; ends && !ended(found, allowed) && i < LONGER_SPANS && !onTime(onClock, allowed); i++) {
            longer *= 8;
            try {
                ObjectNode tried = over(longer, definition, solverSpec, overrides);
                if (settled(tried) && ended(tried, longer)) { found = tried; allowed = longer; }
            } catch (ApiException tooLong) {
                // the run over the time that was allowed stands
                break;
            }
        }
        if (ends && !ended(found, allowed) && !onTime(onClock, allowed)) ((ObjectNode) found.path("validation")).put(END_NOT_REACHED, true);
        JsonNode frames = found.path(SOLVER_TIMELINE).path(FRAMES);
        double end = endOf(found);
        boolean early = frames.size() > 1 && end > 0 && end < 0.5 * allowed;
        if (!early || frames.size() >= FEW_FRAMES && !SchemaEquationRuntime.underSampled(frames)) return found;
        return over(end * (1 + 1e-9), definition, solverSpec, overrides);
    }

    private static final int SHORTER_SPANS = 5;
    private static final int LONGER_SPANS = 2;

    /** Whether a run came to an end of its own within its span. */
    private static boolean ended(JsonNode computed, double span) { return endOf(computed) < 0.999 * span; }

    /** Whether the instant the model names as its end is the last one of the span: such a run has ended, not been cut off. */
    private static boolean onTime(double onClock, double span) { return Math.abs(onClock - span) <= 1e-3 * span; }

    private ObjectNode over(double span, ObjectNode definition, ObjectNode solverSpec, JsonNode overrides) {
        return equations.compute(definition, solverSpec.deepCopy().put(DURATION_SECONDS, span), overrides);
    }

    private static boolean settled(JsonNode computed) {
        return computed != null && computed.path("validation").path(STATUS).asText().startsWith("VERIFIED");
    }

    private static double endOf(JsonNode computed) {
        JsonNode frames = computed.path(SOLVER_TIMELINE).path(FRAMES);
        return frames.path(frames.size() - 1).path("t").asDouble();
    }

    /** Solves one written-out model; "like" is a run of the same model with other draws whose steps to follow, or null. */
    private Run solve(JsonNode catalogue, JsonNode spec, JsonNode overrides, Run like) {
        JsonNode model = spec.path(MODEL);
        SolverModel solver = new SolverModel(spec);
        List<String> wrong = new ArrayList<>();
        for (JsonNode parameter : spec.path(PARAMETERS)) SchemaEquationRuntime.noting(wrong, () -> solver.declareParameter(parameter, overrides));
        for (JsonNode constant : model.path(CONSTANTS)) SchemaEquationRuntime.noting(wrong, () -> solver.declareConstant(constant));
        solver.declareKnownValues(catalogue, spec);
        // a quantity over space is worked out at every point of its axes; to the solver an axis is one more given value
        for (JsonNode field : solver.fields.values()) solver.declareField(field);
        for (JsonNode quantity : model.path(QUANTITIES)) SchemaEquationRuntime.noting(wrong, () -> solver.declareQuantity(quantity, catalogue));
        solver.finishEquations();
        ObjectNode definition = json.createObjectNode();
        definition.putArray("capabilities").add(solver.capability);
        ObjectNode solverSpec = json.createObjectNode();
        solverSpec.set(PARAMETERS, spec.path(PARAMETERS));
        solverSpec.set(DURATION_SECONDS, spec.path(DURATION_SECONDS));
        if (spec.has(DURATION_PARAMETER)) solverSpec.set(DURATION_PARAMETER, spec.path(DURATION_PARAMETER));
        solverSpec.put("physicsCoverage", "COMPLETE");
        ObjectNode participant = solverSpec.putArray("physicsModels").addObject().put("id", ID).put(CAPABILITY_ID, ID);
        participant.set("inputs", solver.bindings);
        // Every way the run or one object can end is a condition that, once met, stays met.
        for (JsonNode until : listOf(model.path(UNTIL))) SchemaEquationRuntime.noting(wrong, () -> solver.declareUntil(until, model));
        if (model.hasNonNull(DURATION)) solver.declareUntil(json.createObjectNode().put(QUANTITY, TIME).put("direction", RISING).set(VALUE, model.get(DURATION)), model);
        SchemaEquationRuntime.reportAll(wrong);
        solver.stopObjects(model);
        solver.endRun(participant);
        JsonNode given = overrides == null ? json.createObjectNode() : overrides;
        ObjectNode computed = like == null ? overItsOwnSpan(definition, solverSpec, given, participant.has(UNTIL), solver.endOnClock)
                : equations.sample(definition, solverSpec, given, like.computed);

        JsonNode frames = computed.path(SOLVER_TIMELINE).path(FRAMES);
        double[] time = new double[frames.size()];
        for (int i = 0; i < time.length; i++) time[i] = frames.get(i).path("t").asDouble();
        ExactRates rates = new ExactRates(model, computed.path(SOLVER_TIMELINE), ID, solver.fixed);
        rates.clearRounding();
        List<LawChecks.Symbol> symbols = symbolsOf(spec, overrides, solver.objects, frames, time);
        Map<String, boolean[]> active = activeOf(solver, frames, time.length);
        if (!solver.fields.isEmpty()) spaces(computed.path(SOLVER_TIMELINE), solver.fields, solver.fixed);
        Set<String> chancy = chancy(model);
        Map<Double, Set<String>> impacts = impactsOf(computed, model);
        Run run = new Run(model, computed, symbols, time, active, new Marks(solver.stops.keySet(), chancy, impacts, rates));
        run.fields = solver.fields;
        run.fixed = solver.fixed;
        run.parameters = spec.path(PARAMETERS);
        return run;
    }

    /** Laws speak of an absolute temperature in kelvin; one its author wrote in degrees Celsius is the same temperature. */
    private static LawChecks.Symbol inKelvin(LawChecks.Symbol symbol) {
        if (!"degC".equals(symbol.unit()) || !ABSOLUTE.contains(symbol.get("role"))) return symbol;
        double[] kelvin = java.util.Arrays.stream(symbol.values()).map(value -> value + 273.15).toArray();
        return new LawChecks.Symbol(symbol.id(), symbol.label(), "K", symbol.attributes(), kelvin, symbol.given());
    }

    private static final Set<String> ABSOLUTE = Set.of("temperature", "source_temperature");

    /** The run's results, and the sliders and fixed values that carry a role, as quantities the laws can be checked on. */
    private List<LawChecks.Symbol> symbolsOf(JsonNode spec, JsonNode overrides, Map<String, String> objects, JsonNode frames, double[] time) {
        JsonNode model = spec.path(MODEL);
        List<LawChecks.Symbol> symbols = new ArrayList<>();
        for (JsonNode quantity : model.path(QUANTITIES)) {
            if (quantity.has(ALONG) || quantity.has(BOOKKEEPING) || quantity.has(UNSAMPLED)) continue;
            double[] values = new double[time.length];
            for (int i = 0; i < time.length; i++) values[i] = frames.get(i).path(VALUES).path(ID + "." + quantity.path("id").asText()).asDouble();
            symbols.add(new LawChecks.Symbol(quantity.path("id").asText(), quantity.path(LABEL).asText(), equations.canonical(quantity.path("unit").asText()), attributes(quantity), values, false));
        }
        for (JsonNode parameter : spec.path(PARAMETERS)) if (parameter.hasNonNull("role")) addSlider(symbols, parameter, overrides, objects, time.length);
        for (JsonNode constant : model.path(CONSTANTS)) if (constant.hasNonNull("role")) addConstant(symbols, constant, objects, time.length);
        symbols.replaceAll(FreeModel::inKelvin);
        return symbols;
    }

    /** A slider with a role, at its value for this run, once for each object it belongs to. */
    private void addSlider(List<LawChecks.Symbol> symbols, JsonNode parameter, JsonNode overrides, Map<String, String> objects, int count) {
        String name = parameter.path("name").asText();
        String unit = parameter.path("unit").asText();
        double value = overrides != null && overrides.has(name) ? overrides.path(name).asDouble() : parameter.path(VALUE).asDouble();
        for (JsonNode owner : owners(parameter, objects)) symbols.add(constant(name, owner, equations.canonical(unit), equations.convert(value, unit, equations.canonical(unit)), count));
    }

    private void addConstant(List<LawChecks.Symbol> symbols, JsonNode constant, Map<String, String> objects, int count) {
        for (JsonNode owner : owners(constant, objects)) symbols.add(constant(constant.path("id").asText(), owner, equations.canonical(constant.path("unit").asText()), equations.convert(constant.path(VALUE).asDouble(),
                constant.path("unit").asText(), equations.canonical(constant.path("unit").asText())), count));
    }

    /** Laws hold for an object while it is there and under way. */
    private static Map<String, boolean[]> activeOf(SolverModel solver, JsonNode frames, int count) {
        Map<String, boolean[]> active = new LinkedHashMap<>();
        for (String object : solver.objects.keySet()) {
            boolean canStop = solver.stops.containsKey(object);
            boolean comes = solver.names.contains("present_" + safe(object));
            if (canStop || comes) active.put(object, running(frames, count, object, canStop, comes));
        }
        return active;
    }

    private static boolean[] running(JsonNode frames, int count, String object, boolean canStop, boolean comes) {
        boolean[] running = new boolean[count];
        for (int i = 0; i < count; i++) {
            JsonNode values = frames.get(i).path(VALUES);
            boolean stopped = canStop && values.path(ID + ".stopped_" + safe(object)).asDouble() > 0.5;
            boolean present = !comes || values.path(ID + ".present_" + safe(object)).asDouble() > 0.5;
            running[i] = !stopped && present;
        }
        return running;
    }

    /** Which objects jump at each instant where some quantity jumps. */
    private static Map<Double, Set<String>> impactsOf(ObjectNode computed, JsonNode model) {
        Map<Double, Set<String>> impacts = new LinkedHashMap<>();
        for (JsonNode jump : computed.path(SOLVER_TIMELINE).path(JUMPS)) {
            for (JsonNode name : jump.path(QUANTITIES)) {
                for (JsonNode quantity : model.path(QUANTITIES)) {
                    if (quantity.path("id").asText().equals(name.asText()) && quantity.hasNonNull("of")) impacts.computeIfAbsent(jump.path("t").asDouble(), at -> new LinkedHashSet<>()).add(quantity.path("of").asText());
                }
            }
        }
        return impacts;
    }

    /** The model written as one solver capability: its inputs, results and equations, and how the run and each object end. */
    private final class SolverModel {
        final Set<String> names = new LinkedHashSet<>();
        final Map<String, String> objects = new LinkedHashMap<>();
        final Map<String, Double> fixed = new LinkedHashMap<>();
        final Map<String, JsonNode> axes = new LinkedHashMap<>();
        final Map<String, JsonNode> fields = new LinkedHashMap<>();
        final ObjectNode capability = json.createObjectNode().put(CAPABILITY_ID, ID).put("title", ID).put("version", "1.0");
        final ArrayNode inputs = capability.putArray("canonicalInputs");
        final ArrayNode outputs = capability.putArray("outputs");
        final ObjectNode math = capability.putObject("execution").putObject("math");
        final ObjectNode initial = math.putObject(INITIAL);
        final ObjectNode rates = math.putObject("rates");
        final ObjectNode results = math.putObject("outputs");
        final ObjectNode jumps = json.createObjectNode();
        final ObjectNode bindings = json.createObjectNode();
        final List<JsonNode> ends = new ArrayList<>();
        final Map<String, List<JsonNode>> stops = new LinkedHashMap<>();
        /** The instant the model itself names as the end of its run; NaN when it names none known beforehand. */
        double endOnClock = Double.NaN;

        SolverModel(JsonNode spec) {
            for (JsonNode object : spec.path(OBJECTS)) {
                String id = object.path("id").asText();
                require(objects.put(id, object.path(LABEL).asText(id)) == null, "Mỗi đối tượng cần một id riêng: " + id);
            }
            for (JsonNode quantity : spec.path(MODEL).path(QUANTITIES)) if (quantity.has(ALONG)) fields.put(quantity.path("id").asText(), quantity);
            // No reference solution exists for a model written for one description: the solver checks it by step refinement.
            capability.putObject("validation").put("absoluteTolerance", 0).put("relativeTolerance", 1e-3).put("strategy", "step_refinement").putArray("invariants").add("finite_output");
        }

        void declareParameter(JsonNode parameter, JsonNode overrides) {
            String name = name(parameter.path("name").asText(), names);
            String unit = parameter.path("unit").asText();
            String canonical = equations.canonical(unit);
            require(canonical != null, "Đơn vị của thanh trượt " + name + " không có trong danh mục: " + unit);
            inputs.addObject().put("key", name).put("unit", canonical);
            bindings.put(name, name);
            fixed.put(name, equations.convert(overrides != null && overrides.has(name) ? overrides.path(name).asDouble() : parameter.path(VALUE).asDouble(), unit, canonical));
        }

        void declareConstant(JsonNode constant) {
            String name = name(constant.path("id").asText(), names);
            String unit = constant.path("unit").asText();
            String canonical = equations.canonical(unit);
            require(canonical != null, "Đơn vị của hằng số " + name + " không có trong danh mục: " + unit);
            require(constant.path(VALUE).isNumber(), "Hằng số " + name + " thiếu giá trị");
            inputs.addObject().put("key", name).put("unit", canonical);
            bindings.put(name, equations.convert(constant.path(VALUE).asDouble(), unit, canonical));
            fixed.put(name, equations.convert(constant.path(VALUE).asDouble(), unit, canonical));
        }

        /**
         * A universal constant of the laws (G, R, h, c…) and the run's own durationSeconds can be used by name without
         * declaring them, unless the model uses that name itself.
         */
        void declareKnownValues(JsonNode catalogue, JsonNode spec) {
            JsonNode model = spec.path(MODEL);
            Set<String> own = new LinkedHashSet<>(names);
            Set<String> used = new LinkedHashSet<>();
            model.path(QUANTITIES).forEach(quantity -> {
                own.add(quantity.path("id").asText());
                for (String part : List.of(VALUE, INITIAL, "rate")) mentioned(quantity.path(part), used);
                for (JsonNode jump : quantity.path(JUMPS)) { mentioned(jump.path("when"), used); mentioned(jump.path("to"), used); }
                for (JsonNode axis : quantity.path(ALONG)) own.add(axis.path("name").asText());
            });
            mentioned(model.path(DURATION), used);
            for (JsonNode until : listOf(model.path(UNTIL))) mentioned(until.path(VALUE), used);
            used.removeAll(own);
            catalogue.path(CONSTANTS).fields().forEachRemaining(constant -> {
                if (used.contains(constant.getKey())) declareKnown(constant.getKey(), constant.getValue().path(VALUE).asDouble(), constant.getValue().path("unit").asText());
            });
            if (used.contains(DURATION_SECONDS)) declareKnown(DURATION_SECONDS, spec.path(DURATION_SECONDS).asDouble(), "s");
        }

        private void declareKnown(String name, double value, String unit) {
            String canonical = equations.canonical(unit);
            require(canonical != null, "Hằng số " + name + " của danh mục định luật có đơn vị không có trong danh mục đơn vị");
            names.add(name);
            inputs.addObject().put("key", name).put("unit", canonical);
            bindings.put(name, equations.convert(value, unit, canonical));
            fixed.put(name, bindings.path(name).asDouble());
        }

        void declareField(JsonNode field) {
            require(field.has(VALUE) && field.path(ALONG).isArray() && !field.path(ALONG).isEmpty() && field.path(ALONG).size() <= 2,
                    "Đại lượng theo không gian " + field.path("id").asText() + " cần value và một hoặc hai trục trong along");
            int cells = 1;
            for (JsonNode axis : field.path(ALONG)) {
                declareAxis(axis);
                cells *= axis.path(POINTS).asInt();
            }
            require(cells <= MAX_FIELD_CELLS, "Lưới của " + field.path("id").asText() + " có quá nhiều điểm (" + cells + ", tối đa " + MAX_FIELD_CELLS + ")");
        }

        /** An axis of a field: an SI unit, 2 to 400 points between given ends. Another field may run the same coordinate over another stretch (a close-up). */
        private void declareAxis(JsonNode axis) {
            String name = axis.path("name").asText();
            String unit = axis.path("unit").asText();
            require(equations.canonical(unit) != null && isBase(unit), AXIS_MESSAGE + name + " phải dùng đơn vị SI có trong danh mục");
            int points = axis.path(POINTS).asInt();
            require(points >= 2 && points <= 400, AXIS_MESSAGE + name + " cần từ 2 đến 400 điểm");
            for (String end : List.of("from", "to")) require(axis.path(end).isNumber() || fixed.containsKey(axis.path(end).asText()), AXIS_MESSAGE + name + " cần " + end + " là một số hoặc tên thanh trượt, hằng số");
            if (axes.containsKey(name)) {
                require(axes.get(name).path("unit").equals(axis.path("unit")), AXIS_MESSAGE + name + " có đơn vị khác nhau ở hai đại lượng: hãy đặt hai tên khác nhau");
                return;
            }
            axes.put(name(name, names), axis);
            inputs.addObject().put("key", name).put("unit", unit);
            bindings.put(name, axis.path("from").isNumber() ? axis.path("from").asDouble() : fixed.get(axis.path("from").asText()));
        }

        private boolean isBase(String unit) { return equations.convert(1, unit, equations.canonical(unit)) == 1; }

        void declareQuantity(JsonNode quantity, JsonNode catalogue) {
            String id = name(quantity.path("id").asText(), names);
            String unit = quantity.path("unit").asText();
            require(equations.canonical(unit) != null && isBase(unit), QUANTITY_MESSAGE + id + " phải dùng đơn vị SI có trong danh mục, không phải " + unit);
            outputs.addObject().put("key", id).put("unit", unit);
            writeEquations(id, quantity);
            checkReferences(id, quantity, catalogue);
        }

        /** Either a rate with its starting value (a state) or a direct value; only a state may jump. */
        private void writeEquations(String id, JsonNode quantity) {
            boolean state = quantity.has("rate");
            require(state == quantity.has(INITIAL) && state != quantity.has(VALUE), QUANTITY_MESSAGE + id
                    + " phải có hoặc cả initial và rate (đại lượng biến đổi theo phương trình vi phân), hoặc chỉ value (tính trực tiếp)");
            if (state) { initial.set(id, quantity.path(INITIAL)); rates.set(id, quantity.path("rate")); results.put(id, id); }
            else results.set(id, quantity.path(VALUE));
            require(!quantity.has(JUMPS) || state, "Chỉ đại lượng có initial và rate mới có bước nhảy (jumps): " + id);
            for (JsonNode jump : quantity.path(JUMPS)) {
                require(jump.has("when") && jump.has("to"), "Mỗi bước nhảy của " + id + " cần when và to");
                jumps.withArray(id).addArray().add(json.createArrayNode().add("if").add(jump.path("when")).add(1).add(0)).add(jump.path("to"));
            }
        }

        /** What a quantity reads, the object it belongs to and its role must all exist. */
        private void checkReferences(String id, JsonNode quantity, JsonNode catalogue) {
            if (!quantity.has(ALONG)) {
                Set<String> uses = new LinkedHashSet<>();
                for (String part : List.of(VALUE, INITIAL, "rate")) mentioned(quantity.path(part), uses);
                for (String use : uses) require(!fields.containsKey(use) && !axes.containsKey(use), QUANTITY_MESSAGE + id + " dùng " + use
                        + ", vốn chỉ có nghĩa tại từng điểm trong không gian; chỉ đại lượng có along mới dùng được toạ độ và đại lượng theo không gian");
            }
            // "by" may name something outside the model (the room, the mains); what a quantity belongs to must be an object of it
            require(!quantity.hasNonNull("of") || objects.containsKey(quantity.path("of").asText()), QUANTITY_MESSAGE + id + " có of = \""
                    + quantity.path("of").asText() + "\" không phải id của đối tượng nào trong objects (" + String.join(", ", objects.keySet()) + ")");
            String role = quantity.path("role").asText();
            require(!role.isBlank() && catalogue.path("roles").has(role), QUANTITY_MESSAGE + id + " có vai trò không thuộc danh mục: " + role);
            if (role.equals("force")) require(catalogue.path("forceKinds").has(quantity.path("kind").asText()), "Lực " + id + " cần kind thuộc danh mục lực");
        }

        void finishEquations() {
            if (!jumps.isEmpty()) math.set(JUMPS, jumps);
            if (initial.isEmpty()) {
                // a model given entirely by direct formulas still runs on the solver's clock
                String clock = name("elapsed", names);
                outputs.addObject().put("key", clock).put("unit", "s");
                initial.put(clock, 0); rates.put(clock, 1); results.put(clock, clock);
            }
        }

        void declareUntil(JsonNode until, JsonNode model) {
            String watched = until.path(QUANTITY).asText();
            String direction = until.path("direction").asText();
            require(watched.equals(TIME) || names.contains(watched), "Điều kiện dừng dùng đại lượng không có trong mô hình: " + watched);
            require(direction.equals(RISING) || direction.equals("falling"), "Điều kiện dừng của " + watched + " cần direction là rising hoặc falling");
            JsonNode value = until.path(VALUE);
            require(value.isNumber() || value.isTextual() || value.isArray(), "Điều kiện dừng của " + watched + " cần value là một số hoặc một công thức");
            Set<String> reads = new LinkedHashSet<>();
            mentioned(value, reads);
            for (String read : reads) require(names.contains(read), "Điều kiện dừng của " + watched + " dùng tên không có trong mô hình: " + read);
            if (reads.isEmpty()) value = json.getNodeFactory().numberNode(equations.value(value, name -> Double.NaN));
            if (value.isNumber() && value.asDouble() != 0) value = target(watched, value, model);
            if (watched.equals(TIME) && !until.hasNonNull("of") && fixed.keySet().containsAll(reads)) {
                double named = value.isTextual() ? fixed.get(value.asText()) : equations.value(value, fixed::get);
                endOnClock = Double.isNaN(endOnClock) ? named : Math.min(endOnClock, named);
            }
            ArrayNode reached = json.createArrayNode().add("latched");
            reached.add(direction.equals(RISING) ? json.createArrayNode().add("sub").add(watched).add(value) : json.createArrayNode().add("sub").add(value).add(watched));
            require(!until.hasNonNull("of") || objects.containsKey(until.path("of").asText()), "Điều kiện dừng có of không phải id của đối tượng nào: " + until.path("of").asText());
            if (until.hasNonNull("of")) stops.computeIfAbsent(until.path("of").asText(), of -> new ArrayList<>()).add(reached); else ends.add(reached);
        }

        /** A bare number here is a value of the watched quantity, in its unit: it becomes a fixed input of its own. */
        private JsonNode target(String watched, JsonNode value, JsonNode model) {
            String target = name("target_" + ends.size() + "_" + stops.values().stream().mapToInt(List::size).sum() + "_" + watched, names);
            String unit = watched.equals(TIME) ? "s" : "1";
            for (JsonNode quantity : model.path(QUANTITIES)) if (quantity.path("id").asText().equals(watched)) unit = quantity.path("unit").asText();
            inputs.addObject().put("key", target).put("unit", unit);
            bindings.set(target, value);
            fixed.put(target, value.asDouble());
            return json.getNodeFactory().textNode(target);
        }

        /** An object that has reached its end keeps the values it had there; the run is over when every moving object has. */
        void stopObjects(JsonNode model) {
            Set<String> moving = new LinkedHashSet<>();
            for (JsonNode quantity : model.path(QUANTITIES)) if (quantity.has("rate")) moving.add(quantity.path("of").asText(""));
            for (var stop : stops.entrySet()) stopObject(stop.getKey(), stop.getValue(), model);
            if (!stops.isEmpty() && stops.keySet().containsAll(moving)) {
                JsonNode all = null;
                for (String object : stops.keySet()) all = all == null ? json.getNodeFactory().textNode(STOPPED_PREFIX + safe(object)) : json.createArrayNode().add("min").add(all).add(STOPPED_PREFIX + safe(object));
                ends.add(all);
            }
        }

        private void stopObject(String object, List<JsonNode> conditions, JsonNode model) {
            String flag = name(STOPPED_PREFIX + safe(object), names);
            JsonNode any = conditions.get(0);
            for (JsonNode more : conditions.subList(1, conditions.size())) any = json.createArrayNode().add("max").add(any).add(more);
            outputs.addObject().put("key", flag).put("unit", "1");
            results.set(flag, any);
            for (JsonNode quantity : model.path(QUANTITIES))
                if (quantity.has("rate") && quantity.path("of").asText("").equals(object))
                    rates.set(quantity.path("id").asText(), json.createArrayNode().add("if").add(flag).add(0).add(quantity.path("rate")));
        }

        void endRun(ObjectNode participant) {
            if (ends.isEmpty()) return;
            String over = name("run_over", names);
            JsonNode any = ends.get(0);
            for (JsonNode more : ends.subList(1, ends.size())) any = json.createArrayNode().add("max").add(any).add(more);
            outputs.addObject().put("key", over).put("unit", "1");
            results.set(over, any);
            participant.putObject(UNTIL).put("field", ID + "." + over).put("direction", RISING).put(VALUE, 0.5);
        }
    }

    /** What depends on a random draw, directly or through other quantities. */
    private static Set<String> chancy(JsonNode model) {
        Set<String> chancy = new LinkedHashSet<>();
        boolean grown;
        do {
            grown = false;
            for (JsonNode quantity : model.path(QUANTITIES)) {
                if (chancy.contains(quantity.path("id").asText())) continue;
                if (usedBy(quantity).stream().anyMatch(use -> use.startsWith("rnd_") || chancy.contains(use))) grown |= chancy.add(quantity.path("id").asText());
            }
        } while (grown);
        return chancy;
    }

    /** The names a quantity's value, start, rate and jumps are written with. */
    private static Set<String> usedBy(JsonNode quantity) {
        Set<String> uses = new LinkedHashSet<>();
        for (String part : List.of(VALUE, INITIAL, "rate")) mentioned(quantity.path(part), uses);
        for (JsonNode jump : quantity.path(JUMPS)) {
            mentioned(jump.path("when"), uses);
            mentioned(jump.path("to"), uses);
        }
        return uses;
    }

    /** A run of very many values is reported at fewer instants; the checks have already seen every one. */
    private void thin(JsonNode timeline, int quantities) {
        ArrayNode frames = (ArrayNode) timeline.path(FRAMES);
        int keep = Math.max(120, MAX_REPORTED_VALUES / Math.max(1, quantities));
        if (frames.size() <= keep) return;
        ArrayNode fewer = json.createArrayNode();
        int last = -1;
        for (int k = 0; k < keep; k++) {
            int index = (int) Math.round(k * (frames.size() - 1) / (double) (keep - 1));
            if (index != last) fewer.add(frames.get(index));
            last = index;
        }
        ((ObjectNode) timeline).set(FRAMES, fewer);
    }

    /** The objects a slider or constant belongs to: its own, or the members of its group that the laws look at. */
    private List<JsonNode> owners(JsonNode source, Map<String, String> objects) {
        String of = source.path("of").asText("");
        if (of.isEmpty() || objects.containsKey(of) || !objects.containsKey(of + "[0]")) return List.of(source);
        List<JsonNode> all = new ArrayList<>();
        for (int i = 0; i < SAMPLED_MEMBERS && objects.containsKey(of + "[" + i + "]"); i++) all.add(((ObjectNode) source.deepCopy()).put("of", of + "[" + i + "]"));
        return all;
    }

    /** Every quantity over space, worked out at each point of its axes at an even selection of instants. */
    private void spaces(JsonNode timeline, Map<String, JsonNode> fields, Map<String, Double> fixed) {
        JsonNode frames = timeline.path(FRAMES);
        ObjectNode all = ((ObjectNode) timeline).putObject("fields");
        for (JsonNode field : fields.values()) {
            if (!field.has(SOURCE)) space(field, all.putObject(key(field)), frames, fields, fixed);
        }
    }

    /** The points of a field's axes, in the order their names are listed. */
    private record Grid(List<String> order, List<double[]> axes, int cells) {}

    /** One quantity over space: its axes, then its values over the grid at each chosen instant. */
    private void space(JsonNode field, ObjectNode report, JsonNode frames, Map<String, JsonNode> fields, Map<String, Double> fixed) {
        report.put(LABEL, field.path(LABEL).asText()).put("unit", field.path("unit").asText());
        Grid grid = grid(field, fixed, report);
        int instants = Math.clamp(MAX_FIELD_VALUES / grid.cells(), 1, Math.clamp(frames.size(), 1, 60));
        ArrayNode times = report.putArray("times");
        ArrayNode samples = report.putArray(FRAMES);
        double[] range = {Double.POSITIVE_INFINITY, Double.NEGATIVE_INFINITY};
        ArrayNode before = null;
        boolean still = true;
        for (int k = 0; k < instants; k++) {
            JsonNode frame = frames.get(instants == 1 ? 0 : (int) Math.round(k * (frames.size() - 1) / (double) (instants - 1)));
            ArrayNode sample = sample(field, frame, fields, fixed, grid, range);
            still &= before == null || before.equals(sample);
            before = sample;
            times.add(frame.path("t").asDouble());
            samples.add(sample);
        }
        require(Double.isFinite(range[0]), "Đại lượng theo không gian " + field.path("id").asText() + " không xác định tại mọi điểm của lưới");
        report.put("min", range[0]).put("max", range[1]).put("unchanging", still);
        if (still) {
            while (samples.size() > 1) samples.remove(1);
            while (times.size() > 1) times.remove(1);
        }
    }

    /** A field's axes, each reported with its evenly spaced points. */
    private static Grid grid(JsonNode field, Map<String, Double> fixed, ObjectNode report) {
        List<String> order = new ArrayList<>();
        List<double[]> axes = new ArrayList<>();
        int cells = 1;
        for (JsonNode axis : field.path(ALONG)) {
            double from = axis.path("from").isNumber() ? axis.path("from").asDouble() : fixed.get(axis.path("from").asText());
            double to = axis.path("to").isNumber() ? axis.path("to").asDouble() : fixed.get(axis.path("to").asText());
            double[] points = new double[axis.path(POINTS).asInt()];
            ArrayNode values = report.withArray("axes").addObject().put("name", axis.path("name").asText()).put("unit", axis.path("unit").asText()).putArray(VALUES);
            for (int i = 0; i < points.length; i++) {
                points[i] = from + (to - from) * i / (points.length - 1);
                values.add(points[i]);
            }
            order.add(axis.path("name").asText());
            axes.add(points);
            cells *= points.length;
        }
        return new Grid(order, axes, cells);
    }

    /** A field's values at every point of its grid at one instant; range keeps the least and most finite value seen. */
    private ArrayNode sample(JsonNode field, JsonNode frame, Map<String, JsonNode> fields, Map<String, Double> fixed, Grid grid, double[] range) {
        Map<String, Double> point = new LinkedHashMap<>();
        ArrayNode sample = json.createArrayNode();
        for (int cell = 0; cell < grid.cells(); cell++) {
            int rest = cell;
            for (int axis = 0; axis < grid.order().size(); axis++) {
                double[] points = grid.axes().get(axis);
                point.put(grid.order().get(axis), points[rest % points.length]);
                rest /= points.length;
            }
            double value = fieldValue(field.path(VALUE), point, frame, fields, fixed);
            if (Double.isFinite(value)) {
                sample.add(Double.parseDouble(String.format(java.util.Locale.ROOT, "%.5g", value)));
                range[0] = Math.min(range[0], value);
                range[1] = Math.max(range[1], value);
            } else {
                sample.addNull();
            }
        }
        return sample;
    }

    /** A formula's value at one point and instant, or NaN where it is undefined there. */
    private double fieldValue(JsonNode formula, Map<String, Double> point, JsonNode frame, Map<String, JsonNode> fields, Map<String, Double> fixed) {
        try {
            return equations.value(formula, name -> lookUp(name, point, frame, fields, fixed));
        } catch (ApiException undefined) {
            return Double.NaN;
        }
    }

    /** A name in a field's formula: a coordinate, the time, another field, a quantity of the run, or a fixed value. */
    private double lookUp(String name, Map<String, Double> point, JsonNode frame, Map<String, JsonNode> fields, Map<String, Double> fixed) {
        if (point.containsKey(name)) return point.get(name);
        if (name.equals("t")) return frame.path("t").asDouble();
        if (fields.containsKey(name)) return equations.value(fields.get(name).path(VALUE), other -> lookUp(other, point, frame, fields, fixed));
        JsonNode value = frame.path(VALUES).path(ID + "." + name);
        if (value.isNumber()) return value.asDouble();
        require(fixed.containsKey(name), "Đại lượng trong phương trình không xác định: " + name);
        return fixed.get(name);
    }

    private ObjectNode verdict(JsonNode catalogue, Run run, Chance chance, Map<String, String> inputs) {
        JsonNode model = run.model;
        ObjectNode computed = run.computed;
        double[] time = run.time;
        JsonNode breakTimes = computed.path(SOLVER_TIMELINE).path("breaks");
        double[] breaks = new double[breakTimes.size()];
        for (int i = 0; i < breaks.length; i++) breaks[i] = breakTimes.get(i).asDouble();
        Map<String, LawChecks.Symbol> byId = symbolsById(run);
        ArrayNode checks = new LawChecks(json).impacts(run.impacts).rates(run.rates::of).crowd(first -> crowdOf(first, run)).absence(of -> absenceOf(of, run)).check(catalogue, run.symbols, time, breaks, run.active);
        checkExpected(checks, run, byId, chance);
        ObjectNode validation = (ObjectNode) computed.path("validation");
        // the solver aims at a thousandth; where its finest steps end a little above, that is still far below what the laws tolerate
        boolean solved = validation.path(STATUS).asText().startsWith("VERIFIED") || validation.path("relativeError").asDouble(Double.NaN) <= SETTLED;
        ArrayNode kept = json.createArrayNode();
        if (!solved) kept.add("Nghiệm số chưa ổn định khi chia nhỏ bước tính (sai lệch tương đối lớn nhất "
                + validation.path("relativeError").asDouble() + "). Thường do một đại lượng nhảy bậc mà không viết bằng if hoặc sign, "
                + "hoặc do một lực rất cứng so với thời lượng mô phỏng; hãy viết bước nhảy bằng if, hoặc làm mềm, hoặc rút ngắn thời lượng.");
        validation.set("flags", kept);
        validation.set("lawChecks", checks);
        model.path(ASSUMPTIONS).forEach(((ArrayNode) validation.path(ASSUMPTIONS))::add);
        if (validation.path(END_NOT_REACHED).asBoolean()) {
            ((ArrayNode) validation.path(ASSUMPTIONS)).add("Với các giá trị đang đặt, điều kiện kết thúc của mô phỏng không xảy ra; mô phỏng dừng ở t = " + time[time.length - 1] + " s vì hết thời lượng");
        }
        Set<String> checked = new LinkedHashSet<>();
        int failed = recordChecks(validation, checks, checked);
        // a place that never changes is where the author put a thing (a pulley, a wall): no law has a say in it
        for (LawChecks.Symbol symbol : run.symbols) if ("position".equals(symbol.get("role")) && stays(symbol.values())) checked.add(symbol.id());
        // another name, a sum, an instant or a value the run itself confirms is checked by the laws the run passed
        confirmDerived(run, catalogue, inputs, checked, breaks, validation);
        confirmWaves(run, checked, validation);
        confirmCurves(run, checked, validation);
        ArrayNode unchecked = validation.putArray("uncheckedQuantities");
        // what the sliders leave out of this run (the sixth node of a string set to four loops) has nothing to be checked here
        Set<String> leftOut = leftOut(run, inputs.keySet());
        for (LawChecks.Symbol symbol : run.symbols) if (leftOut.contains(symbol.get("of"))) checked.add(symbol.id());
        uncheckedSources(model, checked).forEach(unchecked::add);
        if (!run.chancy.isEmpty()) validation.put("chance", "Mô hình có yếu tố ngẫu nhiên: đại lượng phụ thuộc số ngẫu nhiên được so với giá trị kỳ vọng trong phạm vi thăng giáng thống kê, đo bằng cách chạy lại với các lần gieo số khác");
        validation.put("numericalStatus", solved ? "STEP_REFINEMENT_PASSED" : "NOT_CONVERGED");
        validation.put("formulaSource", "MODEL_CHECKED_BY_CURRICULUM_LAWS");
        validation.put("solverMethod", "RK4");
        validation.put("verificationMethod", "CURRICULUM_LAWS");
        int passed = 0;
        for (JsonNode check : checks) if (check.path(STATUS).asText().equals("PASSED")) passed++;
        String[] outcome = outcome(failed > 0 || !solved, passed, unchecked.size());
        validation.put(STATUS, outcome[0]);
        validation.put("verificationScope", outcome[1]);
        thin(computed.path(SOLVER_TIMELINE), model.path(QUANTITIES).size());
        relabel(computed.path(SOLVER_TIMELINE), model, run.stopping, run.rates);
        return computed;
    }

    /** What the run itself confirms and what a law recognises without being told its role, each in turn as one may rest on the other. */
    private void confirmDerived(Run run, JsonNode catalogue, Map<String, String> inputs, Set<String> checked, double[] breaks, ObjectNode validation) {
        Map<String, String> known = withConstants(inputs, catalogue);
        UnnamedLaws laws = null;
        boolean grown = true;
        while (grown) {
            for (DerivedQuantities.Found found : DerivedQuantities.confirm(run.model, run.symbols, known, checked, run.time, breaks, equations::canonical)) {
                checked.add(found.id());
                validation.withArray("derivedQuantities").addObject().put("id", found.id()).put("how", found.how());
            }
            grown = false;
            for (JsonNode quantity : run.model.path(QUANTITIES)) {
                String id = quantity.path("id").asText();
                if (checked.contains(id) || quantity.has(ALONG) || quantity.has(BOOKKEEPING) || quantity.has(UNSAMPLED)) continue;
                if (laws == null) laws = new UnnamedLaws(json, equations, catalogue, run.symbols, run.time, breaks, run.active,
                        () -> new LawChecks(json).impacts(run.impacts).crowd(first -> crowdOf(first, run)).absence(of -> absenceOf(of, run)));
                String how = laws.how(id, quantity, checked);
                if (how == null) continue;
                checked.add(id);
                validation.withArray("derivedQuantities").addObject().put("id", id).put("how", how);
                grown = true;
            }
        }
    }

    /** The universal constants of the catalogue (the speed of light) stand beside what the teacher sets. */
    private Map<String, String> withConstants(Map<String, String> inputs, JsonNode catalogue) {
        Map<String, String> all = new LinkedHashMap<>(inputs);
        catalogue.path(CONSTANTS).fields().forEachRemaining(constant -> {
            String unit = equations.canonical(constant.getValue().path("unit").asText());
            if (unit != null) all.putIfAbsent(constant.getKey(), unit);
        });
        return all;
    }

    /** A quantity over a line (the shape of a string) that is a wave of the checked wavelength, frequency and amplitude. */
    private void confirmWaves(Run run, Set<String> checked, ObjectNode validation) {
        JsonNode frames = run.computed.path(SOLVER_TIMELINE).path(FRAMES);
        for (JsonNode field : run.fields.values()) {
            String id = field.path("id").asText();
            if (field.path(ALONG).size() != 1 || checked.contains(id)) continue;
            JsonNode axis = field.path(ALONG).get(0);
            double from = axis.path("from").isNumber() ? axis.path("from").asDouble() : run.fixed.getOrDefault(axis.path("from").asText(), Double.NaN);
            double to = axis.path("to").isNumber() ? axis.path("to").asDouble() : run.fixed.getOrDefault(axis.path("to").asText(), Double.NaN);
            String how = new WaveShapes(run.symbols, checked, run.time, equations::canonical).confirm(field.path("unit").asText(), axis.path("unit").asText(), from, to,
                    (place, frame) -> fieldValue(field.path(VALUE), Map.of(axis.path("name").asText(), place), frames.get(frame), run.fields, run.fixed));
            if (how == null) continue;
            checked.add(id);
            validation.withArray("derivedQuantities").addObject().put("id", id).put("how", how);
        }
    }

    /**
     * A graph drawn along an axis (the power lost over the voltage chosen) is right where it is what a checked quantity
     * would be, were the quantity of the axis that much: both are worked out afresh from the model's own formulas.
     */
    private void confirmCurves(Run run, Set<String> checked, ObjectNode validation) {
        JsonNode frames = run.computed.path(SOLVER_TIMELINE).path(FRAMES);
        Map<String, JsonNode> written = new LinkedHashMap<>();
        for (JsonNode quantity : run.model.path(QUANTITIES)) if (quantity.has(VALUE) && !quantity.has(ALONG)) written.put(quantity.path("id").asText(), quantity);
        for (JsonNode field : run.fields.values()) {
            String id = field.path("id").asText();
            if (field.path(ALONG).size() != 1 || checked.contains(id)) continue;
            JsonNode axis = field.path(ALONG).get(0);
            double from = axis.path("from").isNumber() ? axis.path("from").asDouble() : run.fixed.getOrDefault(axis.path("from").asText(), Double.NaN);
            double to = axis.path("to").isNumber() ? axis.path("to").asDouble() : run.fixed.getOrDefault(axis.path("to").asText(), Double.NaN);
            if (!(to > from)) continue;
            String unit = equations.canonical(field.path("unit").asText());
            String axisUnit = equations.canonical(axis.path("unit").asText());
            for (LawChecks.Symbol known : run.symbols) {
                if (unit == null || !unit.equals(known.unit()) || !checked.contains(known.id()) || !written.containsKey(known.id())) continue;
                String over = overWhat(run, field, axis, new double[]{from, to}, known.id(), axisUnit, written, frames);
                if (over == null) continue;
                checked.add(id);
                validation.withArray("derivedQuantities").addObject().put("id", id).put("how", "là đồ thị của " + known.label() + " theo " + over + ", cùng công thức đã đối chiếu");
                break;
            }
        }
    }

    /** The slider or quantity a curve's axis stands for, so that the curve is the known quantity over it; null when none does. */
    private String overWhat(Run run, JsonNode field, JsonNode axis, double[] ends, String known, String axisUnit, Map<String, JsonNode> written, JsonNode frames) {
        Map<String, String> names = new LinkedHashMap<>();
        for (JsonNode parameter : run.parameters) if (java.util.Objects.equals(axisUnit, equations.canonical(parameter.path("unit").asText()))) names.put(parameter.path("name").asText(), parameter.path(LABEL).asText());
        for (JsonNode quantity : run.model.path(QUANTITIES)) if (!quantity.has(ALONG) && java.util.Objects.equals(axisUnit, equations.canonical(quantity.path("unit").asText()))) names.put(quantity.path("id").asText(), quantity.path(LABEL).asText());
        for (Map.Entry<String, String> name : names.entrySet()) {
            if (name.getKey().equals(known)) continue;
            double[] curve = new double[3 * CURVE_POINTS];
            double[] afresh = new double[curve.length];
            for (int i = 0; i < curve.length; i++) {
                double place = ends[0] + (ends[1] - ends[0]) * (i % CURVE_POINTS + 0.5) / CURVE_POINTS;
                JsonNode frame = frames.get(i / CURVE_POINTS * (frames.size() - 1) / 2);
                try {
                    curve[i] = fieldValue(field.path(VALUE), Map.of(axis.path("name").asText(), place), frame, run.fields, run.fixed);
                    afresh[i] = supposing(known, name.getKey(), place, written, frame, run, 0);
                } catch (ApiException undefined) { afresh[i] = Double.NaN; }
            }
            double size = 0;
            double least = Double.POSITIVE_INFINITY;
            double most = Double.NEGATIVE_INFINITY;
            for (double value : curve) { size = Math.max(size, Math.abs(value)); least = Math.min(least, value); most = Math.max(most, value); }
            boolean same = most - least > 0.01 * size;
            for (int i = 0; same && i < curve.length; i++) same = Math.abs(curve[i] - afresh[i]) <= 1e-6 * size;
            if (same) return name.getValue();
        }
        return null;
    }

    private static final int CURVE_POINTS = 25;

    /** What a quantity's formula gives where another has a value it did not have in the run. */
    private double supposing(String id, String other, double value, Map<String, JsonNode> written, JsonNode frame, Run run, int depth) {
        if (id.equals(other)) return value;
        if (depth > 30 || !written.containsKey(id)) return lookUp(id, Map.of(), frame, run.fields, run.fixed);
        return equations.value(written.get(id).path(VALUE), name -> supposing(name, other, value, written, frame, run, depth + 1));
    }

    /** When an object that comes or goes is not there; null for one that is always there. */
    private static boolean[] absenceOf(String object, Run run) {
        JsonNode frames = run.computed.path(SOLVER_TIMELINE).path(FRAMES);
        String there = ID + ".present_" + safe(object);
        if (!frames.path(0).path(VALUES).has(there)) return null;
        boolean[] absent = new boolean[run.time.length];
        for (int i = 0; i < absent.length; i++) absent[i] = frames.get(i).path(VALUES).path(there).asDouble() <= 0.5;
        return absent;
    }

    /** The same quantity of the members past the reported ones, asked for with the first member's. */
    private static List<LawChecks.Symbol> crowdOf(LawChecks.Symbol first, Run run) {
        if (!first.id().endsWith("__0")) return List.of();
        String source = first.id().substring(0, first.id().length() - 1);
        JsonNode frames = run.computed.path(SOLVER_TIMELINE).path(FRAMES);
        List<LawChecks.Symbol> rest = new ArrayList<>();
        for (int member = SAMPLED_MEMBERS; frames.path(0).path(VALUES).has(ID + "." + source + member); member++) {
            double[] values = new double[run.time.length];
            for (int i = 0; i < values.length; i++) values[i] = frames.get(i).path(VALUES).path(ID + "." + source + member).asDouble();
            Map<String, String> attributes = new LinkedHashMap<>(first.attributes());
            String number = "[" + member + "]";
            attributes.computeIfPresent("of", (name, of) -> of.replaceFirst("\\[0]$", "") + number);
            rest.add(new LawChecks.Symbol(source + member, first.label(), first.unit(), attributes, values, true));
        }
        return rest;
    }

    /** The largest relative difference between a run and the same run with half the step at which its numbers still stand: half of what the laws tolerate. */
    private static final double SETTLED = 1e-2;

    /** The objects that are not there in this run because of how the sliders are set, whatever the time. */
    private static Set<String> leftOut(Run run, Set<String> inputs) {
        Set<String> gone = new LinkedHashSet<>();
        Set<String> set = new LinkedHashSet<>(inputs);
        // a quantity worked out from what is set alone (the number of loops, from the harmonic chosen) is set as well
        while (settle(run.model.path(QUANTITIES), set)) { /* until nothing more follows */ }
        for (JsonNode quantity : run.model.path(QUANTITIES)) {
            String of = quantity.path("of").asText();
            Set<String> reads = new LinkedHashSet<>();
            mentioned(quantity.path(VALUE), reads);
            boolean always = quantity.path("id").asText().equals("present_" + safe(of)) && set.containsAll(reads);
            boolean[] there = run.active.get(of);
            if (always && there != null && java.util.stream.IntStream.range(0, there.length).noneMatch(i -> there[i])) gone.add(of);
        }
        return gone;
    }

    private static boolean settle(JsonNode quantities, Set<String> set) {
        boolean more = false;
        for (JsonNode quantity : quantities) {
            Set<String> reads = new LinkedHashSet<>();
            mentioned(quantity.path(VALUE), reads);
            if (quantity.hasNonNull(VALUE) && !quantity.has(ALONG) && set.containsAll(reads)) more |= set.add(quantity.path("id").asText());
        }
        return more;
    }

    private static boolean stays(double[] values) {
        double first = values.length == 0 ? 0 : values[0];
        for (double value : values) if (Math.abs(value - first) > 1e-9 * Math.max(Math.abs(first), Math.abs(value))) return false;
        return true;
    }

    /** Notes the quantities each law looked at, sets aside the ambiguous laws and flags the failed ones; returns how many failed. */
    private static int recordChecks(ObjectNode validation, ArrayNode checks, Set<String> checked) {
        int failed = 0;
        for (JsonNode check : checks) {
            // a law that could not tell which quantity it is about has looked at none
            if (check.path(STATUS).asText().equals("AMBIGUOUS")) { validation.withArray("ambiguousLaws").add(check); continue; }
            // a bound on one quantity alone (a push is never a pull) rules values out; it does not say that this value is right
            boolean bound = !"equal".equals(check.path("relationKind").asText()) && check.path(QUANTITIES).size() == 1;
            if (!bound) check.path(QUANTITIES).forEach(id -> checked.add(id.asText()));
            if (check.path(STATUS).asText().equals("FAILED")) { failed++; ((ArrayNode) validation.path("flags")).add(check.path("message").asText()); }
        }
        return failed;
    }

    /** A drawn quantity is checked against what it is expected to average, within the chance of that many draws. */
    private void checkExpected(ArrayNode checks, JsonNode quantity, Run run, Map<String, LawChecks.Symbol> byId,
                               Chance measured) {
        JsonNode model = run.model;
        double[] time = run.time;
        String id = quantity.path("id").asText();
        String other = quantity.path(EXPECTED).asText();
        require(byId.containsKey(id) && byId.containsKey(other) && !run.chancy.contains(other) && byId.get(id).unit().equals(byId.get(other).unit()),
                "expected của " + id + " phải là id của một đại lượng cùng đơn vị, không phụ thuộc số ngẫu nhiên, không thuộc từng phần tử của nhóm: " + other);
        double[] drawn = measured.means().getOrDefault(id, byId.get(id).values());
        double[] mean = byId.get(other).values();
        double[] chance = measured.noise().getOrDefault(id, new double[time.length]);
        double scale = 0;
        double worstBy = 0;
        int worst = -1;
        for (int i = 0; i < time.length; i++) scale = Math.max(scale, Math.max(Math.abs(drawn[i]), Math.abs(mean[i])));
        boolean counts = true;
        for (double value : drawn) counts &= Math.abs(value * measured.draws() - Math.rint(value * measured.draws())) < 1e-6;
        for (int i = 0; i < time.length; i++) {
            // of a rare thing counted (a fifth of an electron on average) the few draws may all show none, which says nothing about its spread
            if (counts && Math.abs(mean[i]) * measured.draws() < RARE) chance[i] = Math.max(chance[i], measured.errors() * Math.sqrt(Math.abs(mean[i]) / measured.draws()));
            // a whole number cannot follow an expected 7.8 any closer, even when every draw gives the same one
            if (counts) chance[i] = Math.max(chance[i], 0.5);
            double by = Math.abs(drawn[i] - mean[i]) - chance[i] - 0.02 * scale;
            if (by > worstBy) { worstBy = by; worst = i; }
        }
        ObjectNode check = checks.addObject().put("law", "expected_value").put("title", "Giá trị ngẫu nhiên thăng giáng quanh giá trị kỳ vọng").put("curriculum", "")
                .put(STATUS, worst < 0 ? "PASSED" : "FAILED").put("relativeDeviation", scale == 0 ? 0 : worstBy / scale);
        check.putArray(QUANTITIES).add(id).add(other);
        addDrawnInputs(check, model, run, id);
        if (worst >= 0) check.put("at", time[worst]).put("left", drawn[worst]).put("right", mean[worst]).put("message", quantity.path(LABEL).asText(id) + " (" + id
                + ") lệch khỏi giá trị kỳ vọng " + other + " nhiều hơn thăng giáng thống kê cho phép: tại t = " + time[worst] + " s trung bình của " + measured.draws() + " lần gieo số là " + drawn[worst] + " trong khi kỳ vọng là "
                + mean[worst] + " (thăng giáng cho phép ±" + chance[worst] + "). Đổi seed không sửa được điều này: hãy xem lại công thức gieo ngẫu nhiên hoặc công thức kỳ vọng.");
    }

    /** What the drawn quantity is built from is checked with it. */
    private static void addDrawnInputs(ObjectNode check, JsonNode model, Run run, String id) {
        Set<String> built = new LinkedHashSet<>(List.of(id));
        boolean grown;
        do {
            grown = false;
            for (JsonNode part : model.path(QUANTITIES)) {
                if (built.contains(part.path("id").asText())) grown |= addChancyUses(check, part, run, built);
            }
        } while (grown);
    }

    private static boolean addChancyUses(ObjectNode check, JsonNode part, Run run, Set<String> built) {
        Set<String> uses = new LinkedHashSet<>();
        for (String side : List.of(VALUE, INITIAL, "rate")) mentioned(part.path(side), uses);
        boolean grown = false;
        for (String use : uses) {
            if (run.chancy.contains(use) && built.add(use)) {
                grown = true;
                check.withArray(QUANTITIES).add(use);
            }
        }
        return grown;
    }

    /** A quantity of a group is checked when the members the laws looked at are; bookkeeping is never counted. */
    private static Set<String> uncheckedSources(JsonNode model, Set<String> checked) {
        Set<String> left = new LinkedHashSet<>();
        Set<String> done = new LinkedHashSet<>();
        for (JsonNode quantity : model.path(QUANTITIES)) {
            if (quantity.has(BOOKKEEPING) || quantity.has(UNSAMPLED)) continue;
            (checked.contains(quantity.path("id").asText()) ? done : left).add(quantity.path(SOURCE).asText(quantity.path("id").asText()));
        }
        left.removeAll(done);
        return left;
    }

    /** The status and what it covers: flagged, illustrative only, verified, or verified in part. */
    public static String[] outcome(boolean flagged, int passed, int unchecked) {
        if (flagged) return new String[]{FLAGGED, "Mô hình vi phạm định luật hoặc chưa tính ổn định; xem các ghi chú"};
        if (passed == 0) return new String[]{ILLUSTRATIVE, "Không có định luật nào của chương trình áp dụng cho các đại lượng này; hình chỉ mang tính minh hoạ"};
        if (unchecked == 0) return new String[]{VERIFIED, "Mọi đại lượng của mô hình đều được đối chiếu với định luật của chương trình"};
        return new String[]{PARTLY_VERIFIED, "Các định luật áp dụng được đều thoả; " + unchecked + " đại lượng chưa có định luật nào đối chiếu"};
    }

    public static final String VERIFIED = "VERIFIED_BY_LAWS";
    public static final String PARTLY_VERIFIED = "VERIFIED_PARTLY";
    public static final String ILLUSTRATIVE = "ILLUSTRATIVE";
    public static final String FLAGGED = "FLAGGED";

    /** The key under which a quantity is reported: the object it belongs to, a dot, its id ("box.v"); "model.g" when it belongs to none. */
    public static String key(JsonNode quantity) {
        if (quantity.hasNonNull("key")) return quantity.path("key").asText();
        return (quantity.hasNonNull("of") ? quantity.path("of").asText() : ID) + "." + quantity.path("id").asText();
    }

    /** Reports the run by object, drops the solver's own bookkeeping, and says when each object with an end of its own ended. */
    private void relabel(JsonNode timeline, JsonNode model, Set<String> stopping, ExactRates rates) {
        Map<String, String> keys = new LinkedHashMap<>();
        for (JsonNode quantity : model.path(QUANTITIES)) if (!quantity.has(ALONG)) keys.put(ID + "." + quantity.path("id").asText(), key(quantity));
        ArrayNode held = json.createArrayNode();
        for (JsonNode quantity : model.path(QUANTITIES))
            if (!quantity.has(ALONG) && rates.steps(quantity.path("id").asText())) held.add(key(quantity));
        // half an atom has not decayed: between two instants the drawing keeps these as they are instead of mixing them
        if (!held.isEmpty()) ((ObjectNode) timeline).set(HELD, held);
        Map<String, Double> ended = new LinkedHashMap<>();
        for (JsonNode frame : timeline.path(FRAMES)) {
            noteStops(frame, stopping, ended);
            ObjectNode values = json.createObjectNode();
            frame.path(VALUES).fields().forEachRemaining(value -> { if (keys.containsKey(value.getKey())) values.set(keys.get(value.getKey()), value.getValue()); });
            ((ObjectNode) frame).set(VALUES, values);
        }
        ObjectNode phases = ((ObjectNode) timeline).putObject("phases");
        for (String object : stopping) {
            ObjectNode phase = phases.putObject(object).put("start", 0);
            if (ended.containsKey(object)) phase.put("end", ended.get(object)); else phase.putNull("end");
        }
        if (stopping.isEmpty()) ((ObjectNode) timeline).remove("phases");
    }

    /** The first instant each stopping object is reported stopped. */
    private static void noteStops(JsonNode frame, Set<String> stopping, Map<String, Double> ended) {
        for (String object : stopping)
            if (!ended.containsKey(object) && frame.path(VALUES).path(ID + ".stopped_" + safe(object)).asDouble() > 0.5) ended.put(object, frame.path("t").asDouble());
    }

    /** What each reported value is, for the page and the drawing model: its object, name, unit and role; fixed values too. */
    public ObjectNode fieldMeta(JsonNode spec) {
        ObjectNode meta = json.createObjectNode();
        Map<String, String> objects = new LinkedHashMap<>();
        spec.path(OBJECTS).forEach(object -> objects.put(object.path("id").asText(), object.path(LABEL).asText(object.path("id").asText())));
        Map<String, Integer> groups = new LinkedHashMap<>();
        for (JsonNode object : spec.path(OBJECTS)) {
            String id = object.path("id").asText();
            if (object.path(MEMBERS).asInt(1) > 1) groups.put(id, object.path(MEMBERS).asInt());
            if (object.has(PRESENT)) meta.putObject(id + (groups.containsKey(id) ? "[i]" : "") + ".present").put("participantId", id).put("participantLabel", objects.get(id))
                    .put(QUANTITY, PRESENT).put("unit", "1").put(LABEL, "1 khi đối tượng đang có mặt, 0 khi chưa xuất hiện hoặc đã biến mất");
        }
        for (JsonNode quantity : spec.path(MODEL).path(QUANTITIES)) {
            Integer members = groups.get(quantity.path("of").asText(""));
            if (members == null || !quantity.has(ALONG)) quantityMeta(meta, quantity, members, objects);
        }
        for (JsonNode constant : spec.path(MODEL).path(CONSTANTS)) {
            ObjectNode field = meta.putObject(key(constant));
            describe(field, constant, objects);
            field.set("constant", constant.path(VALUE));
        }
        return meta;
    }

    /** A group's quantity is named once with [i]; a quantity over space is read from the timeline's fields. */
    private static void quantityMeta(ObjectNode meta, JsonNode quantity, Integer members, Map<String, String> objects) {
        ObjectNode field = meta.putObject(members == null ? key(quantity) : quantity.path("of").asText() + "[i]." + quantity.path("id").asText());
        describe(field, quantity, objects);
        if (members != null) field.put(MEMBERS, members).put("note", "một giá trị cho mỗi phần tử: thay i bằng 0 … " + (members - 1));
        if (quantity.has(ALONG)) { field.put("space", true).put("note", "đại lượng theo không gian: đọc ở api.timeline.fields, không có trong frame.fields"); field.set(ALONG, quantity.path(ALONG)); }
    }

    private static void describe(ObjectNode field, JsonNode source, Map<String, String> objects) {
        String object = source.hasNonNull("of") ? source.path("of").asText() : ID;
        field.put("participantId", object).put("participantLabel", objects.getOrDefault(object, ""));
        field.put(QUANTITY, source.path("id").asText()).put("unit", source.path("unit").asText()).put(LABEL, source.path(LABEL).asText(source.path("id").asText()));
        for (String attribute : List.of("role", "axis", "kind", "by")) if (source.hasNonNull(attribute)) field.put(attribute.equals("role") ? "rendererRole" : attribute, source.path(attribute).asText());
    }

    /**
     * Puts right what is only a matter of form in a model as written — a unit spelled another way, a role or a kind
     * of force the catalogue does not have, an object named but not listed, a slider whose value lies outside its
     * own range — so that such slips never refuse a model. Nothing here touches an equation or a number of the physics.
     */
    public void tidy(ObjectNode spec, JsonNode catalogue) {
        // "duration": null says the same as no duration at all
        unset(spec);
        ObjectNode model = liftModel(spec);
        if (model == null) return;
        listed(model, QUANTITIES, "id");
        listed(model, CONSTANTS, "id");
        listed(spec, PARAMETERS, "name");
        listed(spec, OBJECTS, "id");
        readFormulas(spec, model);
        // Inside an equation a slider already has its SI value (30 độ is 0.5236 rad, 10 cm is 0.1 m). A formula that
        // converts it once more by hand (theta*pi/180, d*0.01) would make it wrong by that factor without any
        // dimension to show it; the second conversion is taken out.
        Map<String, Double> factors = sliderFactors(spec);
        Map<String, Double> plain = plainConstants(model);
        Map<String, Double> named = namedFactors(spec, model, catalogue);
        if (!factors.isEmpty()) rewriteModel(model, side -> once(once(side, factors, plain), factors, named));
        apart(spec, model);
        boolean timed = spec.path(DURATION_SECONDS).asDouble(0) > 0; // NaN compares false
        if (!timed) spec.put(DURATION_SECONDS, 10);
        Set<String> objects = new LinkedHashSet<>();
        spec.withArray(OBJECTS).forEach(object -> objects.add(object.path("id").asText()));
        for (JsonNode parameter : spec.withArray(PARAMETERS)) {
            tidySlider((ObjectNode) parameter);
            owned(spec, objects, parameter);
        }
        for (JsonNode constant : model.withArray(CONSTANTS)) { ((ObjectNode) constant).put("unit", spelled(constant.path("unit").asText())); owned(spec, objects, constant); }
        for (JsonNode item : model.withArray(QUANTITIES)) {
            tidyQuantity((ObjectNode) item, catalogue, List.of(plain, named));
            owned(spec, objects, item);
        }
        tidyUntils(model, objects);
    }

    /** An "until" is always a list, and one whose object is not in the model belongs to the whole run. */
    private static void tidyUntils(ObjectNode model, Set<String> objects) {
        JsonNode untils = model.path(UNTIL);
        if (untils.isObject()) model.putArray(UNTIL).add(untils);
        for (JsonNode until : model.path(UNTIL)) if (until.hasNonNull("of") && !objects.contains(until.path("of").asText())) ((ObjectNode) until).remove("of");
    }

    /** Every expression of the model, rewritten: the equations, and the values its ends wait for. */
    private static void rewriteModel(ObjectNode model, java.util.function.UnaryOperator<JsonNode> rewrite) {
        for (JsonNode quantity : model.path(QUANTITIES)) rewriteEquations(quantity, rewrite);
        for (JsonNode until : listOf(model.path(UNTIL))) if (until.hasNonNull(VALUE)) ((ObjectNode) until).set(VALUE, rewrite.apply(until.get(VALUE)));
        if (model.has(DURATION)) model.set(DURATION, rewrite.apply(model.get(DURATION)));
    }

    /** Each side of a quantity's equations and of its jumps, rewritten. */
    private static void rewriteEquations(JsonNode quantity, java.util.function.UnaryOperator<JsonNode> rewrite) {
        for (String side : List.of(VALUE, INITIAL, "rate")) if (quantity.has(side)) ((ObjectNode) quantity).set(side, rewrite.apply(quantity.get(side)));
        for (JsonNode jump : quantity.path(JUMPS)) for (String side : List.of("when", "to")) if (jump.has(side)) ((ObjectNode) jump).set(side, rewrite.apply(jump.get(side)));
    }

    /** The parts of the model written one level too high, or as a map by id instead of a list, are the same model; null when there is none. */
    private static ObjectNode liftModel(ObjectNode spec) {
        boolean misplaced = false;
        for (String part : List.of(QUANTITIES, CONSTANTS, UNTIL, DURATION, ASSUMPTIONS, "seed")) misplaced |= spec.has(part);
        if (!spec.path(MODEL).isObject()) {
            if (!misplaced) return null;
            spec.putObject(MODEL);
        }
        ObjectNode model = (ObjectNode) spec.path(MODEL);
        for (String part : List.of(QUANTITIES, CONSTANTS, UNTIL, DURATION, ASSUMPTIONS, "seed")) {
            if (!spec.has(part)) continue;
            JsonNode moved = spec.remove(part);
            if (!model.has(part) || model.path(part).isEmpty() && !moved.isEmpty()) model.set(part, moved);
        }
        return model;
    }

    /** An equation may be written as an ordinary formula ("m*g*sin(a) - mu*N"); it is read into the same tree. */
    private void readFormulas(ObjectNode spec, ObjectNode model) {
        rewriteModel(model, this::formula);
        for (JsonNode object : spec.path(OBJECTS)) if (object.has(PRESENT)) ((ObjectNode) object).set(PRESENT, formula(object.get(PRESENT)));
    }

    /** The sliders whose unit is a plain multiple of its SI unit, with that multiple. */
    private Map<String, Double> sliderFactors(ObjectNode spec) {
        Map<String, Double> factors = new LinkedHashMap<>();
        for (JsonNode slider : spec.path(PARAMETERS)) {
            String canonical = equations.canonical(slider.path("unit").asText());
            if (canonical == null) continue;
            double factor = equations.convert(1, slider.path("unit").asText(), canonical);
            if (Math.abs(factor - 1) > 1e-9 && equations.convert(0, slider.path("unit").asText(), canonical) == 0) factors.put(slider.path("name").asText(), factor);
        }
        return factors;
    }

    /** The model's own dimensionless numbers that belong to no object (pi written as a constant, a 180). */
    private Map<String, Double> plainConstants(ObjectNode model) {
        Map<String, Double> plain = new LinkedHashMap<>();
        for (JsonNode constant : model.path(CONSTANTS)) {
            if (constant.path(VALUE).isNumber() && "1".equals(equations.canonical(constant.path("unit").asText("1"))) && !constant.hasNonNull("of"))
                plain.put(constant.path("id").asText(), constant.path(VALUE).asDouble());
        }
        return plain;
    }

    /**
     * The universal constants that turn a unit into SI as well, under the names this model has for them: e is also the
     * joules in one eV. A constant of the model's own (a mass of 0.001 kg) is none, whatever its value.
     */
    private Map<String, Double> namedFactors(ObjectNode spec, ObjectNode model, JsonNode catalogue) {
        Map<String, Double> named = new LinkedHashMap<>();
        catalogue.path(CONSTANTS).fields().forEachRemaining(constant -> {
            double value = constant.getValue().path(VALUE).asDouble();
            if (equations.isFactor(value)) named.put(constant.getKey(), value);
        });
        List<Double> values = List.copyOf(named.values());
        spec.path(PARAMETERS).forEach(slider -> named.remove(slider.path("name").asText()));
        model.path(QUANTITIES).forEach(quantity -> named.remove(quantity.path("id").asText()));
        for (JsonNode constant : model.path(CONSTANTS)) {
            double value = constant.path(VALUE).asDouble();
            named.remove(constant.path("id").asText());
            if (values.stream().anyMatch(each -> Math.abs(value / each - 1) < 1e-3)) named.put(constant.path("id").asText(), value);
        }
        return named;
    }

    /** An object named by "of" but not listed is listed; a name that cannot be an object is dropped. */
    private static void owned(ObjectNode spec, Set<String> objects, JsonNode source) {
        String of = source.path("of").asText("");
        if (of.matches("[A-Za-z_]\\w{0,31}") && !of.equals(ID) && objects.add(of)) spec.withArray(OBJECTS).addObject().put("id", of).put(LABEL, of);
        else if (!of.isEmpty() && !objects.contains(of)) ((ObjectNode) source).remove("of");
    }

    /** A slider's value always lies within its range, which has a step and a label. */
    private void tidySlider(ObjectNode slider) {
        slider.put("unit", spelled(slider.path("unit").asText()));
        double value = slider.path(VALUE).asDouble();
        double min = slider.path("min").asDouble(value);
        double max = slider.path("max").asDouble(value);
        if (min > max) { double swap = min; min = max; max = swap; }
        slider.put("min", Math.min(min, value)).put("max", Math.max(max, value));
        boolean stepped = slider.path("step").asDouble(0) > 0; // NaN compares false
        if (!stepped) slider.put("step", max > min ? (max - min) / 100 : 1);
        if (!slider.hasNonNull(LABEL)) slider.put(LABEL, slider.path("name").asText());
    }

    private void tidyQuantity(ObjectNode quantity, JsonNode catalogue, List<Map<String, Double>> known) {
        // a quantity is computed in SI whatever unit was written beside it
        String unit = spelled(quantity.path("unit").asText());
        String canonical = equations.canonical(unit);
        if (canonical != null && quantity.has(VALUE) && equations.convert(0, unit, canonical) == 0) for (Map<String, Double> names : known) dropLastConversion(quantity, equations.convert(1, unit, canonical), names);
        quantity.put("unit", canonical == null ? unit : canonical);
        if (!catalogue.path("roles").has(quantity.path("role").asText())) quantity.put("role", OTHER_ROLE);
        if (quantity.path("role").asText().equals("force") && !catalogue.path("forceKinds").has(quantity.path("kind").asText())) quantity.put("kind", "applied");
        quantity.put(LABEL, withoutUnit(quantity.path(LABEL).asText(quantity.path("id").asText()), quantity.path("unit").asText()));
    }

    private static final java.util.regex.Pattern NOTE = java.util.regex.Pattern.compile("(.+?)\\s*\\(([^()]{1,12})\\)");

    /** "Quãng đường (km)" over a value shown in metres would name the wrong unit; a note that is no unit of the quantity stays. */
    private String withoutUnit(String label, String unit) {
        java.util.regex.Matcher parts = NOTE.matcher(label.trim());
        return parts.matches() && !unit.equals("1") && equations.sameQuantity(spelled(parts.group(2)), unit) ? parts.group(1) : label;
    }

    /**
     * … so a formula that turns its SI result into the unit written beside it (angle*180/pi for "deg") would
     * be shown under the SI unit with the wrong number: that last conversion is taken out.
     */
    private void dropLastConversion(ObjectNode quantity, double factor, Map<String, Double> plain) {
        List<JsonNode> above = new ArrayList<>();
        List<JsonNode> below = new ArrayList<>();
        List<JsonNode> keptAbove = new ArrayList<>();
        List<JsonNode> keptBelow = new ArrayList<>();
        chain(quantity.get(VALUE), false, above, below);
        double number = 1;
        boolean constant = false;
        for (JsonNode part : above) { Double value = knownValue(part, plain); if (value != null) { number *= value; constant = true; } else keptAbove.add(part); }
        for (JsonNode part : below) { Double value = knownValue(part, plain); if (value != null) { number /= value; constant = true; } else keptBelow.add(part); }
        boolean converts = Math.abs(factor - 1) > 1e-9 && constant && !keptAbove.isEmpty() && Math.abs(number * factor - 1) < 2e-3;
        if (!converts) return;
        JsonNode product = null;
        for (JsonNode part : keptAbove) product = product == null ? part : json.createArrayNode().add("mul").add(product).add(part);
        for (JsonNode part : keptBelow) product = json.createArrayNode().add("div").add(product).add(part);
        quantity.set(VALUE, product);
    }

    /**
     * The sliders, constants and quantities of a small group, which are copied for each member; empty where the group
     * stays one: too large, appearing over time, an id too long for copies, nothing of its own written, or copy names
     * already taken, or things that act together (the two plates of one capacitor). With "count" the author wrote one
     * representative, and only what belongs to it is copied.
     */
    private static Set<String> ownedApart(ObjectNode spec, ObjectNode model, JsonNode group, int size, String id) {
        if (size < 2 || size >= SMALL_GROUP || group.has(PRESENT) || !id.matches("[A-Za-z_]\\w{0,24}") || actsAsOne(spec, model, id)) return Set.of();
        Set<String> own = ownedBy(spec, model, id);
        if (own.isEmpty()) return own;
        return copyNamesTaken(spec, model, own, size) ? Set.of() : own;
    }

    /** Whether something is written as being in or caused by this object as a whole (the voltage "in" a pair of plates). */
    private static boolean actsAsOne(ObjectNode spec, ObjectNode model, String id) {
        for (JsonNode list : List.of(spec.path(PARAMETERS), model.path(CONSTANTS), model.path(QUANTITIES))) {
            for (JsonNode item : list) {
                for (String link : List.of("in", "by")) if (item.path(link).asText("").equals(id)) return true;
            }
        }
        return false;
    }

    /** The sliders, constants and quantities written as belonging to an object. */
    private static Set<String> ownedBy(ObjectNode spec, ObjectNode model, String id) {
        Set<String> own = new LinkedHashSet<>();
        for (JsonNode item : spec.path(PARAMETERS)) {
            if (item.path("of").asText("").equals(id)) own.add(item.path("name").asText());
        }
        for (String part : List.of(CONSTANTS, QUANTITIES)) {
            for (JsonNode item : model.path(part)) {
                if (item.path("of").asText("").equals(id)) own.add(item.path("id").asText());
            }
        }
        return own;
    }

    /** Whether a name the copies would take ("name_1" up to "name_size") is already used. */
    private static boolean copyNamesTaken(ObjectNode spec, ObjectNode model, Set<String> own, int size) {
        Set<String> names = new LinkedHashSet<>();
        spec.path(PARAMETERS).forEach(item -> names.add(item.path("name").asText()));
        for (String part : List.of(CONSTANTS, QUANTITIES)) model.path(part).forEach(item -> names.add(item.path("id").asText()));
        for (String name : own) {
            for (int i = 1; i <= size; i++) {
                if (names.contains(name + "_" + i)) return true;
            }
        }
        return false;
    }

    /**
     * A few alike things written as one group (three pendulums, two carts) become that many objects of their own:
     * each gets its own copy of the group's sliders and quantities, so the learner can set and watch them one by
     * one. A crowd stays a group. Nothing of the physics changes: every copy has the equations the group had.
     */
    private void apart(ObjectNode spec, ObjectNode model) {
        if (model.toString().contains("\"random\"")) return;
        for (JsonNode group : List.copyOf(toList(spec.path(OBJECTS)))) {
            int size = group.path(MEMBERS).asInt(group.path(COUNT).asInt(1));
            String id = group.path("id").asText();
            Set<String> own = ownedApart(spec, model, group, size, id);
            if (!own.isEmpty()) new GroupCopy(id, size, own).apply(spec, model);
        }
    }

    /** One small group written apart: each member gets its own copy of what the group owns. */
    private final class GroupCopy {
        private final String id;
        private final int size;
        private final Set<String> own;

        GroupCopy(String id, int size, Set<String> own) {
            this.id = id;
            this.size = size;
            this.own = own;
        }

        void apply(ObjectNode spec, ObjectNode model) {
            // a quantity outside the group that reads one of its sliders by name reads the first copy; totals read them all
            each(spec.withArray(PARAMETERS), "name", false);
            each(model.withArray(CONSTANTS), "id", false);
            each(model.withArray(QUANTITIES), "id", true);
            ArrayNode ends = json.createArrayNode();
            for (JsonNode until : model.path(UNTIL)) copyUntil(until, ends);
            if (model.has(UNTIL)) model.set(UNTIL, ends);
            if (model.has(DURATION)) model.set(DURATION, of(model.get(DURATION), 1));
            if (own.contains(spec.path(DURATION_PARAMETER).asText(""))) spec.remove(DURATION_PARAMETER);
            ArrayNode objects = json.createArrayNode();
            for (JsonNode object : spec.path(OBJECTS)) {
                if (!object.path("id").asText().equals(id)) { objects.add(object); continue; }
                for (int i = 1; i <= size; i++) objects.addObject().put("id", id + "_" + i).put(LABEL, object.path(LABEL).asText(id) + " " + i);
            }
            spec.set(OBJECTS, objects);
        }

        JsonNode of(JsonNode ast, int i) {
            if (ast.isTextual()) return name(ast, i);
            if (!ast.isArray() || ast.isEmpty()) return ast;
            String op = ast.get(0).asText();
            if ((OVER_GROUP.contains(op) || op.equals(OP_MEMBER)) && ast.size() >= 2 && own.contains(ast.get(1).asText())) return overGroup(ast, op);
            ArrayNode copy = json.createArrayNode().add(op);
            for (int k = 1; k < ast.size(); k++) copy.add(of(ast.get(k), i));
            return copy;
        }

        private JsonNode name(JsonNode ast, int i) {
            String name = ast.asText();
            if (name.equals(INDEX_NAME)) return json.getNodeFactory().numberNode(i - 1);
            if (name.equals(MEMBERS)) return json.getNodeFactory().numberNode(size);
            return own.contains(name) ? json.getNodeFactory().textNode(name + "_" + i) : ast;
        }

        /** One member by its number, or every copy as a sum, a mean or an extreme. */
        private JsonNode overGroup(JsonNode ast, String op) {
            String name = ast.get(1).asText();
            if (op.equals(OP_MEMBER)) return json.getNodeFactory().textNode(name + "_" + (ast.path(2).asInt() + 1));
            JsonNode all = json.getNodeFactory().textNode(name + "_1");
            for (int k = 2; k <= size; k++) all = json.createArrayNode().add(foldOperator(op)).add(all).add(name + "_" + k);
            return op.equals("mean") ? json.createArrayNode().add("div").add(all).add(size) : all;
        }

        void each(ArrayNode list, String key, boolean equations) {
            ArrayNode out = json.createArrayNode();
            for (JsonNode item : list) {
                boolean mine = own.contains(item.path(key).asText());
                for (int i = 1; i <= (mine ? size : 1); i++) out.add(copyItem(item, key, equations, mine, i));
            }
            list.removeAll();
            list.addAll(out);
        }

        private ObjectNode copyItem(JsonNode item, String key, boolean equations, boolean mine, int i) {
            ObjectNode one = (ObjectNode) item.deepCopy();
            if (mine) {
                one.put(key, item.path(key).asText() + "_" + i).put("of", id + "_" + i);
                if (one.hasNonNull(LABEL)) one.put(LABEL, one.path(LABEL).asText() + " " + i);
            }
            if (!equations) return one;
            int member = mine ? i : 1;
            for (String side : List.of(VALUE, INITIAL, "rate")) if (one.has(side)) one.set(side, of(one.get(side), member));
            for (JsonNode jump : one.path(JUMPS)) for (String side : List.of("when", "to")) ((ObjectNode) jump).set(side, of(jump.path(side), member));
            return one;
        }

        private void copyUntil(JsonNode until, ArrayNode ends) {
            boolean mine = own.contains(until.path(QUANTITY).asText()) || until.path("of").asText("").equals(id);
            for (int i = 1; i <= (mine ? size : 1); i++) {
                ObjectNode one = (ObjectNode) until.deepCopy();
                if (mine) {
                    if (own.contains(until.path(QUANTITY).asText())) one.put(QUANTITY, until.path(QUANTITY).asText() + "_" + i);
                    one.put("of", id + "_" + i);
                }
                one.set(VALUE, of(until.path(VALUE), i));
                ends.add(one);
            }
        }
    }

    /** Takes out every field written as null or left blank, at any depth. */
    private static void unset(JsonNode node) {
        if (node.isObject()) {
            List<String> empty = new ArrayList<>();
            node.fields().forEachRemaining(field -> {
                boolean blank = field.getValue().isNull() || field.getValue().isTextual() && field.getValue().asText().isBlank();
                if (blank) empty.add(field.getKey()); else unset(field.getValue());
            });
            ((ObjectNode) node).remove(empty);
        } else if (node.isArray()) node.forEach(FreeModel::unset);
    }

    /** An "until" written as one condition or as a list of them, always as a list (empty when absent). */
    private static JsonNode listOf(JsonNode node) {
        if (node.isArray()) return node;
        ArrayNode list = com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.arrayNode();
        return node.isObject() ? list.add(node) : list;
    }

    /** The AST operator of a function as written: ln is log, sqr is pow, others keep their name. */
    private static String functionOp(String name) {
        if (name.equals("ln")) return "log";
        return name.equals("sqr") ? "pow" : name;
    }

    /** A number, or a name with a known plain value; null for anything else. */
    private static Double knownValue(JsonNode part, Map<String, Double> plain) {
        if (part.isNumber()) return part.asDouble();
        return part.isTextual() ? plain.get(part.asText()) : null;
    }

    /** A product in which a slider is multiplied by exactly the number that turns its unit into SI: the product without that number. */
    private JsonNode once(JsonNode ast, Map<String, Double> factors, Map<String, Double> plain) {
        if (!ast.isArray() || ast.isEmpty()) return ast;
        String op = ast.get(0).asText();
        if ((op.equals("mul") || op.equals("div")) && ast.size() == 3) {
            JsonNode product = withoutConversion(ast, factors, plain);
            if (product != null) return product;
        }
        ArrayNode copy = json.createArrayNode().add(ast.get(0));
        for (int i = 1; i < ast.size(); i++) copy.add(once(ast.get(i), factors, plain));
        return copy;
    }

    /** The product without the number that converts its one slider into SI; null when it is not such a product. */
    private JsonNode withoutConversion(JsonNode ast, Map<String, Double> factors, Map<String, Double> plain) {
        List<JsonNode> above = new ArrayList<>();
        List<JsonNode> below = new ArrayList<>();
        chain(ast, false, above, below);
        double number = 1;
        String slider = null;
        int sliders = 0;
        List<JsonNode> keptAbove = new ArrayList<>();
        List<JsonNode> keptBelow = new ArrayList<>();
        for (JsonNode item : above) {
            Double value = knownValue(item, plain);
            if (value != null) {
                number *= value;
                continue;
            }
            if (item.isTextual() && factors.containsKey(item.asText())) { slider = item.asText(); sliders++; }
            keptAbove.add(item);
        }
        number = divideOut(number, below, plain, keptBelow);
        if (sliders != 1) return null;
        double off = Math.abs(number / factors.get(slider) - 1);
        if (Double.isNaN(off) || off >= 2e-3) return null;
        JsonNode product = null;
        for (JsonNode item : keptAbove) { JsonNode part = once(item, factors, plain); product = product == null ? part : json.createArrayNode().add("mul").add(product).add(part); }
        for (JsonNode item : keptBelow) product = json.createArrayNode().add("div").add(product).add(once(item, factors, plain));
        return product;
    }

    /** The number divided in turn by each known value below the line; the others are kept. */
    private static double divideOut(double number, List<JsonNode> below, Map<String, Double> plain, List<JsonNode> kept) {
        for (JsonNode item : below) {
            Double value = knownValue(item, plain);
            if (value != null) number /= value; else kept.add(item);
        }
        return number;
    }

    private static void chain(JsonNode ast, boolean inverted, List<JsonNode> above, List<JsonNode> below) {
        if (ast.isArray() && ast.size() == 3 && (ast.get(0).asText().equals("mul") || ast.get(0).asText().equals("div"))) {
            chain(ast.get(1), inverted, above, below);
            chain(ast.get(2), ast.get(0).asText().equals("div") != inverted, above, below);
        } else (inverted ? below : above).add(ast);
    }

    private static final int SMALL_GROUP = 10;
    private static final Set<String> FUNCTIONS = Set.of("add", "sub", "mul", "div", "pow", "min", "max", "mod", "atan2", "neg", "abs", "sqrt", "sin", "cos", "tan",
            "exp", "log", "asin", "acos", "atan", "sign", "floor", "if", "random", "total", "mean", OP_LARGEST, OP_SMALLEST, OP_MEMBER);

    /** An equation given as text, or a tree with text inside it, as a tree; a name, a number or a tree stays what it is. */
    private JsonNode formula(JsonNode written) {
        if (written.isArray()) {
            ArrayNode copy = json.createArrayNode();
            for (int i = 0; i < written.size(); i++) copy.add(i == 0 ? written.get(i) : formula(written.get(i)));
            return copy;
        }
        if (written.isTextual() && written.asText().trim().equals("pi")) return json.getNodeFactory().numberNode(Math.PI);
        if (!written.isTextual() || written.asText().matches("\\s*[A-Za-z_]\\w*\\s*")) return written.isTextual() ? json.getNodeFactory().textNode(written.asText().trim()) : written;
        String text = written.asText().replace("·", "*").replace("×", "*").replace("−", "-").replace("÷", "/").replace("²", "^2").replace("³", "^3").replace("π", "pi").replace("√", "sqrt");
        return new FormulaReader(text).read();
    }

    /** Reads a formula written as text into the solver's equation tree. */
    private final class FormulaReader {
        private final String text;
        private int at;

        FormulaReader(String text) { this.text = text; }

        JsonNode read() {
            JsonNode tree = compared();
            space();
            require(at == text.length(), "Công thức không đọc được hết: \"" + text + "\" (dừng tại \"" + text.substring(at) + "\")");
            return tree;
        }
        void space() { while (at < text.length() && Character.isWhitespace(text.charAt(at))) at++; }
        boolean take(String token) {
            space();
            if (!text.startsWith(token, at)) return false;
            at += token.length();
            return true;
        }
        JsonNode two(String op, JsonNode a, JsonNode b) { return json.createArrayNode().add(op).add(a).add(b); }
        JsonNode compared() {
            JsonNode left = sum();
            // a condition holds when it is positive: a > b is a - b
            if (take(">=") || take(">")) return two("sub", left, sum());
            if (take("<=") || take("<")) return two("sub", sum(), left);
            if (take("!=")) return apartness(left);
            if (take("==")) return json.createArrayNode().add("if").add(apartness(left)).add(0).add(1);
            return left;
        }
        /** How far the left side is from what follows: positive where they differ. */
        JsonNode apartness(JsonNode left) { return json.createArrayNode().add("abs").add(two("sub", left, sum())); }
        JsonNode sum() {
            JsonNode left = product();
            while (true) {
                if (take("+")) left = two("add", left, product());
                else if (take("-")) left = two("sub", left, product());
                else return left;
            }
        }
        JsonNode product() {
            JsonNode left = signed();
            while (true) {
                if (take("*")) left = two("mul", left, signed());
                else if (take("/")) left = two("div", left, signed());
                else return left;
            }
        }
        JsonNode signed() {
            if (take("-")) { JsonNode inner = signed(); return inner.isNumber() ? json.getNodeFactory().numberNode(-inner.asDouble()) : json.createArrayNode().add("neg").add(inner); }
            if (take("+")) return signed();
            JsonNode base = primary();
            if (take("^") || take("**")) return two("pow", base, signed());
            return base;
        }
        JsonNode primary() {
            space();
            require(at < text.length(), "Công thức kết thúc giữa chừng: " + text);
            char c = text.charAt(at);
            if (c == '(') { at++; JsonNode inner = compared(); require(take(")"), "Thiếu dấu ) trong công thức: " + text); return inner; }
            if (Character.isDigit(c) || c == '.') return number();
            require(Character.isLetter(c) || c == '_', "Ký hiệu không đọc được trong công thức \"" + text + "\" tại: " + text.substring(at));
            int start = at;
            while (at < text.length() && (Character.isLetterOrDigit(text.charAt(at)) || text.charAt(at) == '_')) at++;
            String name = text.substring(start, at);
            if (!take("(")) return name.equals("pi") ? json.getNodeFactory().numberNode(Math.PI) : json.getNodeFactory().textNode(name);
            return call(name);
        }
        JsonNode number() {
            java.util.regex.Matcher number = java.util.regex.Pattern.compile("\\d*\\.?\\d+(?:[eE][-+]?\\d+)?|\\d+\\.").matcher(text).region(at, text.length());
            require(number.lookingAt(), "Số không đọc được trong công thức: " + text);
            at = number.end();
            double value = Double.parseDouble(number.group());
            return value == Math.rint(value) && Math.abs(value) < 1e9 && !number.group().contains(".") && !number.group().toLowerCase().contains("e") ? json.getNodeFactory().numberNode((int) value) : json.getNodeFactory().numberNode(value);
        }
        /** name( … ): an operator of the solver, with its arguments; sqr(x) is x squared. */
        JsonNode call(String name) {
            String op = functionOp(name);
            require(FUNCTIONS.contains(op), "Hàm không có trong danh sách phép toán: " + name + " (trong công thức " + text + ")");
            ArrayNode call = json.createArrayNode().add(op);
            if (!take(")")) { do call.add(compared()); while (take(",")); require(take(")"), "Thiếu dấu ) trong công thức: " + text); }
            if (name.equals("sqr")) call.add(2);
            return call;
        }
    }

    private static List<JsonNode> toList(JsonNode array) { List<JsonNode> list = new ArrayList<>(); array.forEach(list::add); return list; }

    /** {"v": {…}, "x": {…}} written where a list was asked for becomes that list, each entry named by its key. */
    private void listed(ObjectNode owner, String part, String key) {
        if (!owner.path(part).isObject()) return;
        ArrayNode list = json.createArrayNode();
        owner.path(part).fields().forEachRemaining(entry -> {
            if (!entry.getValue().isObject()) return;
            ObjectNode one = (ObjectNode) entry.getValue();
            if (!one.hasNonNull(key)) one.put(key, entry.getKey());
            list.add(one);
        });
        owner.set(part, list);
    }

    /** A unit as the catalogue spells it, when it was written in another common way (m/s², kg·m/s, N.m, m s-1). */
    private String spelled(String unit) {
        if (unit.isBlank()) return "1";
        if (equations.canonical(unit) != null) return unit;
        String plain = unit.trim().replace("²", "^2").replace("³", "^3").replace("·", "*").replace("⋅", "*").replace("×", "*").replace(" ", "");
        for (String candidate : List.of(plain, plain.replace(".", "*"), plain.replaceAll("([A-Za-zΩµ])(-?\\d)", "$1^$2"), plain.replace(".", "*").replaceAll("([A-Za-zΩµ])(-?\\d)", "$1^$2"), plain.toLowerCase(java.util.Locale.ROOT)))
            if (equations.canonical(candidate) != null) return candidate;
        String rebuilt = fromFactors(unit);
        return rebuilt != null && equations.canonical(rebuilt) != null ? rebuilt : unit;
    }

    /** "kg m s-2": factors side by side, negative powers below the line; null when a factor is not a unit with a power. */
    private static String fromFactors(String unit) {
        StringBuilder above = new StringBuilder();
        StringBuilder below = new StringBuilder();
        for (String factor : unit.trim().replace("²", "^2").replace("³", "^3").split("[\\s.*·⋅×]+")) {
            java.util.regex.Matcher parts = java.util.regex.Pattern.compile("([A-Za-zΩµ°]+)\\^?(-?\\d+)?").matcher(factor);
            if (!parts.matches()) return null;
            int power = parts.group(2) == null ? 1 : Integer.parseInt(parts.group(2));
            String written = parts.group(1) + (Math.abs(power) == 1 ? "" : "^" + Math.abs(power));
            if (power > 0) above.append(above.isEmpty() ? "" : "*").append(written);
            else if (power < 0) below.append("/").append(written);
        }
        return (above.isEmpty() ? "1" : above.toString()) + below;
    }

    /**
     * The plan as the page reads it, derived from the model and never authored: one entry per object with the
     * sliders that belong to it, the objects the learner sees, and each watched quantity under its reported key.
     */
    public void project(ObjectNode spec) {
        Map<String, String> objects = new LinkedHashMap<>();
        ArrayNode required = spec.putArray("requiredObjects");
        ArrayNode participants = spec.putArray("physicsModels");
        Map<String, ObjectNode> inputs = new LinkedHashMap<>();
        for (JsonNode object : spec.path(OBJECTS)) {
            String id = object.path("id").asText();
            objects.put(id, object.path(LABEL).asText(id));
            required.addObject().put(LABEL, objects.get(id)).put(COUNT, object.path(MEMBERS).asInt(object.path(COUNT).asInt(1)));
            inputs.put(id, participants.addObject().put("id", id).put(LABEL, objects.get(id)).put(CAPABILITY_ID, ID).putObject("inputs"));
        }
        for (JsonNode parameter : spec.path(PARAMETERS)) {
            ObjectNode own = inputs.get(parameter.path("of").asText(""));
            if (own != null) own.put(sliderKey(parameter), parameter.path("name").asText());
        }
        Map<String, JsonNode> quantities = new LinkedHashMap<>();
        spec.path(MODEL).path(QUANTITIES).forEach(quantity -> quantities.put(quantity.path("id").asText(), quantity));
        spec.set(OBSERVABLES, watched(spec, quantities));
        for (JsonNode observable : spec.path(OBSERVABLES)) placeObservable((ObjectNode) observable, quantities.get(observable.path(QUANTITY).asText()), spec, objects);
    }

    /** A slider under its object: role, then axis and kind where it has them. */
    private static String sliderKey(JsonNode parameter) {
        return parameter.path("role").asText(OTHER_ROLE) + (parameter.hasNonNull("axis") ? "." + parameter.path("axis").asText() : "")
                + (parameter.hasNonNull("kind") ? "." + parameter.path("kind").asText() : "");
    }

    /**
     * What the learner watches is presentation, not physics: a name that is the common stem of several objects'
     * quantities ("theta" for theta1, theta2, theta3) means each of them, and a name that matches nothing is left out.
     * Without any, the first changing quantities are watched, else the first with a role.
     */
    private ArrayNode watched(ObjectNode spec, Map<String, JsonNode> quantities) {
        ArrayNode watched = json.createArrayNode();
        for (JsonNode observable : spec.path(OBSERVABLES)) watch(observable, quantities, watched);
        if (watched.isEmpty()) for (JsonNode quantity : quantities.values()) { if (watched.size() < 4 && quantity.has("rate")) watched.addObject().put(QUANTITY, quantity.path("id").asText()); }
        if (watched.isEmpty()) for (JsonNode quantity : quantities.values()) { if (watched.size() < 6 && !quantity.path("role").asText(OTHER_ROLE).equals(OTHER_ROLE)) watched.addObject().put(QUANTITY, quantity.path("id").asText()); }
        return watched;
    }

    /** An observable of a quantity of the model, or of each quantity whose name it is the stem of. */
    private static void watch(JsonNode observable, Map<String, JsonNode> quantities, ArrayNode watched) {
        String name = observable.path(QUANTITY).asText();
        if (quantities.containsKey(name)) {
            watched.add(observable);
            return;
        }
        for (String id : quantities.keySet()) if (stemOf(name, id)) {
            ObjectNode one = ((ObjectNode) observable.deepCopy()).put(QUANTITY, id);
            one.remove(LABEL);
            watched.add(one);
        }
    }

    private static boolean stemOf(String name, String id) {
        return !name.isBlank() && id.startsWith(name) && id.substring(name.length()).matches("_?[A-Za-z0-9]{1,3}");
    }

    /** Where the page reads a watched quantity, which object it belongs to, and its name. */
    private static void placeObservable(ObjectNode observable, JsonNode quantity, ObjectNode spec, Map<String, String> objects) {
        boolean member = false;
        for (JsonNode object : spec.path(OBJECTS)) member |= object.path(MEMBERS).asInt(1) > 1 && object.path("id").asText().equals(quantity.path("of").asText(""));
        // a quantity of a group is watched through its first member
        observable.put("field", member ? quantity.path("of").asText() + "[0]." + quantity.path("id").asText() : key(quantity));
        if (quantity.hasNonNull("of")) observable.put("object", objects.getOrDefault(quantity.path("of").asText(), ""));
        if (!observable.hasNonNull(LABEL)) observable.put(LABEL, quantity.path(LABEL).asText());
    }

    /** The model's equations by object, written the way a reader checks them, with the values that enter them. */
    public ArrayNode formulas(JsonNode spec) {
        ArrayNode formulas = json.createArrayNode();
        Map<String, ObjectNode> byObject = new LinkedHashMap<>();
        java.util.function.BiFunction<String, String, ObjectNode> entry = (id, label) -> byObject.computeIfAbsent(id, key -> {
            ObjectNode formula = formulas.addObject().put("modelId", key).put(LABEL, label).put(CAPABILITY_ID, ID);
            formula.putArray(CANONICAL); formula.putArray(BINDINGS);
            return formula;
        });
        for (JsonNode object : spec.path(OBJECTS)) entry.apply(object.path("id").asText(), object.path(LABEL).asText(object.path("id").asText()));
        for (JsonNode quantity : spec.path(MODEL).path(QUANTITIES)) writeEquations(entry.apply(ownerOf(quantity), SHARED_LABEL), quantity);
        for (JsonNode parameter : spec.path(PARAMETERS))
            entry.apply(ownerOf(parameter), SHARED_LABEL).withArray(BINDINGS).addObject()
                    .put(QUANTITY, parameter.path("name").asText()).put(LABEL, parameter.path(LABEL).asText(parameter.path("name").asText()))
                    .put("unit", parameter.path("unit").asText()).put(SOURCE, "PARAMETER").put("parameter", parameter.path("name").asText())
                    .put("parameterLabel", parameter.path(LABEL).asText(parameter.path("name").asText())).set(VALUE, parameter.path(VALUE));
        for (JsonNode constant : spec.path(MODEL).path(CONSTANTS))
            entry.apply(ownerOf(constant), SHARED_LABEL).withArray(BINDINGS).addObject()
                    .put(QUANTITY, constant.path("id").asText()).put(LABEL, constant.path(LABEL).asText(constant.path("id").asText()))
                    .put("unit", constant.path("unit").asText()).put(SOURCE, "FIXED").set(VALUE, constant.path(VALUE));
        for (JsonNode assumption : spec.path(MODEL).path(ASSUMPTIONS)) if (!formulas.isEmpty()) ((ObjectNode) formulas.get(0)).withArray(ASSUMPTIONS).add(assumption);
        for (int i = formulas.size() - 1; i >= 0; i--) if (formulas.get(i).path(CANONICAL).isEmpty() && formulas.get(i).path(BINDINGS).isEmpty()) formulas.remove(i);
        return formulas;
    }

    /** The object a value belongs to, or the model itself. */
    private static String ownerOf(JsonNode source) {
        return source.hasNonNull("of") ? source.path("of").asText() : ID;
    }

    /** A rate with its starting value, or a value; then each jump with its condition. */
    private static void writeEquations(ObjectNode formula, JsonNode quantity) {
        String id = quantity.path("id").asText();
        if (quantity.has("rate")) formula.withArray(CANONICAL).add("d" + id + "/dt = " + text(quantity.path("rate"))).add(id + "(0) = " + text(quantity.path(INITIAL)));
        else formula.withArray(CANONICAL).add(id + " = " + text(quantity.path(VALUE)));
        for (JsonNode jump : quantity.path(JUMPS)) formula.withArray(CANONICAL).add("khi " + condition(jump.path("when")) + ": " + id + " ← " + text(jump.path("to")));
    }

    private static final Map<String, String> INFIX = Map.of("add", " + ", "sub", " - ", "mul", "*", "div", "/", "pow", "^");
    private static final Map<String, Integer> RANK = Map.of("add", 1, "sub", 1, "mul", 2, "div", 2, "neg", 3, "pow", 4);

    /** A condition holds when it is positive; a difference is read as the comparison it was written as. */
    private static String condition(JsonNode ast) {
        if (isDifference(ast)) return text(ast.get(1)) + " > " + text(ast.get(2));
        if (isApartness(ast)) return text(ast.get(1).get(1)) + " != " + text(ast.get(1).get(2));
        boolean equal = ast.isArray() && ast.size() == 4 && ast.get(0).asText().equals("if") && isApartness(ast.get(1))
                && isNumber(ast.get(2), 0) && isNumber(ast.get(3), 1);
        return equal ? text(ast.get(1).get(1).get(1)) + " == " + text(ast.get(1).get(1).get(2)) : text(ast) + " > 0";
    }

    private static boolean isDifference(JsonNode ast) { return ast.isArray() && ast.size() == 3 && ast.get(0).asText().equals("sub"); }

    /** |a - b|: what a != b was read as. */
    private static boolean isApartness(JsonNode ast) { return ast.isArray() && ast.size() == 2 && ast.get(0).asText().equals("abs") && isDifference(ast.get(1)); }

    private static boolean isNumber(JsonNode ast, double value) { return ast.isNumber() && ast.asDouble() == value; }

    /** An equation tree in ordinary notation: a*(b + c), sqrt(x), if(c > d, a, b). */
    public static String text(JsonNode ast) {
        if (ast.isNumber() && ast.asDouble() == Math.PI) return "pi";
        if (ast.isNumber() || ast.isTextual()) return ast.asText();
        if (!ast.isArray() || ast.isEmpty()) return "?";
        String op = ast.get(0).asText();
        if (op.equals("neg") && ast.size() == 2) return "-" + within(ast.get(1), 3, false);
        if (INFIX.containsKey(op) && ast.size() == 3)
            return within(ast.get(1), RANK.get(op), op.equals("pow")) + INFIX.get(op) + within(ast.get(2), RANK.get(op), !op.equals("add") && !op.equals("mul"));
        if (op.equals("if") && ast.size() == 4) return "if(" + condition(ast.get(1)) + ", " + text(ast.get(2)) + ", " + text(ast.get(3)) + ")";
        StringBuilder call = new StringBuilder(op).append("(");
        for (int i = 1; i < ast.size(); i++) call.append(i > 1 ? ", " : "").append(text(ast.get(i)));
        return call.append(")").toString();
    }

    /**
     * The plan as its author writes one: every equation in ordinary notation, and none of what the server worked out
     * from it but the field each observable is reported under. Whoever reads the model reads formulas, not the
     * solver's equation trees.
     */
    public static ObjectNode asWritten(JsonNode spec) {
        ObjectNode plan = com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.objectNode();
        for (String part : List.of(DURATION_SECONDS, "durationParameter", PARAMETERS, OBJECTS, "observables", MODEL))
            if (spec.has(part)) plan.set(part, spec.get(part).deepCopy());
        if (plan.path(MODEL).isObject()) rewriteModel((ObjectNode) plan.path(MODEL), FreeModel::notation);
        for (JsonNode object : plan.path(OBJECTS)) if (object.has(PRESENT)) ((ObjectNode) object).set(PRESENT, notation(object.get(PRESENT)));
        return plan;
    }

    private static JsonNode notation(JsonNode ast) {
        return ast.isArray() ? com.fasterxml.jackson.databind.node.TextNode.valueOf(text(ast)) : ast;
    }

    /** How tightly a node binds: its operator's rank, a negative number like a sign, anything else never needs brackets. */
    private static int rankOf(JsonNode ast) {
        if (ast.isArray() && !ast.isEmpty()) return RANK.getOrDefault(ast.get(0).asText(), 5);
        return ast.isNumber() && ast.asDouble() < 0 ? 0 : 5;
    }

    private static String within(JsonNode ast, int rank, boolean strict) {
        int own = rankOf(ast);
        return own < rank || strict && own == rank ? "(" + text(ast) + ")" : text(ast);
    }

    private static void mentioned(JsonNode ast, Set<String> into) {
        if (ast.isTextual()) into.add(ast.asText());
        else if (ast.isArray()) for (int i = 1; i < ast.size(); i++) mentioned(ast.get(i), into);
    }

    /** Every name the model's equations read. */
    public static Set<String> namesRead(JsonNode spec) {
        Set<String> names = new LinkedHashSet<>();
        for (JsonNode quantity : spec.path(MODEL).path(QUANTITIES)) names.addAll(readsOf(quantity));
        // the finish line a run stops at is read as well
        for (JsonNode end : spec.path(MODEL).path("until")) mentioned(end.path(VALUE), names);
        return names;
    }

    /** Every name one quantity's equations read. */
    public static Set<String> readsOf(JsonNode quantity) {
        Set<String> names = new LinkedHashSet<>();
        for (String side : List.of(VALUE, INITIAL, "rate")) mentioned(quantity.path(side), names);
        for (JsonNode jump : quantity.path(JUMPS)) for (String side : List.of("when", "to")) mentioned(jump.path(side), names);
        return names;
    }

    private static LawChecks.Symbol constant(String id, JsonNode source, String unit, double value, int count) {
        double[] values = new double[count];
        java.util.Arrays.fill(values, value);
        return new LawChecks.Symbol(id, source.path(LABEL).asText(), unit, attributes(source), values, true);
    }

    private static Map<String, String> attributes(JsonNode source) {
        Map<String, String> attributes = new LinkedHashMap<>();
        for (String attribute : ATTRIBUTES) if (source.hasNonNull(attribute) && !source.path(attribute).asText().isBlank()) attributes.put(attribute, source.path(attribute).asText());
        // attributes a strand adds for its own laws (the branch of a circuit, the medium of a wave…)
        source.fields().forEachRemaining(field -> { if (field.getKey().startsWith("in") && field.getValue().isTextual() && !field.getValue().asText().isBlank()) attributes.putIfAbsent(field.getKey(), field.getValue().asText()); });
        attributes.putIfAbsent("role", OTHER_ROLE);
        return attributes;
    }

    private static String name(String name, Set<String> names) {
        require(name.matches("[A-Za-z_]\\w{0,63}") && !name.equals("t"), "Tên không hợp lệ (chữ, số, gạch dưới; không dùng t): " + name);
        require(names.add(name), "Tên bị trùng giữa thanh trượt, hằng số và đại lượng: " + name);
        return name;
    }

    private static void require(boolean condition, String message) {
        if (!condition) throw ApiException.unprocessable(message);
    }
}
