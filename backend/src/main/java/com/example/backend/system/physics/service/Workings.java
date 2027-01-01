package com.example.backend.system.physics.service;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.UnaryOperator;

import static com.example.backend.system.physics.model.SpecKeys.JUMPS;
import static com.example.backend.system.physics.model.SpecKeys.VALUE;

/**
 * What mathematics alone makes of quantities that are checked already: no law of physics is claimed by it, so it is
 * right whenever they are. Each kind is told by how it is written or by what the run shows, and named to the teacher;
 * anything else (a factor from nowhere, two units mixed) is not one of these and stays unchecked.
 */
final class Workings {
    private static final Set<String> SPACE = Set.of("m", "m2", "m3");
    private static final Set<String> LINEAR = Set.of("add", "sub", "neg", "abs", "max", "min");
    /** Roles whose holder claims a law; a quantity of such a role is not excused by how it is written. */
    private static final Set<String> FREE = Set.of("other", "position", "angle", "time", "elapsed_time");
    private static final int OBJECTS = 8;
    private static final Set<String> OSCILLATING = Set.of("angular_frequency", "frequency", "period");
    private static final Map<String, String> PACE = Map.of("m", "m/s", "m/s", "m/s2", "rad", "rad/s", "rad/s", "rad/s2");
    /** The numbers that stand in areas, volumes and what is worked back from them. */
    private static final List<Double> FACTORS = factors();

    private final Set<String> trusted;
    private final Set<String> confirmed;
    private final Map<String, String> unitOf;
    private final Map<String, String> labelOf;
    private final Map<String, LawChecks.Symbol> computed;
    /** How each quantity is written, to tell a share of lengths from a share of anything else. */
    private final Map<String, JsonNode> written = new java.util.HashMap<>();
    private final double[] time;
    private final double[] breaks;
    private final String none;
    private final String second;
    private final String radian;
    private final String speed;
    private final String kelvin;
    private final String celsius;

    Workings(Set<String> trusted, Set<String> confirmed, Map<String, String> unitOf, Map<String, String> labelOf,
             Map<String, LawChecks.Symbol> computed, JsonNode quantities, double[] time, double[] breaks, UnaryOperator<String> canonical) {
        this.time = time;
        this.breaks = breaks;
        this.trusted = trusted;
        this.confirmed = confirmed;
        this.unitOf = unitOf;
        this.labelOf = labelOf;
        this.computed = computed;
        this.none = canonical.apply("1");
        this.second = canonical.apply("s");
        this.radian = canonical.apply("rad");
        this.speed = canonical.apply("m/s");
        this.kelvin = canonical.apply("K");
        this.celsius = canonical.apply("degC");
        for (JsonNode quantity : quantities) if (quantity.has(VALUE)) written.put(quantity.path("id").asText(), quantity.path(VALUE));
    }

    String how(String id, JsonNode quantity) {
        LawChecks.Symbol own = computed.get(id);
        String role = quantity.path("role").asText("other");
        String unit = unitOf.get(id);
        if (unit == null) return null;
        if (radian.equals(unit) && own != null) {
            String between = between(own);
            if (between != null) return between;
        }
        if (quantity.has(VALUE) && staged(quantity.path(VALUE), unit, id)) return "là diễn biến do mô hình đặt sẵn: đổi đều theo thời gian giữa các giá trị đã cho";
        if ("efficiency".equals(role) && quantity.has(VALUE) && share(quantity.path(VALUE))) return "là tỉ lệ, tính từ các đại lượng đã đối chiếu";
        if (("thickness".equals(role) || "other".equals(role)) && "m".equals(unit) && quantity.has(VALUE) && covered(quantity.path(VALUE)))
            return "là quãng đường truyền với tốc độ không đổi trong khoảng thời gian đã đối chiếu";
        if (own != null && OSCILLATING.contains(role)) return beating(own, role);
        if (!FREE.contains(role)) return null;
        String same = own == null ? null : same(own);
        if (same != null) return same;
        String written = quantity.has(VALUE) ? written(quantity.path(VALUE), unit) : running(id, quantity, unit);
        return written != null || own == null ? written : highest(own);
    }

    private String written(JsonNode value, String unit) {
        Set<String> names = new LinkedHashSet<>();
        named(value, names);
        // the direction a piece or a photon flies off in is a choice, not a result; any other bare number may be a wrong one
        if (radian.equals(unit) && names.stream().allMatch(name -> name.startsWith("rnd_"))) return "là hướng do mô hình đặt sẵn, không suy ra từ đại lượng nào";
        if (radian.equals(unit) && direction(value)) return "là góc của một vectơ, tính từ các thành phần đã đối chiếu";
        if (none.equals(unit) && state(value)) return "là trạng thái có hoặc không, xét từ các đại lượng đã đối chiếu";
        if (none.equals(unit) && (share(value) || spatial(value) && whole(value))) return "là tỉ lệ, tính từ các đại lượng đã đối chiếu";
        if (second.equals(unit) && passage(value)) return "là thời gian đi hết quãng đường với tốc độ không đổi đã đối chiếu";
        if (SPACE.contains(unit) && spatial(value)) return "là phép tính hình học từ các độ dài, thể tích đã đối chiếu";
        if (turned(value) && part(value, unit)) return "là độ lớn đã đối chiếu nhân với cos hoặc sin của góc (pha) đã đối chiếu";
        if (value.isArray() && level(value, unit)) return "là giá trị lớn nhất, nhỏ nhất hoặc độ chênh của các đại lượng đã đối chiếu";
        return null;
    }

    /** A quantity the run carries along: a clock, a state that switches, a count. */
    private String running(String id, JsonNode quantity, String unit) {
        JsonNode rate = quantity.path("rate");
        JsonNode jumps = quantity.path(JUMPS);
        if (second.equals(unit) && jumps.isEmpty() && (one(rate) || rate.isArray() && rate.size() == 4 && "if".equals(rate.get(0).asText())
                && known(rate.get(1), id) && one(rate.get(2)) && zero(rate.get(3)))) return "là đồng hồ đếm thời gian của mô phỏng";
        if (jumps.isEmpty() && gathered(rate)) return "là lượng tích luỹ dần theo thời gian của đại lượng đã đối chiếu";
        if (!none.equals(unit) || jumps.isEmpty() || !zero(rate)) return null;
        for (JsonNode jump : jumps) {
            JsonNode to = jump.path("to");
            boolean step = to.isArray() && to.size() == 3 && "add".equals(to.get(0).asText()) && id.equals(to.get(1).asText()) && to.get(2).isNumber();
            if (!(to.isNumber() || step) || !known(jump.path("when"), id)) return null;
        }
        return "là trạng thái hoặc số đếm, đổi tại lúc một điều kiện đã đối chiếu xảy ra";
    }

    /** A checked quantity, all of it or only while a checked condition holds; whether it can be this one's rate the units already told. */
    private boolean gathered(JsonNode rate) {
        if (rate.isTextual()) return confirmed.contains(rate.asText());
        if (!rate.isArray()) return false;
        String op = rate.get(0).asText();
        if (op.equals("if") && rate.size() == 4) return known(rate.get(1), null) && rate.get(2).isTextual() && trusted.contains(rate.get(2).asText()) && zero(rate.get(3));
        return op.equals("mul") && rate.size() == 3 && (switched(rate.get(1)) && rate.get(2).isTextual() && trusted.contains(rate.get(2).asText())
                || switched(rate.get(2)) && rate.get(1).isTextual() && trusted.contains(rate.get(1).asText()));
    }

    /** A checked state, on (1) or off (0) at every instant. */
    private boolean switched(JsonNode name) {
        LawChecks.Symbol state = name.isTextual() && confirmed.contains(name.asText()) ? computed.get(name.asText()) : null;
        return state != null && java.util.Arrays.stream(state.values()).allMatch(value -> value == 0 || value == 1);
    }

    /** The angle of a vector: atan2 of two checked parts of one unit, or of numbers beside them; its size at most. */
    private boolean direction(JsonNode ast) {
        if (!ast.isArray()) return false;
        String op = ast.get(0).asText();
        if (ast.size() == 2 && (op.equals("abs") || op.equals("neg"))) return direction(ast.get(1));
        if (ast.size() != 3 || !op.equals("atan2")) return false;
        String unit = unitWithin(ast.get(1));
        return unit != null && level(ast.get(1), unit) && level(ast.get(2), unit);
    }

    /** On or off (or which side): what a condition on checked quantities says. */
    private boolean state(JsonNode ast) {
        if (!ast.isArray()) return false;
        String op = ast.get(0).asText();
        if (op.equals("sign")) return known(ast.get(1), null);
        return op.equals("if") && ast.size() == 4 && known(ast.get(1), null) && (ast.get(2).isNumber() || state(ast.get(2))) && (ast.get(3).isNumber() || state(ast.get(3)));
    }

    /** A number without a unit made of ratios of like quantities, numbers and other such shares. */
    private boolean share(JsonNode ast) {
        if (ast.isNumber()) return true;
        if (ast.isTextual()) return trusted.contains(ast.asText()) && none.equals(unitOf.get(ast.asText()));
        if (!ast.isArray() || ast.size() < 2) return false;
        String op = ast.get(0).asText();
        if (op.equals("div") && ast.size() == 3) {
            String unit = unitWithin(ast.get(1));
            if (unit != null && !unit.equals(none) && level(ast.get(1), unit) && level(ast.get(2), unit)) return true;
        }
        if (!LINEAR.contains(op)) return false;
        for (int i = 1; i < ast.size(); i++) if (!share(ast.get(i))) return false;
        return true;
    }

    private boolean passage(JsonNode ast) {
        if (!ast.isArray() || ast.size() != 3 || !"div".equals(ast.get(0).asText()) || !ast.get(2).isTextual() || !level(ast.get(1), "m")) return false;
        String pace = ast.get(2).asText();
        LawChecks.Symbol moving = computed.get(pace);
        return trusted.contains(pace) && speed.equals(unitOf.get(pace)) && (moving == null || even(moving.values()));
    }

    /**
     * A course of events the author set: even in time between settings of the quantity's own unit. Nothing of another
     * unit is in it, so no law can be hidden there.
     */
    private boolean staged(JsonNode ast, String unit, String self) {
        Set<String> names = new LinkedHashSet<>();
        named(ast, names);
        if (!names.contains("t") || second.equals(unit) || radian.equals(unit)) return false;
        boolean own = false;
        for (String name : names) {
            if (name.equals(self) || computed.containsKey(name) || unitOf.get(name) == null) return false;
            own = own || unit.equals(unitOf.get(name));
            if (!unit.equals(unitOf.get(name)) && !second.equals(unitOf.get(name))) return false;
        }
        return own && straight(ast);
    }

    private static boolean straight(JsonNode ast) {
        if (!ast.isArray()) return true;
        if (!Set.of("add", "sub", "mul", "div", "min", "max", "if", "neg").contains(ast.get(0).asText())) return false;
        for (int i = 1; i < ast.size(); i++) if (!straight(ast.get(i))) return false;
        return true;
    }

    /** An even speed times a time; half of it where the wave goes there and comes back. */
    private boolean covered(JsonNode ast) {
        boolean echo = computed.values().stream().anyMatch(symbol -> "echo_time".equals(symbol.get("role")));
        if (echo) {
            if (!ast.isArray() || ast.size() != 3) return false;
            boolean halved = "div".equals(ast.get(0).asText()) && ast.get(2).isNumber() && ast.get(2).asDouble() == 2;
            return halved && covering(ast.get(1));
        }
        return covering(ast);
    }

    private boolean covering(JsonNode ast) {
        if (!ast.isArray() || ast.size() != 3 || !"mul".equals(ast.get(0).asText())) return false;
        return paced(ast.get(1)) && level(ast.get(2), second) || paced(ast.get(2)) && level(ast.get(1), second);
    }

    private boolean paced(JsonNode name) {
        LawChecks.Symbol moving = name.isTextual() ? computed.get(name.asText()) : null;
        return name.isTextual() && trusted.contains(name.asText()) && speed.equals(unitOf.get(name.asText())) && (moving == null || even(moving.values()));
    }

    /** Lengths, areas, volumes and their own shares only: an area from a side, a radius from a volume, with a factor geometry knows. */
    private boolean spatial(JsonNode ast) {
        double factor = factor(ast);
        return Double.isFinite(factor) && FACTORS.stream().anyMatch(own -> Math.abs(own / factor - 1) < 1e-4);
    }

    /** What stands before the lengths: 6 in 6·a², (3/4π)^⅓ in a radius from a volume; NaN when anything but space is in it. */
    private double factor(JsonNode ast) {
        if (ast.isNumber()) return ast.asDouble();
        if (ast.isTextual()) {
            String name = ast.asText();
            if (!trusted.contains(name)) return Double.NaN;
            // a share of masses in a formula for a length is physics, not geometry
            return SPACE.contains(unitOf.get(name)) || none.equals(unitOf.get(name)) && written.containsKey(name) && spatial(written.get(name)) ? 1 : Double.NaN;
        }
        if (!ast.isArray() || ast.size() < 2) return Double.NaN;
        String op = ast.get(0).asText();
        if (LINEAR.contains(op)) {
            for (int i = 1; i < ast.size(); i++) if (!ast.get(i).isNumber() && !spatial(ast.get(i))) return Double.NaN;
            return 1;
        }
        double first = factor(ast.get(1));
        if (ast.size() == 2) return switch (op) {
            case "sqrt" -> Math.sqrt(first);
            case "exp" -> Math.exp(first);
            case "log" -> Math.log(first);
            default -> Double.NaN;
        };
        double second = factor(ast.get(2));
        return switch (op) {
            case "mul" -> first * second;
            case "div" -> first / second;
            case "pow" -> ast.get(2).isNumber() ? Math.pow(first, second) : Double.NaN;
            default -> Double.NaN;
        };
    }

    /** A share worked back from a share of volumes or areas is one of lengths, areas or volumes again: the cube root of the first, not its square root. */
    private boolean whole(JsonNode ast) {
        double degree = degree(ast, false);
        return Math.abs(degree - Math.rint(degree)) < 1e-3;
    }

    /** How many lengths are multiplied in a size, or in each side of a share of sizes. */
    private double degree(JsonNode ast, boolean raised) {
        if (ast.isNumber()) return 0;
        if (ast.isTextual()) {
            String unit = unitOf.get(ast.asText());
            if (SPACE.contains(unit)) return unit.equals("m") ? 1 : unit.charAt(1) - '0';
            return written.containsKey(ast.asText()) ? degree(written.get(ast.asText()), false) : 0;
        }
        String op = ast.get(0).asText();
        if (LINEAR.contains(op)) {
            double most = 0;
            for (int i = 1; i < ast.size(); i++) most = Math.max(most, degree(ast.get(i), raised));
            return most;
        }
        double first = degree(ast.get(1), op.equals("exp") || raised && !op.equals("log"));
        if (op.equals("sqrt")) return first / 2;
        if (ast.size() == 2) return first;
        JsonNode by = ast.get(2);
        if (op.equals("pow")) return first * by.asDouble();
        if (op.equals("div") && by.isNumber()) return raised ? first / by.asDouble() : first;
        if (op.equals("mul") && raised && (by.isNumber() || ast.get(1).isNumber())) return by.isNumber() ? first * by.asDouble() : ast.get(1).asDouble() * degree(by, true);
        double second = degree(by, raised);
        return op.equals("mul") ? first + second : first == second ? first : first - second;
    }

    private static List<Double> factors() {
        List<Double> all = new ArrayList<>();
        for (double own : new double[]{1, 2, 3, 4, 6, Math.PI, 2 * Math.PI, 4 * Math.PI, Math.PI / 3, 4 * Math.PI / 3, Math.sqrt(2), Math.sqrt(3), Math.sqrt(3) / 4})
            for (double power : new double[]{1, -1, 0.5, -0.5, 1 / 3.0, -1 / 3.0}) all.add(Math.pow(own, power));
        all.add(Math.PI / 4);
        all.add(Math.PI / 6);
        return List.copyOf(all);
    }

    /** Sums of checked sizes, each at most times the cosine or sine of a checked angle. */
    private boolean part(JsonNode ast, String unit) {
        if (level(ast, unit)) return true;
        if (!ast.isArray()) return false;
        String op = ast.get(0).asText();
        if (op.equals("neg")) return part(ast.get(1), unit);
        if (ast.size() != 3) return false;
        if (op.equals("add") || op.equals("sub")) return part(ast.get(1), unit) && part(ast.get(2), unit);
        return op.equals("mul") && (wheel(ast.get(1)) && part(ast.get(2), unit) || wheel(ast.get(2)) && part(ast.get(1), unit));
    }

    /** The cosine or sine of a checked angle, a constant angle added at most. */
    private boolean wheel(JsonNode ast) {
        if (!ast.isArray() || ast.size() != 2 || !("cos".equals(ast.get(0).asText()) || "sin".equals(ast.get(0).asText()))) return false;
        return level(ast.get(1), radian);
    }

    private static boolean turned(JsonNode ast) {
        if (!ast.isArray()) return false;
        if (ast.size() == 2 && ("cos".equals(ast.get(0).asText()) || "sin".equals(ast.get(0).asText()))) return true;
        for (JsonNode child : ast) if (turned(child)) return true;
        return false;
    }

    /** Checked quantities of one unit put side by side: sums, differences, the larger, the smaller, the size. */
    private boolean level(JsonNode ast, String unit) {
        if (ast.isTextual()) return holds(ast.asText()) && unit.equals(unitOf.get(ast.asText()));
        // two temperatures in degrees Celsius are apart by kelvins
        if (unit.equals(kelvin) && ast.isArray() && ast.size() == 3 && "sub".equals(ast.get(0).asText()) && level(ast.get(1), celsius) && level(ast.get(2), celsius)) return true;
        if (ast.isNumber()) return ast.asDouble() == 0 || unit.equals(none) || unit.equals(radian);
        if (!ast.isArray() || ast.size() < 2) return false;
        if (!Set.of("add", "sub", "neg", "abs", "max", "min").contains(ast.get(0).asText())) return false;
        for (int i = 1; i < ast.size(); i++) if (!level(ast.get(i), unit)) return false;
        return true;
    }

    /** Checked, or one of a crowd whose members looked at are all checked. */
    private boolean holds(String name) {
        if (trusted.contains(name)) return true;
        int member = name.lastIndexOf("__");
        return member > 0 && name.substring(member + 2).chars().allMatch(Character::isDigit) && trusted.contains(name.substring(0, member) + "__0");
    }

    /** What is a checked quantity of the same object all through the run, or how fast one changes. */
    private String same(LawChecks.Symbol own) {
        double size = largest(own.values());
        if (own.get("of") == null || even(own.values()) || !(size > 0)) return null;
        for (LawChecks.Symbol other : computed.values()) {
            if (other == own || !confirmed.contains(other.id()) || !own.get("of").equals(other.get("of"))) continue;
            boolean like = unitOf.get(own.id()).equals(unitOf.get(other.id()));
            boolean pace = PACE.containsKey(unitOf.get(other.id())) && PACE.get(unitOf.get(other.id())).equals(unitOf.get(own.id()));
            String name = labelOf.getOrDefault(other.id(), other.id());
            if (like && near(own.values(), other.values(), 1e-9 * size)) return "bằng " + name + " trong suốt lần chạy";
            if (pace && near(own.values(), rateOf(other.values()), 0.01 * size)) return "là tốc độ biến thiên của " + name;
        }
        return null;
    }

    /** How fast a checked quantity of the same object swings in the run: a sine about its middle has u(t+h) + u(t−h) = 2·cos(ωh)·u(t). */
    private String beating(LawChecks.Symbol own, String role) {
        if (!even(own.values()) || own.get("of") == null || !(own.values()[0] > 0)) return null;
        double level = own.values()[0];
        double turning = role.equals("angular_frequency") ? level : role.equals("frequency") ? 2 * Math.PI * level : 2 * Math.PI / level;
        double pace = (time[time.length - 1] - time[0]) / (time.length - 1);
        int apart = 1;
        while (apart < time.length / 3 && Math.sin(turning * pace * apart) < 0.65 && turning * pace * apart < Math.PI / 2) apart++;
        if (Math.sin(turning * pace * apart) < 0.65 || turning * (time[time.length - 1] - time[0]) < 2 * Math.PI) return null;
        for (LawChecks.Symbol other : computed.values()) {
            if (other == own || !confirmed.contains(other.id()) || !own.get("of").equals(other.get("of")) || even(other.values())) continue;
            if (swings(other.values(), turning, apart)) return "đúng với dao động của " + labelOf.getOrDefault(other.id(), other.id()) + " trong lần chạy";
        }
        return null;
    }

    private boolean swings(double[] values, double turning, int apart) {
        double top = Double.NEGATIVE_INFINITY;
        double bottom = Double.POSITIVE_INFINITY;
        for (double value : values) { top = Math.max(top, value); bottom = Math.min(bottom, value); }
        double middle = (top + bottom) / 2;
        int seen = 0;
        for (int i = apart; i + apart < values.length; i++) {
            double before = time[i] - time[i - apart];
            if (Math.abs(time[i + apart] - time[i] - before) > 1e-6 * before) continue;
            double left = values[i - apart] + values[i + apart] - 2 * middle - 2 * Math.cos(turning * before) * (values[i] - middle);
            if (!(Math.abs(left) <= 0.01 * (top - bottom))) return false;
            seen++;
        }
        return seen >= 30;
    }

    private static boolean near(double[] one, double[] other, double limit) {
        for (int i = 0; i < one.length; i++) if (!Double.isNaN(other[i]) && !(Math.abs(one[i] - other[i]) <= limit)) return false;
        return true;
    }

    /** The slope between the samples before and after; none where the run has a corner beside it. */
    private double[] rateOf(double[] values) {
        double[] rate = new double[values.length];
        for (int i = 0; i < rate.length; i++) {
            if (i == 0 || i == rate.length - 1) { rate[i] = Double.NaN; continue; }
            double before = (values[i] - values[i - 1]) / (time[i] - time[i - 1]);
            double after = (values[i + 1] - values[i]) / (time[i + 1] - time[i]);
            boolean corner = false;
            for (double at : breaks) corner = corner || at >= time[i - 1] && at <= time[i + 1];
            rate[i] = corner ? Double.NaN : (before + after) / 2;
        }
        return rate;
    }

    /** The highest or lowest value a checked quantity of the same unit and object has had so far. */
    private String highest(LawChecks.Symbol own) {
        double[] mine = own.values();
        if (even(mine)) return null;
        for (LawChecks.Symbol other : computed.values()) {
            if (other == own || !confirmed.contains(other.id()) || !unitOf.get(own.id()).equals(unitOf.get(other.id()))
                    || own.get("of") != null && !own.get("of").equals(other.get("of"))) continue;
            for (int sign = 1; sign >= -1; sign -= 2) {
                double top = sign * mine[0];
                // measured against the smaller of the two: beside a depth of metres a bubble of millimetres would fit anything
                double size = Math.min(largest(mine), largest(other.values()));
                boolean fits = size > 0;
                for (int i = 0; fits && i < mine.length; i++) {
                    top = Math.max(top, sign * other.values()[i]);
                    // between two frames the top may lie a little higher than either
                    fits = Math.abs(sign * mine[i] - top) <= 0.005 * size;
                }
                if (fits) return "là giá trị " + (sign > 0 ? "lớn" : "nhỏ") + " nhất từ đầu đến lúc đó của " + labelOf.getOrDefault(other.id(), other.id());
            }
        }
        return null;
    }

    private static double largest(double[] values) {
        double size = 0;
        for (double value : values) size = Math.max(size, Math.abs(value));
        return size;
    }

    /** The angle, seen from one object, between the directions to two others, worked out from their checked positions. */
    private String between(LawChecks.Symbol own) {
        if (even(own.values())) return null;
        Map<String, Map<String, double[]>> places = new LinkedHashMap<>();
        for (LawChecks.Symbol symbol : computed.values())
            if ("position".equals(symbol.get("role")) && symbol.get("of") != null && symbol.get("axis") != null && confirmed.contains(symbol.id()))
                places.computeIfAbsent(symbol.get("of"), ignored -> new LinkedHashMap<>()).put(symbol.get("axis"), symbol.values());
        List<String> objects = new ArrayList<>(places.keySet());
        if (objects.size() < 3 || objects.size() > OBJECTS) return null;
        for (String at : objects) for (int i = 0; i < objects.size(); i++) for (int j = i + 1; j < objects.size(); j++) {
            if (objects.get(i).equals(at) || objects.get(j).equals(at)) continue;
            if (sees(own.values(), places.get(at), places.get(objects.get(i)), places.get(objects.get(j))))
                return "là góc giữa hai hướng nhìn từ " + at + " tới " + objects.get(i) + " và " + objects.get(j) + ", tính từ các toạ độ đã đối chiếu";
        }
        return null;
    }

    private static boolean sees(double[] angle, Map<String, double[]> at, Map<String, double[]> one, Map<String, double[]> other) {
        if (at.size() < 2 || !at.keySet().equals(one.keySet()) || !at.keySet().equals(other.keySet())) return false;
        for (int i = 0; i < angle.length; i++) {
            double dot = 0;
            double a = 0;
            double b = 0;
            for (String axis : at.keySet()) {
                double u = one.get(axis)[i] - at.get(axis)[i];
                double v = other.get(axis)[i] - at.get(axis)[i];
                dot += u * v;
                a += u * u;
                b += v * v;
            }
            if (!(a > 0 && b > 0)) return false;
            if (!(Math.abs(Math.abs(angle[i]) - Math.acos(Math.clamp(dot / Math.sqrt(a * b), -1.0, 1.0))) <= 1e-3)) return false;
        }
        return true;
    }

    /** Whether every name of an expression is checked or set (or the quantity itself, for one that switches). */
    private boolean known(JsonNode ast, String self) {
        Set<String> names = new LinkedHashSet<>();
        named(ast, names);
        return !names.isEmpty() && names.stream().allMatch(name -> trusted.contains(name) || name.equals(self));
    }

    private static void named(JsonNode ast, Set<String> into) {
        if (ast.isTextual()) into.add(ast.asText());
        else if (ast.isArray()) for (int i = 1; i < ast.size(); i++) named(ast.get(i), into);
    }

    /** The unit of the first checked name in an expression. */
    private String unitWithin(JsonNode ast) {
        Set<String> names = new LinkedHashSet<>();
        named(ast, names);
        return names.stream().filter(trusted::contains).map(unitOf::get).filter(java.util.Objects::nonNull).findFirst().orElse(null);
    }

    private static boolean one(JsonNode ast) { return ast.isNumber() && ast.asDouble() == 1; }

    private static boolean zero(JsonNode ast) {
        if (ast.isNumber()) return ast.asDouble() == 0;
        return ast.isArray() && ast.size() == 3 && ("div".equals(ast.get(0).asText()) || "mul".equals(ast.get(0).asText())) && zero(ast.get(1));
    }

    private static boolean even(double[] values) {
        for (double value : values) if (!(Math.abs(value - values[0]) <= 1e-9 * Math.max(Math.abs(values[0]), Double.MIN_NORMAL))) return false;
        return true;
    }
}
