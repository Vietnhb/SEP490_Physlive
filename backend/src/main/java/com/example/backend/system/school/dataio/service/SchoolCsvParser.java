package com.example.backend.system.school.dataio.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.school.dataio.dto.SchoolImport.Row;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Bounded RFC 4180 reader; records may contain quoted commas, escaped quotes and newlines. */
public final class SchoolCsvParser {
    public static final int MAX_ROWS = 200;
    public static final int MAX_BYTES = 1_048_576;
    private SchoolCsvParser() { }

    public static List<Row> parse(byte[] bytes, List<String> columns, List<String> required) {
        if (bytes == null || bytes.length == 0) throw bad("Tệp CSV trống.");
        if (bytes.length > MAX_BYTES) throw bad("Tệp CSV tối đa 1 MB.");
        String text = decode(bytes);
        if (text.startsWith("\uFEFF")) text = text.substring(1);
        List<List<String>> records = records(text);
        if (records.isEmpty()) throw bad("Tệp CSV không có dòng tiêu đề.");
        List<String> header = records.getFirst().stream().map(value -> canonical(value, columns)).toList();
        requireHeader(header, columns, required);
        List<Row> rows = new ArrayList<>();
        for (int index = 1; index < records.size(); index++) {
            List<String> values = records.get(index);
            if (!values.stream().allMatch(String::isBlank)) rows.add(row(index + 1, header, values));
        }
        if (rows.isEmpty()) throw bad("CSV chưa có dữ liệu.");
        return rows;
    }

    private static String decode(byte[] bytes) {
        try {
            return StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
        } catch (CharacterCodingException ex) { throw bad("CSV phải dùng mã hóa UTF-8."); }
    }

    private static void requireHeader(List<String> header, List<String> columns, List<String> required) {
        if (header.stream().distinct().count() != header.size()) throw bad("CSV có cột tiêu đề trùng nhau.");
        for (String name : header) if (!columns.contains(name)) throw bad("Cột không được hỗ trợ: " + name);
        for (String name : required) if (!header.contains(name)) throw bad("CSV thiếu cột " + name);
    }

    /** One data line by column name; values are trimmed except the initial password, which is kept as typed. */
    private static Row row(int line, List<String> header, List<String> values) {
        if (values.size() != header.size()) throw bad("Dòng " + line + " có số cột khác tiêu đề.");
        Map<String, String> data = new LinkedHashMap<>();
        for (int column = 0; column < header.size(); column++) {
            String name = header.get(column);
            String value = values.get(column);
            data.put(name, name.equals("initialPassword") ? value : value.trim());
        }
        return new Row(line, data);
    }

    static List<List<String>> records(String text) {
        return new Reader(text).read();
    }

    /** Reads the text one character at a time; a doubled quote inside a quoted cell, and "\r\n", are read as one pair. */
    private static final class Reader {
        private final String text;
        private final List<List<String>> records = new ArrayList<>();
        private final StringBuilder field = new StringBuilder();
        private List<String> fields = new ArrayList<>();
        private boolean quoted;
        private boolean closed;

        private Reader(String text) { this.text = text; }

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
            if (ch == ',' || ch == '\r' || ch == '\n') return endField(ch, next);
            if (closed) throw bad("Không được có ký tự sau dấu ngoặc kép kết thúc ô.");
            field.append(ch);
            return next;
        }

        private int endField(char ch, int next) {
            fields.add(field.toString());
            field.setLength(0);
            closed = false;
            if (ch == ',') return next;
            records.add(fields);
            fields = new ArrayList<>();
            int after = ch == '\r' && next < text.length() && text.charAt(next) == '\n' ? next + 1 : next;
            if (records.size() > MAX_ROWS + 1) throw bad("Mỗi lần nhập tối đa " + MAX_ROWS + " dòng.");
            return after;
        }
    }

    private static String canonical(String value, List<String> columns) {
        String key = value.trim().replace("_", "").toLowerCase(Locale.ROOT);
        if (key.equals("password")) key = "initialpassword";
        for (String column : columns) if (column.toLowerCase(Locale.ROOT).equals(key)) return column;
        return value.trim();
    }
    private static ApiException bad(String message) { return ApiException.badRequest(message); }
}
