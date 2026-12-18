package com.example.backend.system.school.dataio.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.school.dataio.dto.SchoolImport.Row;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Bounded reader of the school import files. A CSV file follows RFC 4180 (quoted cells may hold the separator, escaped
 * quotes and newlines) with a comma, semicolon or tab between cells; an Excel workbook (.xlsx) is read from its first
 * sheet. What Excel does to a file when it is opened and saved in Vietnamese is accepted too: a semicolon separator, the
 * Windows-1258 encoding, day-first dates and Vietnamese column titles.
 */
public final class SchoolCsvParser {
    public static final int MAX_ROWS = 200;
    public static final int MAX_BYTES = 1_048_576;
    private SchoolCsvParser() { }

    public static List<Row> parse(byte[] bytes, List<String> columns, List<String> required) {
        if (bytes == null || bytes.length == 0) throw bad("Tệp trống.");
        if (bytes.length > MAX_BYTES) throw bad("Tệp tối đa 1 MB.");
        List<List<String>> records = SchoolXlsxReader.isXlsx(bytes) ? SchoolXlsxReader.read(bytes, MAX_ROWS) : records(decode(bytes));
        if (records.isEmpty()) throw bad("Tệp không có dòng tiêu đề.");
        List<String> header = records.getFirst().stream().map(value -> canonical(value, columns)).toList();
        requireHeader(header, columns, required);
        List<Row> rows = new ArrayList<>();
        for (int index = 1; index < records.size(); index++) {
            List<String> values = records.get(index);
            if (!values.stream().allMatch(String::isBlank)) rows.add(row(index + 1, header, values));
        }
        if (rows.isEmpty()) throw bad("Tệp chưa có dữ liệu.");
        return rows;
    }

    /** UTF-8 first; a file that is not UTF-8 is read as Windows-1258, what Excel in Vietnamese saves "CSV" as. */
    private static String decode(byte[] bytes) {
        String text;
        try {
            text = strict(StandardCharsets.UTF_8, bytes);
        } catch (CharacterCodingException notUtf8) {
            try {
                text = strict(Charset.forName("windows-1258"), bytes);
            } catch (CharacterCodingException | IllegalArgumentException unreadable) {
                throw bad("Không đọc được bảng mã của tệp. Trong Excel hãy chọn Lưu thành \"CSV UTF-8\" hoặc lưu dạng .xlsx.");
            }
        }
        if (text.startsWith("\uFEFF")) text = text.substring(1);
        // Windows-1258 writes some letters as a base letter plus a combining mark; compose them like typed text
        return Normalizer.normalize(text, Normalizer.Form.NFC);
    }

    private static String strict(Charset charset, byte[] bytes) throws CharacterCodingException {
        return charset.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
    }

    private static void requireHeader(List<String> header, List<String> columns, List<String> required) {
        if (header.stream().distinct().count() != header.size()) throw bad("CSV có cột tiêu đề trùng nhau.");
        for (String name : header) if (!columns.contains(name)) throw bad("Cột không được hỗ trợ: " + name + ". Hãy dùng tệp mẫu của hệ thống.");
        for (String name : required) if (!header.contains(name)) throw bad("CSV thiếu cột " + name);
    }

    /** One data line by column name; values are trimmed except the initial password, which is kept as typed. */
    private static Row row(int line, List<String> header, List<String> values) {
        if (values.size() != header.size()) throw bad("Dòng " + line + " có số cột khác tiêu đề.");
        Map<String, String> data = new LinkedHashMap<>();
        for (int column = 0; column < header.size(); column++) {
            String name = header.get(column);
            String value = values.get(column);
            data.put(name, switch (name) {
                case "initialPassword" -> value;
                case "dateOfBirth" -> isoDate(value.trim());
                default -> value.trim();
            });
        }
        return new Row(line, data);
    }

    static List<List<String>> records(String text) {
        return new Reader(text, separator(text)).read();
    }

    /** The separator of the header line: the comma, semicolon or tab it uses most outside quotes (a comma when none). */
    static char separator(String text) {
        int comma = 0;
        int semicolon = 0;
        int tab = 0;
        boolean quoted = false;
        for (int index = 0; index < text.length(); index++) {
            char ch = text.charAt(index);
            if (ch == '"') quoted = !quoted;
            else if (!quoted && (ch == '\n' || ch == '\r')) break;
            else if (!quoted && ch == ',') comma++;
            else if (!quoted && ch == ';') semicolon++;
            else if (!quoted && ch == '\t') tab++;
        }
        if (semicolon > comma && semicolon >= tab) return ';';
        if (tab > comma && tab > semicolon) return '\t';
        return ',';
    }

    // strict: 31/02/2010 is not a date; the default (smart) resolver would quietly read it as 28/02/2010
    private static final DateTimeFormatter DAY_FIRST = DateTimeFormatter.ofPattern("d/M/uuuu").withResolverStyle(java.time.format.ResolverStyle.STRICT);

    /** A birth date written day first (15/09/2010, 15-09-2010, 15.09.2010) as yyyy-MM-dd; anything else is kept for validation. */
    static String isoDate(String value) {
        if (!value.matches("\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{4}")) return value;
        try {
            return LocalDate.parse(value.replace('.', '/').replace('-', '/'), DAY_FIRST).toString();
        } catch (DateTimeParseException ex) {
            return value;
        }
    }

    /** Reads the text one character at a time; a doubled quote inside a quoted cell, and "\r\n", are read as one pair. */
    private static final class Reader {
        private final String text;
        private final List<List<String>> records = new ArrayList<>();
        private final StringBuilder field = new StringBuilder();
        private List<String> fields = new ArrayList<>();
        private boolean quoted;
        private boolean closed;

        private final char separator;

        private Reader(String text, char separator) { this.text = text; this.separator = separator; }

        private List<List<String>> read() {
            int index = 0;
            while (index < text.length()) {
                char ch = text.charAt(index);
                if (ch == '\0') throw bad("CSV chứa ký tự không hợp lệ.");
                int next = quoted ? inQuotes(ch, index + 1) : outsideQuotes(ch, index + 1);
                if (field.length() > 10_000 || fields.size() > 20) throw bad("Ô hoặc số cột CSV vượt giới hạn.");
                index = next;
            }
            if (quoted) throw bad("CSV thiếu dấu ngoặc kép kết thúc ô.");
            if (!fields.isEmpty() || !field.isEmpty() || closed) {
                fields.add(field.toString());
                records.add(fields);
            }
            if (records.size() > MAX_ROWS + 1) throw bad("Mỗi lần nhập tối đa " + MAX_ROWS + " dòng.");
            return records;
        }

        /** Returns where to read next. */
        private int inQuotes(char ch, int next) {
            if (ch != '"') {
                field.append(ch);
                return next;
            }
            if (next < text.length() && text.charAt(next) == '"') {
                field.append('"');
                return next + 1;
            }
            quoted = false;
            closed = true;
            return next;
        }

        private int outsideQuotes(char ch, int next) {
            if (ch == '"') {
                if (!field.isEmpty() || closed) throw bad("Dấu ngoặc kép phải bao quanh toàn bộ ô CSV.");
                quoted = true;
                return next;
            }
            if (ch == separator || ch == '\r' || ch == '\n') return endField(ch, next);
            if (closed) throw bad("Không được có ký tự sau dấu ngoặc kép kết thúc ô.");
            field.append(ch);
            return next;
        }

        private int endField(char ch, int next) {
            fields.add(field.toString());
            field.setLength(0);
            closed = false;
            if (ch == separator) return next;
            records.add(fields);
            fields = new ArrayList<>();
            int after = ch == '\r' && next < text.length() && text.charAt(next) == '\n' ? next + 1 : next;
            if (records.size() > MAX_ROWS + 1) throw bad("Mỗi lần nhập tối đa " + MAX_ROWS + " dòng.");
            return after;
        }
    }

    /** Vietnamese column titles (as shown on the import screen), without accents or spaces, to the column they name. */
    private static final Map<String, String> TITLES = Map.ofEntries(
            Map.entry("hovaten", "fullName"), Map.entry("hoten", "fullName"), Map.entry("ten", "fullName"),
            Map.entry("ngaysinh", "dateOfBirth"), Map.entry("email", "email"),
            Map.entry("matkhau", "initialPassword"), Map.entry("matkhaubandau", "initialPassword"),
            Map.entry("vaitro", "role"), Map.entry("quyen", "permissions"), Map.entry("quyentrongtruong", "permissions"),
            Map.entry("malop", "classCode"), Map.entry("lop", "classCode"), Map.entry("namhoc", "schoolYear"),
            Map.entry("khoi", "gradeLevel"), Map.entry("mon", "subject"), Map.entry("monhoc", "subject"),
            Map.entry("emailhocsinh", "studentEmail"), Map.entry("emailgiaovien", "teacherEmail"));

    private static String canonical(String value, List<String> columns) {
        String key = value.trim().replace("_", "").toLowerCase(Locale.ROOT);
        if (key.equals("password")) key = "initialpassword";
        for (String column : columns) if (column.toLowerCase(Locale.ROOT).equals(key)) return column;
        String title = TITLES.get(folded(value));
        if (title != null && columns.contains(title)) return title;
        return value.trim();
    }

    private static String folded(String value) {
        return Normalizer.normalize(value.trim().toLowerCase(Locale.ROOT), Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "").replace('đ', 'd').replaceAll("[^a-z0-9]", "");
    }
    private static ApiException bad(String message) { return ApiException.badRequest(message); }
}
