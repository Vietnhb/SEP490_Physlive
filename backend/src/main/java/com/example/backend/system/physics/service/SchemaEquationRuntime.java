package com.example.backend.system.physics.service;

import com.example.backend.exception.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.ToDoubleFunction;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import static com.example.backend.system.physics.model.SpecKeys.CANONICAL_INPUTS;
import static com.example.backend.system.physics.model.SpecKeys.CLOSED_FORM;
import static com.example.backend.system.physics.model.SpecKeys.DURATION_SECONDS;
import static com.example.backend.system.physics.model.SpecKeys.EXECUTION;
import static com.example.backend.system.physics.model.SpecKeys.EXPECTED_OUTPUTS;
import static com.example.backend.system.physics.model.SpecKeys.INITIAL;
import static com.example.backend.system.physics.model.SpecKeys.INVARIANTS;
import static com.example.backend.system.physics.model.SpecKeys.JUMPS;
import static com.example.backend.system.physics.model.SpecKeys.OUTPUTS;
import static com.example.backend.system.physics.model.SpecKeys.RATES;
import static com.example.backend.system.physics.model.SpecKeys.STATUS;
import static com.example.backend.system.physics.model.SpecKeys.UNTIL;
import static com.example.backend.system.physics.model.SpecKeys.VALIDATION;
import static com.example.backend.system.physics.model.SpecKeys.VALUE;
import static com.example.backend.system.physics.model.SpecKeys.VALUES;

/**
 * Interprets bounded arithmetic ASTs from approved schemas; no scene or topic-specific branches.
 *
 * All participants of a plan advance together in one integration, so an input written
 * "&lt;participantId&gt;.&lt;outputKey&gt;" reads that participant's result at the current instant. A participant may
 * end when a watched result crosses a value ("until") and another may start at that moment ("after"), which is
 * how a description with several stages or a stopping condition is computed from the same approved laws.
 */
@Service
public class SchemaEquationRuntime {
    private static final String END_CONDITION_MESSAGE = "Điều kiện kết thúc của ";
    private static final String FLAGGED = "FLAGGED";
    private static final String OP_ATAN2 = "atan2";
    private static final String OP_FLOOR = "floor";
    private static final String OP_LATCHED = "latched";
    private static final String NOT_FINITE = "Phương trình trả về giá trị không xác định hoặc vô hạn";
    private final ObjectMapper json;
    private final double defaultStep;
    private final double maxDuration;
    private final int maxSamples;
    private final int maxParticipants;
    private final int maxDepth;
    private final int maxNodes;
    private final Map<String, Map<String, Double>> unitDimensions = new LinkedHashMap<>();
    /** Every spelling of a unit → its canonical spelling and the factor that converts a value to it. */
    private final Map<String, String> canonicalUnit = new LinkedHashMap<>();
    private final Map<String, Double> unitFactor = new LinkedHashMap<>();

    public SchemaEquationRuntime(ObjectMapper json,
            @Value("${physlive.simulation.runtime.default-step-seconds}") double defaultStep,
            @Value("${physlive.simulation.runtime.max-duration-seconds}") double maxDuration,
            @Value("${physlive.simulation.runtime.max-samples}") int maxSamples,
            @Value("${physlive.simulation.runtime.max-participants}") int maxParticipants,
            @Value("${physlive.simulation.runtime.max-equation-depth}") int maxDepth,
            @Value("${physlive.simulation.runtime.max-equation-nodes}") int maxNodes) {
        this.json = json;
        this.defaultStep = defaultStep;
        this.maxDuration = maxDuration;
        this.maxSamples = maxSamples;
        this.maxParticipants = maxParticipants;
        this.maxDepth = maxDepth;
        this.maxNodes = maxNodes;
        try (var input = new ClassPathResource("units/catalog.json").getInputStream()) {
            for (JsonNode unit : json.readTree(input)) {
                Map<String, Double> dimension = new LinkedHashMap<>();
                unit.path("dimensions").fields().forEachRemaining(field -> dimension.put(field.getKey(), field.getValue().asDouble()));
                String canonical = unit.path("canonical").asText();
                double factor = unit.path("factor").asDouble();
                unitDimensions.putIfAbsent(canonical, dimension);
                canonicalUnit.putIfAbsent(canonical, canonical);
                unitFactor.putIfAbsent(canonical, 1.0);
                for (JsonNode alias : unit.path("aliases")) {
                    unitDimensions.putIfAbsent(alias.asText(), dimension);
                    canonicalUnit.putIfAbsent(alias.asText(), canonical);
                    unitFactor.putIfAbsent(alias.asText(), factor);
                }
            }
        } catch (java.io.IOException ex) { throw new IllegalStateException("Unit dimensions are unavailable", ex); }
    }

    // ---------------------------------------------------------------- units

    /** True when both spellings measure the same quantity in the unit catalog (m and cm; rad and deg). */
    public boolean sameQuantity(String a, String b) {
        return canonicalUnit.getOrDefault(a, a).equals(canonicalUnit.getOrDefault(b, b));
    }

    /** A value written in one unit, expressed in another unit of the same quantity. */
    public double convert(double value, String from, String to) {
        return value * unitFactor.getOrDefault(from, 1.0) / unitFactor.getOrDefault(to, 1.0);
    }

    /** Whether a number is what turns some unit of the catalog into SI. */
    boolean isFactor(double number) {
        return unitFactor.values().stream().anyMatch(factor -> Math.abs(factor / number - 1) < 1e-3);
    }

    /** The unit the catalog computes in for the quantity this spelling measures (cm → m, km/h → m/s); null when unknown. */
    public String canonical(String unit) {
        return canonicalUnit.get(unit);
    }

    /** Every unit the catalog computes in, with the spellings in which a value of that quantity may be written. */
    public Map<String, List<String>> unitSpellings() {
        Map<String, List<String>> all = new LinkedHashMap<>();
        canonicalUnit.forEach((spelling, canonical) -> {
            List<String> list = all.computeIfAbsent(canonical, unit -> new ArrayList<>(List.of(unit)));
            if (!list.contains(spelling)) list.add(spelling);
        });
        return all;
    }


    // ---------------------------------------------------------------- what a law allows

    /**
     * Inputs of a law that may follow a value changing during the run. The reviewer declares it per input
     * ("timeVarying": true); the declaration is honoured only when no result or rate that uses the input also
     * uses elapsed time, because such an expression is a solution for a constant input, not a law at an instant.
     */
    public Set<String> changingInputs(JsonNode capability) {
        JsonNode math = capability.path(EXECUTION).path("math");
        Set<String> inputs = new LinkedHashSet<>(); // NOSONAR: read by symbols() in the loop below, inside a lambda
        Set<String> declared = new LinkedHashSet<>();
        Set<String> states = new HashSet<>();
        Set<String> clocks = new HashSet<>(Set.of("t"));
        for (JsonNode input : capability.path(CANONICAL_INPUTS)) {
            inputs.add(input.path("key").asText());
            if (input.path("timeVarying").asBoolean(false)) declared.add(input.path("key").asText());
        }
        math.path(INITIAL).fieldNames().forEachRemaining(states::add);
        math.path(RATES).fields().forEachRemaining(rate -> { if (rate.getValue().isNumber() && rate.getValue().asDouble() != 0) clocks.add(rate.getKey()); });
        for (String phase : List.of(OUTPUTS, RATES)) {
            JsonNode expressions = math.path(phase);
            expressions.fields().forEachRemaining(expression -> {
                Set<String> symbols = new HashSet<>();
                symbols(expression.getValue(), expressions, states, inputs, new HashSet<>(Set.of(expression.getKey())), symbols, 0);
                if (symbols.stream().anyMatch(clocks::contains)) declared.removeAll(symbols);
            });
        }
        return declared;
    }

    private void symbols(JsonNode ast, JsonNode expressions, Set<String> states, Set<String> inputs, Set<String> seen,
            Set<String> into, int depth) {
        require(depth <= maxDepth * 4, "Cấu trúc phương trình vượt quá giới hạn xử lý");
        if (ast.isTextual()) {
            String name = ast.asText();
            if (!states.contains(name) && !inputs.contains(name) && expressions.has(name) && seen.add(name))
                symbols(expressions.get(name), expressions, states, inputs, seen, into, depth + 1);
            else into.add(name);
        } else if (ast.isArray()) for (int i = 1; i < ast.size(); i++) symbols(ast.get(i), expressions, states, inputs, seen, into, depth + 1);
    }

    // ---------------------------------------------------------------- the plan, bound to laws

    /** When a participant ends: the watched result passes the value in the given direction. */
    private record Until(String sourceId, String key, boolean rising, double value) { }

    /**
     * One participant: its law, the inputs that are numbers, the inputs that read another participant's result
     * (with the factor between the two units), and its place in the sequence of stages.
     */
    private record Bound(String id, JsonNode capability, Map<String, Double> constants, Map<String, String> references,
            Map<String, Double> referenceFactor, Set<String> changing, String after, Until until) {
        JsonNode math() { return capability.path(EXECUTION).path("math"); }
        double absTolerance() { return capability.path(VALIDATION).path("absoluteTolerance").asDouble(0); }
        double relTolerance() { return capability.path(VALIDATION).path("relativeTolerance").asDouble(0); }
        /** The same law on its own, every input fixed to a number. */
        Bound alone(Map<String, Double> inputs) { return new Bound(id, capability, inputs, Map.of(), Map.of(), Set.of(), null, null); }
    }

    private static JsonNode output(JsonNode capability, String key) {
        for (JsonNode candidate : capability.path(OUTPUTS)) if (candidate.path("key").asText().equals(key)) return candidate;
        return null;
    }

    private static final int MIN_STEPS = 200;
    private static final int MAX_BASE_STEPS = 1000;
    private static final int MAX_EVENTS_PER_STEP = 64;
    private static final int EVENT_BISECTIONS = 60;

    public ObjectNode compute(JsonNode definition, JsonNode spec, JsonNode overrides) {
        Map<String, Double> parameters = new LinkedHashMap<>();
        Map<String, String> parameterUnits = new LinkedHashMap<>();
        for (JsonNode parameter : spec.path("parameters")) readParameter(parameter, overrides, parameters, parameterUnits);
        overrides.fieldNames().forEachRemaining(name -> require(parameters.containsKey(name), "Tham số không xác định: " + name));
        double duration = spec.path(DURATION_SECONDS).asDouble(Double.NaN);
        if (spec.hasNonNull("durationParameter")) duration = durationFromSlider(spec, duration, parameters, parameterUnits);
        require(Double.isFinite(duration) && duration > 0 && duration <= maxDuration, "Thời lượng mô phỏng không hợp lệ");
        List<Bound> bindings = bind(definition, spec, parameters, parameterUnits);
        // Physical time scales range from milliseconds (AC, RC) to years (decay, orbits).
        // Start from a presentation-friendly resolution and refine (h -> h/2) only while
        // the reference / refinement checks fail, within the configured sample budget.
        int budgetSteps = Math.max(0, (maxSamples / Math.max(1, bindings.size()) - 1) / 2);
        // the default step's count, kept within [MIN_STEPS, MAX_BASE_STEPS] and the budget (lower bound <= upper bound
        // since MIN_STEPS <= MAX_BASE_STEPS)
        int steps = (int) Math.clamp(Math.ceil(duration / defaultStep), Math.min(MIN_STEPS, budgetSteps), Math.min(budgetSteps, MAX_BASE_STEPS));
        require(steps > 0 && (long) (steps * 2 + 1) * Math.max(1, bindings.size()) <= maxSamples,
                "Dữ liệu diễn tiến vượt quá giới hạn số mẫu. Vui lòng giảm thời lượng mô phỏng");
        boolean coverage = spec.path("physicsCoverage").asText().equals("COMPLETE");
        ObjectNode result = null;
        ApiException refused = null;
        while (true) {
            // a step too long for a fast change can run away beyond any number: a shorter one may still follow it
            try { result = run(coverage, bindings, duration, steps); }
            catch (ApiException undefined) { refused = refused == null ? undefined : refused; }
            boolean unsettled = result == null || FLAGGED.equals(result.path(VALIDATION).path(STATUS).asText());
            if (!unsettled || steps * 2L > budgetSteps) break;
            steps *= 2;
        }
        if (result == null) throw refused;
        // A result that swings faster than the samples can follow would be drawn as a false, jagged curve
        // whatever the law is; sample it finer while the budget allows.
        // (not for a large group whose members each switch at their own instant: its totals are staircases at any step)
        boolean staircase = bindings.stream().anyMatch(SchemaEquationRuntime::staircase);
        while (!staircase && (underSampled(result.path("solverTimeline").path("frames")) || missedSwings(bindings, duration, steps, result.path("solverTimeline").path("frames"))) && steps * 2L <= Math.min(budgetSteps, MAX_DETAIL_STEPS)) {
            steps *= 2;
            result = run(coverage, bindings, duration, steps);
        }
        return result;
    }

    private static final int MAX_DETAIL_STEPS = 4096;

    /** A slider's value (or the teacher's override) within its range, under a name used once. */
    private static void readParameter(JsonNode parameter, JsonNode overrides, Map<String, Double> parameters, Map<String, String> parameterUnits) {
        String name = parameter.path("name").asText();
        double value = overrides.has(name) ? overrides.path(name).asDouble(Double.NaN)
                : parameter.path(VALUE).asDouble(Double.NaN);
        require(!name.isBlank() && !parameters.containsKey(name) && Double.isFinite(value), "Tham số không hợp lệ");
        require(value >= parameter.path("min").asDouble(-Double.MAX_VALUE)
                && value <= parameter.path("max").asDouble(Double.MAX_VALUE), "Tham số nằm ngoài phạm vi cho phép: " + name);
        parameters.put(name, value);
        parameterUnits.put(name, parameter.path("unit").asText());
    }

    /** The run lasts as long as its duration slider says; the slider must start at the stated duration, in a time unit. */
    private double durationFromSlider(JsonNode spec, double duration, Map<String, Double> parameters, Map<String, String> parameterUnits) {
        String key = spec.path("durationParameter").asText();
        require(parameters.containsKey(key), "Tham số thời gian không xác định");
        for (JsonNode parameter : spec.path("parameters")) {
            if (!parameter.path("name").asText().equals(key)) continue;
            String unit = parameter.path("unit").asText();
            require(sameQuantity(unit, "s") && close(convert(parameter.path(VALUE).asDouble(), unit, "s"), duration),
                    "Tham số thời gian phải khớp thời lượng ban đầu và dùng đơn vị thời gian");
        }
        return convert(parameters.get(key), parameterUnits.get(key), "s");
    }

    /** A large group whose members each switch at their own instant: its totals are staircases at any step. */
    private static boolean staircase(Bound bound) {
        List<JsonNode> conditions = new ArrayList<>();
        bound.math().path(OUTPUTS).forEach(equation -> collectConditions(equation, conditions));
        return conditions.size() > MAX_LOCATED_CONDITIONS;
    }

    /**
     * True when the samples keep step with an oscillation (one sample each whole period of a carrier wave) and so show
     * it as something slow or still: samples taken at another spacing do not lie on the curve through these.
     */
    private boolean missedSwings(List<Bound> bindings, double duration, int steps, JsonNode frames) {
        if (frames.size() < 5 || bindings.stream().noneMatch(bound -> swings(bound.math()))) return false;
        Trajectory other = integrate(bindings, duration, steps + (int) (0.382 * steps) + 1);
        for (Bound bound : bindings) {
            List<Map<String, Double>> samples = other.outputs.get(bound.id);
            for (String key : samples.get(0).keySet()) if (offTheCurve(frames, bound.id + "." + key, key, samples, other.times)) return true;
        }
        return false;
    }

    private static boolean swings(JsonNode ast) {
        if (ast.isTextual()) return ast.asText().equals("sin") || ast.asText().equals("cos");
        for (JsonNode part : ast) if (swings(part)) return true;
        return false;
    }

    private static boolean offTheCurve(JsonNode frames, String name, String key, List<Map<String, Double>> samples, List<Double> times) {
        double min = Double.POSITIVE_INFINITY;
        double max = Double.NEGATIVE_INFINITY;
        for (Map<String, Double> sample : samples) { min = Math.min(min, sample.get(key)); max = Math.max(max, sample.get(key)); }
        double range = max - min;
        boolean moves = range > 1e-9 * Math.max(Math.abs(min), Math.abs(max));
        if (!moves) return false;
        int off = 0;
        int at = 1;
        for (int i = 0; i < samples.size(); i++) {
            double t = times.get(i);
            while (at < frames.size() - 1 && frames.get(at).path("t").asDouble() < t) at++;
            double from = frames.get(at - 1).path("t").asDouble();
            double to = frames.get(at).path("t").asDouble();
            double before = frames.get(at - 1).path(VALUES).path(name).asDouble();
            double after = frames.get(at).path(VALUES).path(name).asDouble();
            double line = to > from ? before + (after - before) * (t - from) / (to - from) : after;
            if (Math.abs(samples.get(i).get(key) - line) > 0.25 * range) off++;
        }
        return off > 0.08 * samples.size();
    }

    /**
     * True when straight lines between the samples misrepresent some result: at more than a few of its samples
     * the value is far (against that result's whole range) from the line joining its two neighbours. A single
     * jump or kink touches only a few samples and does not count.
     */
    static boolean underSampled(JsonNode frames) {
        int count = frames.size();
        if (count < 5) return false;
        var keys = frames.get(0).path(VALUES).fieldNames();
        while (keys.hasNext()) {
            if (underSampled(frames, keys.next())) return true;
        }
        return false;
    }

    private static boolean underSampled(JsonNode frames, String key) {
        int count = frames.size();
        double min = Double.POSITIVE_INFINITY;
        double max = Double.NEGATIVE_INFINITY;
        for (JsonNode frame : frames) {
            double value = frame.path(VALUES).path(key).asDouble();
            min = Math.min(min, value);
            max = Math.max(max, value);
        }
        double range = max - min;
        double flat = 1e-9 * Math.max(Math.abs(min), Math.abs(max));
        // a result that does not move (or is undefined: NaN compares false) cannot be drawn wrongly
        boolean moves = range > flat;
        if (!moves) return false;
        int off = 0;
        for (int i = 1; i < count - 1; i++) {
            if (offTheLine(frames, key, i, range)) off++;
        }
        return off > 0.08 * (count - 2);
    }

    /** Whether the sample lies far from the straight line joining its two neighbours. */
    private static boolean offTheLine(JsonNode frames, String key, int i, double range) {
        double before = frames.get(i - 1).path("t").asDouble();
        double here = frames.get(i).path("t").asDouble();
        double after = frames.get(i + 1).path("t").asDouble();
        boolean spanned = after > before;
        if (!spanned) return false;
        double a = frames.get(i - 1).path(VALUES).path(key).asDouble();
        double b = frames.get(i + 1).path(VALUES).path(key).asDouble();
        double line = a + (b - a) * (here - before) / (after - before);
        return Math.abs(frames.get(i).path(VALUES).path(key).asDouble() - line) > 0.02 * range;
    }

    private static boolean close(double a, double b) {
        return Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));
    }

    private List<Bound> bind(JsonNode definition, JsonNode spec, Map<String, Double> parameters, Map<String, String> parameterUnits) {
        Map<String, JsonNode> models = new LinkedHashMap<>();
        Map<String, JsonNode> capabilities = new LinkedHashMap<>();
        for (JsonNode model : spec.path("physicsModels")) {
            String id = model.path("id").asText();
            require(!id.isBlank() && models.put(id, model) == null, "Định danh mô hình bị trùng hoặc bị thiếu");
            require(models.size() <= maxParticipants, "Số lượng vật thể vượt quá giới hạn cho phép");
            JsonNode capability = capabilityOf(definition, model);
            require(capability != null && capability.path(EXECUTION).path("math").isObject(),
                    "Chức năng chưa có hệ phương trình thực thi được phê duyệt");
            checkDimensions(capability);
            capabilities.put(id, capability);
        }
        List<Bound> bindings = new ArrayList<>();
        for (JsonNode model : models.values()) {
            String id = model.path("id").asText();
            JsonNode capability = capabilities.get(id);
            Inputs inputs = inputs(model, capability, parameters, parameterUnits, models.keySet(), capabilities);
            String after = model.path("after").asText("");
            if (!after.isEmpty()) {
                require(models.containsKey(after) && !after.equals(id), "Giai đoạn đứng trước không xác định: " + after
                        + " (id hiện có: " + String.join(", ", models.keySet()) + ")");
                require(models.get(after).path(UNTIL).isObject(), "Vật " + id + " bắt đầu sau " + after
                        + " nên " + after + " phải có điều kiện kết thúc (until)");
            }
            Until until = model.path(UNTIL).isObject() ? until(model, parameters, parameterUnits, models.keySet(), capabilities) : null;
            bindings.add(new Bound(id, capability, inputs.constants(), inputs.references(), inputs.factors(), changingInputs(capability),
                    after.isEmpty() ? null : after, until));
        }
        for (Bound bound : bindings) {
            Set<String> chain = new HashSet<>();
            for (String at = bound.id; at != null; at = bindings.get(indexOf(bindings, at)).after)
                require(chain.add(at), "Các giai đoạn nối tiếp nhau theo vòng tròn: " + bound.id);
        }
        return bindings;
    }

    /** The topic's capability a model names; the last one listed where several share its id, null for none. */
    private static JsonNode capabilityOf(JsonNode definition, JsonNode model) {
        JsonNode capability = null;
        for (JsonNode candidate : definition.path("capabilities")) {
            if (candidate.path("capabilityId").asText().equals(model.path("capabilityId").asText())) capability = candidate;
        }
        return capability;
    }

    /** The inputs of one model: fixed values, and results of other models read with a unit factor. */
    private record Inputs(Map<String, Double> constants, Map<String, Double> factors, Map<String, String> references) {}

    private Inputs inputs(JsonNode model, JsonNode capability, Map<String, Double> parameters, Map<String, String> parameterUnits,
            Set<String> ids, Map<String, JsonNode> capabilities) {
        Inputs inputs = new Inputs(new LinkedHashMap<>(), new LinkedHashMap<>(), new LinkedHashMap<>());
        for (JsonNode input : capability.path(CANONICAL_INPUTS)) {
            String key = input.path("key").asText();
            String unit = input.path("unit").asText();
            JsonNode binding = model.path("inputs").path(key);
            if (binding.isTextual() && !parameters.containsKey(binding.asText())) {
                JsonNode source = source(binding.asText(), ids, capabilities);
                require(sameQuantity(source.path("unit").asText(), unit), "Đầu vào phải sử dụng đơn vị SI chuẩn: " + key
                        + " cần đơn vị " + unit + ", kết quả " + binding.asText() + " có đơn vị " + source.path("unit").asText());
                inputs.references().put(key, binding.asText());
                inputs.factors().put(key, convert(1, source.path("unit").asText(), unit));
            } else {
                double value = inputValue(input, binding, parameters, parameterUnits);
                require(Double.isFinite(value), "Thiếu đầu vào chuẩn: " + key);
                require(value >= input.path("min").asDouble(-Double.MAX_VALUE)
                        && value <= input.path("max").asDouble(Double.MAX_VALUE), "Giá trị nằm ngoài miền tính toán của bộ giải: " + key);
                inputs.constants().put(key, value);
            }
        }
        return inputs;
    }

    /** A fixed input: a slider converted to the input's unit, a number written in place, or the input's default. */
    private double inputValue(JsonNode input, JsonNode binding, Map<String, Double> parameters, Map<String, String> parameterUnits) {
        String key = input.path("key").asText();
        String unit = input.path("unit").asText();
        if (!binding.isTextual()) return binding.isNumber() ? binding.asDouble() : input.path("defaultValue").asDouble(Double.NaN);
        String parameterUnit = parameterUnits.get(binding.asText());
        require(sameQuantity(parameterUnit, unit), "Đầu vào phải sử dụng đơn vị SI chuẩn: " + key + " cần đơn vị "
                + unit + ", tham số " + binding.asText() + " đang dùng " + parameterUnit);
        return convert(parameters.get(binding.asText()), parameterUnit, unit);
    }

    /** Where a model's phase ends: a result of the run crossing a value, rising or falling. */
    private Until until(JsonNode model, Map<String, Double> parameters, Map<String, String> parameterUnits,
            Set<String> ids, Map<String, JsonNode> capabilities) {
        String id = model.path("id").asText();
        JsonNode rule = model.path(UNTIL);
        String field = rule.path("field").asText();
        String direction = rule.path("direction").asText();
        JsonNode watched = source(field, ids, capabilities);
        require(direction.equals("rising") || direction.equals("falling"),
                END_CONDITION_MESSAGE + id + " cần direction là rising hoặc falling");
        double value;
        if (rule.path(VALUE).isTextual()) {
            String name = rule.path(VALUE).asText();
            require(parameters.containsKey(name), "Tham số không xác định: " + name);
            require(sameQuantity(parameterUnits.get(name), watched.path("unit").asText()), END_CONDITION_MESSAGE + id
                    + ": tham số " + name + " phải cùng loại đơn vị với " + field + " (" + watched.path("unit").asText() + ")");
            value = convert(parameters.get(name), parameterUnits.get(name), watched.path("unit").asText());
        } else {
            value = rule.path(VALUE).asDouble(Double.NaN);
        }
        require(Double.isFinite(value), END_CONDITION_MESSAGE + id + " thiếu giá trị");
        int dot = field.lastIndexOf('.');
        return new Until(field.substring(0, dot), field.substring(dot + 1), direction.equals("rising"), value);
    }

    private static int indexOf(List<Bound> bindings, String id) {
        for (int i = 0; i < bindings.size(); i++) if (bindings.get(i).id.equals(id)) return i;
        return -1;
    }

    /** The declared result "&lt;participantId&gt;.&lt;outputKey&gt;" (or "&lt;participantId&gt;.t", the time since that participant started). */
    private JsonNode source(String reference, Set<String> ids, Map<String, JsonNode> capabilities) {
        int dot = reference.lastIndexOf('.');
        String id = dot > 0 ? reference.substring(0, dot) : "";
        String key = reference.substring(dot + 1);
        require(ids.contains(id), "Tham số đầu vào không xác định: " + reference
                + " (dùng tên một tham số, hoặc id của vật khác, dấu chấm và tên đầu ra; id hiện có: " + String.join(", ", ids) + ")");
        if (key.equals("t")) return json.createObjectNode().put("key", "t").put("unit", "s");
        JsonNode output = output(capabilities.get(id), key);
        List<String> available = new ArrayList<>();
        for (JsonNode candidate : capabilities.get(id).path(OUTPUTS)) available.add(candidate.path("key").asText());
        require(output != null, "Tham số đầu vào không xác định: " + reference + " (đầu ra của " + id + ": " + String.join(", ", available) + ")");
        return output;
    }

    // ---------------------------------------------------------------- integration of the whole plan

    /** What one integration produced: values on the uniform grid, the instants where a stage changed, and when each participant ran. */
    private static final class Trajectory {
        final List<Double> times = new ArrayList<>();
        /** per participant: grid index → results (null while it has not started). */
        final Map<String, List<Map<String, Double>>> outputs = new LinkedHashMap<>();
        /** per participant: grid index → rates and inputs at that instant (null unless running). */
        final Map<String, List<Map<String, Double>>> rates = new LinkedHashMap<>();
        final Map<String, List<Map<String, Double>>> inputs = new LinkedHashMap<>();
        final Map<String, Double> start = new LinkedHashMap<>();
        final Map<String, Double> end = new LinkedHashMap<>();
        final Map<String, Map<String, Double>> startInputs = new LinkedHashMap<>();
        final Map<String, Map<String, Double>> startOutputs = new LinkedHashMap<>();
        /** Instants between grid points where a participant ended: time → every participant's results. */
        final List<Map.Entry<Double, Map<String, Map<String, Double>>>> events = new ArrayList<>();
        /** Instants at which a condition inside an equation changed side, so the equations changed form there. */
        final List<Double> switches = new ArrayList<>();
        final List<Map.Entry<Double, List<String>>> jumped = new ArrayList<>();
        double endTime;
    }

    /** The plan at one instant: who is running with which state, who has ended with which final results. */
    private static final String AT_PARTICIPANT = " (đối tượng ";

    private final class Simulation {
        final List<Bound> bounds;
        final Map<String, Bound> byId = new LinkedHashMap<>();
        Map<String, Map<String, Double>> states = new LinkedHashMap<>();
        final Map<String, Map<String, Double>> finished = new LinkedHashMap<>();
        final Map<String, Double> started = new LinkedHashMap<>();
        double time;
        /** What is already worked out at this instant: participant, phase, name. */
        private final Map<String, Map<String, Map<String, Double>>> memo = new HashMap<>();
        private final Set<String> resolving = new LinkedHashSet<>();

        Simulation(List<Bound> bounds) {
            this.bounds = bounds;
            bounds.forEach(bound -> byId.put(bound.id, bound));
        }

        void at(Map<String, Map<String, Double>> states, double time) {
            this.states = states;
            this.time = time;
            forget();
        }

        private void forget() { memo.values().forEach(phases -> phases.values().forEach(Map::clear)); }

        boolean running(String id) { return states.containsKey(id); }

        double localTime(String id) { return running(id) ? time - started.get(id) : 0; }

        /** A named expression of one participant, evaluated once per instant; expressions that need each other in a circle are rejected. */
        double named(Bound bound, String phase, String key) {
            Map<String, Double> worked = memo.computeIfAbsent(bound.id, id -> new HashMap<>()).computeIfAbsent(phase, name -> new HashMap<>());
            Double known = worked.get(key);
            if (known != null) return known;
            String slot = phase + "\u0000" + bound.id + "\u0000" + key;
            JsonNode expressions = bound.math().path(phase);
            require(expressions.has(key), "Đại lượng trong phương trình không xác định: " + key);
            require(resolving.add(slot) && resolving.size() <= maxDepth * 8, "Các phương trình phụ thuộc vòng hoặc vượt quá độ sâu cho phép");
            double value;
            try {
                value = evaluate(expressions.get(key), scope(bound, phase), 0, new int[]{0});
            } catch (ApiException error) {
                // Say which participant and quantity failed, so the plan (or a slider range) can be corrected.
                if (error.getMessage().contains(AT_PARTICIPANT)) throw error;
                throw ApiException.unprocessable(error.getMessage() + AT_PARTICIPANT + bound.id + ", đại lượng " + key + ")");
            }
            resolving.remove(slot);
            worked.put(key, value);
            return value;
        }

        double symbol(Bound bound, String phase, String name) {
            if (name.equals("t")) return localTime(bound.id);
            if (!phase.equals(INITIAL)) {
                if (running(bound.id)) { Double state = states.get(bound.id).get(name); if (state != null) return state; }
                else if (bound.math().path(INITIAL).has(name)) return named(bound, INITIAL, name);
            }
            if (bound.constants.containsKey(name)) return bound.constants.get(name);
            if (bound.references.containsKey(name)) return input(bound, name);
            // A rate or a starting value may be written with a named result of the same law (a net force, an acceleration).
            JsonNode math = bound.math();
            return named(bound, math.path(phase).has(name) || !math.path(OUTPUTS).has(name) ? phase : OUTPUTS, name);
        }

        double input(Bound bound, String key) {
            String reference = bound.references.get(key);
            int dot = reference.lastIndexOf('.');
            return result(reference.substring(0, dot), reference.substring(dot + 1)) * bound.referenceFactor.get(key);
        }

        /** A participant's result now: its final value once it has ended, the value it will start from before it starts. */
        double result(String id, String key) {
            if (key.equals("t")) return finished.containsKey(id) ? finished.get(id).get("t") : localTime(id);
            if (finished.containsKey(id)) return finished.get(id).get(key);
            return named(byId.get(id), OUTPUTS, key);
        }

        Map<String, Double> results(Bound bound) {
            if (finished.containsKey(bound.id)) return finished.get(bound.id);
            Map<String, Double> values = new LinkedHashMap<>();
            bound.math().path(OUTPUTS).fieldNames().forEachRemaining(key -> values.put(key, named(bound, OUTPUTS, key)));
            return values;
        }

        Map<String, Double> inputs(Bound bound) {
            Map<String, Double> values = new LinkedHashMap<>(bound.constants);
            bound.references.keySet().forEach(key -> values.put(key, input(bound, key)));
            return values;
        }

        Map<String, Double> rates(Bound bound) {
            Map<String, Double> values = new LinkedHashMap<>();
            bound.math().path(RATES).fieldNames().forEachRemaining(key -> values.put(key, named(bound, RATES, key)));
            return values;
        }

        void start(Bound bound) {
            Map<String, Double> state = new LinkedHashMap<>();
            bound.math().path(INITIAL).fieldNames().forEachRemaining(key -> state.put(key, named(bound, INITIAL, key)));
            require(!state.isEmpty(), "Hệ phương trình chưa có trạng thái ban đầu");
            Map<String, Map<String, Double>> next = new LinkedHashMap<>(states);
            next.put(bound.id, state);
            started.put(bound.id, time);
            at(next, time);
            for (JsonNode node : conditions.computeIfAbsent(bound.id, id -> located(bound)))
                if (node.get(0).asText().equals(OP_LATCHED) && holds(bound, node.get(1)))
                    notYetLeft.computeIfAbsent(bound.id, id -> new java.util.IdentityHashMap<>()).put(node.get(1), 1);
            forget();
        }

        private boolean holds(Bound bound, JsonNode condition) {
            try { return evaluate(condition, scope(bound, OUTPUTS), 0, new int[]{0}) > 0; }
            catch (ApiException undefined) { return false; }
        }

        void finish(Bound bound) {
            Map<String, Double> last = new LinkedHashMap<>(results(bound));
            last.put("t", localTime(bound.id));
            Map<String, Map<String, Double>> next = new LinkedHashMap<>(states);
            next.remove(bound.id);
            finished.put(bound.id, last);
            at(next, time);
        }

        /** How far the watched result is from the value that ends this participant; it ends when this reaches zero from the positive side. */
        double distance(Bound bound) {
            double value = result(bound.until.sourceId, bound.until.key) - bound.until.value;
            return bound.until.rising ? -value : value;
        }

        private final Map<String, List<JsonNode>> conditions = new LinkedHashMap<>();
        /**
         * While a step is taken, every condition ("if", "sign") keeps the side it had when the step began, so all
         * stages of the step integrate one smooth form of the equations; null evaluates conditions as they are.
         */
        Map<String, java.util.IdentityHashMap<JsonNode, Integer>> lock;
        final Map<String, java.util.IdentityHashMap<JsonNode, Integer>> latched = new LinkedHashMap<>();
        private static final java.util.IdentityHashMap<JsonNode, Integer> NONE = new java.util.IdentityHashMap<>();
        /**
         * Ends that already hold when their participant begins (a speed that is to fall to almost nothing, of a body let
         * go from rest). An end is a crossing: such a condition counts only after it has once ceased to hold.
         */
        final Map<String, java.util.IdentityHashMap<JsonNode, Integer>> notYetLeft = new LinkedHashMap<>();

        /** Names and locked conditions of one participant, for evaluating its equations. */
        Scope scope(Bound bound, String phase) {
            return new Scope() {
                public double applyAsDouble(String name) { return symbol(bound, phase, name); }
                public Integer side(JsonNode condition) {
                    if (latched.getOrDefault(bound.id, NONE).containsKey(condition)) return 1;
                    if (notYetLeft.getOrDefault(bound.id, NONE).containsKey(condition)) return 0;
                    return lock == null || !lock.containsKey(bound.id) ? null : lock.get(bound.id).get(condition);
                }
            };
        }

        /** Which side every condition of the running participants is on at this instant: "if" 1 or 0, "sign" -1, 0 or 1. */
        Map<String, java.util.IdentityHashMap<JsonNode, Integer>> sides() {
            Map<String, java.util.IdentityHashMap<JsonNode, Integer>> all = new LinkedHashMap<>();
            for (Bound bound : bounds) {
                if (!running(bound.id)) continue;
                java.util.IdentityHashMap<JsonNode, Integer> own = new java.util.IdentityHashMap<>();
                for (JsonNode node : conditions.computeIfAbsent(bound.id, id -> located(bound))) {
                    double value;
                    try { value = evaluate(node.get(1), scope(bound, OUTPUTS), 0, new int[]{0}); }
                    catch (ApiException undefined) { value = Double.NaN; }
                    boolean ahead = notYetLeft.getOrDefault(bound.id, NONE).containsKey(node.get(1));
                    boolean on = value > 0 && !ahead || latched.getOrDefault(bound.id, NONE).containsKey(node.get(1));
                    own.put(node.get(1), sideOf(node.get(0).asText(), value, on));
                }
                all.put(bound.id, own);
            }
            return all;
        }

        final Map<String, List<JsonNode>> loose = new LinkedHashMap<>();

        /**
         * The conditions whose change of side is located in time. All of them, as a rule. A model with very many
         * conditions that only shape what is reported (one per member of a large group) locates those that the
         * motion, an end or a jump depends on; the others are read as they are and marked at the next sample.
         */
        List<JsonNode> located(Bound bound) {
            List<JsonNode> all = new ArrayList<>();
            for (String phase : List.of(RATES, OUTPUTS)) bound.math().path(phase).forEach(equation -> collectConditions(equation, all));
            bound.math().path(JUMPS).forEach(list -> list.forEach(pair -> collectConditions(pair.get(0), all)));
            if (all.size() <= MAX_LOCATED_CONDITIONS) return all;
            List<JsonNode> needed = conditionsReached(bound, startingPoints(bound));
            List<JsonNode> rest = new ArrayList<>();
            for (JsonNode node : all) if (needed.stream().noneMatch(known -> known == node)) { if (node.get(0).asText().equals(OP_LATCHED)) needed.add(node); else rest.add(node); }
            loose.put(bound.id, rest);
            return needed;
        }

        /** What the motion depends on: the rates, the jumps, and the results other stages end on. */
        private java.util.ArrayDeque<JsonNode> startingPoints(Bound bound) {
            java.util.ArrayDeque<JsonNode> open = new java.util.ArrayDeque<>();
            bound.math().path(RATES).forEach(open::add);
            bound.math().path(JUMPS).forEach(list -> list.forEach(pair -> { open.add(pair.get(0)); open.add(pair.get(1)); }));
            for (Bound other : bounds) {
                if (other.until != null && other.until.sourceId.equals(bound.id) && bound.math().path(OUTPUTS).has(other.until.key))
                    open.add(bound.math().path(OUTPUTS).get(other.until.key));
            }
            return open;
        }

        /** The conditions in those expressions and in every result they read, each result followed once. */
        private List<JsonNode> conditionsReached(Bound bound, java.util.ArrayDeque<JsonNode> open) {
            List<JsonNode> needed = new ArrayList<>();
            Set<String> seen = new HashSet<>();
            JsonNode outputs = bound.math().path(OUTPUTS);
            while (!open.isEmpty()) {
                JsonNode ast = open.pop();
                collectConditions(ast, needed);
                Set<String> names = new LinkedHashSet<>();
                names(ast, names);
                for (String name : names) if (seen.add(name) && outputs.has(name)) open.add(outputs.get(name));
            }
            return needed;
        }

        /** The sides of the conditions that are not located, as one comparable value. */
        List<Integer> looseSides() {
            List<Integer> sides = new ArrayList<>();
            for (Bound bound : bounds) for (JsonNode node : loose.getOrDefault(bound.id, List.of())) {
                if (!running(bound.id)) { sides.add(0); continue; }
                double value;
                try { value = evaluate(node.get(1), scope(bound, OUTPUTS), 0, new int[]{0}); } catch (ApiException undefined) { value = Double.NaN; }
                sides.add(sideOf(node.get(0).asText(), value, value > 0));
            }
            return sides;
        }

        /**
         * A jump: at the instant its condition comes to hold, a state takes a new value, worked out from the values
         * just before (a ball that bounces, two bodies that collide, a piece that leaves another).
         */
        List<String> jump(Map<String, java.util.IdentityHashMap<JsonNode, Integer>> held) {
            List<String> hit = new ArrayList<>();
            Map<String, Map<String, Double>> next = new LinkedHashMap<>(states);
            boolean any = false;
            for (Bound bound : bounds) {
                if (!running(bound.id) || held == null || !held.containsKey(bound.id)) continue;
                var jumps = bound.math().path(JUMPS).fields();
                while (jumps.hasNext()) {
                    var entry = jumps.next();
                    Double value = jumpValue(bound, entry.getKey(), entry.getValue(), held.get(bound.id));
                    if (value == null) continue;
                    if (next.get(bound.id) == states.get(bound.id)) next.put(bound.id, new LinkedHashMap<>(states.get(bound.id)));
                    next.get(bound.id).put(entry.getKey(), value);
                    any = true;
                    hit.add(entry.getKey());
                }
            }
            if (any) at(next, time);
            return hit;
        }

        /** The new value of the first jump whose condition has just come to hold: it was off when held, and holds now. */
        private Double jumpValue(Bound bound, String key, JsonNode pairs, java.util.IdentityHashMap<JsonNode, Integer> wasHeld) {
            for (JsonNode pair : pairs) {
                JsonNode condition = pair.get(0).get(1);
                Integer was = wasHeld.get(condition);
                boolean comesToHold = was != null && was == 0 && evaluate(condition, scope(bound, OUTPUTS), 0, new int[]{0}) > 0;
                if (comesToHold) {
                    double value = evaluate(pair.get(1), scope(bound, OUTPUTS), 0, new int[]{0});
                    require(Double.isFinite(value), "Bước nhảy của " + key + " cho giá trị không xác định");
                    return value;
                }
            }
            return null;
        }

        /** Holds every condition on the side it is on now (true), or lets conditions evaluate as they are (false). */
        void hold(boolean on) {
            lock = null;
            forget();
            if (on) {
                for (Bound bound : bounds)
                    if (running(bound.id) && notYetLeft.containsKey(bound.id)) notYetLeft.get(bound.id).keySet().removeIf(condition -> !holds(bound, condition));
                forget();
                lock = sides();
                // "latched" remembers: once its condition has held at an instant the run has reached, it holds for good
                for (Bound bound : bounds) {
                    for (JsonNode node : conditions.getOrDefault(bound.id, List.of())) {
                        if (node.get(0).asText().equals(OP_LATCHED) && lock.containsKey(bound.id) && lock.get(bound.id).get(node.get(1)) == 1)
                            latched.computeIfAbsent(bound.id, id -> new java.util.IdentityHashMap<>()).put(node.get(1), 1);
                    }
                }
                forget();
            }
        }

        /** True when a running participant's condition is on another side than the lock holds it. */
        boolean switched() {
            Map<String, java.util.IdentityHashMap<JsonNode, Integer>> now = sides();
            for (var entry : now.entrySet()) {
                var held = lock == null ? null : lock.get(entry.getKey());
                if (held == null) continue;
                for (var side : entry.getValue().entrySet()) if (!side.getValue().equals(held.get(side.getKey()))) return true;
            }
            return false;
        }

        Map<String, Map<String, Double>> derivative(Map<String, Map<String, Double>> at, double t) {
            at(at, t);
            Map<String, Map<String, Double>> all = new LinkedHashMap<>();
            for (String id : at.keySet()) all.put(id, rates(byId.get(id)));
            return all;
        }

        Map<String, Map<String, Double>> advance(Map<String, Map<String, Double>> from, Map<String, Map<String, Double>> slope, double h) {
            Map<String, Map<String, Double>> all = new LinkedHashMap<>();
            from.forEach((id, state) -> {
                Map<String, Double> next = new LinkedHashMap<>();
                state.forEach((key, value) -> {
                    require(slope.get(id).containsKey(key), "Thiếu đạo hàm của trạng thái: " + key);
                    next.put(key, value + h * slope.get(id).get(key));
                });
                all.put(id, next);
            });
            return all;
        }

        /** One classical Runge–Kutta step of every running participant together. */
        Map<String, Map<String, Double>> step(Map<String, Map<String, Double>> from, double t, double h,
                Map<String, Map<String, Double>> k1) {
            Map<String, Map<String, Double>> k2 = derivative(advance(from, k1, h / 2), t + h / 2);
            Map<String, Map<String, Double>> k3 = derivative(advance(from, k2, h / 2), t + h / 2);
            Map<String, Map<String, Double>> k4 = derivative(advance(from, k3, h), t + h);
            Map<String, Map<String, Double>> all = new LinkedHashMap<>();
            from.forEach((id, state) -> {
                Map<String, Double> next = new LinkedHashMap<>();
                for (Map.Entry<String, Double> current : state.entrySet()) {
                    String key = current.getKey();
                    require(k1.get(id).containsKey(key) && k2.get(id).containsKey(key) && k3.get(id).containsKey(key)
                            && k4.get(id).containsKey(key), "Thiếu đạo hàm của trạng thái: " + key);
                    double value = current.getValue() + h / 6 * (k1.get(id).get(key) + 2 * k2.get(id).get(key)
                            + 2 * k3.get(id).get(key) + k4.get(id).get(key));
                    require(Double.isFinite(value), "Bộ giải trả về giá trị không xác định hoặc vô hạn");
                    next.put(key, value);
                }
                all.put(id, next);
            });
            return all;
        }
    }

    /** A name lookup that can also hold a condition on one side while a step is taken. */
    private interface Scope extends ToDoubleFunction<String> {
        Integer side(JsonNode condition);
    }

    private static final int MAX_LOCATED_CONDITIONS = 48;

    private static void names(JsonNode ast, Set<String> into) {
        if (ast.isTextual()) into.add(ast.asText());
        else if (ast.isArray()) for (int i = 1; i < ast.size(); i++) names(ast.get(i), into);
    }

    private static void collectConditions(JsonNode ast, List<JsonNode> into) {
        if (!ast.isArray() || ast.isEmpty()) return;
        String op = ast.get(0).asText();
        if ((op.equals("if") || op.equals("sign") || op.equals(OP_LATCHED)) && ast.size() > 1 && into.stream().noneMatch(known -> known == ast)) into.add(ast);
        for (int i = 1; i < ast.size(); i++) collectConditions(ast.get(i), into);
    }

    /**
     * The same equations with every part that cannot change during the run already worked out (a decay instant drawn
     * for each of a thousand nuclei), so that it is not worked out again at every instant. Conditions stay conditions.
     */
    private Bound withFixedPartsWorkedOut(Bound bound) {
        if (!(bound.math() instanceof ObjectNode written)) return bound;
        FixedParts fixed = new FixedParts(bound);
        ObjectNode math = json.createObjectNode().setAll(written);
        for (String phase : List.of(RATES, OUTPUTS)) {
            if (!written.path(phase).isObject()) continue;
            ObjectNode equations = math.putObject(phase);
            written.path(phase).fields().forEachRemaining(equation -> equations.set(equation.getKey(), fixed.fold(equation.getValue())));
        }
        ObjectNode execution = json.createObjectNode().setAll((ObjectNode) bound.capability.path(EXECUTION));
        ObjectNode capability = json.createObjectNode().setAll((ObjectNode) bound.capability);
        capability.set(EXECUTION, execution.set("math", math));
        return new Bound(bound.id, capability, bound.constants, bound.references, bound.referenceFactor, bound.changing, bound.after, bound.until);
    }

    /** What in one participant's equations is the same number throughout a run. */
    private final class FixedParts {
        private final Bound bound;
        /** The number a result keeps, or null for one that may change (also while it is being looked at). */
        private final Map<String, Double> results = new HashMap<>();

        FixedParts(Bound bound) { this.bound = bound; }

        private Double valueOf(String name) {
            JsonNode math = bound.math();
            if (name.equals("t") || math.path(INITIAL).has(name) || math.path(RATES).has(name)) return null;
            if (bound.constants.containsKey(name)) return bound.constants.get(name);
            if (bound.references.containsKey(name) || !math.path(OUTPUTS).has(name)) return null;
            if (!results.containsKey(name)) {
                results.put(name, null);
                JsonNode folded = fold(math.path(OUTPUTS).get(name));
                if (folded.isNumber()) results.put(name, folded.asDouble());
            }
            return results.get(name);
        }

        JsonNode fold(JsonNode ast) {
            if (ast.isTextual()) {
                Double value = valueOf(ast.asText());
                return value == null ? ast : json.getNodeFactory().numberNode(value);
            }
            if (!ast.isArray() || ast.size() < 2) return ast;
            var folded = json.createArrayNode().add(ast.get(0));
            boolean numbers = true;
            for (int i = 1; i < ast.size(); i++) {
                JsonNode part = fold(ast.get(i));
                numbers &= part.isNumber();
                folded.add(part);
            }
            String op = ast.get(0).asText();
            if (!numbers || op.equals("if") || op.equals("sign") || op.equals(OP_LATCHED)) return folded;
            // what has no value is left as written: it is refused, or never needed, when the run gets there
            try { return json.getNodeFactory().numberNode(evaluate(folded, name -> Double.NaN, 0, new int[]{0})); }
            catch (ApiException undefined) { return ast; }
        }
    }

    private Trajectory integrate(List<Bound> plan, double duration, int steps) {
        List<Bound> bounds = plan.stream().map(this::withFixedPartsWorkedOut).toList();
        Simulation sim = new Simulation(bounds);
        Trajectory out = new Trajectory();
        for (Bound bound : bounds) {
            out.outputs.put(bound.id, new ArrayList<>());
            out.rates.put(bound.id, new ArrayList<>());
            out.inputs.put(bound.id, new ArrayList<>());
        }
        sim.at(new LinkedHashMap<>(), 0);
        for (Bound bound : bounds) if (bound.after == null) begin(sim, out, bound);
        double h = duration / steps;
        boolean over = false;
        List<Integer> looseBefore = null;
        for (int i = 0; i <= steps && !over; i++) {
            double t = duration * i / steps;
            Map<String, Map<String, Double>> state = sim.states;
            Map<String, Map<String, Double>> k1 = null;
            if (i < steps) k1 = sim.derivative(state, t); else sim.at(state, t);
            out.times.add(t);
            if (!sim.loose.isEmpty()) looseBefore = recordLooseSwitch(sim, out, looseBefore, t);
            recordSample(sim, out, k1);
            out.endTime = t;
            if (i == steps) break;
            over = advance(sim, out, state, t, k1, h, duration * (i + 1) / steps);
            sim.hold(false);
        }
        // before it starts, a participant shows the state it will start from
        sim.at(sim.states, out.endTime);
        for (Bound bound : bounds) fillBeforeStart(sim, out, bound);
        return out;
    }

    /** A condition that is not located changes side between two samples: the equations change form there. */
    private static List<Integer> recordLooseSwitch(Simulation sim, Trajectory out, List<Integer> looseBefore, double t) {
        List<Integer> sides = sim.looseSides();
        if (looseBefore != null && !sides.equals(looseBefore)) out.switches.add(t);
        return sides;
    }

    /** Every participant's results, rates and inputs at this sample (null where it is not running, or not yet started). */
    private static void recordSample(Simulation sim, Trajectory out, Map<String, Map<String, Double>> k1) {
        for (Bound bound : sim.bounds) {
            boolean running = sim.running(bound.id);
            out.outputs.get(bound.id).add(running || sim.finished.containsKey(bound.id) ? sim.results(bound) : null);
            out.rates.get(bound.id).add(running && k1 != null ? k1.get(bound.id) : null);
            out.inputs.get(bound.id).add(running ? sim.inputs(bound) : null);
        }
    }

    /**
     * Steps from one sample to the next, stopping at every stage end or condition change inside the interval;
     * true when no participant is left running.
     */
    private boolean advance(Simulation sim, Trajectory out, Map<String, Map<String, Double>> start, double from,
                            Map<String, Map<String, Double>> slope, double h, double end) {
        Map<String, Map<String, Double>> state = start;
        Map<String, Map<String, Double>> k1 = slope;
        double t = from;
        double remaining = h;
        sim.hold(true);
        if (sim.conditions.values().stream().anyMatch(list -> !list.isEmpty())) k1 = sim.derivative(state, t);
        for (int events = 0; ; events++) {
            Map<String, Double> before = new LinkedHashMap<>();
            for (Bound bound : sim.bounds) if (bound.until != null && sim.running(bound.id)) before.put(bound.id, sim.distance(bound));
            Map<String, Map<String, Double>> next = sim.step(state, t, remaining, k1);
            sim.at(next, t + remaining);
            List<Bound> ending = crossed(sim, sim.bounds, before);
            if (ending.isEmpty() && !sim.switched()) return false;
            require(events < MAX_EVENTS_PER_STEP, "Trong một bước tính có quá nhiều lần kết thúc giai đoạn hoặc đổi điều kiện (if, sign) liên tiếp. "
                    + "Một điều kiện đổi qua lại liên tục thường là vật đã dừng lại mà phương trình vẫn coi là đang chuyển động: hãy kết thúc bằng until, hoặc viết riêng trạng thái đứng yên");
            locateEvent(sim, state, t, remaining, k1, before);
            passEvent(sim, out, before);
            if (sim.states.isEmpty()) return true;
            t = sim.time;
            remaining = end - t;
            state = sim.states;
            if (remaining <= 0) return false;
            k1 = sim.derivative(state, t);
        }
    }

    /** The earliest instant in this step at which a stage reaches its end value, or a condition changes side. */
    private void locateEvent(Simulation sim, Map<String, Map<String, Double>> state, double t, double remaining,
                             Map<String, Map<String, Double>> k1, Map<String, Double> before) {
        double low = 0;
        double high = remaining;
        for (int cut = 0; cut < EVENT_BISECTIONS && high - low > Math.ulp(t + high); cut++) {
            double middle = (low + high) / 2;
            sim.at(sim.step(state, t, middle, k1), t + middle);
            if (crossed(sim, sim.bounds, before).isEmpty() && !sim.switched()) low = middle; else high = middle;
        }
        sim.at(sim.step(state, t, high, k1), t + high);
    }

    /** Just past the change: jumps apply, stages that reached their end finish and their followers begin. */
    private void passEvent(Simulation sim, Trajectory out, Map<String, Double> before) {
        // just past the change the conditions are read as they are: a result that jumps there may end a stage
        var held = sim.lock;
        sim.hold(false);
        List<String> hit = sim.jump(held);
        if (!hit.isEmpty()) out.jumped.add(Map.entry(sim.time, hit));
        List<Bound> ended = crossed(sim, sim.bounds, before);
        if (ended.isEmpty()) out.switches.add(sim.time);
        for (Bound bound : ended) {
            sim.finish(bound);
            out.end.put(bound.id, sim.time);
            for (Bound follower : sim.bounds) if (bound.id.equals(follower.after)) begin(sim, out, follower);
        }
        // from here the equations run in the form the conditions have just past the change
        sim.hold(true);
        Map<String, Map<String, Double>> snapshot = new LinkedHashMap<>();
        for (Bound bound : sim.bounds) if (sim.running(bound.id) || sim.finished.containsKey(bound.id)) snapshot.put(bound.id, sim.results(bound));
        out.events.add(Map.entry(sim.time, snapshot));
        out.endTime = sim.time;
    }

    /** Before it starts, a participant shows the state it will start from. */
    private static void fillBeforeStart(Simulation sim, Trajectory out, Bound bound) {
        Map<String, Double> first = out.startOutputs.containsKey(bound.id) ? out.startOutputs.get(bound.id) : sim.results(bound);
        List<Map<String, Double>> series = out.outputs.get(bound.id);
        for (int i = 0; i < series.size(); i++) if (series.get(i) == null) series.set(i, first);
        for (var event : out.events) event.getValue().putIfAbsent(bound.id, first);
    }

    private void begin(Simulation sim, Trajectory out, Bound bound) {
        sim.start(bound);
        out.start.put(bound.id, sim.time);
        out.startInputs.put(bound.id, sim.inputs(bound));
        out.startOutputs.put(bound.id, sim.results(bound));
    }

    private List<Bound> crossed(Simulation sim, List<Bound> bounds, Map<String, Double> before) {
        List<Bound> ending = new ArrayList<>();
        for (Bound bound : bounds)
            if (before.containsKey(bound.id) && sim.running(bound.id) && before.get(bound.id) > 0 && sim.distance(bound) <= 0) ending.add(bound);
        return ending;
    }

    // ---------------------------------------------------------------- verification and the timeline

    private ObjectNode run(boolean coverage, List<Bound> bindings, double duration, int steps) {
        ObjectNode result = json.createObjectNode();
        ObjectNode validation = result.putObject(VALIDATION);
        var flags = validation.putArray("flags");
        Verdict verdict = new Verdict(validation, !bindings.isEmpty());
        validation.put("solverVersion", "schema-ast-rk4/1.0");
        validation.put("formulaSource", "APPROVED_TOPIC_SCHEMA");
        validation.put("verificationScope", "Các đại lượng chuẩn đã được liên kết; các giả định vẫn được hiển thị để kiểm tra");
        Runs runs = new Runs(integrate(bindings, duration, steps), integrate(bindings, duration, steps * 2), bindings, duration, steps);
        for (Bound bound : bindings) verify(bound, runs, verdict);
        boolean staged = bindings.stream().anyMatch(bound -> bound.after != null || bound.until != null);
        timeline(result.putObject("solverTimeline"), runs.coarse(), bindings, staged ? runs.coarse().endTime : duration, staged);
        String status;
        if (!verdict.passed) status = FLAGGED;
        else if (!coverage || !verdict.numericalEvidence) status = "VISUAL_ONLY_UNVERIFIED";
        else if (verdict.allReference) status = "VERIFIED_ANALYTICAL";
        else status = "VERIFIED_NUMERICAL";
        if (!coverage) flags.add("Một phần nội dung vật lý chưa được liên kết với phương trình thực thi đã phê duyệt.");
        if (!verdict.numericalEvidence && !bindings.isEmpty()) flags.add("Minh chứng tính toán số chưa đầy đủ.");
        if (!verdict.passed) flags.add("Kết quả đối chiếu hoặc kiểm tra đại lượng bảo toàn không đạt; mô phỏng chưa được xác minh.");
        validation.put(STATUS, status);
        validation.put("executionMethod", bindings.isEmpty() ? "VISUAL_ONLY" : "NUMERICAL");
        validation.put("solverMethod", "RK4");
        validation.put("verificationMethod", verdict.allReference ? "CLOSED_FORM_CHECKPOINTS" : "STEP_REFINEMENT_AND_INVARIANTS");
        validation.put("absoluteError", verdict.absoluteError);
        validation.put("relativeError", verdict.relativeError);
        validation.put("maxOdeResidual", verdict.maxResidual);
        validation.put("benchmarkSummary", "Đã kiểm tra " + verdict.benchmarksChecked + " liên kết kiểm chuẩn được phê duyệt");
        if (verdict.allReference) validation.put("referenceSolverVersion", "schema-ast-closed-form/1.0");
        return result;
    }

    /** The run at the chosen step and at half of it, with what it was computed for. */
    private record Runs(Trajectory coarse, Trajectory fine, List<Bound> bindings, double duration, int steps) { }

    /** What the verification of one run has found so far. */
    private static final class Verdict {
        boolean passed = true;
        boolean allReference;
        boolean numericalEvidence;
        double absoluteError;
        double relativeError;
        double maxResidual;
        int benchmarksChecked;
        final com.fasterxml.jackson.databind.node.ArrayNode assumptions;
        final com.fasterxml.jackson.databind.node.ArrayNode evidence;
        final ObjectNode invariants;

        Verdict(ObjectNode validation, boolean anyBinding) {
            assumptions = validation.putArray("assumptions");
            evidence = validation.putArray("convergenceEvidence");
            invariants = validation.putObject("invariantResults");
            allReference = anyBinding;
            numericalEvidence = anyBinding;
        }
    }

    /** One participant's part of the run, and how it is judged. */
    private record Checked(Bound bound, double absTolerance, double relTolerance, Map<String, Double> startInputs, double start,
                           Map<String, Double> size, boolean byRefinement, boolean hasReference, boolean driven, int first, int last) { }

    private void verify(Bound bound, Runs runs, Verdict verdict) {
        Trajectory coarse = runs.coarse();
        JsonNode math = bound.math();
        double absTolerance = bound.capability.path(VALIDATION).path("absoluteTolerance").asDouble(Double.NaN);
        double relTolerance = bound.capability.path(VALIDATION).path("relativeTolerance").asDouble(Double.NaN);
        require(Double.isFinite(absTolerance) && absTolerance >= 0 && Double.isFinite(relTolerance) && relTolerance >= 0,
                "Mô hình cần có sai số cho phép để kiểm định");
        List<Map<String, Double>> samples = coarse.outputs.get(bound.id);
        List<Map<String, Double>> liveInputs = coarse.inputs.get(bound.id);
        // A law with no reference solution may ask to be judged by step refinement alone, each result against
        // its own size over the run (a result that passes through zero has no size of its own there).
        boolean byRefinement = bound.capability.path(VALIDATION).path("strategy").asText().equals("step_refinement");
        Map<String, Double> size = byRefinement ? refinementSizes(bound, runs.fine().outputs.get(bound.id)) : new LinkedHashMap<>();
        Map<String, Double> startInputs = coarse.startInputs.get(bound.id);
        double start = coarse.start.getOrDefault(bound.id, Double.NaN);
        int[] span = liveSpan(liveInputs, samples.size());
        int first = span[0];
        int last = span[1];
        boolean driven = driven(bound, runs.bindings(), liveInputs, startInputs, first, last);
        boolean hasReference = math.path(CLOSED_FORM).isObject() && !math.path(CLOSED_FORM).isEmpty() && !driven;
        verdict.allReference &= hasReference;
        // a run that goes on where the finer one has ended has not settled, however well the common part agrees
        verdict.passed &= Math.abs(coarse.endTime - runs.fine().endTime) <= 2 * runs.duration() / runs.steps();
        Checked checked = new Checked(bound, absTolerance, relTolerance, startInputs, start, size, byRefinement, hasReference, driven, first, last);
        Map<String, Double> initialInvariants = new LinkedHashMap<>();
        for (int i = first; first >= 0 && i <= last; i++) {
            Map<String, Double> sample = samples.get(i);
            Map<String, Double> reference = hasReference ? evaluateMap(math.path(CLOSED_FORM), startInputs,
                    Map.of("t", coarse.times.get(i) - start)) : fineSample(runs.fine(), bound.id, i * 2);
            if (reference != null) compareReference(checked, sample, reference, verdict);
            if (!driven) checkInvariants(checked, i, sample, initialInvariants, verdict);
            checkResiduals(checked, i, runs, verdict);
        }
        int declaredBenchmarks = checkBenchmarks(checked, verdict);
        if (driven) verifyAlone(checked, runs, verdict);
        else recordEvidence(checked, declaredBenchmarks, runs.steps(), verdict);
        for (JsonNode assumption : bound.capability.path("assumptions")) verdict.assumptions.add(assumption.asText());
    }

    /** The first and last sample at which the participant runs; -1 for both when it never does. */
    private static int[] liveSpan(List<Map<String, Double>> liveInputs, int count) {
        int first = -1;
        int last = -1;
        for (int i = 0; i < count; i++) {
            if (liveInputs.get(i) == null) continue;
            if (first < 0) first = i;
            last = i;
        }
        return new int[]{first, last};
    }

    /** The law itself is checked on its own with the inputs it started from; the coupled run by halving the step. */
    private void verifyAlone(Checked checked, Runs runs, Verdict verdict) {
        Bound bound = checked.bound();
        int first = checked.first();
        int last = checked.last();
        double h = runs.duration() / runs.steps();
        String law = run(true, List.of(bound.alone(checked.startInputs())), Math.max(runs.coarse().times.get(last) - checked.start(), h), Math.max(4, last - first))
                .path(VALIDATION).path(STATUS).asText();
        verdict.passed &= !law.equals(FLAGGED);
        verdict.numericalEvidence &= law.startsWith("VERIFIED") && runs.steps() >= 4;
        verdict.evidence.add(bound.id + ": inputs change during the run; the law verified on its own (" + law
                + "), the coupled run by step refinement h -> h/2 over " + (last - first + 1) + " checkpoints");
    }

    private static void recordEvidence(Checked checked, int declaredBenchmarks, int steps, Verdict verdict) {
        JsonNode math = checked.bound().math();
        boolean hasInvariants = math.path(INVARIANTS).isObject() && !math.path(INVARIANTS).isEmpty();
        verdict.numericalEvidence &= checked.hasReference() || (hasInvariants && declaredBenchmarks > 0 && steps >= 4) || (checked.byRefinement() && steps >= 4);
        int first = checked.first();
        verdict.evidence.add(checked.bound().id + ": compared " + (first < 0 ? 0 : checked.last() - first + 1) + " checkpoints using "
                + (checked.hasReference() ? "independent approved closed-form AST" : "step refinement h -> h/2 and declared invariants"));
    }

    /**
     * Results of the same unit share one yardstick, so a sum that cancels to zero is still judged fairly. It is read from
     * the finer run: a coarse one that runs away would excuse its own errors.
     */
    private Map<String, Double> refinementSizes(Bound bound, List<Map<String, Double>> samples) {
        Map<String, Double> size = new LinkedHashMap<>();
        Map<String, Double> worth = new LinkedHashMap<>();
        Map<String, String> unitOf = new LinkedHashMap<>();
        for (JsonNode output : bound.capability.path(OUTPUTS)) unitOf.put(output.path("key").asText(), canonicalUnit.getOrDefault(output.path("unit").asText(), output.path("unit").asText()));
        for (Map<String, Double> sample : samples) {
            if (sample != null) sample.forEach((key, value) -> worth.merge(unitOf.getOrDefault(key, key), Math.abs(value), Math::max));
        }
        unitOf.forEach((key, unit) -> size.put(key, worth.getOrDefault(unit, 0.0)));
        return size;
    }

    /** An input that reads another participant either accepts a changing value or must stay what it was at the start. */
    private static boolean driven(Bound bound, List<Bound> bindings, List<Map<String, Double>> liveInputs, Map<String, Double> startInputs, int first, int last) {
        boolean driven = false;
        for (int i = first; first >= 0 && i <= last; i++) for (String key : bound.references.keySet()) {
            double value = liveInputs.get(i).get(key);
            double initial = startInputs.get(key);
            Bound source = bindings.get(indexOf(bindings, bound.references.get(key).substring(0, bound.references.get(key).lastIndexOf('.'))));
            if (Math.abs(value - initial) <= source.absTolerance() + source.relTolerance() * Math.abs(initial)) continue;
            require(bound.changing.contains(key), "Kết quả " + bound.references.get(key) + " thay đổi theo thời gian nên không dùng làm đầu vào "
                    + key + " của " + bound.id + " được: định luật này chỉ đúng khi " + key + " không đổi");
            driven = true;
        }
        return driven;
    }

    private static void compareReference(Checked checked, Map<String, Double> sample, Map<String, Double> reference, Verdict verdict) {
        double absTolerance = checked.absTolerance();
        for (Map.Entry<String, Double> output : sample.entrySet()) {
            String key = output.getKey();
            double value = output.getValue();
            require(reference.containsKey(key), "Dữ liệu đối chiếu thiếu đầu ra chuẩn: " + key);
            double error = Math.abs(value - reference.get(key));
            double scale = Math.max(Math.max(Math.abs(value), Math.abs(reference.get(key))), checked.size().getOrDefault(key, 0.0));
            verdict.absoluteError = Math.max(verdict.absoluteError, error);
            verdict.relativeError = Math.max(verdict.relativeError, error / Math.max(scale, absTolerance > 0 ? absTolerance : Double.MIN_NORMAL));
            verdict.passed &= error <= absTolerance + checked.relTolerance() * scale;
        }
    }

    /** Each declared invariant keeps the value it had at the participant's first live sample. */
    private void checkInvariants(Checked checked, int i, Map<String, Double> sample, Map<String, Double> initialInvariants, Verdict verdict) {
        Map<String, Double> inv = evaluateMap(checked.bound().math().path(INVARIANTS), checked.startInputs(), sample);
        if (i == checked.first()) initialInvariants.putAll(inv);
        for (var invariant : inv.entrySet()) {
            double baseline = initialInvariants.get(invariant.getKey());
            boolean valid = Math.abs(invariant.getValue() - baseline) <= checked.absTolerance() + checked.relTolerance() * Math.abs(baseline);
            String name = checked.bound().id + "." + invariant.getKey();
            verdict.invariants.put(name, verdict.invariants.path(name).asBoolean(true) && valid);
            verdict.passed &= valid;
        }
    }

    /** Where the run is smooth, a five-point derivative of each state agrees with the rate the equations gave. */
    private static void checkResiduals(Checked checked, int i, Runs runs, Verdict verdict) {
        Trajectory coarse = runs.coarse();
        double stencilFrom = i >= 2 ? coarse.times.get(i - 2) : 0;
        double stencilTo = coarse.times.get(Math.min(i + 2, coarse.times.size() - 1));
        boolean smooth = coarse.switches.stream().noneMatch(at -> at >= stencilFrom && at <= stencilTo);
        // a participant that never started (start NaN) is not checked
        if (!smooth || checked.byRefinement() || i < checked.first() + 2 || i > checked.last() - 2
                || Double.isNaN(checked.start()) || coarse.times.get(i - 2) < checked.start()) return;
        List<Map<String, Double>> samples = coarse.outputs.get(checked.bound().id);
        Map<String, Double> sample = samples.get(i);
        for (var rate : coarse.rates.get(checked.bound().id).get(i).entrySet()) {
            String key = rate.getKey();
            require(sample.containsKey(key), "Kết quả bộ giải thiếu trạng thái phương trình vi phân: " + key);
            double derivative = (-samples.get(i + 2).get(key) + 8 * samples.get(i + 1).get(key)
                    - 8 * samples.get(i - 1).get(key) + samples.get(i - 2).get(key)) / (12 * runs.duration() / runs.steps());
            double residual = Math.abs(derivative - rate.getValue());
            verdict.maxResidual = Math.max(verdict.maxResidual, residual);
            verdict.passed &= residual <= checked.absTolerance() + checked.relTolerance() * Math.abs(rate.getValue());
        }
    }

    /** Runs each approved benchmark of the law on its own and compares the expected outputs; returns how many ran. */
    private int checkBenchmarks(Checked checked, Verdict verdict) {
        Bound bound = checked.bound();
        Map<String, Double> startInputs = checked.startInputs();
        int declaredBenchmarks = 0;
        for (JsonNode benchmark : bound.capability.path(VALIDATION).path("benchmarks")) {
            if (startInputs == null || !benchmark.path(EXPECTED_OUTPUTS).isObject() || benchmark.path(EXPECTED_OUTPUTS).isEmpty()) continue;
            Map<String, Double> benchmarkInputs = new LinkedHashMap<>(startInputs);
            benchmark.path("inputs").fields().forEachRemaining(field -> benchmarkInputs.put(field.getKey(), field.getValue().asDouble()));
            double benchmarkDuration = benchmark.path(DURATION_SECONDS).asDouble(1);
            require(benchmarkDuration > 0 && benchmarkDuration <= maxDuration, "Thời lượng kiểm chuẩn không hợp lệ");
            int benchmarkSteps = (int) Math.ceil(benchmarkDuration / defaultStep);
            require(benchmarkSteps <= maxSamples, "Số mẫu kiểm chuẩn vượt quá giới hạn");
            var benchmarkSamples = integrate(List.of(bound.alone(benchmarkInputs)), benchmarkDuration, benchmarkSteps).outputs.get(bound.id);
            Map<String, Double> end = benchmarkSamples.get(benchmarkSamples.size() - 1);
            var expected = benchmark.path(EXPECTED_OUTPUTS).fields();
            while (expected.hasNext()) {
                var field = expected.next();
                require(end.containsKey(field.getKey()), "Bài kiểm chuẩn tham chiếu đến đầu ra không xác định");
                double value = field.getValue().asDouble(Double.NaN);
                verdict.passed &= Double.isFinite(value) && Math.abs(end.get(field.getKey()) - value) <= checked.absTolerance() + checked.relTolerance() * Math.abs(value);
            }
            declaredBenchmarks++;
            verdict.benchmarksChecked++;
        }
        return declaredBenchmarks;
    }

    /** The frames (grid samples with the event instants between them), the breaks and jumps, and each stage's span. */
    private void timeline(ObjectNode timeline, Trajectory coarse, List<Bound> bindings, double duration, boolean staged) {
        timeline.put(DURATION_SECONDS, duration);
        writeFrames(timeline.putArray("frames"), coarse, bindings);
        if (!coarse.events.isEmpty()) breaksAndJumps(timeline, coarse);
        if (staged) writePhases(timeline.putObject("phases"), coarse, bindings);
    }

    /** The grid samples in time order, with each event instant between them (an event at a grid time is that sample). */
    private void writeFrames(com.fasterxml.jackson.databind.node.ArrayNode frames, Trajectory coarse, List<Bound> bindings) {
        Map<String, Map<String, Double>> noise = roundingNoise(coarse, bindings);
        int event = 0;
        for (int i = 0; i < coarse.times.size(); i++) {
            double t = coarse.times.get(i);
            for (; event < coarse.events.size() && coarse.events.get(event).getKey() < t; event++)
                frame(frames, coarse.events.get(event).getKey(), bindings, coarse.events.get(event).getValue(), noise);
            if (event < coarse.events.size() && coarse.events.get(event).getKey() == t) event++;
            Map<String, Map<String, Double>> values = new LinkedHashMap<>();
            for (Bound bound : bindings) values.put(bound.id, coarse.outputs.get(bound.id).get(i));
            frame(frames, t, bindings, values, noise);
        }
        for (; event < coarse.events.size(); event++) frame(frames, coarse.events.get(event).getKey(), bindings, coarse.events.get(event).getValue(), noise);
    }

    /**
     * What double arithmetic leaves where a result is zero: ice melting at 0 °C comes out as 8.6e-16 °C. Anything that
     * small beside the result's own size over the run is written as zero.
     */
    private static Map<String, Map<String, Double>> roundingNoise(Trajectory coarse, List<Bound> bindings) {
        Map<String, Map<String, Double>> noise = new LinkedHashMap<>();
        for (Bound bound : bindings) {
            Map<String, Double> own = noise.computeIfAbsent(bound.id, id -> new LinkedHashMap<>());
            for (Map<String, Double> sample : coarse.outputs.get(bound.id))
                if (sample != null) sample.forEach((key, value) -> { if (value != null) own.merge(key, 1e-13 * Math.abs(value), Math::max); });
        }
        return noise;
    }

    private static void writePhases(ObjectNode phases, Trajectory coarse, List<Bound> bindings) {
        for (Bound bound : bindings) {
            ObjectNode phase = phases.putObject(bound.id);
            if (coarse.start.containsKey(bound.id)) phase.put("start", coarse.start.get(bound.id)); else phase.putNull("start");
            if (coarse.end.containsKey(bound.id)) phase.put("end", coarse.end.get(bound.id)); else phase.putNull("end");
        }
    }

    /** Instants where the equations changed form or a stage ended: results may have a corner or a jump there. */
    private static void breaksAndJumps(ObjectNode timeline, Trajectory coarse) {
        var breaks = timeline.putArray("breaks");
        coarse.events.forEach(moment -> breaks.add(moment.getKey()));
        if (!coarse.jumped.isEmpty()) {
            var jumps = timeline.putArray(JUMPS);
            for (var moment : coarse.jumped) { var names = jumps.addObject().put("t", moment.getKey()).putArray("quantities"); moment.getValue().forEach(names::add); }
        }
    }

    private static Map<String, Double> fineSample(Trajectory fine, String id, int index) {
        List<Map<String, Double>> series = fine.outputs.get(id);
        return index < series.size() && fine.inputs.get(id).get(index) != null ? series.get(index) : null;
    }

    private void frame(com.fasterxml.jackson.databind.node.ArrayNode frames, double t, List<Bound> bindings,
            Map<String, Map<String, Double>> values, Map<String, Map<String, Double>> noise) {
        ObjectNode frame = frames.addObject();
        frame.put("t", t);
        ObjectNode fields = frame.putObject(VALUES);
        fields.put("t", t);
        for (Bound bound : bindings) {
            String prefix = bound.id + ".";
            values.get(bound.id).forEach((key, value) -> { if (!key.equals("t")) fields.put(prefix + key, value != null && Math.abs(value) <= noise.get(bound.id).getOrDefault(key, 0.0) ? 0.0 : value); });
        }
    }

    // ---------------------------------------------------------------- dimensions

    private void checkDimensions(JsonNode capability) {
        capability.path(EXECUTION).path("math").path(JUMPS).fields().forEachRemaining(entry ->
                entry.getValue().forEach(pair -> checkJump(capability, entry.getKey(), pair)));
        Map<String, Map<String, Double>> symbols = new LinkedHashMap<>();
        symbols.put("t", Map.of("T", 1.0));
        for (String group : List.of(CANONICAL_INPUTS, OUTPUTS)) for (JsonNode quantity : capability.path(group)) {
            String unit = quantity.path("unit").asText();
            require(unitDimensions.containsKey(unit), "Thứ nguyên đơn vị chuẩn không xác định: " + unit);
            symbols.put(quantity.path("key").asText(), unitDimensions.get(unit));
        }
        JsonNode math = capability.path(EXECUTION).path("math");
        List<String> wrong = new ArrayList<>();
        for (String phase : List.of(INITIAL, RATES, OUTPUTS, CLOSED_FORM, INVARIANTS))
            math.path(phase).fields().forEachRemaining(equation -> noting(wrong, () -> checkEquation(phase, equation.getKey(), equation.getValue(), symbols)));
        reportAll(wrong);
    }

    /** Takes a step of a check and notes what it objects to, so that the steps after it are still taken. */
    static void noting(List<String> wrong, Runnable step) {
        try { step.run(); } catch (ApiException objection) { wrong.add(objection.getMessage()); }
    }

    /** Everything that is wrong at once: whoever wrote it corrects it in one go instead of meeting the next slip each time. */
    static void reportAll(List<String> wrong) {
        if (!wrong.isEmpty()) throw ApiException.unprocessable(String.join(". ", wrong));
    }

    /** The value after a jump has the dimension of the quantity it replaces. */
    private void checkJump(JsonNode capability, String key, JsonNode pair) {
        Map<String, Map<String, Double>> known = new LinkedHashMap<>();
        known.put("t", Map.of("T", 1.0));
        for (String group : List.of(CANONICAL_INPUTS, OUTPUTS)) for (JsonNode quantity : capability.path(group)) known.put(quantity.path("key").asText(), unitDimensions.get(quantity.path("unit").asText()));
        try {
            dimension(pair.get(0), known, 0, new int[]{0});
            Map<String, Double> actual = dimension(pair.get(1), known, 0, new int[]{0});
            require(actual == null || actual.equals(known.get(key)), "Giá trị sau bước nhảy không cùng thứ nguyên với đại lượng");
        } catch (ApiException error) {
            throw ApiException.unprocessable(error.getMessage() + " (trong bước nhảy của " + key + ")");
        }
    }

    /** Both sides of an equation share a dimension; a rate is its state's dimension per second. */
    private void checkEquation(String phase, String key, JsonNode expression, Map<String, Map<String, Double>> symbols) {
        Map<String, Double> actual;
        try {
            actual = dimension(expression, symbols, 0, new int[]{0});
        } catch (ApiException error) {
            // say which equation, so its author can correct it
            throw ApiException.unprocessable(error.getMessage() + " (trong phương trình của " + key
                    + phaseNote(phase, ", tốc độ biến thiên", ", giá trị ban đầu") + ")");
        }
        if (phase.equals(INVARIANTS)) return;
        require(symbols.containsKey(key), "Đơn vị của trạng thái hoặc đầu ra chưa được khai báo: " + key);
        Map<String, Double> expected = symbols.get(key);
        if (phase.equals(RATES)) expected = combine(expected, Map.of("T", 1.0), -1);
        require(actual == null || actual.equals(expected), "Hai vế không cùng thứ nguyên trong phương trình của " + key
                + phaseNote(phase, " (tốc độ biến thiên phải có đơn vị của đại lượng chia cho giây)", " (giá trị ban đầu)")
                + ": đơn vị khai báo không khớp với biểu thức, cần [" + baseUnits(expected) + "] nhưng biểu thức cho [" + baseUnits(actual)
                + "]. Trong phương trình mọi giá trị đã ở đơn vị SI (kể cả thanh trượt ghi eV, km/h, độ…), nên không phương trình nào tự đổi đơn vị");
    }

    private static final Set<String> UNARY = Set.of("neg", "sin", "cos", "tan", "sqrt", "exp", "abs", "log", "asin", "acos", "atan", "sign", OP_FLOOR, OP_LATCHED);
    private static final Set<String> BINARY = Set.of("add", "sub", "mul", "div", "pow", "min", "max", OP_ATAN2, "mod");

    /** Operand count of an operator: one, two, or three for "if" (condition, value when positive, value otherwise). */
    private static int arity(String op) {
        if (UNARY.contains(op)) return 1;
        if (BINARY.contains(op)) return 2;
        if (op.equals("if")) return 3;
        throw ApiException.unprocessable("Phép toán số học không được hỗ trợ: " + op);
    }

    private Map<String, Double> dimension(JsonNode ast, Map<String, Map<String, Double>> symbols, int depth, int[] nodes) {
        require(depth <= maxDepth && ++nodes[0] <= maxNodes, "Phép kiểm tra thứ nguyên vượt quá giới hạn xử lý");
        if (ast.isNumber()) return ast.asDouble() == 0 ? null : Map.of();
        if (ast.isTextual()) { require(symbols.containsKey(ast.asText()), "Thứ nguyên đại lượng chưa được khai báo: " + ast.asText()); return symbols.get(ast.asText()); }
        require(ast.isArray() && ast.size() >= 2, "Cấu trúc phương trình không hợp lệ");
        String op = ast.path(0).asText();
        require(ast.size() == arity(op) + 1, "Cấu trúc phương trình không hợp lệ");
        Map<String, Double> a = dimension(ast.get(1), symbols, depth + 1, nodes);
        Map<String, Double> b = ast.size() > 2 ? dimension(ast.get(2), symbols, depth + 1, nodes) : Map.of();
        return switch (op) {
            case "add", "sub", "min", "max", "mod" -> {
                if (a != null && b != null && !a.equals(b)) throw ApiException.unprocessable("Không thể cộng các đại lượng khác thứ nguyên: " + measured(ast.get(1), a) + " với " + measured(ast.get(2), b));
                yield a == null ? b : a; }
            case "mul" -> a == null || b == null ? null : combine(a, b, 1);
            case "div" -> a == null ? null : combine(a, java.util.Objects.requireNonNullElse(b, Map.of()), -1);
            case "neg", "abs" -> a;
            case "sqrt", "pow" -> powerDimension(op.equals("sqrt") ? 0.5 : ast.path(2).asDouble(Double.NaN), a, b);
            case "sin", "cos", "tan", "exp", "log", "asin", "acos", "atan", OP_FLOOR -> {
                if (a != null && !a.isEmpty()) throw ApiException.unprocessable("Đầu vào hàm siêu việt phải không có thứ nguyên, góc dùng đơn vị radian: " + op + " nhận " + measured(ast.get(1), a));
                yield Map.of(); }
            case "sign", OP_LATCHED -> Map.of();
            case OP_ATAN2 -> { require(a == null || b == null || a.equals(b), "Hai thành phần của atan2 phải cùng thứ nguyên"); yield Map.of(); }
            case "if" -> branchDimension(b, dimension(ast.get(3), symbols, depth + 1, nodes));
            default -> throw ApiException.unprocessable("Phép toán thứ nguyên không xác định: " + op);
        };
    }

    /** A term with its unit, so that whoever wrote the equation sees which one is out of place. */
    private static String measured(JsonNode term, Map<String, Double> dimension) { return FreeModel.text(term) + " [" + baseUnits(dimension) + "]"; }

    private static final Map<String, String> BASE_UNITS = Map.of("M", "kg", "L", "m", "T", "s", "I", "A", "K", "K", "N", "mol");

    private static String baseUnits(Map<String, Double> dimension) {
        if (dimension == null || dimension.isEmpty()) return "số không có đơn vị";
        StringBuilder units = new StringBuilder();
        new java.util.TreeMap<>(dimension).forEach((base, power) -> units.append(units.isEmpty() ? "" : "·").append(BASE_UNITS.getOrDefault(base, base))
                .append(power == 1 ? "" : "^" + (power == Math.rint(power) ? String.valueOf(power.intValue()) : power)));
        return units.toString();
    }

    /** A power needs a constant exponent; each dimension is multiplied by it. */
    private static Map<String, Double> powerDimension(double exponent, Map<String, Double> a, Map<String, Double> b) {
        require(Double.isFinite(exponent) && (b == null || b.isEmpty()), "Số mũ thứ nguyên phải là hằng số");
        Map<String, Double> result = new LinkedHashMap<>();
        if (a != null) a.forEach((key, value) -> { if (value * exponent != 0) result.put(key, value * exponent); });
        return result;
    }

    private static Map<String, Double> branchDimension(Map<String, Double> positive, Map<String, Double> otherwise) {
        require(positive == null || otherwise == null || positive.equals(otherwise), "Hai nhánh của điều kiện phải cùng thứ nguyên");
        return positive == null ? otherwise : positive;
    }

    private Map<String, Double> combine(Map<String, Double> a, Map<String, Double> b, double sign) {
        Map<String, Double> result = new LinkedHashMap<>(a);
        b.forEach((key, value) -> result.merge(key, sign * value, Double::sum));
        result.entrySet().removeIf(entry -> entry.getValue() == 0);
        return result;
    }

    // ---------------------------------------------------------------- expressions

    /** A map of expressions over fixed inputs and a given state (closed forms, invariants). */
    private Map<String, Double> evaluateMap(JsonNode expressions, Map<String, Double> inputs, Map<String, Double> state) {
        Map<String, Double> result = new LinkedHashMap<>();
        List<String> resolving = new ArrayList<>();
        class Resolver implements ToDoubleFunction<String> {
            public double applyAsDouble(String key) {
                if (state.containsKey(key)) return state.get(key);
                if (inputs.containsKey(key)) return inputs.get(key);
                return evaluateKey(key);
            }
            double evaluateKey(String key) {
                if (result.containsKey(key)) return result.get(key);
                require(expressions.has(key), "Đại lượng trong phương trình không xác định: " + key);
                require(!resolving.contains(key) && resolving.size() < maxDepth, "Các phương trình phụ thuộc vòng hoặc vượt quá độ sâu cho phép");
                resolving.add(key);
                double value = evaluate(expressions.get(key), this, 0, new int[]{0});
                resolving.removeLast(); result.put(key, value); return value;
            }
        }
        Resolver resolver = new Resolver();
        expressions.fieldNames().forEachRemaining(resolver::evaluateKey);
        return result;
    }

    /** The value of one equation tree, its names read through the lookup. */
    public double value(JsonNode ast, ToDoubleFunction<String> lookup) {
        return evaluate(ast, lookup, 0, new int[]{0});
    }

    /** Which side of a condition a run is on: sign() keeps the sign of its value, other conditions are 1 when on, else 0. */
    private static int sideOf(String op, double value, boolean on) {
        if (op.equals("sign")) return (int) Math.signum(value);
        return on ? 1 : 0;
    }

    private double evaluate(JsonNode ast, ToDoubleFunction<String> lookup, int depth, int[] nodes) {
        require(depth <= maxDepth && ++nodes[0] <= maxNodes, "Cấu trúc phương trình vượt quá giới hạn xử lý");
        if (ast.isNumber()) return ast.asDouble();
        if (ast.isTextual()) return lookup.applyAsDouble(ast.asText());
        require(ast.isArray() && ast.size() >= 2, "Cấu trúc biểu thức số học không hợp lệ");
        String op = ast.path(0).asText();
        require(ast.size() == arity(op) + 1, "Số toán hạng trong biểu thức không hợp lệ");
        double a = evaluate(ast.get(1), lookup, depth + 1, nodes);
        // only the chosen branch of a condition is evaluated, so the other may be undefined there
        Integer held = (op.equals("if") || op.equals("sign") || op.equals(OP_LATCHED)) && lookup instanceof Scope scope ? scope.side(ast.get(1)) : null;
        if (op.equals("if")) {
            boolean positive = held != null ? held > 0 : a > 0;
            return evaluate(ast.get(positive ? 2 : 3), lookup, depth + 1, nodes);
        }
        if (held != null) return held;
        double b = ast.size() > 2 ? evaluate(ast.get(2), lookup, depth + 1, nodes) : 0;
        double value = apply(op, a, b);
        require(Double.isFinite(value), NOT_FINITE);
        return value;
    }

    /** One arithmetic operation; a division or remainder by zero has no value. */
    private static double apply(String op, double a, double b) {
        return switch (op) {
            case "add" -> a + b;
            case "sub" -> a - b;
            case "mul" -> a * b;
            case "div" -> {
                if (b == 0) throw ApiException.unprocessable(NOT_FINITE);
                yield a / b;
            }
            case "pow" -> Math.pow(a, b);
            case "min" -> Math.min(a, b);
            case "max" -> Math.max(a, b);
            case OP_ATAN2 -> Math.atan2(a, b);
            case "mod" -> {
                if (b == 0) throw ApiException.unprocessable(NOT_FINITE);
                yield a - b * Math.floor(a / b);
            }
            case "neg" -> -a;
            case "sin" -> Math.sin(a);
            case "cos" -> Math.cos(a);
            case "tan" -> Math.tan(a);
            case "sqrt" -> Math.sqrt(a);
            case "exp" -> Math.exp(a);
            case "abs" -> Math.abs(a);
            case "log" -> Math.log(a);
            case "asin" -> Math.asin(a);
            case "acos" -> Math.acos(a);
            case "atan" -> Math.atan(a);
            case "sign" -> Math.signum(a);
            case OP_LATCHED -> a > 0 ? 1 : 0;
            case OP_FLOOR -> Math.floor(a);
            default -> throw ApiException.unprocessable("Phép toán số học không được hỗ trợ: " + op);
        };
    }

    /** The note that names which part of an equation a message is about. */
    private static String phaseNote(String phase, String ratesNote, String initialNote) {
        if (phase.equals(RATES)) return ratesNote;
        if (phase.equals(INITIAL)) return initialNote;
        return "";
    }

    private static void require(boolean condition, String message) {
        if (!condition) throw ApiException.unprocessable(message);
    }
}
