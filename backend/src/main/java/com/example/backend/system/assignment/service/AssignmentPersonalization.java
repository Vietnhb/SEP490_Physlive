package com.example.backend.system.assignment.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.simulation.service.AIService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.random.RandomGenerator;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * "Mỗi học sinh một đề": each student of a measurement or a parameter investigation gets their own values for the
 * parameters the teacher picked, and an investigation also gets a mystery value of the parameter under study whose
 * outcome the student has to work out from the rule they found. Every answer is solved from the simulation's own
 * signed plan on the server, so it is never taken from the client and never shown to the student.
 *
 * <p>Stored in {@code assignments.parameter_template}:
 * {@code {varied:[{name,label,unit,min,max,step}], challenge:{name,label,unit,min,max,step,outcome,outcomeLabel,tolerancePercent,window}?,
 * grading:{tolerancePercent, nearPercent, reference}, students:{"<id>":{code, values:{name:value}, challenge?, expected}}}}.
 * The teacher sets both percentages: within tolerancePercent of the answer is right, within nearPercent is "almost",
 * a hint for the teacher only (the score is always the teacher's).
 */
@Service
@RequiredArgsConstructor
public class AssignmentPersonalization {
    static final String MEASUREMENT = "MEASUREMENT";
    static final String INVESTIGATION = "PARAMETER_INVESTIGATION";
    private static final String VARIED = "varied";
    private static final String CHALLENGE = "challenge";
    private static final String STUDENTS = "students";
    private static final String VALUES = "values";
    private static final String EXPECTED = "expected";
    private static final String GRADING = "grading";
    private static final String TOLERANCE = "tolerancePercent";
    private static final String NEAR = "nearPercent";
    private static final String REFERENCE = "reference";
    private static final String TIMELINE_PREFIX = "timeline.";
    private static final int MAX_VARIED = 3;
    /** Solving is about a second each; a class of 40 is ready in a few seconds without starving the pool. */
    private static final ExecutorService SOLVERS = Executors.newFixedThreadPool(4, runnable -> {
        Thread thread = new Thread(runnable, "assignment-variant-solver");
        thread.setDaemon(true);
        return thread;
    });
    /** Answers just worked out: the teacher checks the versions, then gives the work, and each is solved once. */
    private static final int ANSWERS_KEPT = 4_000;
    private static final long ANSWERS_KEPT_MS = 15 * 60_000L;
    private record Answer(double value, long at) { }
    private final Map<String, Answer> answers = java.util.Collections.synchronizedMap(new LinkedHashMap<>() {
        @Override protected boolean removeEldestEntry(Map.Entry<String, Answer> eldest) { return size() > ANSWERS_KEPT; }
    });
    private final AIService solver;
    private final RandomGenerator random = RandomGenerator.getDefault();

    /** A declared slider of the saved simulation. */
    private record Declared(String name, String label, String unit, double value, double min, double max, double step) { }

    /** Whether the request asks for personal versions at all. */
    public static boolean requested(JsonNode personalization) {
        return personalization != null && personalization.isObject() && personalization.path(STUDENTS).isObject();
    }

    /**
     * The validated template with each student's answer solved from the saved plan. {@code saved} is the raw result
     * of the run the students get; every assigned student needs a version.
     */
    public ObjectNode build(JsonNode personalization, String activityType, JsonNode questions, JsonNode saved, Set<Integer> studentIds) {
        if (!MEASUREMENT.equals(activityType) && !INVESTIGATION.equals(activityType))
            throw ApiException.badRequest("Chỉ bài đo lường và bài khảo sát thông số mới giao được đề riêng cho từng học sinh.");
        Map<String, Declared> declared = declared(saved);
        String focus = questions.path("investigation").path("parameterKey").asText("");
        ObjectNode template = JsonNodeFactory.instance.objectNode();
        ObjectNode grading = grading(personalization.path(GRADING));
        var varied = template.putArray(VARIED);
        Set<String> names = new TreeSet<>();
        for (JsonNode item : personalization.path(VARIED)) {
            Declared parameter = declared.get(item.path("name").asText(""));
            if (parameter == null) throw ApiException.badRequest("Thông số đổi theo học sinh không có trong mô phỏng: " + item.path("name").asText(""));
            if (parameter.name().equals(focus)) throw ApiException.badRequest("Thông số học sinh khảo sát không thể cố định theo đề riêng; hãy dùng giá trị bí ẩn.");
            if (!names.add(parameter.name())) throw ApiException.badRequest("Mỗi thông số chỉ chọn một lần.");
            varied.add(range(item, parameter));
        }
        if (names.size() > MAX_VARIED) throw ApiException.badRequest("Chọn tối đa " + MAX_VARIED + " thông số đổi theo học sinh.");
        ObjectNode challenge = null;
        if (INVESTIGATION.equals(activityType)) {
            Declared parameter = declared.get(focus);
            if (parameter == null) throw ApiException.badRequest("Không thể điều chỉnh tham số khảo sát trong mô phỏng này");
            String outcome = fieldKey(questions.path("investigation").path("outcomeSource").asText(""));
            if (outcome.isBlank()) throw ApiException.badRequest("Đề riêng của bài khảo sát cần chọn đại lượng cần quan sát.");
            challenge = range(personalization.path(CHALLENGE), parameter);
            challenge.put("outcome", outcome);
            challenge.put("outcomeLabel", questions.path("investigation").path("outcomeLabel").asText(""));
            // the student's ticket states the tolerance the teacher set
            challenge.put(TOLERANCE, grading.path(TOLERANCE).asDouble());
            challenge.put("window", window(challenge));
            template.set(CHALLENGE, challenge);
        } else {
            if (names.isEmpty()) throw ApiException.badRequest("Chọn ít nhất một thông số đổi theo học sinh.");
            String source = questions.path("measurement").path("seriesSource").asText("");
            if (!source.startsWith(TIMELINE_PREFIX)) throw ApiException.badRequest("Đề riêng cần mô phỏng dựng bằng thư viện mới (có thanh trượt thông số).");
        }
        template.set(GRADING, grading);
        ObjectNode students = template.putObject(STUDENTS);
        List<Integer> ordered = new ArrayList<>(new TreeSet<>(studentIds));
        int code = 1;
        for (Integer studentId : ordered) {
            JsonNode given = personalization.path(STUDENTS).path(String.valueOf(studentId));
            ObjectNode entry = given.isObject() ? copyEntry(given, template, declared) : draw(template, declared);
            entry.put("code", code++);
            students.set(String.valueOf(studentId), entry);
        }
        solveAll(template, activityType, questions, saved);
        grading.put(REFERENCE, reference(template));
        return template;
    }

    /**
     * The typical size of the class's answers (median of the non-zero |answers|). A percentage of an answer that is
     * zero, or tiny next to the others (a velocity read the moment the body stops), means nothing; the verdict then
     * measures the gap against the teacher's percentage of this size instead. 0 when every answer is 0.
     */
    static double reference(JsonNode template) {
        List<Double> sizes = new ArrayList<>();
        template.path(STUDENTS).forEach(entry -> {
            double value = Math.abs(entry.path(EXPECTED).asDouble(0));
            if (value > 0 && Double.isFinite(value)) sizes.add(value);
        });
        if (sizes.isEmpty()) return 0;
        sizes.sort(Double::compare);
        int middle = sizes.size() / 2;
        return sizes.size() % 2 == 1 ? sizes.get(middle) : (sizes.get(middle - 1) + sizes.get(middle)) / 2;
    }

    /**
     * The template after the students of the assignment changed: kept versions stay, new students draw theirs,
     * the versions of removed students go and every answer is solved again (a changed task changes them).
     */
    public ObjectNode rebuild(JsonNode template, String activityType, JsonNode questions, JsonNode saved, Set<Integer> studentIds) {
        if (template == null || !template.isObject()) return null;
        if (!MEASUREMENT.equals(activityType) && !INVESTIGATION.equals(activityType)) return null;
        ObjectNode request = template.deepCopy();
        if (!request.path(GRADING).isObject()) {
            // versions made before the teacher set the percentages keep the rule they were graded by
            double tolerance = template.path(CHALLENGE).path(TOLERANCE).asDouble(5);
            request.putObject(GRADING).put(TOLERANCE, tolerance).put(NEAR, Math.max(15, tolerance * 3));
        }
        ObjectNode students = request.putObject(STUDENTS);
        template.path(STUDENTS).fields().forEachRemaining(entry -> {
            if (studentIds.contains(Integer.valueOf(entry.getKey()))) students.set(entry.getKey(), entry.getValue());
        });
        ObjectNode built = build(request, activityType, questions, saved, studentIds);
        // codes stay with the students who already had them; new students continue after the highest
        int next = 1 + template.path(STUDENTS).findValues("code").stream().mapToInt(JsonNode::asInt).max().orElse(0);
        for (var entry : (Iterable<Map.Entry<String, JsonNode>>) built.path(STUDENTS)::fields) {
            JsonNode before = template.path(STUDENTS).path(entry.getKey());
            ((ObjectNode) entry.getValue()).put("code", before.isObject() ? before.path("code").asInt() : next++);
        }
        return built;
    }

    /** What the student sees: their values, their mystery value and the labels, never the answer. */
    public static JsonNode forStudent(JsonNode template, Integer studentId) {
        JsonNode entry = entry(template, studentId);
        if (entry == null) return null;
        ObjectNode shown = JsonNodeFactory.instance.objectNode();
        shown.put("code", entry.path("code").asInt());
        shown.set(VARIED, template.path(VARIED));
        shown.set(VALUES, entry.path(VALUES));
        if (template.path(GRADING).isObject()) shown.putObject(GRADING).put(TOLERANCE, template.path(GRADING).path(TOLERANCE).asDouble());
        if (template.path(CHALLENGE).isObject()) {
            ObjectNode challenge = template.path(CHALLENGE).deepCopy();
            challenge.set("value", entry.path(CHALLENGE));
            shown.set(CHALLENGE, challenge);
        }
        return shown;
    }

    /** A student's version with its answer and the labels the teacher grades with; null without one. */
    public static JsonNode forTeacher(JsonNode template, Integer studentId) {
        JsonNode entry = entry(template, studentId);
        if (entry == null) return null;
        ObjectNode shown = (ObjectNode) forStudent(template, studentId);
        shown.set(EXPECTED, entry.path(EXPECTED));
        if (template.path(GRADING).isObject()) shown.set(GRADING, template.path(GRADING));
        return shown;
    }

    static JsonNode entry(JsonNode template, Integer studentId) {
        if (template == null || studentId == null) return null;
        JsonNode entry = template.path(STUDENTS).path(String.valueOf(studentId));
        return entry.isObject() ? entry : null;
    }

    /**
     * The slider values a student may solve: their own values for the varied parameters, the stored values for the
     * rest of a measurement, and never the mystery value of an investigation (or close to it).
     */
    public static void enforce(ObjectNode values, JsonNode template, Integer studentId, String activityType, JsonNode saved) {
        JsonNode entry = entry(template, studentId);
        if (entry == null) return;
        if (MEASUREMENT.equals(activityType)) {
            values.removeAll();
            values.setAll(baseValues(saved));
        }
        entry.path(VALUES).fields().forEachRemaining(field -> values.put(field.getKey(), field.getValue().asDouble()));
        JsonNode challenge = template.path(CHALLENGE);
        if (challenge.isObject() && values.path(challenge.path("name").asText()).isNumber()) {
            double chosen = values.path(challenge.path("name").asText()).asDouble();
            if (Math.abs(chosen - entry.path(CHALLENGE).asDouble()) < challenge.path("window").asDouble())
                throw ApiException.badRequest("Giá trị này nằm trong vùng bí ẩn của bạn — hãy suy ra kết quả từ quy luật tìm được với các giá trị khác.");
        }
    }

    // ---- building ----

    /** The two percentages the teacher set: right within the tolerance, "almost" within the wider near band. */
    private static ObjectNode grading(JsonNode given) {
        if (!given.path(TOLERANCE).isNumber() || !given.path(NEAR).isNumber())
            throw ApiException.badRequest("Hãy nhập sai số chấp nhận (%) và mức gần đúng (%) cho đáp số của đề riêng.");
        double tolerance = given.path(TOLERANCE).asDouble();
        double near = given.path(NEAR).asDouble();
        if (!Double.isFinite(tolerance) || tolerance <= 0 || tolerance > 50)
            throw ApiException.badRequest("Sai số chấp nhận phải lớn hơn 0% và không quá 50%.");
        if (!Double.isFinite(near) || near < tolerance || near > 100)
            throw ApiException.badRequest("Mức gần đúng phải từ sai số chấp nhận (" + plain(tolerance) + "%) đến 100%.");
        return JsonNodeFactory.instance.objectNode().put(TOLERANCE, tolerance).put(NEAR, near);
    }

    private static Map<String, Declared> declared(JsonNode saved) {
        if (saved == null || !saved.path("planSignature").isTextual() || !saved.path("simulationSpec").isObject())
            throw ApiException.badRequest("Đề riêng cần mô phỏng dựng bằng thư viện mới (có thanh trượt thông số).");
        Map<String, Declared> declared = new LinkedHashMap<>();
        JsonNode stored = baseValues(saved);
        for (JsonNode parameter : saved.path("parameters")) {
            double min = parameter.path("min").asDouble(Double.NaN);
            double max = parameter.path("max").asDouble(Double.NaN);
            if (!Double.isFinite(min) || !Double.isFinite(max) || min >= max) continue;
            String name = parameter.path("name").asText();
            double step = parameter.path("step").asDouble(0);
            declared.put(name, new Declared(name, parameter.path("label").asText(name), parameter.path("unit").asText(""),
                    stored.path(name).asDouble(parameter.path("value").asDouble()), min, max, step > 0 ? step : (max - min) / 100));
        }
        return declared;
    }

    /** The values the saved scene was stored with: its saved slider positions, else each parameter's own value. */
    private static ObjectNode baseValues(JsonNode saved) {
        ObjectNode values = JsonNodeFactory.instance.objectNode();
        for (JsonNode parameter : saved.path("parameters")) values.put(parameter.path("name").asText(), parameter.path("value").asDouble());
        saved.path("savedParameters").fields().forEachRemaining(field -> {
            if (field.getValue().isNumber()) values.put(field.getKey(), field.getValue().asDouble());
        });
        return values;
    }

    /** The teacher's range for one parameter, inside the simulation's own bounds. */
    private static ObjectNode range(JsonNode item, Declared parameter) {
        double min = item.path("min").asDouble(Double.NaN);
        double max = item.path("max").asDouble(Double.NaN);
        double step = item.path("step").asDouble(parameter.step());
        if (!Double.isFinite(min) || !Double.isFinite(max) || min >= max || min < parameter.min() - 1e-9 || max > parameter.max() + 1e-9)
            throw ApiException.badRequest("Khoảng giá trị của \"" + parameter.label() + "\" phải nằm trong " + plain(parameter.min()) + "–" + plain(parameter.max()) + ".");
        if (!Double.isFinite(step) || step <= 0 || step > max - min) throw ApiException.badRequest("Bước nhảy của \"" + parameter.label() + "\" không hợp lệ.");
        ObjectNode range = JsonNodeFactory.instance.objectNode();
        range.put("name", parameter.name());
        range.put("label", parameter.label());
        range.put("unit", parameter.unit());
        range.put("min", min);
        range.put("max", max);
        range.put("step", step);
        return range;
    }

    /** Half-width of the locked zone around a mystery value: wide enough that a near value gives nothing away. */
    private static double window(JsonNode challenge) {
        double span = challenge.path("max").asDouble() - challenge.path("min").asDouble();
        return Math.max(challenge.path("step").asDouble(), span * 0.04);
    }

    /** A version the teacher wrote by hand: every value present and within the simulation's bounds. */
    private static ObjectNode copyEntry(JsonNode given, JsonNode template, Map<String, Declared> declared) {
        ObjectNode entry = JsonNodeFactory.instance.objectNode();
        ObjectNode values = entry.putObject(VALUES);
        for (JsonNode range : template.path(VARIED)) {
            String name = range.path("name").asText();
            values.put(name, checked(given.path(VALUES).path(name), declared.get(name)));
        }
        JsonNode challenge = template.path(CHALLENGE);
        if (challenge.isObject()) {
            Declared focus = declared.get(challenge.path("name").asText());
            double mystery = checked(given.path(CHALLENGE), focus);
            // the run the student opens on must not already show the answer
            if (Math.abs(mystery - focus.value()) < challenge.path("window").asDouble())
                throw ApiException.badRequest("Giá trị bí ẩn " + plain(mystery) + " quá gần giá trị ban đầu của mô phỏng (" + plain(focus.value()) + "); hãy chọn giá trị khác.");
            entry.put(CHALLENGE, mystery);
        }
        return entry;
    }

    private static double checked(JsonNode value, Declared parameter) {
        if (!value.isNumber() || !Double.isFinite(value.asDouble()))
            throw ApiException.badRequest("Thiếu giá trị \"" + parameter.label() + "\" cho một học sinh.");
        double number = value.asDouble();
        if (number < parameter.min() - 1e-9 || number > parameter.max() + 1e-9)
            throw ApiException.badRequest("Giá trị \"" + parameter.label() + "\" = " + plain(number) + " nằm ngoài giới hạn của mô phỏng (" + plain(parameter.min()) + "–" + plain(parameter.max()) + ").");
        return number;
    }

    /** A random version within the teacher's ranges, on their steps. */
    private ObjectNode draw(JsonNode template, Map<String, Declared> declared) {
        ObjectNode entry = JsonNodeFactory.instance.objectNode();
        ObjectNode values = entry.putObject(VALUES);
        for (JsonNode range : template.path(VARIED)) values.put(range.path("name").asText(), pick(range));
        JsonNode challenge = template.path(CHALLENGE);
        if (challenge.isObject()) {
            // away from the value the run opens on, so the first run gives nothing away
            double start = declared.get(challenge.path("name").asText()).value();
            double mystery = pick(challenge);
            for (int attempt = 0; attempt < 30 && Math.abs(mystery - start) < challenge.path("window").asDouble(); attempt++) mystery = pick(challenge);
            if (Math.abs(mystery - start) < challenge.path("window").asDouble())
                throw ApiException.badRequest("Khoảng giá trị bí ẩn quá hẹp quanh giá trị ban đầu của mô phỏng; hãy mở rộng khoảng.");
            entry.put(CHALLENGE, mystery);
        }
        return entry;
    }

    private double pick(JsonNode range) {
        double min = range.path("min").asDouble();
        double step = range.path("step").asDouble();
        long steps = (long) Math.floor((range.path("max").asDouble() - min) / step + 1e-9);
        double value = min + step * random.nextLong(steps + 1);
        return Double.parseDouble(String.format(java.util.Locale.ROOT, "%.10g", value));
    }

    // ---- solving ----

    private void solveAll(ObjectNode template, String activityType, JsonNode questions, JsonNode saved) {
        List<CompletableFuture<Void>> jobs = new ArrayList<>();
        for (var field : (Iterable<Map.Entry<String, JsonNode>>) template.path(STUDENTS)::fields) {
            ObjectNode entry = (ObjectNode) field.getValue();
            jobs.add(CompletableFuture.runAsync(() -> entry.put(EXPECTED, answer(entry, template, activityType, questions, saved)), SOLVERS));
        }
        try {
            CompletableFuture.allOf(jobs.toArray(CompletableFuture[]::new)).join();
        } catch (java.util.concurrent.CompletionException failed) {
            if (failed.getCause() instanceof ApiException api) throw api;
            throw ApiException.badRequest("Chưa tính được đáp án cho một đề riêng. Hãy thu hẹp khoảng giá trị rồi thử lại.");
        }
    }

    /** The answer of one version: the measured value at the teacher's time, or the outcome at the end of the run. */
    private double answer(JsonNode entry, JsonNode template, String activityType, JsonNode questions, JsonNode saved) {
        ObjectNode values = baseValues(saved);
        entry.path(VALUES).fields().forEachRemaining(field -> values.put(field.getKey(), field.getValue().asDouble()));
        String key;
        double time;
        if (INVESTIGATION.equals(activityType)) {
            values.put(template.path(CHALLENGE).path("name").asText(), entry.path(CHALLENGE).asDouble());
            key = template.path(CHALLENGE).path("outcome").asText();
            time = Double.POSITIVE_INFINITY;
        } else {
            key = fieldKey(questions.path("measurement").path("seriesSource").asText(""));
            time = questions.path("measurement").path("sampleTime").asDouble();
        }
        String question = String.join("|", saved.path("planSignature").asText(), values.toString(), key, String.valueOf(time));
        Answer known = answers.get(question);
        if (known != null && System.currentTimeMillis() - known.at() < ANSWERS_KEPT_MS) return known.value();
        ObjectNode request = JsonNodeFactory.instance.objectNode();
        for (String field : List.of("schemaId", "schemaVersion", "description", "planSignature", "simulationSpec"))
            request.set(field, saved.path(field));
        request.set("parameters", values);
        double value = sample(solver.runStored(request).path("solverTimeline").path("frames"), key, time);
        if (Double.isFinite(value)) answers.put(question, new Answer(value, System.currentTimeMillis()));
        else throw ApiException.badRequest("Với " + describe(entry, template) + " mô phỏng không có giá trị cần đo; hãy chọn khoảng giá trị khác.");
        return value;
    }

    private static String describe(JsonNode entry, JsonNode template) {
        List<String> parts = new ArrayList<>();
        for (JsonNode range : template.path(VARIED))
            parts.add(range.path("label").asText() + " = " + plain(entry.path(VALUES).path(range.path("name").asText()).asDouble()));
        if (template.path(CHALLENGE).isObject()) parts.add(template.path(CHALLENGE).path("label").asText() + " = " + plain(entry.path(CHALLENGE).asDouble()));
        return String.join(", ", parts);
    }

    /** The field's value at {@code time} (linear between samples), or at the last sample for an infinite time. */
    static double sample(JsonNode frames, String key, double time) {
        double previousT = Double.NaN;
        double previousV = Double.NaN;
        double last = Double.NaN;
        for (JsonNode frame : frames) {
            JsonNode value = frame.path("values").path(key);
            if (!frame.path("t").isNumber() || !value.isNumber()) continue;
            double t = frame.path("t").asDouble();
            double v = value.asDouble();
            if (t >= time - 1e-9) {
                if (Double.isNaN(previousT) || t == previousT) return v;
                return previousV + (time - previousT) / (t - previousT) * (v - previousV);
            }
            previousT = t;
            previousV = v;
            last = v;
        }
        // a time past the end of a run that stopped early (a car at rest) reads the last value
        return last;
    }

    static String fieldKey(String source) {
        return source.startsWith(TIMELINE_PREFIX) ? source.substring(TIMELINE_PREFIX.length()) : source;
    }

    private static String plain(double value) {
        return java.math.BigDecimal.valueOf(value).stripTrailingZeros().toPlainString().replace('.', ',');
    }
}
