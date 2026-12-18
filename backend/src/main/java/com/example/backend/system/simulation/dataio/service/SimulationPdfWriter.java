package com.example.backend.system.simulation.dataio.service;

import com.fasterxml.jackson.databind.JsonNode;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType0Font;

/**
 * A simulation report a teacher can hand out: the problem, the inputs, the results and a sampled table, labelled
 * with the names and units the scene shows (never the solver's keys), in a font that carries Vietnamese.
 */
final class SimulationPdfWriter {
    private static final float MARGIN = 50;
    private static final float WIDTH = PDRectangle.A4.getWidth() - 2 * MARGIN;
    private static final int TABLE_ROWS = 30;
    private static final int TABLE_COLUMNS = 5;

    /** One input of the run: its value, and the problem's own value when the run was played with a changed one. */
    record Input(String label, String unit, double value, Double original) { }

    record Report(String problem, String topic, boolean validationPassed, List<Input> inputs,
                  Map<String, Double> results, ExportService.Series series, JsonNode fieldMeta) { }

    private final PDDocument document = new PDDocument();
    private PDFont regular;
    private PDFont bold;
    private PDPageContentStream stream;
    private float y;

    static byte[] write(Report report) throws IOException {
        SimulationPdfWriter writer = new SimulationPdfWriter();
        try (writer.document; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            writer.regular = writer.font("/fonts/DejaVuSans.ttf");
            writer.bold = writer.font("/fonts/DejaVuSans-Bold.ttf");
            writer.render(report);
            writer.stream.close();
            writer.document.save(output);
            return output.toByteArray();
        }
    }

    private PDFont font(String path) throws IOException {
        try (InputStream in = SimulationPdfWriter.class.getResourceAsStream(path)) {
            if (in == null) throw new IOException("Thiếu phông chữ " + path);
            return PDType0Font.load(document, in, true);
        }
    }

    private void render(Report report) throws IOException {
        newPage();
        line(bold, 18, "Báo cáo mô phỏng PhysLive", 26);
        String exported = ZonedDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh")).format(DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy"));
        line(regular, 10, "Xuất lúc " + exported + (report.topic() == null || report.topic().isBlank() ? "" : " · Chủ đề: " + report.topic()), 16);
        line(regular, 10, "Kiểm tra vật lý: " + (report.validationPassed() ? "đạt" : "chưa đạt"), 22);
        if (report.problem() != null && !report.problem().isBlank()) {
            heading("Đề bài");
            paragraph(report.problem(), 12);
        }
        if (!report.inputs().isEmpty()) {
            heading("Thông số đã dùng");
            boolean changed = false;
            for (Input input : report.inputs()) {
                String unit = unit(input.unit());
                String text = "• " + capital(input.label()) + ": " + number(input.value()) + (unit.isEmpty() ? "" : " " + unit);
                if (input.original() != null && Math.abs(input.original() - input.value()) > 1e-9) {
                    text += " (đề bài: " + number(input.original()) + (unit.isEmpty() ? "" : " " + unit) + ")";
                    changed = true;
                }
                line(regular, 10, text, 14);
            }
            if (changed) line(regular, 9, "Mô phỏng được lưu sau khi chỉnh thông số, nên số liệu bên dưới theo các giá trị đã chỉnh.", 14);
            y -= 6;
        }
        if (!report.results().isEmpty()) {
            heading("Kết quả");
            for (var entry : report.results().entrySet())
                line(regular, 10, "• " + label(report.fieldMeta(), entry.getKey(), true) + ": " + number(entry.getValue()) + unitOf(report.fieldMeta(), entry.getKey()), 14);
            y -= 6;
        }
        table(report);
    }

    private void table(Report report) throws IOException {
        ExportService.Series series = report.series();
        int samples = series.time().size();
        if (samples == 0) return;
        List<String> columns = new ArrayList<>(series.values().keySet()).subList(0, Math.min(TABLE_COLUMNS, series.values().size()));
        heading("Bảng số liệu theo thời gian");
        if (series.values().size() > TABLE_COLUMNS)
            line(regular, 9, "Hiển thị " + TABLE_COLUMNS + "/" + series.values().size() + " đại lượng; tệp CSV có đầy đủ.", 14);
        float cell = WIDTH / (columns.size() + 1);
        List<String> header = new ArrayList<>(List.of("t (s)"));
        for (String column : columns) header.add(label(report.fieldMeta(), column, false) + unitInBrackets(report.fieldMeta(), column));
        row(bold, header, cell);
        int rows = Math.min(samples, TABLE_ROWS);
        for (int k = 0; k < rows; k++) {
            // spread the printed rows over the whole run instead of its first instants
            int i = rows == 1 ? 0 : (int) Math.round(k * (samples - 1) / (double) (rows - 1));
            List<String> cells = new ArrayList<>(List.of(number(series.time().get(i))));
            for (String column : columns) {
                List<Double> values = series.values().get(column);
                Double value = values != null && i < values.size() ? values.get(i) : null;
                cells.add(value == null ? "–" : number(value));
            }
            row(regular, cells, cell);
        }
    }

    private void row(PDFont font, List<String> cells, float cell) throws IOException {
        // a header may wrap onto two lines; numbers never do
        List<List<String>> wrapped = new ArrayList<>();
        int height = 1;
        for (String text : cells) { List<String> lines = wrap(fit(text, font, 8.5f, cell * 2 - 8), font, 8.5f, cell - 6); wrapped.add(lines); height = Math.max(height, lines.size()); }
        ensure(height * 11 + 4);
        for (int line = 0; line < height; line++) {
            for (int c = 0; c < wrapped.size(); c++) {
                if (line >= wrapped.get(c).size()) continue;
                text(font, 8.5f, MARGIN + c * cell, y, wrapped.get(c).get(line));
            }
            y -= 11;
        }
        y -= 3;
    }

    private void heading(String text) throws IOException {
        ensure(40);
        line(bold, 12, text, 18);
    }

    private void paragraph(String text, float after) throws IOException {
        for (String raw : text.strip().split("\\R"))
            for (String part : wrap(raw, regular, 10, WIDTH)) line(regular, 10, part, 14);
        y -= after;
    }

    private void line(PDFont font, float size, String text, float advance) throws IOException {
        ensure(advance);
        text(font, size, MARGIN, y, fit(text, font, size, WIDTH));
        y -= advance;
    }

    private void text(PDFont font, float size, float x, float at, String text) throws IOException {
        stream.beginText();
        stream.setFont(font, size);
        stream.newLineAtOffset(x, at);
        stream.showText(text);
        stream.endText();
    }

    private void ensure(float space) throws IOException {
        if (y - space < MARGIN) newPage();
    }

    private void newPage() throws IOException {
        if (stream != null) stream.close();
        PDPage page = new PDPage(PDRectangle.A4);
        document.addPage(page);
        stream = new PDPageContentStream(document, page);
        y = PDRectangle.A4.getHeight() - MARGIN;
    }

    /**
     * The text with only what the font can draw, its Vietnamese marks composed into single letters. One character it
     * lacks (an emoji pasted into the problem) would otherwise make the whole report fail.
     */
    private static String printable(String text, PDFont font) throws IOException {
        StringBuilder shown = new StringBuilder();
        for (int point : java.text.Normalizer.normalize(text, java.text.Normalizer.Form.NFC).replaceAll("\\p{Cntrl}", " ").codePoints().toArray()) {
            String letter = Character.toString(point);
            try {
                font.encode(letter);
                shown.append(letter);
            } catch (IllegalArgumentException missing) {
                if (Character.isLetterOrDigit(point)) shown.append('?');
            }
        }
        return shown.toString();
    }

    private static List<String> wrap(String raw, PDFont font, float size, float width) throws IOException {
        String text = printable(raw, font);
        List<String> lines = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        for (String word : text.split(" ")) {
            String candidate = current.isEmpty() ? word : current + " " + word;
            if (!current.isEmpty() && font.getStringWidth(candidate) / 1000 * size > width) {
                lines.add(current.toString());
                current = new StringBuilder(word);
            } else current = new StringBuilder(candidate);
        }
        lines.add(current.toString());
        return lines;
    }

    /** Cuts a text that would run past its width, ending it with an ellipsis. */
    private static String fit(String text, PDFont font, float size, float width) throws IOException {
        String clean = printable(text, font);
        if (font.getStringWidth(clean) / 1000 * size <= width) return clean;
        String cut = clean;
        while (cut.length() > 1 && font.getStringWidth(cut + "…") / 1000 * size > width) cut = cut.substring(0, cut.length() - 1);
        return cut + "…";
    }

    private static String label(JsonNode meta, String key, boolean withParticipant) {
        JsonNode field = meta == null ? null : meta.path(key);
        String label = field == null || !field.path("label").isTextual() || field.path("label").asText().isBlank() ? key : field.path("label").asText();
        String who = field == null ? "" : field.path("participantLabel").asText("");
        return capital(withParticipant && !who.isBlank() && !label.contains(who) ? label + " – " + who : label);
    }

    private static String unitOf(JsonNode meta, String key) {
        String unit = unit(meta == null ? "" : meta.path(key).path("unit").asText(""));
        return unit.isEmpty() ? "" : " " + unit;
    }

    /** Units as a textbook prints them: m/s², kg·m/s; a dimensionless "1" prints nothing. */
    static String unit(String raw) {
        if (raw == null || raw.isBlank() || "1".equals(raw.strip())) return "";
        return raw.strip().replace("^2", "²").replace("^3", "³").replace("*", "·")
                .replaceAll("(?<=[A-Za-zΩ])2(?![0-9])", "²").replaceAll("(?<=[A-Za-zΩ])3(?![0-9])", "³");
    }

    private static String capital(String text) {
        return text == null || text.isEmpty() ? "" : text.substring(0, 1).toUpperCase(Locale.forLanguageTag("vi")) + text.substring(1);
    }

    private static String unitInBrackets(JsonNode meta, String key) {
        String unit = unitOf(meta, key).strip();
        return unit.isEmpty() ? "" : " (" + unit + ")";
    }

    private static String number(Double value) {
        if (value == null || value.isNaN()) return "–";
        double magnitude = Math.abs(value);
        // round-off left by the solver (1e-15 where the value is 0) is not a number to print
        if (magnitude < 1e-9) return "0";
        if (magnitude >= 1e6 || magnitude < 1e-3) return scientific(value);
        String text = String.format(Locale.ROOT, "%.3f", value).replaceAll("0+$", "").replaceAll("\\.$", "");
        return "-0".equals(text) ? "0" : text.replace('.', ',').replace('-', '−');
    }

    /** 1,234 × 10⁶, the way a textbook writes it. */
    private static String scientific(double value) {
        String[] parts = String.format(Locale.ROOT, "%.3e", value).split("e");
        String mantissa = parts[0].replaceAll("0+$", "").replaceAll("\\.$", "").replace('.', ',').replace('-', '−');
        StringBuilder power = new StringBuilder();
        for (char digit : Integer.toString(Integer.parseInt(parts[1])).toCharArray())
            power.append(digit == '-' ? '⁻' : "⁰¹²³⁴⁵⁶⁷⁸⁹".charAt(digit - '0'));
        return mantissa + " × 10" + power;
    }
}
