package com.example.backend.system.physics.service;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.function.UnaryOperator;

/**
 * Whether a quantity told at every point of a line is a wave of the wavelength, frequency and amplitude the laws have
 * checked. A sine of wave number k obeys u(x+h) + u(x−h) = 2·cos(kh)·u(x) wherever its phase starts and whichever way
 * it runs, and so does a standing wave; at a fixed point the same holds over time with the angular frequency. So the
 * whole shape is checked without asking how its author wrote it. What does not fit is left unchecked, never flagged:
 * a quantity along a line need not be a wave.
 */
final class WaveShapes {
    /** The value of the quantity at a place, in one frame of the run. */
    interface Shape { double at(double place, int frame); }

    private static final double TOLERANCE = 0.02;
    private static final double TURN = 2 * Math.PI;
    private static final int PLACES = 40;
    private static final int INSTANTS = 12;
    /** Values are compared this far apart (as the sine of the angle between them): closer, a wrong frequency would hardly show. */
    private static final double APART = 0.65;
    /** Fewer points than this that say something prove nothing. */
    private static final int ENOUGH = 30;
    private static final List<String> AMPLITUDES = List.of("amplitude", "antinode_amplitude", "source_amplitude");

    private final List<LawChecks.Symbol> symbols;
    private final Set<String> checked;
    private final double[] time;
    private final UnaryOperator<String> canonical;

    WaveShapes(List<LawChecks.Symbol> symbols, Set<String> checked, double[] time, UnaryOperator<String> canonical) {
        this.symbols = symbols;
        this.checked = checked;
        this.time = time;
        this.canonical = canonical;
    }

    /** What makes the shape right, in words for the teacher; null where that cannot be told. */
    String confirm(String unit, String axisUnit, double from, double to, Shape shape) {
        String fading = fading(unit, axisUnit, from, to, shape);
        if (fading != null) return fading;
        double wavelength = only(List.of("wavelength"), "m");
        // the wave may be told by its speed and frequency alone
        if (!(wavelength > 0)) wavelength = TURN * only(List.of("wave_speed"), canonical.apply("m/s")) / turning();
        if (!"m".equals(canonical.apply(axisUnit)) || !(wavelength > 0) || !(to > from)) return null;
        double step = Math.min(wavelength / 7.3, (to - from) / 2.05);
        // too short a stretch of the wave looks straight whatever its wavelength
        if (Math.sin(TURN * step / wavelength) < APART) return null;
        double[][] values = new double[PLACES][];
        double height = 0;
        for (int i = 0; i < PLACES; i++) {
            values[i] = along(from + step + (to - from - 2 * step) * i / (PLACES - 1), shape);
            for (double value : values[i]) if (Double.isFinite(value)) height = Math.max(height, Math.abs(value));
        }
        if (height > 0 && still(values, height) && envelope(from, to, wavelength, height, shape) && tall(unit, height)) return "có dạng biên độ của sóng dừng, đúng bước sóng và biên độ đã đối chiếu";
        if (!(height > 0) || !inSpace(from, to, step, TURN / wavelength, height, shape) || !tall(unit, height)) return null;
        if (still(values, height)) return "có dạng sóng hình sin đúng bước sóng đã đối chiếu";
        double turning = turning();
        if (!(turning > 0) || !inTime(values, turning, height)) return null;
        return "có dạng sóng hình sin đúng bước sóng, tần số và biên độ đã đối chiếu tại mọi điểm";
    }

    /** The amplitude along a standing wave, A·|sin| of the place: its square is a sine of half the wavelength about its middle. */
    private boolean envelope(double from, double to, double wavelength, double height, Shape shape) {
        double step = Math.min(wavelength / 14.6, (to - from) / 2.05);
        if (Math.sin(2 * TURN * step / wavelength) < APART) return false;
        double cosine = Math.cos(2 * TURN * step / wavelength);
        for (int i = 0; i < PLACES; i++) {
            double place = from + step + (to - from - 2 * step) * i / (PLACES - 1);
            double[] near = new double[3];
            for (int j = 0; j < 3; j++) {
                double value = shape.at(place + (j - 1) * step, 0);
                if (!(value >= 0)) return false;
                near[j] = 2 * value * value / (height * height) - 1;
            }
            if (Math.abs(near[0] + near[2] - 2 * cosine * near[1]) > 2 * TOLERANCE) return false;
        }
        return true;
    }

    /** What passes through a layer, along its depth: e^(−μx) of the checked attenuation coefficient, starting whole. */
    private String fading(String unit, String axisUnit, double from, double to, Shape shape) {
        double rate = only(List.of("attenuation_coefficient"), canonical.apply("1/m"));
        // a thickness told in millimetres brings the same unit under its other spelling
        if (!(rate > 0)) rate = only(List.of("attenuation_coefficient"), "m^-1");
        if (!"m".equals(canonical.apply(axisUnit)) || !(rate > 0) || !(to > from) || rate * (to - from) < 0.05) return null;
        double whole = shape.at(from, 0);
        if (!(whole > 0) || canonical.apply("1").equals(canonical.apply(unit)) && Math.abs(whole - Math.exp(-rate * from)) > TOLERANCE) return null;
        for (int n = 0; n < INSTANTS; n++) {
            int frame = (int) Math.round(n * (time.length - 1) / (double) (INSTANTS - 1));
            for (int i = 0; i < PLACES; i++) {
                double deep = (to - from) * i / (PLACES - 1);
                if (!(Math.abs(shape.at(from + deep, frame) - shape.at(from, frame) * Math.exp(-rate * deep)) <= TOLERANCE * whole)) return null;
            }
        }
        return "giảm theo hàm mũ đúng hệ số suy giảm đã đối chiếu tại mọi độ sâu";
    }

    private double[] along(double place, Shape shape) {
        double[] values = new double[time.length];
        for (int k = 0; k < values.length; k++) values[k] = shape.at(place, k);
        return values;
    }

    private boolean inSpace(double from, double to, double step, double k, double height, Shape shape) {
        int told = 0;
        for (int n = 0; n < INSTANTS; n++) {
            int frame = (int) Math.round(n * (time.length - 1) / (double) (INSTANTS - 1));
            for (int i = 0; i < PLACES; i++) {
                double place = from + step + (to - from - 2 * step) * i / (PLACES - 1);
                int said = says(shape.at(place - step, frame), shape.at(place, frame), shape.at(place + step, frame), Math.cos(k * step), height);
                if (said < 0) return false;
                told += said;
            }
        }
        return told >= ENOUGH;
    }

    private boolean inTime(double[][] values, double turning, double height) {
        double pace = (time[time.length - 1] - time[0]) / (time.length - 1);
        int apart = 1;
        while (apart < time.length / 3 && Math.abs(Math.sin(turning * pace * apart)) < APART) apart++;
        if (Math.abs(Math.sin(turning * pace * apart)) < APART) return false;
        int told = 0;
        for (double[] own : values) {
            for (int k = apart; k + apart < time.length; k++) {
                double before = time[k] - time[k - apart];
                if (Math.abs(time[k + apart] - time[k] - before) > 1e-6 * before) continue;
                int said = says(own[k - apart], own[k], own[k + apart], Math.cos(turning * before), height);
                if (said < 0) return false;
                told += said;
            }
        }
        return told >= ENOUGH;
    }

    /** 1 where three evenly spaced values are those of the sine, −1 where they are not, 0 where the wave has not come yet or its front lies between. */
    private static int says(double before, double here, double after, double cosine, double height) {
        if (!Double.isFinite(before) || !Double.isFinite(here) || !Double.isFinite(after)) return 0;
        if (before == 0 || here == 0 || after == 0) return 0;
        return Math.abs(before + after - 2 * cosine * here) <= TOLERANCE * height ? 1 : -1;
    }

    /** The height of the wave is a checked amplitude, or 1 for a shape told without a unit. */
    private boolean tall(String unit, double height) {
        String own = canonical.apply(unit);
        if (canonical.apply("1").equals(own)) return Math.abs(height - 1) <= 2 * TOLERANCE;
        for (LawChecks.Symbol symbol : symbols) {
            if (!AMPLITUDES.contains(symbol.get("role")) || !known(symbol) || !java.util.Objects.equals(own, canonical.apply(symbol.unit()))) continue;
            if (Math.abs(height - Math.abs(symbol.values()[0])) <= 2 * TOLERANCE * height) return true;
        }
        return false;
    }

    private static boolean still(double[][] values, double height) {
        for (double[] own : values) for (double value : own) if (Math.abs(value - own[0]) > 1e-9 * height) return false;
        return true;
    }

    /** The one angular frequency of the run, however it is told. */
    private double turning() {
        List<Double> found = new ArrayList<>();
        for (LawChecks.Symbol symbol : symbols) {
            if (!known(symbol) || symbol.get("role") == null) continue;
            double value = symbol.values()[0];
            double own = switch (symbol.get("role")) {
                case "angular_frequency" -> value;
                case "frequency" -> TURN * value;
                case "period" -> TURN / value;
                default -> Double.NaN;
            };
            if (own > 0 && Double.isFinite(own) && found.stream().noneMatch(other -> Math.abs(other - own) <= 1e-3 * own)) found.add(own);
        }
        return found.size() == 1 ? found.getFirst() : Double.NaN;
    }

    private double only(List<String> roles, String unit) {
        List<Double> found = new ArrayList<>();
        for (LawChecks.Symbol symbol : symbols) {
            if (!roles.contains(symbol.get("role")) || !known(symbol) || !symbol.unit().equals(unit) && !unit.equals(canonical.apply(symbol.unit()))) continue;
            double value = symbol.values()[0];
            if (found.stream().noneMatch(other -> Math.abs(other - value) <= 1e-3 * Math.abs(value))) found.add(value);
        }
        return found.size() == 1 ? found.getFirst() : Double.NaN;
    }

    /** Checked by a law or set by the teacher, and one value all through the run. */
    private boolean known(LawChecks.Symbol symbol) {
        if (!symbol.given() && !checked.contains(symbol.id())) return false;
        double[] values = symbol.values();
        for (double value : values) if (!(Math.abs(value - values[0]) <= 1e-9 * Math.abs(values[0]))) return false;
        return values.length > 0;
    }
}
