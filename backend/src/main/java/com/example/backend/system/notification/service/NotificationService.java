package com.example.backend.system.notification.service;

import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.model.enums.RoleName;
import com.example.backend.system.account.service.AccountAccessService;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.realtime.controller.RealtimeChangePublisher;
import com.example.backend.system.school.service.SchoolEmailReminderService;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The bell of every account: what happened that concerns it, built from the data itself on each read, with what it
 * has read kept on the server. Each notice has a key that names the event and its version, so a newer event (another
 * answer, another submission waiting) comes back unread while one already read stays read on every device.
 */
@Service
@RequiredArgsConstructor
public class NotificationService {
    /** The realtime topic clients refresh the bell on. */
    public static final String TOPIC = "/api/notifications";
    private static final int SHOWN = 30;
    private static final int MAX_KEYS = 100;
    private static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter DUE = DateTimeFormatter.ofPattern("HH:mm dd/MM").withZone(ZONE);
    private static final String ME = "me";
    private static final String NOW = "now";
    private static final String SINCE = "since";

    private final NamedParameterJdbcTemplate jdbc;
    private final CurrentUserService currentUser;
    private final AccountAccessService access;
    private final RealtimeChangePublisher changes;

    /**
     * One notice: a stable key, what kind of event, a short title and body, where to go on the web, when it happened, and
     * the id of what it is about ({@code ref}: the assignment, the support item, the email thread…) for clients that open it their own way.
     */
    public record Item(String key, String kind, String title, String body, String link, Instant at, boolean unread, String ref) { }
    public record Feed(long unreadCount, List<Item> items) { }
    public record Read(List<String> keys) { }

    /** A notice before its read state is known. */
    private record Draft(String key, String kind, String title, String body, String link, Instant at) { }

    @Transactional(readOnly = true)
    public Feed feed() {
        List<Item> items = items(currentUser.requireCurrentUser());
        long unread = items.stream().filter(Item::unread).count();
        return new Feed(unread, items.subList(0, Math.min(SHOWN, items.size())));
    }

    /** Every notice of one account, newest first, with its read state; the bell shows the first ones, Web Push sends the new ones. */
    @Transactional(readOnly = true)
    public List<Item> items(User user) {
        List<Draft> drafts = drafts(user, Instant.now());
        Set<String> read = readKeys(user.getId(), drafts.stream().map(Draft::key).toList());
        List<Item> items = drafts.stream()
                .map(draft -> new Item(draft.key(), draft.kind(), draft.title(), draft.body(), draft.link(), draft.at(),
                        !read.contains(draft.key()), ref(draft.key())))
                .sorted(Comparator.comparing(Item::at, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();
        return items;
    }

    /** Marks the given notices read; keys the account cannot see are ignored, so a stale client does no harm. */
    @Transactional
    public void read(Read input) {
        if (input == null || input.keys() == null || input.keys().size() > MAX_KEYS
                || input.keys().stream().anyMatch(key -> key == null || key.isBlank() || key.length() > 200))
            throw ApiException.badRequest("Danh sách thông báo đã đọc không hợp lệ.");
        User user = currentUser.requireCurrentUser();
        Set<String> wanted = new HashSet<>(input.keys());
        List<Draft> visible = drafts(user, Instant.now()).stream().filter(draft -> wanted.contains(draft.key())).toList();
        if (mark(user, visible)) changes.changed(TOPIC);
    }

    @Transactional
    public void readAll() {
        User user = currentUser.requireCurrentUser();
        if (mark(user, drafts(user, Instant.now()))) changes.changed(TOPIC);
    }

    private boolean mark(User user, List<Draft> drafts) {
        if (drafts.isEmpty()) return false;
        int[] changed = jdbc.batchUpdate("""
                INSERT INTO notification_reads(user_id,notification_key) VALUES(:me,:key)
                ON CONFLICT(user_id,notification_key) DO NOTHING
                """, drafts.stream().map(draft -> new MapSqlParameterSource(ME, user.getId()).addValue("key", draft.key()))
                .toArray(MapSqlParameterSource[]::new));
        return java.util.Arrays.stream(changed).anyMatch(rows -> rows != 0);
    }

    /** The second part of a key, which names what the notice is about. */
    private static String ref(String key) {
        String[] parts = key.split(":");
        return parts.length > 1 ? parts[1] : null;
    }

    private Set<String> readKeys(Integer userId, List<String> keys) {
        if (keys.isEmpty()) return Set.of();
        return new HashSet<>(jdbc.queryForList("SELECT notification_key FROM notification_reads WHERE user_id=:me AND notification_key IN(:keys)",
                Map.of(ME, userId, "keys", keys), String.class));
    }

    private List<Draft> drafts(User user, Instant now) {
        String role = user.getRole() == null ? "" : user.getRole().getName();
        Map<String, Object> p = new HashMap<>();
        p.put(ME, user.getId());
        p.put(NOW, Timestamp.from(now));
        p.put(SINCE, Timestamp.from(now.minus(Duration.ofDays(30))));
        List<Draft> drafts = new ArrayList<>(supportAnswers(p));
        drafts.addAll(appealDecisions(p));
        if (RoleName.STUDENT.matches(role)) {
            drafts.addAll(studentAssignments(p, now));
            drafts.addAll(studentResults(p));
        }
        if (access.canTeach(user)) {
            drafts.addAll(gradingQueue(p));
            drafts.addAll(libraryDecisions(p));
            drafts.addAll(labelChanges(p));
        }
        if (access.isDepartmentHead(user) && user.getSchool() != null) drafts.addAll(schoolSharesWaiting(user));
        if (RoleName.SCHOOL.matches(role) && user.getSchool() != null) drafts.addAll(school(user, p, now));
        if (RoleName.REVIEWER.matches(role)) drafts.addAll(reviewer(user));
        if (RoleName.MANAGER.matches(role)) drafts.addAll(manager(p));
        return drafts;
    }

    // ---- every account -------------------------------------------------------------------------------------------

    /** Answers to what the account sent: every answer, also a second one, and also when the ticket is closed with it. */
    private List<Draft> supportAnswers(Map<String, Object> p) {
        return jdbc.query("""
                SELECT id,kind,subject,status,admin_response,responded_at FROM support_items
                WHERE sender_id=:me AND responded_at IS NOT NULL AND responded_at>=:since
                  AND admin_response IS NOT NULL AND btrim(admin_response)<>''
                """, p, (r, i) -> {
            boolean complaint = "COMPLAINT".equals(r.getString("kind"));
            Instant at = time(r, "responded_at");
            String subject = r.getString("subject");
            return new Draft("support:" + r.getObject("id") + ":" + at.toEpochMilli(), "SUPPORT_ANSWER",
                    (complaint ? "Khiếu nại đã được phản hồi" : "Yêu cầu hỗ trợ đã được phản hồi")
                            + ("RESOLVED".equals(r.getString("status")) ? " và đóng" : ""),
                    quote(subject, r.getString("admin_response")), complaint ? "/lab/complaints" : "/support", at);
        });
    }

    private List<Draft> appealDecisions(Map<String, Object> p) {
        return jdbc.query("""
                SELECT id,status,resolution_note,resolved_at FROM account_appeals
                WHERE user_id=:me AND status IN('APPROVED','REJECTED') AND resolved_at IS NOT NULL AND resolved_at>=:since
                """, p, (r, i) -> {
            boolean approved = "APPROVED".equals(r.getString("status"));
            Instant at = time(r, "resolved_at");
            return new Draft("appeal:" + r.getObject("id") + ":" + r.getString("status"), "APPEAL_DECIDED",
                    approved ? "Kháng nghị tài khoản đã được chấp nhận" : "Kháng nghị tài khoản bị từ chối",
                    shorten(r.getString("resolution_note")), "/profile", at);
        });
    }

    // ---- student --------------------------------------------------------------------------------------------------

    /** The one most pressing notice per open assignment not yet handed in: overdue, due within 48 hours, or newly given. */
    private List<Draft> studentAssignments(Map<String, Object> p, Instant now) {
        Map<String, Object> q = new HashMap<>(p);
        q.put("soon", Timestamp.from(now.plus(Duration.ofHours(48))));
        q.put("late", Timestamp.from(now.minus(Duration.ofDays(3))));
        q.put("fresh", Timestamp.from(now.minus(Duration.ofDays(7))));
        return jdbc.query("""
                SELECT a.id,a.title,a.due_at,a.allow_late_submission,coalesce(a.assigned_at,a.created_at) AS given_at
                FROM assignments a JOIN assignment_students st ON st.assignment_id=a.id AND st.student_id=:me
                WHERE a.status='ACTIVE'
                  AND NOT EXISTS(SELECT 1 FROM assignment_submissions s WHERE s.assignment_id=a.id AND s.student_id=:me AND s.completed_at IS NOT NULL)
                  AND ((a.due_at IS NOT NULL AND a.due_at>=:late AND a.due_at<=:soon) OR coalesce(a.assigned_at,a.created_at)>=:fresh)
                """, q, (r, i) -> {
            String id = r.getObject("id").toString();
            String title = r.getString("title");
            Instant due = r.getTimestamp("due_at") == null ? null : time(r, "due_at");
            String link = "/student/assignments";
            if (due != null && !due.isAfter(now)) {
                boolean late = r.getBoolean("allow_late_submission");
                return new Draft("overdue:" + id + ":" + due.toEpochMilli(), "ASSIGNMENT_OVERDUE", "Bài tập đã quá hạn",
                        title + (late ? " — vẫn có thể nộp trễ." : " — không nhận bài trễ, hệ thống ghi 0 điểm."), link, due);
            }
            if (due != null && due.isBefore(now.plus(Duration.ofHours(48))))
                return new Draft("due:" + id + ":" + due.toEpochMilli(), "ASSIGNMENT_DUE", "Bài tập sắp đến hạn",
                        title + " — hạn " + DUE.format(due) + ".", link, due.minus(Duration.ofHours(48)));
            return new Draft("assigned:" + id, "ASSIGNMENT_NEW", "Có bài tập mới",
                    title + (due == null ? "" : " — hạn " + DUE.format(due) + "."), link, time(r, "given_at"));
        });
    }

    /** A confirmed score (each re-grade is a new notice) and work handed back to redo, keyed by the assignment. */
    private List<Draft> studentResults(Map<String, Object> p) {
        return jdbc.query("""
                SELECT a.id AS assignment_id,s.grading_status,s.score,coalesce(s.max_score,a.max_score) AS max_score,a.title,
                       coalesce(s.graded_at,s.updated_at) AS at
                FROM assignment_submissions s JOIN assignments a ON a.id=s.assignment_id
                WHERE s.student_id=:me AND s.grading_status IN('TEACHER_CONFIRMED','RETURNED')
                  AND coalesce(s.graded_at,s.updated_at)>=:since
                """, p, (r, i) -> {
            Instant at = time(r, "at");
            String id = r.getObject("assignment_id").toString();
            if ("RETURNED".equals(r.getString("grading_status")))
                return new Draft("returned:" + id + ":" + at.toEpochMilli(), "SUBMISSION_RETURNED", "Bài được trả để làm lại",
                        r.getString("title"), "/student/assignments", at);
            Object score = r.getObject("score");
            Object max = r.getObject("max_score");
            return new Draft("graded:" + id + ":" + at.toEpochMilli(), "SUBMISSION_GRADED", "Giáo viên đã chấm bài",
                    r.getString("title") + (score == null ? "" : " — điểm " + number(score) + (max == null ? "" : "/" + number(max))),
                    "/student/assignments", at);
        });
    }

    // ---- teacher --------------------------------------------------------------------------------------------------

    /**
     * Per assignment the teacher grades: submissions handed in and not yet confirmed. A newer one makes it unread again.
     * Work of a class belongs to who teaches it now, as in AssignmentService: a class handed over or ended asks nothing of its former teacher.
     */
    private List<Draft> gradingQueue(Map<String, Object> p) {
        return jdbc.query("""
                SELECT a.id,a.title,a.school_class_id,c.name AS class_name,count(*) AS waiting,max(s.completed_at) AS latest
                FROM assignment_submissions s JOIN assignments a ON a.id=s.assignment_id
                LEFT JOIN school_classes c ON c.id=a.school_class_id
                WHERE s.completed_at IS NOT NULL AND s.grading_status IN('PENDING','AI_GRADED')
                  AND (a.school_class_id IS NULL AND a.teacher_id=:me OR c.is_active AND EXISTS(SELECT 1 FROM class_teacher_assignments t
                       WHERE t.class_id=a.school_class_id AND t.teacher_id=:me AND t.is_active))
                GROUP BY a.id,a.title,a.school_class_id,c.name
                """, p, (r, i) -> {
            Instant latest = time(r, "latest");
            Object classId = r.getObject("school_class_id");
            String link = classId == null ? "/lab/classes"
                    : "/lab/classes/" + classId + "?tab=assignments&assignment=" + r.getObject("id");
            String className = r.getString("class_name");
            return new Draft("grading:" + r.getObject("id") + ":" + latest.toEpochMilli(), "GRADING_WAITING",
                    r.getLong("waiting") + " bài nộp chờ chấm",
                    r.getString("title") + (className == null ? "" : " — lớp " + className), link, latest);
        });
    }

    /**
     * What was decided about the teacher's shared simulations: by a reviewer for the community, by the department head for
     * the school. Each share has its own decision, so each has its own notice.
     */
    private List<Draft> libraryDecisions(Map<String, Object> p) {
        return jdbc.query("""
                SELECT id,title,'library' AS share,moderation_status AS decision,moderation_comment AS comment,moderated_at AS at FROM library_items
                WHERE owner_id=:me AND moderation_status IN('APPROVED','FEATURED','REJECTED','REMOVED') AND visibility='PUBLIC'
                  AND active AND moderated_at IS NOT NULL AND moderated_at>=:since
                UNION ALL
                SELECT id,title,'library-school',school_moderation_status,school_moderation_comment,school_moderated_at FROM library_items
                WHERE owner_id=:me AND school_moderation_status IN('APPROVED','REJECTED','REMOVED') AND school_shared AND active
                  AND school_moderated_by IS DISTINCT FROM :me AND school_moderated_at IS NOT NULL AND school_moderated_at>=:since
                """, p, (r, i) -> {
            Instant at = time(r, "at");
            boolean school = "library-school".equals(r.getString("share"));
            String place = school ? "trong trường" : "lên cộng đồng";
            String title = switch (r.getString("decision")) {
                case "REJECTED" -> "Mô phỏng chưa được duyệt " + place;
                case "REMOVED" -> school ? "Mô phỏng đã bị gỡ khỏi phần chia sẻ trong trường" : "Mô phỏng đã bị gỡ khỏi thư viện cộng đồng";
                case "FEATURED" -> "Mô phỏng được chọn nổi bật trên cộng đồng";
                default -> "Mô phỏng được duyệt " + place;
            };
            return new Draft(r.getString("share") + ":" + r.getObject("id") + ":" + at.toEpochMilli(), "LIBRARY_DECIDED", title,
                    quote(r.getString("title"), r.getString("comment")), "/lab/library", at);
        });
    }

    /** The simulations teachers of the school share inside it, waiting for the department head: the same ones as the head's queue. */
    private List<Draft> schoolSharesWaiting(User user) {
        List<Draft> drafts = new ArrayList<>();
        jdbc.query("""
                SELECT count(*) AS waiting,max(coalesce(i.updated_at,i.created_at)) AS latest FROM library_items i JOIN users o ON o.id=i.owner_id
                WHERE i.school_shared AND i.school_moderation_status='PENDING' AND i.active AND o.school_id=:school AND i.owner_id<>:me
                  AND (coalesce(btrim(i.shared_institution_id),'')='' OR i.shared_institution_id=:institution)
                """, Map.of("school", user.getSchool().getId(), "institution", user.getSchool().getId().toString(), ME, user.getId()), r -> {
            if (r.getLong("waiting") == 0 || r.getTimestamp("latest") == null) return;
            Instant latest = time(r, "latest");
            drafts.add(new Draft("school-library:" + latest.toEpochMilli(), "MODERATION_WAITING", r.getLong("waiting") + " mô phỏng chờ duyệt trong trường",
                    "Giáo viên gửi mô phỏng để chia sẻ với đồng nghiệp trong trường.", "/lab/department?tab=library", latest));
        });
        return drafts;
    }

    private static final Map<String, String> LABELS = Map.of(
            "VERIFIED_BY_LAWS", "Đã đối chiếu định luật", "VERIFIED_PARTLY", "Đã đối chiếu một phần",
            "ILLUSTRATIVE", "Minh hoạ", "FLAGGED", "Cần kiểm tra lại");
    private static final List<String> RANK = List.of("FLAGGED", "ILLUSTRATIVE", "VERIFIED_PARTLY", "VERIFIED_BY_LAWS");

    /** A saved simulation checked again after a reviewer's decision, whose label changed either way. */
    private List<Draft> labelChanges(Map<String, Object> p) {
        return jdbc.query("""
                SELECT id,simulation_id,title,from_status,to_status,reason,changed_at FROM simulation_label_changes
                WHERE owner_id=:me AND changed_at>=:since ORDER BY changed_at DESC LIMIT 20
                """, p, (r, i) -> {
            String from = r.getString("from_status");
            String to = r.getString("to_status");
            String link = "/workspace?simulationId=" + r.getObject("simulation_id");
            boolean better = RANK.indexOf(to) > RANK.indexOf(from);
            String title = (better ? "Mô phỏng được nâng nhãn: " : "Mô phỏng cần xem lại: ") + LABELS.getOrDefault(to, to);
            return new Draft("label:" + r.getObject("id"), "SIMULATION_LABEL", title,
                    "Trước đây: " + LABELS.getOrDefault(from, from) + " · " + quote(r.getString("title"), ""),
                    link, time(r, "changed_at"));
        });
    }

    // ---- school ---------------------------------------------------------------------------------------------------

    private List<Draft> school(User user, Map<String, Object> p, Instant now) {
        Map<String, Object> q = new HashMap<>(p);
        q.put("school", user.getSchool().getId());
        List<Draft> drafts = new ArrayList<>();
        LocalDate today = LocalDate.ofInstant(now, ZONE);
        jdbc.query("SELECT license_start,license_end,token_usage_month,used_tokens,monthly_token_quota FROM schools WHERE id=:school AND active",
                q, r -> {
            LocalDate start = r.getObject("license_start", LocalDate.class);
            LocalDate end = r.getObject("license_end", LocalDate.class);
            if (start == null || end == null || start.isAfter(today)) return;
            long days = ChronoUnit.DAYS.between(today, end);
            if (days <= 30) {
                int milestone = SchoolEmailReminderService.licenseMilestone(days);
                drafts.add(new Draft("license:" + end + ":" + milestone, "LICENSE", days < 0 ? "Gói sử dụng đã hết hạn" : "Gói sử dụng sắp hết hạn",
                        "Gói hết hạn ngày " + end.format(DAY) + (days < 0 ? ". Vui lòng gia hạn để tiếp tục sử dụng." : " (còn " + days + " ngày)."),
                        "/school/billing", end.minusDays(milestone).atStartOfDay(ZONE).toInstant()));
            }
            Object quota = r.getObject("monthly_token_quota");
            LocalDate month = today.withDayOfMonth(1);
            if (quota instanceof Number limit && limit.longValue() > 0 && days >= 0) {
                long used = month.equals(r.getObject("token_usage_month", LocalDate.class)) ? r.getLong("used_tokens") : 0;
                int milestone = SchoolEmailReminderService.quotaMilestone(used, limit.longValue());
                if (milestone > 0)
                    drafts.add(new Draft("quota:" + month + ":" + milestone, "AI_QUOTA",
                            milestone == 100 ? "Đã hết hạn mức AI tháng này" : "Đã dùng " + milestone + "% hạn mức AI tháng này",
                            String.format(Locale.forLanguageTag("vi-VN"), "%,d / %,d token.", used, limit.longValue()), "/school/billing",
                            month.atStartOfDay(ZONE).toInstant()));
            }
        });
        jdbc.query("""
                SELECT count(*) AS waiting,max(a.created_at) AS latest FROM account_appeals a
                JOIN users u ON u.id=a.user_id JOIN roles r ON r.id=u.role_id
                WHERE a.status='PENDING' AND a.suspension_id=u.suspension_id AND a.suspension_scope=u.suspension_scope
                  AND (u.active=false OR u.account_status='SUSPENDED_READ_ONLY') AND u.id<>:me
                  AND a.suspension_scope='SCHOOL' AND r.name IN('STAFF','STUDENT') AND a.school_id=:school AND u.school_id=a.school_id
                """, q, r -> {
            if (r.getLong("waiting") == 0) return;
            Instant latest = time(r, "latest");
            drafts.add(new Draft("appeals:" + latest.toEpochMilli(), "APPEALS_WAITING", r.getLong("waiting") + " kháng nghị tài khoản chờ xử lý",
                    "Giáo viên hoặc học sinh của trường gửi kháng nghị khi bị tạm khóa.", "/school/appeals", latest));
        });
        return drafts;
    }

    // ---- reviewer -------------------------------------------------------------------------------------------------

    private List<Draft> reviewer(User user) {
        List<Draft> drafts = new ArrayList<>();
        if (access.canReviewPublic(user))
            waiting(drafts, "SELECT count(*) AS waiting,max(coalesce(updated_at,created_at)) AS latest FROM library_items WHERE moderation_status='PENDING' AND visibility='PUBLIC' AND active",
                    "moderation", "MODERATION_WAITING", " mô phỏng chờ duyệt lên cộng đồng", "Giáo viên gửi mô phỏng để chia sẻ công khai.", "/reviewer/moderation");
        if (access.canHandleComplaints(user))
            waiting(drafts, "SELECT count(*) AS waiting,max(created_at) AS latest FROM support_items WHERE kind='COMPLAINT' AND status='OPEN'",
                    "complaints", "COMPLAINTS_WAITING", " khiếu nại mô phỏng chưa được xem", "Giáo viên báo mô phỏng sai.", "/reviewer/complaints");
        if (access.canEditContext(user))
            waiting(drafts, "SELECT count(*) AS waiting,max(updated_at) AS latest FROM law_gaps WHERE status='OPEN'",
                    "gaps", "LAW_GAPS_WAITING", " lỗ hổng định luật chờ xử lý", "Hệ thống gặp đại lượng hoặc định luật chưa kiểm được.", "/reviewer/gaps");
        return drafts;
    }

    /** A queue as one notice: its size, and a key that changes when a newer item joins it. */
    private void waiting(List<Draft> drafts, String sql, String key, String kind, String title, String body, String link) {
        jdbc.query(sql, Map.of(), r -> {
            if (r.getLong("waiting") == 0 || r.getTimestamp("latest") == null) return;
            Instant latest = time(r, "latest");
            drafts.add(new Draft(key + ":" + latest.toEpochMilli(), kind, r.getLong("waiting") + title, body, link, latest));
        });
    }

    // ---- manager --------------------------------------------------------------------------------------------------

    private List<Draft> manager(Map<String, Object> p) {
        List<Draft> drafts = new ArrayList<>();
        drafts.addAll(jdbc.query("""
                SELECT id,status,amount_vnd,plan_code,coalesce(paid_at,created_at) AS at,
                  coalesce(registration_school_name,(SELECT name FROM schools s WHERE s.id=school_id)) AS school_name
                FROM school_payments WHERE (status='REQUIRES_REVIEW' OR (status='PAID' AND paid_at>=:since))
                """, p, (r, i) -> {
            boolean review = "REQUIRES_REVIEW".equals(r.getString("status"));
            String school = r.getString("school_name");
            return new Draft("payment:" + r.getObject("id") + ":" + r.getString("status"), review ? "PAYMENT_REVIEW" : "PAYMENT_PAID",
                    review ? "Thanh toán cần kiểm tra" : "Có thanh toán mới",
                    (school == null ? "" : school + " — ") + String.format(Locale.forLanguageTag("vi-VN"), "%,d đ", r.getLong("amount_vnd"))
                            + (r.getString("plan_code") == null ? "" : " (" + r.getString("plan_code") + ")"),
                    "/manager/payments", time(r, "at"));
        }));
        jdbc.query("""
                SELECT (SELECT count(*) FROM support_items WHERE kind<>'COMPLAINT' AND status='OPEN')
                     + (SELECT count(*) FROM account_appeals a JOIN users u ON u.id=a.user_id JOIN roles r ON r.id=u.role_id
                        WHERE a.status='PENDING' AND a.suspension_id=u.suspension_id AND a.suspension_scope=u.suspension_scope
                          AND (u.active=false OR u.account_status='SUSPENDED_READ_ONLY') AND u.id<>:me
                          AND r.name NOT IN('ADMIN','MANAGER') AND a.suspension_scope='SYSTEM') AS waiting,
                  greatest((SELECT max(created_at) FROM support_items WHERE kind<>'COMPLAINT' AND status='OPEN'),
                           (SELECT max(created_at) FROM account_appeals WHERE status='PENDING' AND suspension_scope='SYSTEM')) AS latest
                """, p, r -> {
            if (r.getLong("waiting") == 0 || r.getTimestamp("latest") == null) return;
            Instant latest = time(r, "latest");
            drafts.add(new Draft("support-queue:" + latest.toEpochMilli(), "SUPPORT_WAITING", r.getLong("waiting") + " yêu cầu hỗ trợ chưa xem",
                    "Góp ý, tin nhắn và kháng nghị tài khoản gửi đến hệ thống.", "/manager/support", latest));
        });
        return drafts;
    }

    // ---- text -----------------------------------------------------------------------------------------------------

    private static Instant time(ResultSet r, String column) throws SQLException {
        return r.getTimestamp(column).toInstant();
    }

    private static String quote(String subject, String text) {
        String head = subject == null || subject.isBlank() ? "" : "“" + shorten(subject.strip(), 80) + "”";
        String tail = shorten(text);
        if (head.isEmpty()) return tail;
        return tail.isEmpty() ? head : head + ": " + tail;
    }

    private static String shorten(String text) { return shorten(text, 160); }

    private static String shorten(String text, int max) {
        if (text == null) return "";
        String flat = text.replaceAll("\\s+", " ").strip();
        return flat.length() <= max ? flat : flat.substring(0, max - 1) + "…";
    }

    private static String number(Object value) {
        double v = ((Number) value).doubleValue();
        return v == Math.rint(v) ? String.valueOf((long) v) : String.valueOf(Math.round(v * 100) / 100.0);
    }
}
