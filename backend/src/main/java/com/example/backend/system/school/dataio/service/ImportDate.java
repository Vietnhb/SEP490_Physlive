package com.example.backend.system.school.dataio.service;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A date of an import file. The school reads and writes it day first (15/09/2010); also understood are a two-digit year
 * (15/09/10), other separators, yyyy-MM-dd, and the day number a spreadsheet stores for a date (40436).
 */
final class ImportDate {
    private static final Pattern SHORT = Pattern.compile("(\\d{1,2})[/. -](\\d{1,2})[/. -](\\d{4}|\\d{2})");
    private static final Pattern ISO = Pattern.compile("(\\d{4})-(\\d{1,2})-(\\d{1,2})");
    private static final Pattern DAY_NUMBER = Pattern.compile("(\\d{5})(\\.0+)?");
    private static final LocalDate DAY_ZERO = LocalDate.of(1899, 12, 30);
    private static final DateTimeFormatter DAY_FIRST = DateTimeFormatter.ofPattern("dd/MM/uuuu");

    private ImportDate() { }

    static Optional<LocalDate> read(String value) {
        Matcher shortForm = SHORT.matcher(value);
        if (shortForm.matches()) return date(shortForm.group(3), shortForm.group(2), shortForm.group(1));
        Matcher iso = ISO.matcher(value);
        if (iso.matches()) return date(iso.group(1), iso.group(2), iso.group(3));
        Matcher number = DAY_NUMBER.matcher(value);
        return number.matches() ? Optional.of(DAY_ZERO.plusDays(Long.parseLong(number.group(1)))) : Optional.empty();
    }

    /** The same date with its first number read as the month (9/15/2010), the way Excel in English writes it. */
    static Optional<LocalDate> readMonthFirst(String value) {
        Matcher shortForm = SHORT.matcher(value);
        return shortForm.matches() ? date(shortForm.group(3), shortForm.group(1), shortForm.group(2)) : Optional.empty();
    }

    /** Written like a date, whether or not the calendar has it. */
    static boolean looksLikeDate(String value) { return SHORT.matcher(value).matches() || ISO.matcher(value).matches(); }

    /** Both orders give a real date, and not the same one. */
    static boolean ambiguous(String value) {
        Optional<LocalDate> monthFirst = readMonthFirst(value);
        return monthFirst.isPresent() && read(value).isPresent() && !monthFirst.equals(read(value));
    }

    /** Written without leading zeros: 4/5/2010. */
    static boolean unpadded(String value) { return looksLikeDate(value) && value.matches("(\\d[/. -].*)|(\\d+[/. -]\\d[/. -].*)"); }

    static String text(LocalDate date) { return DAY_FIRST.format(date); }

    /** Day first when the value is a date; otherwise as written, for the check to report. */
    static String dayFirst(String value) { return read(value).map(ImportDate::text).orElse(value); }

    private static Optional<LocalDate> date(String year, String month, String day) {
        int fullYear = Integer.parseInt(year);
        if (year.length() == 2) fullYear += 2000 + fullYear > LocalDate.now().getYear() ? 1900 : 2000;
        try {
            return Optional.of(LocalDate.of(fullYear, Integer.parseInt(month), Integer.parseInt(day)));
        } catch (DateTimeException notOnTheCalendar) {
            return Optional.empty();
        }
    }
}
