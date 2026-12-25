package com.example.backend.system.physics.service;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.UnaryOperator;

import static com.example.backend.system.physics.model.SpecKeys.LABEL;
import static com.example.backend.system.physics.model.SpecKeys.QUANTITIES;
import static com.example.backend.system.physics.model.SpecKeys.VALUE;

/**
 * Quantities no law of the curriculum speaks of, that the run itself still confirms:
 * <ul>
 *   <li>another name for a checked quantity or a setting (the stopping distance written as the position, {@code s = x});</li>
 *   <li>what a checked quantity is written from: its very value ({@code T1 = T}), or its rate of change (the heat passed each
 *       second, {@code dQ/dt = q}); and what a checked quantity adds up to over the run ({@code dq/dt = I});</li>
 *   <li>a sum or difference of checked quantities and settings of its own unit (the mass of two bodies, {@code m1 + m2});</li>
 *   <li>the direction (sign) of a checked quantity, written without a unit (the direction of an alternating current,
 *       {@code sign(i)}): it holds no physics of its own, so it is right whenever the quantity is;</li>
 *   <li>how much a checked quantity has changed since the start (the kinetic energy a collision has turned into other
 *       forms, {@code ½·m·v0² − Wđ}), the same at every instant;</li>
 *   <li>an instant at which a checked motion stops or turns, or a stage of it ends (the time to the top, {@code v0·sinθ/g},
 *       where the vertical velocity is zero);</li>
 *   <li>a value a checked quantity of its unit reaches at the end of the run, at the end of a stage or at its
 *       extreme (the stopping distance {@code v0²/2a}, the position where the car stops).</li>
 * </ul>
 * Nothing is excused: a formula that disagrees with the run by more than the laws' tolerance stays unchecked.
 */
final class DerivedQuantities {
    private static final double TOLERANCE = 0.02;
    /** Motions whose zero marks an event: an object stops, turns, lands. */
    private static final Set<String> MOVING = Set.of("position", "velocity", "speed");

    record Found(String id, String how) { }

    private final JsonNode model;
    private final double[] time;
    private final double[] breaks;
    private final String timeUnit;
    private final String noUnit;
    private final Map<String, LawChecks.Symbol> computed = new LinkedHashMap<>();
    private final Map<String, String> unitOf = new HashMap<>();
    private final Map<String, String> labelOf = new HashMap<>();
    /** Checked by a law, confirmed here, or a setting: what a quantity may be built from. */
    private final Set<String> trusted = new LinkedHashSet<>();
    /** Checked by a law or confirmed here: what a run may be read from. */
    private final Set<String> confirmed = new LinkedHashSet<>();

    private DerivedQuantities(JsonNode model, List<LawChecks.Symbol> symbols, Map<String, String> inputs, Set<String> checked,
                              double[] time, double[] breaks, UnaryOperator<String> canonical) {
        this.model = model;
        this.time = time;
        this.breaks = breaks;
        this.timeUnit = canonical.apply("s");
        this.noUnit = canonical.apply("1");
        for (LawChecks.Symbol symbol : symbols) if (!symbol.given()) computed.putIfAbsent(symbol.id(), symbol);
        unitOf.putAll(inputs);
        unitOf.put("t", timeUnit);
        labelOf.put("t", "thời gian");
        for (JsonNode quantity : model.path(QUANTITIES)) {
            String id = quantity.path("id").asText();
            unitOf.put(id, canonical.apply(quantity.path("unit").asText()));
            labelOf.put(id, quantity.path(LABEL).asText(id));
        }
        trusted.addAll(checked);
        trusted.addAll(inputs.keySet());
        trusted.add("t");
        confirmed.addAll(checked);
    }

    /** The quantities the run confirms, each with how, in the order found (one may rest on another found before it). */
    static List<Found> confirm(JsonNode model, List<LawChecks.Symbol> symbols, Map<String, String> inputs, Set<String> checked,
                               double[] time, double[] breaks, UnaryOperator<String> canonical) {
        return new DerivedQuantities(model, symbols, inputs, checked, time, breaks, canonical).find();
    }

    private List<Found> find() {
        List<Found> found = new ArrayList<>();
        boolean grown = true;
        while (grown) {
            grown = false;
            for (JsonNode quantity : model.path(QUANTITIES)) {
                String id = quantity.path("id").asText();
                if (confirmed.contains(id) || quantity.has("bookkeeping") || quantity.has("unsampled")) continue;
                String how = quantity.has(VALUE) ? how(id, quantity.path(VALUE)) : still(id, quantity);
                if (how == null) how = built(id, quantity);
                if (how == null) continue;
                trusted.add(id);
                confirmed.add(id);
                found.add(new Found(id, how));
                grown = true;
            }
        }
        return found;
    }

    private String how(String id, JsonNode value) {
        String unit = unitOf.get(id);
        if (value.isTextual() && trusted.contains(value.asText()) && unit.equals(unitOf.get(value.asText())))
            return "chính là " + labelOf.getOrDefault(value.asText(), value.asText()) + " (" + value.asText() + ")";
        if (value.isArray() && additive(value, unit)) return "là tổng, hiệu của các đại lượng đã đối chiếu cùng đơn vị";
        if (noUnit.equals(unit) && value.isArray() && value.size() == 2 && "sign".equals(value.get(0).asText())
                && value.get(1).isTextual() && trusted.contains(value.get(1).asText()))
            return "là chiều (dấu) của " + labelOf.getOrDefault(value.get(1).asText(), value.get(1).asText()) + " (" + value.get(1).asText() + ") đã đối chiếu";
        LawChecks.Symbol own = computed.get(id);
        if (own == null || own.values().length < 2) return null;
        if (!steady(own.values())) return changed(own);
        double level = own.values()[0];
        return unit.equals(timeUnit) ? instant(level) : reached(own, level);
    }

    /**
     * The value or the rate a checked quantity is written with, up to its sign, is as right as that quantity; so is what
     * a checked rate adds up to from a start that is zero or a trusted input.
     */
    private String built(String id, JsonNode quantity) {
        for (JsonNode other : model.path(QUANTITIES)) {
            String name = other.path("id").asText();
            if (!confirmed.contains(name) || elsewhere(quantity, other)) continue;
            if (same(other.path(VALUE), id) && unitOf.get(id).equals(unitOf.get(name))) return "chính là " + labelOf.get(name) + " (" + name + ")";
            if (same(other.path("rate"), id)) return "là tốc độ biến thiên của " + labelOf.get(name) + " (" + name + ") đã đối chiếu";
            JsonNode start = quantity.path("initial");
            if (same(quantity.path("rate"), name) && quantity.path("jumps").isEmpty()
                    && (start.isNumber() || start.isTextual() && trusted.contains(start.asText())))
                return "là phần cộng dồn theo thời gian của " + labelOf.get(name) + " (" + name + ") đã đối chiếu";
        }
        return null;
    }

    /** Whether an equation is just this quantity, or its opposite. */
    private static boolean same(JsonNode ast, String id) {
        if (ast.isArray() && ast.size() == 2 && "neg".equals(ast.get(0).asText())) return same(ast.get(1), id);
        return ast.isTextual() && ast.asText().equals(id);
    }

    private static boolean elsewhere(JsonNode one, JsonNode other) {
        return one.hasNonNull("of") && other.hasNonNull("of") && !one.path("of").equals(other.path("of"));
    }

    /** The gain or the loss of a checked quantity of the same unit, on the same object, since the start of the run. */
    private String changed(LawChecks.Symbol own) {
        for (LawChecks.Symbol other : computed.values()) {
            if (other == own || !confirmed.contains(other.id()) || !unitOf.get(own.id()).equals(unitOf.get(other.id()))) continue;
            if (own.get("of") != null && other.get("of") != null && !own.get("of").equals(other.get("of"))) continue;
            String name = labelOf.getOrDefault(other.id(), other.id());
            if (follows(own.values(), other.values(), 1)) return "là độ tăng của " + name + " từ lúc bắt đầu";
            if (follows(own.values(), other.values(), -1)) return "là độ giảm của " + name + " từ lúc bắt đầu";
        }
        return null;
    }

    private static boolean follows(double[] own, double[] other, int sign) {
        double near = 1e-6 * largest(other);
        for (int i = 0; i < own.length; i++) if (!(Math.abs(own[i] - sign * (other[i] - other[0])) <= near)) return false;
        return true;
    }

    /**
     * A quantity written as never changing (its rate is exactly 0, with no jump) from a start that is a number or a
     * trusted input, and that the run indeed holds still: an object at rest keeps its place.
     */
    private String still(String id, JsonNode quantity) {
        JsonNode rate = quantity.path("rate");
        JsonNode start = quantity.path("initial");
        if (!rate.isNumber() || rate.asDouble() != 0 || quantity.path("jumps").size() > 0) return null;
        if (!start.isNumber() && !(start.isTextual() && trusted.contains(start.asText()))) return null;
        LawChecks.Symbol own = computed.get(id);
        if (own == null || own.values().length < 2 || !steady(own.values())) return null;
        return "không đổi trong suốt mô phỏng (tốc độ biến thiên bằng 0)";
    }

    /** A sum or difference whose every term is trusted and of the given unit (a zero may stand as a term). */
    private boolean additive(JsonNode ast, String unit) {
        if (ast.isTextual()) return trusted.contains(ast.asText()) && unit.equals(unitOf.get(ast.asText()));
        if (ast.isNumber()) return ast.asDouble() == 0;
        if (!ast.isArray() || ast.isEmpty()) return false;
        String op = ast.get(0).asText();
        if (!op.equals("add") && !op.equals("sub") && !op.equals("neg")) return false;
        for (int i = 1; i < ast.size(); i++) if (!additive(ast.get(i), unit)) return false;
        return ast.size() > 1;
    }

    /** The event a checked motion has at this instant: a stage ends there, or a position, velocity or speed is zero. */
    private String instant(double at) {
        int count = time.length;
        double step = (time[count - 1] - time[0]) / (count - 1);
        double near = Math.max(TOLERANCE * Math.abs(at), 1.5 * step);
        if (at <= time[0] + near || at > time[count - 1] + near) return null;
        for (double end : breaks)
            if (Math.abs(end - at) <= near) return "trùng lúc một giai đoạn của chuyển động kết thúc (t = " + round(end) + " s)";
        int index = nearest(at);
        for (LawChecks.Symbol motion : computed.values()) {
            if (!confirmed.contains(motion.id()) || !MOVING.contains(motion.get("role"))) continue;
            double[] values = motion.values();
            double peak = largest(values);
            if (peak == 0) continue;
            for (int i = Math.max(0, index - 1); i <= Math.min(count - 1, index + 1); i++)
                if (Math.abs(values[i]) <= TOLERANCE * peak)
                    return "trùng lúc " + labelOf.getOrDefault(motion.id(), motion.id()) + " bằng 0 (t ≈ " + round(time[i]) + " s)";
        }
        return null;
    }

    /** The value a checked quantity of the same unit, on the same object, reaches at the end, at a stage's end or at its extreme. */
    private String reached(LawChecks.Symbol own, double level) {
        for (LawChecks.Symbol other : computed.values()) {
            if (other == own || !confirmed.contains(other.id()) || !unitOf.get(own.id()).equals(unitOf.get(other.id())) || steady(other.values())) continue;
            if (own.get("of") != null && other.get("of") != null && !own.get("of").equals(other.get("of"))) continue;
            double[] values = other.values();
            double near = TOLERANCE * largest(values) + 1e-12;
            String name = labelOf.getOrDefault(other.id(), other.id());
            if (Math.abs(values[values.length - 1] - level) <= near) return "bằng " + name + " lúc kết thúc mô phỏng";
            for (double end : breaks) {
                int index = nearest(end);
                if (Math.abs(values[index] - level) <= near) return "bằng " + name + " lúc kết thúc một giai đoạn (t = " + round(end) + " s)";
            }
            double max = Double.NEGATIVE_INFINITY;
            double min = Double.POSITIVE_INFINITY;
            for (double value : values) { max = Math.max(max, value); min = Math.min(min, value); }
            if (Math.abs(max - level) <= near) return "bằng giá trị lớn nhất của " + name;
            if (Math.abs(min - level) <= near) return "bằng giá trị nhỏ nhất của " + name;
        }
        return null;
    }

    private int nearest(double at) {
        int best = 0;
        for (int i = 1; i < time.length; i++) if (Math.abs(time[i] - at) < Math.abs(time[best] - at)) best = i;
        return best;
    }

    /** Whether a series keeps one value over the whole run. */
    private static boolean steady(double[] values) {
        double size = largest(values);
        for (double value : values) if (Math.abs(value - values[0]) > 1e-9 * Math.max(1, size)) return false;
        return true;
    }

    private static double largest(double[] values) {
        double size = 0;
        for (double value : values) if (Double.isFinite(value)) size = Math.max(size, Math.abs(value));
        return size;
    }

    private static String round(double value) {
        return String.valueOf(Math.round(value * 1000) / 1000.0);
    }
}
