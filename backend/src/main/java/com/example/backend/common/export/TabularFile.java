package com.example.backend.common.export;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/**
 * A table the API hands out as a file, in the format the user asked for: the CSV the services build (UTF-8, comma,
 * quoted where needed), or the same rows as an Excel workbook (.xlsx). Plain numbers become number cells so Excel can
 * sum them; codes that only look numeric (a leading zero, "10A1", dates) stay text, as typed.
 */
public final class TabularFile {
    public static final String XLSX = "xlsx";
    private static final MediaType XLSX_TYPE = MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    private static final MediaType CSV_TYPE = MediaType.parseMediaType("text/csv; charset=UTF-8");
    /**
     * A number Excel may treat as one, with every decimal a solver writes (158.59304374999998, 1.2E-5). No leading zero
     * (so 0912… and 007 stay text), at most 15 digits before the point, and a class called 10E1 is not a power of ten.
     */
    private static final Pattern NUMBER = Pattern.compile("-?(0|[1-9]\\d{0,14})(\\.\\d+(E-?\\d{1,3})?)?");
    /** The apostrophe that keeps a CSV cell from being run as a formula; a workbook's text is never run, so it would only be seen. */
    private static final Pattern GUARDED = Pattern.compile("'(?=\\s*[=+@-]|[\\t\\r\\n])");
    /** A date written day first: its column is kept as text, or Excel would turn what is typed there month first. */
    private static final Pattern DATE = Pattern.compile("\\d{2}/\\d{2}/\\d{4}");
    private static final int MAX_WIDTH = 60;

    private TabularFile() { }

    /** The download: {@code baseName}.csv, or {@code baseName}.xlsx when {@code format} is "xlsx". */
    public static ResponseEntity<byte[]> download(byte[] csv, String baseName, String format) {
        boolean excel = XLSX.equalsIgnoreCase(format == null ? "" : format.trim());
        String name = baseName + (excel ? ".xlsx" : ".csv");
        return ResponseEntity.ok().contentType(excel ? XLSX_TYPE : CSV_TYPE)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(name, StandardCharsets.UTF_8).build().toString())
                .body(excel ? xlsx(csv) : csv);
    }

    /** The CSV's rows as one sheet; the first row is the header, in bold and frozen. */
    public static byte[] xlsx(byte[] csv) {
        List<List<String>> rows = rows(new String(csv, StandardCharsets.UTF_8));
        try (XSSFWorkbook workbook = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet sheet = workbook.createSheet("Dữ liệu");
            CellStyle header = workbook.createCellStyle();
            Font bold = workbook.createFont();
            bold.setBold(true);
            header.setFont(bold);
            CellStyle text = workbook.createCellStyle();
            text.setDataFormat(workbook.createDataFormat().getFormat("@"));
            int[] widths = new int[rows.stream().mapToInt(List::size).max().orElse(0)];
            for (int index = 0; index < rows.size(); index++) {
                Row row = sheet.createRow(index);
                List<String> values = rows.get(index);
                for (int column = 0; column < values.size(); column++) {
                    String value = GUARDED.matcher(values.get(column)).lookingAt() ? values.get(column).substring(1) : values.get(column);
                    Cell cell = row.createCell(column);
                    if (index > 0 && NUMBER.matcher(value).matches()) cell.setCellValue(Double.parseDouble(value));
                    else cell.setCellValue(value);
                    if (index == 0) cell.setCellStyle(header);
                    else if (DATE.matcher(value).matches()) {
                        cell.setCellStyle(text);
                        sheet.setDefaultColumnStyle(column, text);
                    }
                    widths[column] = Math.max(widths[column], Math.min(MAX_WIDTH, value.length() + 2));
                }
            }
            for (int column = 0; column < widths.length; column++) sheet.setColumnWidth(column, Math.max(8, widths[column]) * 256);
            if (!rows.isEmpty()) sheet.createFreezePane(0, 1);
            workbook.write(out);
            return out.toByteArray();
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }

    /** RFC 4180 rows: quoted cells may hold commas, doubled quotes and line breaks; a leading byte-order mark is dropped. */
    static List<List<String>> rows(String text) {
        if (text.startsWith("\uFEFF")) text = text.substring(1);
        List<List<String>> rows = new ArrayList<>();
        List<String> row = new ArrayList<>();
        StringBuilder cell = new StringBuilder();
        boolean quoted = false;
        for (int index = 0; index < text.length(); index++) {
            char ch = text.charAt(index);
            if (quoted) {
                if (ch != '"') cell.append(ch);
                else if (index + 1 < text.length() && text.charAt(index + 1) == '"') { cell.append('"'); index++; }
                else quoted = false;
            } else if (ch == '"') {
                quoted = true;
            } else if (ch == ',') {
                row.add(cell.toString()); cell.setLength(0);
            } else if (ch == '\r' || ch == '\n') {
                if (ch == '\r' && index + 1 < text.length() && text.charAt(index + 1) == '\n') index++;
                row.add(cell.toString()); cell.setLength(0);
                rows.add(row); row = new ArrayList<>();
            } else {
                cell.append(ch);
            }
        }
        if (!cell.isEmpty() || !row.isEmpty()) { row.add(cell.toString()); rows.add(row); }
        rows.removeIf(values -> values.stream().allMatch(String::isEmpty));
        return rows;
    }
}
