package com.example.backend.system.school.dataio.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class SchoolImportDateValidationTest {
    @Test
    void explainsEveryInvalidBirthDatePrecisely() {
        assertError(null, "Ngày sinh không được để trống.");
        assertError("", "Ngày sinh không được để trống.");
        assertError("09/15/2010", "Ngày sinh \"09/15/2010\" không phải ngày có thật.");
        assertError("2010-02-30", "Ngày sinh \"2010-02-30\" không phải ngày có thật.");
        assertError("1899-04-23", "Ngày sinh \"1899-04-23\" trước năm 1900.");
        String tomorrow = LocalDate.now().plusDays(1).toString();
        assertError(tomorrow, "Ngày sinh \"" + tomorrow + "\" ở tương lai.");
    }

    @Test
    void acceptsBoundaryAndHistoricalBirthDates() {
        assertValid("1900-01-01");
        assertValid("2010-09-15");
        assertValid(LocalDate.now().toString());
    }

    private static void assertError(String value, String expected) {
        List<String> errors = new ArrayList<>();
        assertNull(SchoolImportService.date(value, errors));
        assertEquals(List.of(expected), errors);
    }

    private static void assertValid(String value) {
        List<String> errors = new ArrayList<>();
        assertEquals(LocalDate.parse(value), SchoolImportService.date(value, errors));
        assertEquals(List.of(), errors);
    }
}
