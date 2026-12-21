package com.example.backend.system.school.dataio.service;

import com.example.backend.exception.ApiException;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.DateUtil;
import org.apache.poi.ss.usermodel.FormulaEvaluator;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Reads the first sheet of an Excel workbook (.xlsx) into the same rows of text a CSV file gives: the first row is the
 * header. Dates typed as dates become yyyy-MM-dd and numbers keep the form Excel shows (10, not 10.0).
 */
final class SchoolXlsxReader {
    private static final int MAX_COLUMNS = 20;
    private static final int MAX_CELL = 10_000;
    private static final DateTimeFormatter ISO = DateTimeFormatter.ISO_LOCAL_DATE;

    private SchoolXlsxReader() { }

    /** An .xlsx file is a zip archive: it starts with the zip signature "PK\3\4". */
    static boolean isXlsx(byte[] bytes) {
        return bytes.length > 4 && bytes[0] == 'P' && bytes[1] == 'K' && bytes[2] == 3 && bytes[3] == 4;
    }

    static List<List<String>> read(byte[] bytes, int maxRows) {
        try (Workbook workbook = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            if (workbook.getNumberOfSheets() == 0) throw bad("Tệp Excel không có trang tính nào.");
            Sheet sheet = workbook.getSheetAt(0);
            DataFormatter formatter = new DataFormatter();
            FormulaEvaluator evaluator = workbook.getCreationHelper().createFormulaEvaluator();
            List<List<String>> records = new ArrayList<>();
            int width = -1;
            for (Row row : sheet) {
                List<String> values = values(row, formatter, evaluator);
                if (width < 0) {
                    // the header decides how many columns there are: the last non-empty header cell
                    width = values.size();
                    while (width > 0 && values.get(width - 1).isBlank()) width--;
                    if (width == 0) continue;
                    if (width > MAX_COLUMNS) throw bad("Ô hoặc số cột vượt giới hạn.");
                } else if (values.stream().allMatch(String::isBlank)) {
                    continue;
                }
                List<String> record = new ArrayList<>(values.subList(0, Math.min(width, values.size())));
                while (record.size() < width) record.add("");
                records.add(record);
                if (records.size() > maxRows + 1) throw bad("Mỗi lần nhập tối đa " + maxRows + " dòng.");
            }
            return records;
        } catch (IOException | RuntimeException ex) {
            if (ex instanceof ApiException api) throw api;
            throw bad("Không đọc được tệp Excel. Hãy lưu lại dưới dạng .xlsx hoặc .csv rồi thử lại.");
        }
    }

    private static List<String> values(Row row, DataFormatter formatter, FormulaEvaluator evaluator) {
        List<String> values = new ArrayList<>();
        int last = Math.min(row.getLastCellNum(), MAX_COLUMNS + 1);
        for (int column = 0; column < last; column++) {
            Cell cell = row.getCell(column);
            String value = cell == null ? "" : text(cell, formatter, evaluator);
            if (value.length() > MAX_CELL) throw bad("Ô hoặc số cột vượt giới hạn.");
            values.add(value);
        }
        return values;
    }

    private static String text(Cell cell, DataFormatter formatter, FormulaEvaluator evaluator) {
        CellType type = cell.getCellType() == CellType.FORMULA ? cell.getCachedFormulaResultType() : cell.getCellType();
        if (type == CellType.NUMERIC && DateUtil.isCellDateFormatted(cell))
            return cell.getLocalDateTimeCellValue().toLocalDate().format(ISO);
        return formatter.formatCellValue(cell, evaluator).trim();
    }

    private static ApiException bad(String message) { return ApiException.badRequest(message); }
}
