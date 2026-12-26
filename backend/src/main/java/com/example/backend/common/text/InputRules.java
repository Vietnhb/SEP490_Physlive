package com.example.backend.common.text;

import com.example.backend.exception.ApiException;
import java.time.LocalDate;
import java.util.Locale;

/** What a typed value must look like, said once for every form, import file and API that takes it. */
public final class InputRules {
    /** name@domain.tld: one "@", no spaces, and at least two parts after it. */
    public static final String EMAIL = "[^\\s@]+@[^\\s@.]+(\\.[^\\s@.]+)+";
    /** A Vietnamese number: 0 or +84, then 9 or 10 digits, which may be grouped by spaces, dots or dashes. */
    public static final String PHONE = "(\\+84|0)([ .-]?\\d){9,10}";
    public static final String SCHOOL_CODE = "[A-Za-z0-9_-]+";
    private static final LocalDate EARLIEST_BIRTH = LocalDate.of(1900, 1, 1);

    private InputRules() { }

    /** The date of birth to store; none is allowed, one before 1900 or still to come is not. */
    public static LocalDate birthDate(LocalDate date) {
        if (date != null && date.isBefore(EARLIEST_BIRTH)) throw ApiException.badRequest("Ngày sinh không được trước 01/01/1900");
        if (date != null && date.isAfter(LocalDate.now())) throw ApiException.badRequest("Ngày sinh không được ở tương lai");
        return date;
    }

    /** "2026-2027": two years in a row. */
    public static boolean schoolYear(String value) {
        if (value == null || !value.matches("2\\d{3}-2\\d{3}")) return false;
        int first = Integer.parseInt(value.substring(0, 4));
        return first <= 2100 && Integer.parseInt(value.substring(5)) == first + 1;
    }

    /** A name to store: the spaces around it and the doubled ones inside it are typing slips. */
    public static String name(String value) {
        return value.strip().replaceAll("\\s+", " ");
    }

    /** Two names with the same key are the same name to a reader. */
    public static String nameKey(String value) {
        return name(value).toLowerCase(Locale.ROOT);
    }
}
