package com.example.backend.system.realtime.dto;

import com.example.backend.system.account.model.entity.User;
import java.util.UUID;

/** Who is listening to the event stream, or who made the change; {@link #UNKNOWN} hears, and is heard by, everyone. */
public record RealtimeViewer(Integer id, String role, UUID school) {
    /** Set by the sign-in filter on every authenticated request. */
    public static final String USER_ATTRIBUTE = "physlive.authenticated-user";
    public static final RealtimeViewer UNKNOWN = new RealtimeViewer(null, "", null);
    private static final String STUDENT = "STUDENT";
    private static final java.util.regex.Pattern SCHOOL_WORK = java.util.regex.Pattern.compile("/api/(?:assignments|student|schools/[^/]+)(?:/.*)?");
    private static final java.util.regex.Pattern CLASS_WORK = java.util.regex.Pattern.compile("/api/(?:assignments|student)(?:/.*)?");

    public static RealtimeViewer of(Object user) {
        return user instanceof User known && known.getRole() != null
                ? new RealtimeViewer(known.getId(), known.getRole().getName(), known.getSchool() == null ? null : known.getSchool().getId()) : UNKNOWN;
    }

    /**
     * Whether a change made by someone can show on this viewer's pages. Class work stays inside its school, and one
     * student's work never shows on another's: a class handing in together made every page of every school read again.
     */
    public boolean concernedBy(String path, RealtimeViewer by) {
        if (id == null || by.id == null || id.equals(by.id)) return true;
        if (school != null && by.school != null && !school.equals(by.school) && SCHOOL_WORK.matcher(path).matches()) return false;
        return !(STUDENT.equals(role) && STUDENT.equals(by.role) && CLASS_WORK.matcher(path).matches());
    }
}
