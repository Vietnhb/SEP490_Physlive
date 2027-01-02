package com.example.backend.system.physics.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

import static com.example.backend.system.physics.model.SpecKeys.VALUE;
import static com.example.backend.system.physics.model.SpecKeys.VALUES;

/**
 * How fast each quantity of a run changes at every sample, worked out from the equations themselves: a quantity with
 * "rate" changes at that rate, one with a formula by the rules of differentiation. The samples of a long run are far
 * apart, so a rate read off them is only roughly the one the solver went by, and a law would seem broken where the
 * picture is merely coarse. NaN where a rate has no value (the instant a condition changes side, a corner).
 */
final class ExactRates {
    private final Map<String, JsonNode> quantities = new LinkedHashMap<>();
    private final JsonNode frames;
    private final String prefix;
    private final Map<String, Double> fixed;
    private final double[] time;
    private final boolean[] changing;
    private final Map<String, double[]> rates = new HashMap<>();
    private final Map<String, double[]> values = new HashMap<>();
    /** Quantities whose formula steps (floor, mod, latched): how they change shows in the samples only. */
    private final Set<String> stepping = new HashSet<>();

    ExactRates(JsonNode model, JsonNode timeline, String participant, Map<String, Double> fixed) {
        model.path("quantities").forEach(quantity -> quantities.put(quantity.path("id").asText(), quantity));
        this.frames = timeline.path("frames");
        this.prefix = participant + ".";
        this.fixed = fixed;
        time = new double[frames.size()];
        changing = new boolean[time.length];
        Set<Double> changes = new HashSet<>();
        timeline.path("breaks").forEach(at -> changes.add(at.asDouble()));
        for (int i = 0; i < time.length; i++) {
            time[i] = frames.get(i).path("t").asDouble();
            changing[i] = changes.contains(time[i]);
        }
    }

    /** The rate of one quantity at every sample; null when the equations do not tell it. */
    double[] of(String id) {
        if (rates.containsKey(id)) return rates.get(id);
        JsonNode quantity = quantities.get(id);
        if (quantity == null || stepping.contains(id)) return null;
        double[] own = null;
        try { own = quantity.has("rate") ? moving(quantity.get("rate"), false).value : moving(quantity.path(VALUE), true).rate; }
        catch (Unknown noted) { stepping.add(id); }
        // what is zero all along, its parts cancelling, keeps no rate of rounding either
        if (own != null && quantity.hasNonNull(VALUE) && Arrays.stream(shown(id)).allMatch(at -> at == 0)) own = new double[time.length];
        rates.put(id, own);
        return own;
    }

    /** Whether a quantity changes by steps only: it differs between samples although its rate is zero wherever it has one. */
    boolean steps(String id) {
        double[] value = shown(id);
        boolean differs = false;
        boolean whole = true;
        for (int i = 0; i < value.length; i++) {
            differs |= i > 0 && value[i] != value[i - 1];
            whole &= value[i] == Math.rint(value[i]);
        }
        if (!differs) return false;
        double[] rate = of(id);
        return rate == null ? whole : Arrays.stream(rate).allMatch(at -> at == 0 || Double.isNaN(at)) && Arrays.stream(rate).anyMatch(at -> at == 0);
    }

    /**
     * Where the parts of a formula cancel (two waves that meet in opposite phase) what is left is their rounding, not
     * a result: it is written as the zero it stands for, for the reader and for the laws alike.
     */
    void clearRounding() {
        Map<String, double[]> sizes = new HashMap<>();
        // what only stands still but for rounding makes others stand still: a speed, once the force on it is seen to be none
        for (boolean more = true; more; ) {
            clearValues(sizes);
            more = false;
            for (Map.Entry<String, JsonNode> quantity : quantities.entrySet())
                if (quantity.getValue().has("rate") && !sizes.containsKey(quantity.getKey()) && reported(quantity.getKey()))
                    more |= clearStill(quantity.getKey(), quantity.getValue(), sizes);
        }
    }

    private boolean reported(String id) { return frames.path(0).path(VALUES).path(prefix + id).isNumber(); }

    private void clearValues(Map<String, double[]> sizes) {
        for (Map.Entry<String, JsonNode> quantity : quantities.entrySet()) {
            if (!quantity.getValue().hasNonNull(VALUE) || !reported(quantity.getKey())) continue;
            Moving made;
            try { made = sized(quantity.getValue().get(VALUE), sizes); }
            catch (Unknown noted) { continue; }
            double[] size = made.rate;
            double[] value = shown(quantity.getKey());
            // at the instant a switch closes, the sample shows one side of it and the condition may tell the other:
            // the size of what was not shown (a gigaohm that stood for the open switch) says nothing about what is
            for (int i = 0; i < size.length; i++)
                if (Math.abs(made.value[i] - value[i]) > 1e-9 * size[i]) size[i] = Math.abs(value[i]);
            sizes.put(quantity.getKey(), size);
            for (int i = 0; i < size.length; i++)
                if (value[i] != 0 && Math.abs(value[i]) <= CANCELLED * size[i]) clear(quantity.getKey(), value, i);
        }
    }

    /**
     * A quantity that evolves is nought only when it is so all through the run (a point at a node of a standing wave):
     * one that merely passes zero, or dies away, keeps its values.
     */
    private boolean clearStill(String id, JsonNode quantity, Map<String, double[]> sizes) {
        double size;
        try {
            size = sized(quantity.path("initial"), sizes).rate[0]
                    + Arrays.stream(sized(quantity.get("rate"), sizes).rate).average().orElse(0) * (time[time.length - 1] - time[0]);
        } catch (Unknown noted) { return false; }
        // a part without bound (something divided by nought) measures nothing
        if (!Double.isFinite(size)) return false;
        double[] value = shown(id);
        if (!(Arrays.stream(value).map(Math::abs).max().orElse(0) <= CANCELLED * size)) return false;
        for (int i = 0; i < value.length; i++) if (value[i] != 0) clear(id, value, i);
        double[] made = new double[time.length];
        Arrays.fill(made, size);
        sizes.put(id, made);
        return true;
    }

    private void clear(String id, double[] value, int at) {
        value[at] = 0;
        ((ObjectNode) frames.get(at).path(VALUES)).put(prefix + id, 0.0);
    }

    /** Less than this share of the parts it was made of is what rounding leaves of them. */
    private static final double CANCELLED = 1e-14;

    /** A part of an equation with, in place of its rate, the size of what it was made of. */
    private Moving sized(JsonNode ast, Map<String, double[]> sizes) {
        if (!ast.isArray()) {
            Moving plain = moving(ast, false);
            double[] size = ast.isTextual() ? sizes.get(ast.asText()) : null;
            return new Moving(plain.value, size != null ? size : Arrays.stream(plain.value).map(Math::abs).toArray());
        }
        String op = ast.path(0).asText();
        if (STEPS.contains(op) || ast.size() < 2) throw new Unknown();
        Moving a = sized(ast.get(1), sizes);
        Moving b = ast.size() > 2 ? sized(ast.get(2), sizes) : steady(0);
        Moving c = ast.size() > 3 ? sized(ast.get(3), sizes) : null;
        double[] value = new double[time.length];
        double[] size = new double[time.length];
        for (int i = 0; i < value.length; i++) {
            if (op.equals("if")) {
                Moving chosen = a.value[i] > 0 || c == null ? b : c;
                value[i] = chosen.value[i];
                size[i] = chosen.rate[i];
            } else {
                value[i] = op.equals("sign") ? Math.signum(a.value[i]) : apply(op, a.value[i], 0, b.value[i], 0)[0];
                size[i] = Math.max(Math.abs(value[i]), madeOf(op, a.value[i], a.rate[i], b.value[i], b.rate[i]));
            }
        }
        return new Moving(value, size);
    }

    /** The size of what one operation works with, from its operands and their sizes; 0 where only its result counts. */
    private static double madeOf(String op, double a, double sizeA, double b, double sizeB) {
        return switch (op) {
            case "add", "sub" -> sizeA + sizeB;
            case "mul" -> sizeA * sizeB;
            case "div" -> sizeA / Math.abs(b);
            case "pow" -> b > 0 ? Math.pow(sizeA, b) : 0;
            case "neg", "abs", "sin", "cos", "asin", "acos" -> sizeA;
            case "sqrt" -> Math.sqrt(sizeA);
            case "log" -> sizeA / Math.abs(a);
            case "min" -> a < b ? sizeA : sizeB;
            case "max" -> a > b ? sizeA : sizeB;
            default -> 0;
        };
    }

    private static final Set<String> STEPS = Set.of("floor", "mod", "latched");

    /** A part of an equation over the run: its value and its rate at every sample. */
    private record Moving(double[] value, double[] rate) { }

    /** Part of an equation whose rate the equations do not tell. */
    private static final class Unknown extends RuntimeException {
        Unknown() { super(null, null, false, false); }
    }

    /** Works a part of an equation out over the run; "rated" when its rate is wanted too, else that is left at zero. */
    private Moving moving(JsonNode ast, boolean rated) {
        if (ast.isNumber()) return steady(ast.asDouble());
        if (ast.isTextual()) return named(ast.asText(), rated);
        String op = ast.path(0).asText();
        if (STEPS.contains(op) || ast.size() < 2) throw new Unknown();
        Moving a = moving(ast.get(1), rated);
        Moving b = ast.size() > 2 ? moving(ast.get(2), rated) : steady(0);
        Moving c = ast.size() > 3 ? moving(ast.get(3), rated) : null;
        double[] value = new double[time.length];
        double[] rate = new double[time.length];
        double turned = MEETING * Arrays.stream(a.value).filter(Double::isFinite).map(Math::abs).max().orElse(0);
        double meeting = CORNERED.contains(op) ? MEETING * furthest(a.value, b.value) : 0;
        for (int i = 0; i < time.length; i++) {
            if (op.equals("if") || op.equals("sign")) {
                // which side the solver was on at the very instant its own condition turns cannot be told from the values there
                boolean turning = changing[i] && turns(a.value, i, turned);
                Moving chosen = a.value[i] > 0 || c == null ? b : c;
                double side = op.equals("sign") ? Math.signum(a.value[i]) : chosen.value[i];
                value[i] = turning ? Double.NaN : side;
                rate[i] = turning ? Double.NaN : chosen.rate[i];
            } else {
                double[] both = apply(op, a.value[i], a.rate[i], b.value[i], b.rate[i]);
                value[i] = both[0];
                // where one of two takes over from the other there is no rate, unless both go alike
                boolean corner = CORNERED.contains(op) && a.rate[i] != b.rate[i] && Math.abs(a.value[i] - b.value[i]) <= meeting;
                rate[i] = corner ? Double.NaN : both[1];
            }
        }
        return new Moving(value, rate);
    }

    private static final Set<String> CORNERED = Set.of("abs", "min", "max");
    /** Two values this close, against how far apart they come in the run, meet: 0.2 + 0.1 is not 0.3 to the last digit. */
    private static final double MEETING = 1e-9;

    /** Whether a condition turns at this sample: it is at zero there, or has another sign on one side. Another member's change is none of its own. */
    private static boolean turns(double[] condition, int i, double zero) {
        boolean on = condition[i] > 0;
        return !(Math.abs(condition[i]) > zero) || i > 0 && condition[i - 1] > 0 != on || i + 1 < condition.length && condition[i + 1] > 0 != on;
    }

    private static double furthest(double[] a, double[] b) {
        double apart = 0;
        for (int i = 0; i < a.length; i++) if (!Double.isNaN(a[i] - b[i])) apart = Math.max(apart, Math.abs(a[i] - b[i]));
        return apart;
    }

    /** One operation at one instant: its value and its rate, from those of its operands. */
    private static double[] apply(String op, double a, double da, double b, double db) {
        return switch (op) {
            case "add" -> new double[]{a + b, da + db};
            case "sub" -> new double[]{a - b, da - db};
            case "mul" -> new double[]{a * b, da * b + a * db};
            case "div" -> new double[]{a / b, (da * b - a * db) / (b * b)};
            case "pow" -> new double[]{Math.pow(a, b), da == 0 ? 0 : b * Math.pow(a, b - 1) * da};
            case "neg" -> new double[]{-a, -da};
            case "sin" -> new double[]{Math.sin(a), Math.cos(a) * da};
            case "cos" -> new double[]{Math.cos(a), -Math.sin(a) * da};
            case "tan" -> new double[]{Math.tan(a), da / Math.pow(Math.cos(a), 2)};
            case "exp" -> new double[]{Math.exp(a), Math.exp(a) * da};
            case "log" -> new double[]{Math.log(a), da / a};
            case "sqrt" -> new double[]{Math.sqrt(a), da == 0 ? 0 : da / (2 * Math.sqrt(a))};
            case "asin" -> new double[]{Math.asin(a), da == 0 ? 0 : da / Math.sqrt(1 - a * a)};
            case "acos" -> new double[]{Math.acos(a), da == 0 ? 0 : -da / Math.sqrt(1 - a * a)};
            case "atan" -> new double[]{Math.atan(a), da / (1 + a * a)};
            case "atan2" -> new double[]{Math.atan2(a, b), da == 0 && db == 0 ? 0 : (da * b - a * db) / (a * a + b * b)};
            case "abs" -> new double[]{Math.abs(a), a > 0 ? da : -da};
            case "min" -> new double[]{Math.min(a, b), a < b ? da : db};
            case "max" -> new double[]{Math.max(a, b), a > b ? da : db};
            default -> throw new Unknown();
        };
    }

    private Moving steady(double number) {
        double[] value = new double[time.length];
        Arrays.fill(value, number);
        return new Moving(value, new double[time.length]);
    }

    private Moving named(String name, boolean rated) {
        if (name.equals("t")) {
            double[] ones = new double[time.length];
            Arrays.fill(ones, 1);
            return new Moving(time, ones);
        }
        if (!quantities.containsKey(name)) {
            if (!fixed.containsKey(name)) throw new Unknown();
            return steady(fixed.get(name));
        }
        double[] rate = rated ? of(name) : new double[time.length];
        if (rate == null || !frames.path(0).path(VALUES).has(prefix + name)) throw new Unknown();
        return new Moving(shown(name), rate);
    }

    /** The values of one quantity as the samples show them, read from the frames once. */
    private double[] shown(String id) {
        return values.computeIfAbsent(id, name -> {
            String key = prefix + name;
            double[] all = new double[time.length];
            for (int i = 0; i < all.length; i++) all[i] = frames.get(i).path(VALUES).path(key).asDouble(Double.NaN);
            return all;
        });
    }
}
