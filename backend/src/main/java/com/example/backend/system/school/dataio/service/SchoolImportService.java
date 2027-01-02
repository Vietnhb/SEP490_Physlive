package com.example.backend.system.school.dataio.service;

import com.example.backend.common.text.CodeText;
import com.example.backend.exception.ApiException;
import com.example.backend.security.PasswordPolicy;
import com.example.backend.system.account.dto.CreateManagedUserRequest;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.model.enums.PermissionCode;
import com.example.backend.system.account.model.enums.RoleName;
import com.example.backend.system.account.repository.UserRepository;
import com.example.backend.system.account.service.AccountAccessService;
import com.example.backend.system.account.service.AdminService;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.account.service.RoleValidationService;
import com.example.backend.system.school.dataio.dto.SchoolImport;
import com.example.backend.system.school.dto.SchoolClassContracts.SchoolClassRequest;
import com.example.backend.system.school.model.entity.School;
import com.example.backend.system.school.model.entity.SchoolClass;
import com.example.backend.system.school.repository.ClassEnrollmentRepository;
import com.example.backend.system.school.repository.ClassTeacherAssignmentRepository;
import com.example.backend.system.school.repository.SchoolClassRepository;
import com.example.backend.system.school.repository.SchoolRepository;
import com.example.backend.system.school.service.LicenseCheckService;
import com.example.backend.system.school.service.SchoolClassService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.text.Normalizer;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/** Preview is read-only; commit revalidates the complete bounded batch in one transaction. */
@Service
@RequiredArgsConstructor
public class SchoolImportService {
    private static final String AVATAR_URL = "avatarUrl";
    private static final String CLASS_CODE = "classCode";
    private static final String DATE_OF_BIRTH = "dateOfBirth";
    private static final String EMAIL = "email";
    private static final String FULL_NAME = "fullName";
    private static final String GRADE_LEVEL = "gradeLevel";
    private static final String INITIAL_PASSWORD = "initialPassword";
    private static final String PERMISSIONS = "permissions";
    private static final String SCHOOL_YEAR = "schoolYear";
    private static final String STAFF = "STAFF";
    private static final String STUDENT = "STUDENT";
    private static final String STUDENT_EMAIL = "studentEmail";
    private static final String SUBJECT = "subject";
    private static final String TEACHER_EMAIL = "teacherEmail";
    private final SchoolRepository schools;
    private final SchoolClassRepository classes;
    private final ClassEnrollmentRepository enrollments;
    private final ClassTeacherAssignmentRepository assignments;
    private final UserRepository users;
    private final CurrentUserService currentUser;
    private final RoleValidationService roles;
    private final AccountAccessService accountAccess;
    private final LicenseCheckService license;
    private final AdminService admin;
    private final SchoolClassService classService;
    private final EntityManager entityManager;
    private final PasswordEncoder passwordEncoder;
    private final TransactionTemplate transactions;
    private final byte[] previewSecret = randomBytes(32);

    private static final List<String> STAFF_PERMISSIONS = PermissionCode.forRole(RoleName.STAFF).stream().map(Enum::name).toList();

    /**
     * A cell holds one or more permission codes separated by "|" (";", "+" and spaces are also accepted); empty when
     * the cell names none, which leaves the account's permissions to the defaults of its role.
     */
    private static java.util.Optional<List<String>> permissionCodes(String cell) {
        if (cell == null || cell.isBlank()) return java.util.Optional.empty();
        List<String> codes = java.util.Arrays.stream(cell.toUpperCase(Locale.ROOT).split("[|;+,\\s]+")).filter(code -> !code.isBlank()).distinct().toList();
        return codes.isEmpty() ? java.util.Optional.empty() : java.util.Optional.of(codes);
    }

    public static List<String> columns(SchoolImport.Kind kind) {
        if (kind == null) throw bad("Chọn loại dữ liệu cần nhập.");
        return switch (kind) {
            case USERS -> List.of(FULL_NAME, DATE_OF_BIRTH, EMAIL, INITIAL_PASSWORD, "role", PERMISSIONS, CLASS_CODE, SCHOOL_YEAR, AVATAR_URL);
            case CLASSES -> List.of(CLASS_CODE, GRADE_LEVEL, SCHOOL_YEAR, SUBJECT);
            case ENROLLMENTS -> List.of(STUDENT_EMAIL, CLASS_CODE, SCHOOL_YEAR);
            case TEACHER_ASSIGNMENTS -> List.of(TEACHER_EMAIL, CLASS_CODE, SCHOOL_YEAR);
        };
    }

    private static List<String> required(SchoolImport.Kind kind) {
        return switch (kind) {
            case USERS -> List.of(FULL_NAME, DATE_OF_BIRTH, EMAIL, INITIAL_PASSWORD, "role");
            case CLASSES -> List.of(CLASS_CODE, GRADE_LEVEL, SCHOOL_YEAR);
            case ENROLLMENTS -> List.of(STUDENT_EMAIL, CLASS_CODE, SCHOOL_YEAR);
            case TEACHER_ASSIGNMENTS -> List.of(TEACHER_EMAIL, CLASS_CODE, SCHOOL_YEAR);
        };
    }

    @Transactional(readOnly = true)
    public byte[] template(UUID schoolId, SchoolImport.Kind kind) {
        requireAccess(schoolId, kind);
        int year = LocalDate.now().getMonthValue() >= 8 ? LocalDate.now().getYear() : LocalDate.now().getYear() - 1;
        String schoolYear = year + "-" + (year + 1);
        List<String> example = switch (kind) {
            case USERS -> List.of("Nguyễn Minh An", "15/09/2010", "minhan@example.edu.vn", "ChangeMe2026!", STUDENT, "", "", "");
            case CLASSES -> List.of("10A1", "10", schoolYear, "Vật lý");
            case ENROLLMENTS -> List.of("minhan@example.edu.vn", "10A1", schoolYear);
            case TEACHER_ASSIGNMENTS -> List.of("giaovien@example.edu.vn", "10A1", schoolYear);
        };
        String teacherExample = kind == SchoolImport.Kind.USERS ? csv(List.of("Trần Thu Hà", "23/04/1988", "thuha@example.edu.vn", "ChangeMe2026!", STAFF, "TEACH", "", "")) + "\r\n" : "";
        // avatarUrl is still read from older files but no longer offered: a photo is uploaded on the profile instead
        List<String> header = columns(kind).stream().filter(column -> !column.equals(AVATAR_URL)).toList();
        return ("\uFEFF" + csv(header) + "\r\n" + csv(example) + "\r\n" + teacherExample).getBytes(StandardCharsets.UTF_8);
    }

    @Transactional(readOnly = true)
    public SchoolImport.Preview previewFile(UUID schoolId, SchoolImport.Kind kind, byte[] csvBytes) {
        requireAccess(schoolId, kind);
        if (csvBytes == null || csvBytes.length == 0) throw bad("Chọn tệp CSV.");
        if (csvBytes.length > SchoolCsvParser.MAX_BYTES) throw bad("Tệp CSV tối đa 1 MB.");
        List<SchoolImport.Row> rows = SchoolCsvParser.parse(csvBytes, columns(kind), required(kind));
        if (kind != SchoolImport.Kind.USERS) return previewRequest(schoolId, new SchoolImport.Request(kind, rows));
        Map<Integer, String> notes = new HashMap<>();
        if (!monthFirst(rows)) {
            if (orderUnknown(rows)) for (SchoolImport.Row row : rows) {
                String value = row.data().get(DATE_OF_BIRTH);
                if (ImportDate.ambiguous(value)) notes.put(row.row(), "Ngày sinh \"" + value + "\" được đọc là ngày " + ImportDate.dayFirst(value) + ". Nếu tệp ghi tháng trước ngày, hãy sửa lại.");
            }
            return withDateWarnings(previewRequest(schoolId, new SchoolImport.Request(kind, rows)), notes);
        }
        for (SchoolImport.Row row : rows) {
            String value = row.data().get(DATE_OF_BIRTH);
            ImportDate.readMonthFirst(value).ifPresent(date -> {
                notes.put(row.row(), "Tệp ghi tháng trước ngày (" + value + "); đã đọc là ngày " + ImportDate.text(date) + ".");
                row.data().put(DATE_OF_BIRTH, ImportDate.text(date));
            });
        }
        return withDateWarnings(previewRequest(schoolId, new SchoolImport.Request(kind, rows)), notes);
    }

    /**
     * Excel in English saves dates month first (9/15/2010). A file is read that way only when some date fits no other
     * reading and none contradicts it; every date turned round is then reported on its row.
     */
    private static boolean monthFirst(List<SchoolImport.Row> rows) {
        List<String> dates = rows.stream().map(row -> row.data().get(DATE_OF_BIRTH)).toList();
        return dates.stream().anyMatch(value -> ImportDate.read(value).isEmpty() && ImportDate.readMonthFirst(value).isPresent())
                && dates.stream().noneMatch(value -> ImportDate.looksLikeDate(value) && ImportDate.read(value).isPresent()
                        && ImportDate.readMonthFirst(value).isEmpty() && value.indexOf('-') != 4);
    }

    /**
     * No date of the file tells whether its day or its month comes first, and it was not typed the way the template is
     * (04/05/2010): "4/5/2010" is how Excel in English saves the fifth of April.
     */
    private static boolean orderUnknown(List<SchoolImport.Row> rows) {
        List<String> dates = rows.stream().map(row -> row.data().get(DATE_OF_BIRTH)).toList();
        return dates.stream().anyMatch(ImportDate::unpadded)
                && dates.stream().noneMatch(value -> ImportDate.looksLikeDate(value) && ImportDate.read(value).isPresent()
                        && ImportDate.readMonthFirst(value).isEmpty() && value.indexOf('-') != 4);
    }

    private static SchoolImport.Preview withDateWarnings(SchoolImport.Preview preview, Map<Integer, String> notes) {
        List<SchoolImport.PreviewRow> rows = preview.rows().stream().map(row -> {
            if (!notes.containsKey(row.row())) return row;
            List<String> warnings = new ArrayList<>(row.warnings());
            warnings.add(notes.get(row.row()));
            return new SchoolImport.PreviewRow(row.row(), row.data(), row.errors(), List.copyOf(warnings), row.matches());
        }).toList();
        return new SchoolImport.Preview(preview.kind(), preview.columns(), rows, preview.validRows(), preview.invalidRows(), preview.canCommit(), preview.previewToken());
    }

    @Transactional(readOnly = true)
    public SchoolImport.Preview preview(UUID schoolId, SchoolImport.Request request) {
        return previewRequest(schoolId, request);
    }

    private SchoolImport.Preview previewRequest(UUID schoolId, SchoolImport.Request request) {
        checkRequest(request);
        User actor = requireAccess(schoolId, request.kind());
        School school = schools.findById(schoolId).orElseThrow(() -> ApiException.notFound("Không tìm thấy trường."));
        requireActiveSchool(school);
        return validate(schoolId, actor, school, request);
    }

    /**
     * Hashing a password is slow on purpose, so a file of accounts is hashed before the transaction that writes it: the
     * school is not locked, and no database connection is held, for that long.
     */
    public SchoolImport.Result commit(UUID schoolId, SchoolImport.Request request) {
        checkRequest(request);
        transactions.executeWithoutResult(status -> requirePreview(schoolId, requireAccess(schoolId, request.kind()), request));
        Map<String, String> hashes = request.kind() == SchoolImport.Kind.USERS ? hashPasswords(request) : Map.of();
        return transactions.execute(status -> write(schoolId, request, hashes));
    }

    /** Each different first password once: a file usually gives one to everybody, and it must be changed at first sign-in. */
    private Map<String, String> hashPasswords(SchoolImport.Request request) {
        List<String> passwords = request.rows().stream().map(row -> row.data().getOrDefault(INITIAL_PASSWORD, "")).distinct().toList();
        int atOnce = Math.min(passwords.size(), Math.max(2, Runtime.getRuntime().availableProcessors() / 2));
        Map<String, String> hashes = new HashMap<>();
        try (ExecutorService workers = Executors.newFixedThreadPool(atOnce)) {
            List<Future<String>> pending = passwords.stream().map(password -> workers.submit(() -> passwordEncoder.encode(password))).toList();
            for (int i = 0; i < passwords.size(); i++) hashes.put(passwords.get(i), pending.get(i).get());
            return hashes;
        } catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
            throw ApiException.unavailable("Máy chủ đang khởi động lại. Vui lòng thử lại.");
        } catch (java.util.concurrent.ExecutionException failed) {
            throw new IllegalStateException("Cannot hash the passwords of an import", failed);
        }
    }

    private SchoolImport.Result write(UUID schoolId, SchoolImport.Request request, Map<String, String> hashes) {
        User actor = requireAccess(schoolId, request.kind());
        School school = schools.findByIdForUpdate(schoolId).orElseThrow(() -> ApiException.notFound("Không tìm thấy trường."));
        entityManager.refresh(school, LockModeType.PESSIMISTIC_WRITE);
        requireActiveSchool(school);
        if (!hasRole(actor, RoleName.MANAGER)) license.requireWriteAccess(actor);
        requirePreview(schoolId, actor, request);
        lockReferences(schoolId, request);
        SchoolImport.Preview preview = validate(schoolId, actor, school, request);
        if (!preview.canCommit()) throw bad("Dữ liệu đã thay đổi hoặc còn lỗi. Hãy kiểm tra lại bản xem trước.");
        List<SchoolImport.Credential> credentials = new ArrayList<>();
        Map<String, SchoolClass> classesByKey = request.kind() == SchoolImport.Kind.CLASSES ? Map.of() : activeClasses(schoolId);
        Map<String, User> people = people(request.kind(), request.rows());
        // students are placed together, a class at a time
        Map<UUID, List<Integer>> placements = new LinkedHashMap<>();
        for (SchoolImport.PreviewRow row : preview.rows()) {
            Map<String, String> data = row.data();
            switch (request.kind()) {
                case USERS -> {
                    LocalDate birthDate = ImportDate.read(data.get(DATE_OF_BIRTH)).orElseThrow();
                    var created = admin.createUser(new CreateManagedUserRequest(data.get(EMAIL), data.get(INITIAL_PASSWORD),
                            data.get(FULL_NAME), data.get("role"), schoolId.toString(), birthDate,
                            null, permissionCodes(data.get(PERMISSIONS)).orElse(null)), hashes.get(data.get(INITIAL_PASSWORD)));
                    if (!data.get(CLASS_CODE).isBlank()) {
                        SchoolClass target = findClass(classesByKey, data);
                        if (RoleName.STUDENT.matches(data.get("role"))) placements.computeIfAbsent(target.getId(), id -> new ArrayList<>()).add(created.id());
                        else classService.assignTeacher(schoolId, target.getId(), created.id());
                    }
                    credentials.add(new SchoolImport.Credential(data.get(FULL_NAME), birthDate,
                            data.get(EMAIL), data.get(INITIAL_PASSWORD), data.get("role"), data.get(CLASS_CODE), data.get(SCHOOL_YEAR)));
                }
                case CLASSES -> classService.create(schoolId, new SchoolClassRequest(data.get(CLASS_CODE), Integer.valueOf(data.get(GRADE_LEVEL)), data.get(SCHOOL_YEAR), data.get(SUBJECT)));
                case ENROLLMENTS -> placements.computeIfAbsent(findClass(classesByKey, data).getId(), id -> new ArrayList<>())
                        .add(java.util.Optional.ofNullable(people.get(data.get(STUDENT_EMAIL))).orElseThrow().getId());
                case TEACHER_ASSIGNMENTS -> classService.assignTeacher(schoolId, findClass(classesByKey, data).getId(),
                        java.util.Optional.ofNullable(people.get(data.get(TEACHER_EMAIL))).orElseThrow().getId());
            }
        }
        placements.forEach((classId, students) -> classService.enrollStudents(schoolId, classId, students));
        return new SchoolImport.Result(request.kind(), preview.rows().size(), List.copyOf(credentials));
    }

    private SchoolImport.Preview validate(UUID schoolId, User actor, School school, SchoolImport.Request request) {
        List<SchoolClass> schoolClasses = classes.findBySchoolIdAndIsActiveTrue(schoolId);
        List<User> schoolUsers = request.kind() == SchoolImport.Kind.USERS ? users.findBySchoolId(schoolId) : List.of();
        List<SchoolImport.Row> normalized = request.rows().stream().map(row -> normalize(request.kind(), row)).toList();
        Existing existing = existing(schoolId, request.kind(), normalized, schoolClasses);
        Counts counts = count(request.kind(), normalized);
        long studentCount = normalized.stream().filter(row -> STUDENT.equals(row.data().get("role"))).count();
        boolean userQuotaExceeded = request.kind() == SchoolImport.Kind.USERS && school.getStudentQuota() != null
                && users.countActiveStudents(schoolId) + studentCount > school.getStudentQuota();
        long incomingEnrollments = incomingEnrollments(request.kind(), normalized);
        boolean enrollmentQuotaExceeded = incomingEnrollments > 0 && school.getStudentQuota() != null
                && enrollments.countActiveStudentsBySchoolId(schoolId) + incomingEnrollments > school.getStudentQuota();
        Batch batch = new Batch(request.kind(), schoolId, schoolClasses, schoolUsers, existing, counts, userQuotaExceeded, enrollmentQuotaExceeded,
                request.kind() == SchoolImport.Kind.USERS && counts.heads() > 0 && !users.findDepartmentHeads(schoolId).isEmpty());
        List<SchoolImport.PreviewRow> result = new ArrayList<>();
        for (SchoolImport.Row row : normalized) result.add(previewRow(batch, row));
        int invalid = (int) result.stream().filter(row -> !row.errors().isEmpty()).count();
        String token = invalid == 0 ? signPreview(schoolId, actor, new SchoolImport.Request(request.kind(), normalized), Instant.now().getEpochSecond()) : null;
        return new SchoolImport.Preview(request.kind(), columns(request.kind()), List.copyOf(result), result.size() - invalid, invalid, invalid == 0, token);
    }

    /** How often each email (or email and class), identity, class and taught class occurs in the file, and how many heads it names. */
    private record Counts(Map<String, Long> emails, Map<String, Long> identities, Map<String, Long> classes, Map<String, Long> teacherClasses, long heads) { }

    /**
     * What is stored already about the people and classes a file names, read once for the whole file: accounts by
     * address, years a student is placed in, teachers of a class, and the classes (ended ones too) that exist.
     */
    private record Existing(Map<String, User> people, Map<Integer, Set<String>> placedYears, Map<UUID, Set<Integer>> teachers, Set<String> classes) { }

    private Existing existing(UUID schoolId, SchoolImport.Kind kind, List<SchoolImport.Row> rows, List<SchoolClass> schoolClasses) {
        if (kind == SchoolImport.Kind.CLASSES)
            return new Existing(Map.of(), Map.of(), Map.of(), classes.findBySchoolIdOrderByNameAsc(schoolId).stream()
                    .map(item -> classKey(item.getName(), item.getSchoolYear())).collect(java.util.stream.Collectors.toSet()));
        Map<String, User> people = people(kind, rows);
        Map<Integer, Set<String>> placedYears = new HashMap<>();
        if (kind == SchoolImport.Kind.ENROLLMENTS && !people.isEmpty())
            enrollments.findPlacements(people.values().stream().map(User::getId).toList())
                    .forEach(item -> placedYears.computeIfAbsent(item.getStudentId(), id -> new HashSet<>()).add(item.getSchoolYear()));
        Map<UUID, Set<Integer>> teachers = new HashMap<>();
        if (kind != SchoolImport.Kind.ENROLLMENTS && !schoolClasses.isEmpty())
            assignments.activeTeachers(schoolClasses.stream().map(SchoolClass::getId).toList())
                    .forEach(item -> teachers.computeIfAbsent(item.getClassId(), id -> new HashSet<>()).add(item.getId()));
        return new Existing(people, placedYears, teachers, Set.of());
    }

    /** The accounts the rows name, by lower-case address. */
    private Map<String, User> people(SchoolImport.Kind kind, List<SchoolImport.Row> rows) {
        Set<String> emails = emails(kind, rows);
        Map<String, User> people = new HashMap<>();
        if (!emails.isEmpty()) users.findByEmails(emails).forEach(person -> people.put(person.getEmail().toLowerCase(Locale.ROOT), person));
        return people;
    }

    private static Set<String> emails(SchoolImport.Kind kind, List<SchoolImport.Row> rows) {
        String column = switch (kind) {
            case USERS -> EMAIL;
            case ENROLLMENTS -> STUDENT_EMAIL;
            case TEACHER_ASSIGNMENTS -> TEACHER_EMAIL;
            case CLASSES -> null;
        };
        if (column == null) return Set.of();
        return rows.stream().map(row -> row.data().getOrDefault(column, "").trim().toLowerCase(Locale.ROOT)).filter(email -> !email.isEmpty())
                .collect(java.util.stream.Collectors.toSet());
    }

    /** What every row of one preview is checked against. */
    private record Batch(SchoolImport.Kind kind, UUID schoolId, List<SchoolClass> schoolClasses, List<User> schoolUsers, Existing existing, Counts counts,
                         boolean userQuotaExceeded, boolean enrollmentQuotaExceeded, boolean headTaken) { }

    private static Counts count(SchoolImport.Kind kind, List<SchoolImport.Row> normalized) {
        Map<String, Long> emailCounts = new HashMap<>();
        Map<String, Long> identityCounts = new HashMap<>();
        Map<String, Long> classCounts = new HashMap<>();
        Map<String, Long> teacherClassCounts = new HashMap<>();
        for (SchoolImport.Row row : normalized) {
            var data = row.data();
            String emailKey = switch (kind) {
                case USERS -> data.get(EMAIL);
                case ENROLLMENTS -> data.get(STUDENT_EMAIL) + "|" + data.get(SCHOOL_YEAR);
                case TEACHER_ASSIGNMENTS -> data.get(TEACHER_EMAIL) + "|" + data.get(CLASS_CODE).toLowerCase(Locale.ROOT) + "|" + data.get(SCHOOL_YEAR);
                case CLASSES -> "";
            };
            emailCounts.merge(emailKey, 1L, Long::sum);
            identityCounts.merge(identity(data.get(FULL_NAME), data.get(DATE_OF_BIRTH)), 1L, Long::sum);
            classCounts.merge(classKey(data.get(CLASS_CODE), data.get(SCHOOL_YEAR)), 1L, Long::sum);
            if (kind == SchoolImport.Kind.TEACHER_ASSIGNMENTS
                    || kind == SchoolImport.Kind.USERS && STAFF.equals(data.get("role")) && !data.get(CLASS_CODE).isBlank()) {
                teacherClassCounts.merge(classKey(data.get(CLASS_CODE), data.get(SCHOOL_YEAR)), 1L, Long::sum);
            }
        }
        return new Counts(emailCounts, identityCounts, classCounts, teacherClassCounts,
                kind == SchoolImport.Kind.USERS ? normalized.stream().filter(row -> leads(row.data())).count() : 0);
    }

    private SchoolImport.PreviewRow previewRow(Batch batch, SchoolImport.Row row) {
        Map<String, String> data = row.data();
        List<String> errors = new ArrayList<>();
        List<String> warnings = new ArrayList<>();
        List<SchoolImport.Match> matches = new ArrayList<>();
        if (batch.kind() == SchoolImport.Kind.USERS) checkUser(batch, data, errors, warnings, matches);
        if (batch.kind() == SchoolImport.Kind.CLASSES) checkClass(batch, data, errors);
        else if (!data.get(CLASS_CODE).isBlank() || batch.kind() != SchoolImport.Kind.USERS) checkPlacement(batch, data, errors);
        if (batch.enrollmentQuotaExceeded() && (batch.kind() == SchoolImport.Kind.ENROLLMENTS || STUDENT.equals(data.get("role")) && !data.get(CLASS_CODE).isBlank())) errors.add("Số lượt xếp lớp vượt hạn mức của trường.");
        return new SchoolImport.PreviewRow(row.row(), data, List.copyOf(errors), List.copyOf(warnings), List.copyOf(matches));
    }

    private void checkUser(Batch batch, Map<String, String> data, List<String> errors, List<String> warnings, List<SchoolImport.Match> matches) {
        requiredText(data.get(FULL_NAME), 120, "Họ tên", errors);
        // Excel's plain "CSV" writes "?" for every Vietnamese letter its code page lacks; the letter itself is gone
        if (data.get(FULL_NAME).indexOf('?') >= 0) errors.add("Họ tên \"" + data.get(FULL_NAME) + "\" bị mất dấu khi lưu CSV. Sửa lại tên, hoặc lưu tệp dạng .xlsx hay \"CSV UTF-8\" rồi nhập lại.");
        LocalDate dob = date(data.get(DATE_OF_BIRTH), errors);
        validEmail(data.get(EMAIL), errors);
        if (batch.counts().emails().get(data.get(EMAIL)) > 1) errors.add("Email trùng trong tệp.");
        if (batch.existing().people().containsKey(data.get(EMAIL))) errors.add("Email đã được sử dụng.");
        if (!Set.of(STAFF, STUDENT).contains(data.get("role"))) errors.add("Vai trò phải là STAFF hoặc STUDENT.");
        try { PasswordPolicy.requireValid(data.get(INITIAL_PASSWORD)); }
        catch (ApiException ex) { errors.add("Mật khẩu ban đầu cần ít nhất 8 ký tự và tối đa 72 byte UTF-8."); }
        checkPermissionsAndAvatar(data, errors);
        if (leads(data) && batch.headTaken()) errors.add(com.example.backend.system.account.service.RoleValidationService.HEAD_TAKEN);
        else if (leads(data) && batch.counts().heads() > 1) errors.add("Tệp có nhiều tổ trưởng bộ môn, mỗi trường chỉ có một.");
        if (dob != null) matches.addAll(sameIdentity(batch.schoolUsers(), data.get(FULL_NAME), dob));
        if (!matches.isEmpty()) warnings.add("Trùng họ tên và ngày sinh với tài khoản trong trường; vẫn tạo tài khoản mới khi email khác.");
        if (batch.counts().identities().get(identity(data.get(FULL_NAME), data.get(DATE_OF_BIRTH))) > 1) warnings.add("Có dòng khác trong tệp cùng họ tên và ngày sinh.");
        if (batch.userQuotaExceeded() && RoleName.STUDENT.matches(data.get("role"))) errors.add("Số học sinh mới vượt hạn mức của trường.");
        if (data.get(CLASS_CODE).isBlank() != data.get(SCHOOL_YEAR).isBlank()) errors.add("Nhập cả mã lớp và năm học để xếp lớp hoặc phân công.");
    }

    private static boolean leads(Map<String, String> data) {
        return RoleName.STAFF.matches(data.get("role")) && permissionCodes(data.get(PERMISSIONS)).orElse(List.of()).contains(PermissionCode.DEPARTMENT_HEAD_PHYSICS.name());
    }

    private static void checkPermissionsAndAvatar(Map<String, String> data, List<String> errors) {
        if (RoleName.STAFF.matches(data.get("role"))) {
            java.util.Optional<List<String>> codes = permissionCodes(data.get(PERMISSIONS));
            if (codes.isEmpty() || !STAFF_PERMISSIONS.containsAll(codes.get())) errors.add("permissions phải là TEACH hoặc TEACH|DEPARTMENT_HEAD_PHYSICS.");
        } else if (!data.get(PERMISSIONS).isBlank()) errors.add("permissions chỉ áp dụng cho STAFF.");
    }

    /** Accounts of the school with the same name and date of birth. */
    private static List<SchoolImport.Match> sameIdentity(List<User> schoolUsers, String fullName, LocalDate dob) {
        List<SchoolImport.Match> matches = new ArrayList<>();
        for (User existing : schoolUsers) {
            if (dob.equals(existing.getDateOfBirth()) && identity(fullName, "").equals(identity(existing.getFullName(), "")))
                matches.add(new SchoolImport.Match(existing.getId(), existing.getEmail(), existing.getFullName(), existing.getDateOfBirth()));
        }
        return matches;
    }

    private void checkClass(Batch batch, Map<String, String> data, List<String> errors) {
        requiredText(data.get(CLASS_CODE), 100, "Mã lớp", errors);
        validYear(data.get(SCHOOL_YEAR), errors);
        if (!Set.of("10", "11", "12").contains(data.get(GRADE_LEVEL))) errors.add("Khối phải là 10, 11 hoặc 12.");
        if (data.get(SUBJECT).length() > 50) errors.add("Môn học tối đa 50 ký tự.");
        if (batch.counts().classes().get(classKey(data.get(CLASS_CODE), data.get(SCHOOL_YEAR))) > 1) errors.add("Lớp và năm học trùng trong tệp.");
        if (batch.existing().classes().contains(classKey(data.get(CLASS_CODE), data.get(SCHOOL_YEAR)))) errors.add("Lớp đã tồn tại trong năm học này.");
    }

    /** A row that places a teacher or a student in an existing class of the school. */
    private void checkPlacement(Batch batch, Map<String, String> data, List<String> errors) {
        requiredText(data.get(CLASS_CODE), 100, "Mã lớp", errors);
        validYear(data.get(SCHOOL_YEAR), errors);
        SchoolClass target = batch.schoolClasses().stream().filter(item -> Boolean.TRUE.equals(item.getIsActive()) && item.getName().equalsIgnoreCase(data.get(CLASS_CODE)) && item.getSchoolYear().equals(data.get(SCHOOL_YEAR))).findFirst().orElse(null);
        if (target == null) errors.add("Không tìm thấy lớp đang hoạt động trong trường và năm học này.");
        boolean teacherRow = batch.kind() == SchoolImport.Kind.TEACHER_ASSIGNMENTS
                || batch.kind() == SchoolImport.Kind.USERS && STAFF.equals(data.get("role"));
        if (teacherRow) {
            if (batch.counts().teacherClasses().getOrDefault(classKey(data.get(CLASS_CODE), data.get(SCHOOL_YEAR)), 0L) > 1)
                errors.add("Mỗi lớp chỉ được có một giáo viên; lớp có nhiều dòng phân công trong tệp.");
            if (target != null && batch.existing().teachers().containsKey(target.getId()))
                errors.add("Lớp đã có giáo viên phụ trách. Hãy gỡ phân công hiện tại trước.");
        }
        if (batch.kind() == SchoolImport.Kind.ENROLLMENTS || batch.kind() == SchoolImport.Kind.TEACHER_ASSIGNMENTS)
            checkPerson(batch, data, target, errors);
    }

    /** The student to enrol or the teacher to assign: an active account of this school with that role, not placed yet. */
    private void checkPerson(Batch batch, Map<String, String> data, SchoolClass target, List<String> errors) {
        boolean student = batch.kind() == SchoolImport.Kind.ENROLLMENTS;
        String email = data.get(student ? STUDENT_EMAIL : TEACHER_EMAIL);
        validEmail(email, errors);
        User person = batch.existing().people().get(email);
        if (person == null || person.getSchool() == null || !batch.schoolId().equals(person.getSchool().getId())
                || Boolean.FALSE.equals(person.getActive()) || !hasRole(person, student ? RoleName.STUDENT : RoleName.STAFF)) errors.add(student ? "Học sinh không hợp lệ trong trường này." : "Giáo viên không hợp lệ trong trường này.");
        else if (target != null) checkNotPlaced(batch.existing(), person, student, data.get(SCHOOL_YEAR), target, errors);
        String key = student ? email + "|" + data.get(SCHOOL_YEAR) : email + "|" + data.get(CLASS_CODE).toLowerCase(Locale.ROOT) + "|" + data.get(SCHOOL_YEAR);
        if (batch.counts().emails().get(key) > 1) errors.add(student ? "Học sinh có nhiều dòng trong cùng năm học." : "Phân công trùng trong tệp.");
    }

    private void checkNotPlaced(Existing existing, User person, boolean student, String schoolYear, SchoolClass target, List<String> errors) {
        if (!student && !accountAccess.canTeach(person)) errors.add("Tài khoản chưa có quyền giáo viên nên không thể phân công giảng dạy.");
        if (student && existing.placedYears().getOrDefault(person.getId(), Set.of()).contains(schoolYear)) errors.add("Học sinh đã được xếp lớp trong năm học này. Dùng chức năng chuyển lớp nếu cần.");
        if (!student && existing.teachers().getOrDefault(target.getId(), Set.of()).contains(person.getId())) errors.add("Giáo viên đã được phân công cho lớp này.");
    }

    private User requireAccess(UUID schoolId, SchoolImport.Kind kind) {
        columns(kind);
        User actor = currentUser.requireCurrentUser();
        boolean head = accountAccess.isDepartmentHead(actor) && actor.getSchool() != null && schoolId.equals(actor.getSchool().getId());
        if (!roles.canManageSchool(actor, schoolId) && !head) throw ApiException.forbidden("Không có quyền quản lý dữ liệu trường này.");
        if (kind == SchoolImport.Kind.CLASSES && !hasRole(actor, RoleName.SCHOOL)) throw ApiException.forbidden("Chỉ SCHOOL được tạo lớp học.");
        if (kind == SchoolImport.Kind.USERS && head) throw ApiException.forbidden("Trưởng bộ môn chỉ được xếp lớp và phân công giáo viên.");
        return actor;
    }

    private static void checkRequest(SchoolImport.Request request) {
        if (request == null || request.kind() == null || request.rows() == null || request.rows().isEmpty()) throw bad("Dữ liệu nhập chưa có dòng nào.");
        if (request.rows().size() > SchoolCsvParser.MAX_ROWS) throw bad("Mỗi lần nhập tối đa 200 dòng.");
        Set<Integer> rowNumbers = new HashSet<>();
        long bytes = 0;
        for (SchoolImport.Row row : request.rows()) {
            if (row == null || row.row() < 1 || !rowNumbers.add(row.row()) || row.data() == null) throw bad("Số dòng hoặc dữ liệu dòng không hợp lệ.");
            for (Map.Entry<String, String> entry : row.data().entrySet()) {
                if (!columns(request.kind()).contains(entry.getKey()) || entry.getValue() == null || entry.getValue().length() > 10_000 || entry.getValue().indexOf('\0') >= 0) throw bad("Cột hoặc ô dữ liệu không hợp lệ.");
                bytes += entry.getValue().getBytes(StandardCharsets.UTF_8).length;
            }
        }
        if (bytes > SchoolCsvParser.MAX_BYTES) throw bad("Dữ liệu nhập tối đa 1 MB.");
    }

    /** How many new class enrollments an import brings in. */
    private static long incomingEnrollments(SchoolImport.Kind kind, List<SchoolImport.Row> normalized) {
        if (kind == SchoolImport.Kind.ENROLLMENTS) return normalized.size();
        if (kind == SchoolImport.Kind.USERS) {
            return normalized.stream().filter(row -> STUDENT.equals(row.data().get("role")) && !row.data().get(CLASS_CODE).isBlank()).count();
        }
        return 0;
    }

    private static SchoolImport.Row normalize(SchoolImport.Kind kind, SchoolImport.Row row) {
        Map<String, String> data = new LinkedHashMap<>();
        for (String column : columns(kind)) {
            String value = row.data().getOrDefault(column, "");
            data.put(column, column.equals(INITIAL_PASSWORD) ? value : value.trim());
        }
        for (String column : List.of(EMAIL, STUDENT_EMAIL, TEACHER_EMAIL)) if (data.containsKey(column)) data.put(column, data.get(column).toLowerCase(Locale.ROOT));
        if (kind == SchoolImport.Kind.USERS) {
            data.put(DATE_OF_BIRTH, ImportDate.dayFirst(data.get(DATE_OF_BIRTH)));
            data.put("role", data.get("role").toUpperCase(Locale.ROOT));
            java.util.Optional<List<String>> codes = permissionCodes(data.get(PERMISSIONS));
            data.put(PERMISSIONS, codes.map(written -> String.join("|", written)).orElse(""));
            // every teacher teaches, so a cell that only names the department head means both
            if (RoleName.STAFF.matches(data.get("role")) && !codes.orElse(List.of()).contains(PermissionCode.TEACH.name()))
                data.put(PERMISSIONS, PermissionCode.TEACH.name() + codes.map(written -> "|" + String.join("|", written)).orElse(""));
            if (data.get(INITIAL_PASSWORD).isBlank()) data.put(INITIAL_PASSWORD, "Pl!" + Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes(12)));
        }
        return new SchoolImport.Row(row.row(), data);
    }

    private Map<String, SchoolClass> activeClasses(UUID schoolId) {
        Map<String, SchoolClass> found = new HashMap<>();
        classes.findBySchoolIdAndIsActiveTrue(schoolId).forEach(item -> found.putIfAbsent(classKey(item.getName(), item.getSchoolYear()), item));
        return found;
    }

    private static SchoolClass findClass(Map<String, SchoolClass> classesByKey, Map<String, String> data) {
        return java.util.Optional.ofNullable(classesByKey.get(classKey(data.get(CLASS_CODE), data.get(SCHOOL_YEAR))))
                .orElseThrow(() -> bad("Lớp đã thay đổi. Hãy kiểm tra lại dữ liệu."));
    }
    private void lockReferences(UUID schoolId, SchoolImport.Request request) {
        if (request.kind() == SchoolImport.Kind.CLASSES) return;
        Set<String> classKeys = new HashSet<>();
        for (SchoolImport.Row row : request.rows()) {
            Map<String, String> data = row.data();
            if (!data.getOrDefault(CLASS_CODE, "").isBlank()) classKeys.add(classKey(data.get(CLASS_CODE), data.get(SCHOOL_YEAR)));
        }
        if (!classKeys.isEmpty()) classes.findBySchoolIdAndIsActiveTrue(schoolId).stream().filter(item -> classKeys.contains(classKey(item.getName(), item.getSchoolYear())))
                .sorted(java.util.Comparator.comparing(SchoolClass::getId)).forEach(item -> entityManager.refresh(item, LockModeType.PESSIMISTIC_WRITE));
        // new accounts have nothing to hold yet
        Set<String> emails = request.kind() == SchoolImport.Kind.USERS ? Set.of() : emails(request.kind(), request.rows());
        if (!emails.isEmpty()) users.findByEmailsForUpdate(schoolId, emails);
    }
    private static void requireActiveSchool(School school) { if (!school.isActive()) throw ApiException.forbidden("Trường đã bị tạm khóa."); }
    private static boolean hasRole(User user, RoleName role) { return user != null && user.getRole() != null && role.matches(user.getRole().getName()); }
    private static String identity(String name, String dob) { return Normalizer.normalize(name == null ? "" : name, Normalizer.Form.NFC).trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT) + "|" + (dob == null ? "" : dob); }
    private static String classKey(String code, String year) { return (code == null ? "" : code.toLowerCase(Locale.ROOT)) + "|" + year; }
    private static void requiredText(String value, int max, String label, List<String> errors) { if (value.isBlank() || value.length() > max) errors.add(label + " cần 1–" + max + " ký tự."); }
    private static void validEmail(String value, List<String> errors) { if (value.length() > 254 || !emailShape(value)) errors.add("Email không hợp lệ."); }

    /** name@domain.tld: exactly one "@" after a non-empty name, no whitespace, and at least two non-empty domain labels. */
    private static boolean emailShape(String value) {
        int at = value.indexOf('@');
        if (at <= 0 || value.indexOf('@', at + 1) >= 0 || value.chars().anyMatch(CodeText::regexSpace)) return false;
        String[] labels = value.substring(at + 1).split("\\.", -1);
        if (labels.length < 2) return false;
        for (String label : labels) {
            if (label.isEmpty()) return false;
        }
        return true;
    }

    /** Says which part is wrong (the form, the calendar or the range) and repeats the value read from the file. */
    static LocalDate date(String value, List<String> errors) {
        if (value == null || value.isBlank()) {
            errors.add("Ngày sinh không được để trống.");
            return null;
        }
        LocalDate date = ImportDate.read(value).orElse(null);
        if (date == null) {
            String reason = ImportDate.looksLikeDate(value) ? "không phải ngày có thật." : "chưa đúng dạng.";
            String example = ImportDate.readMonthFirst(value).map(ImportDate::text).orElse("15/09/2010");
            errors.add("Ngày sinh \"" + value + "\" " + reason + " Nhập ngày/tháng/năm, ví dụ " + example + ".");
            return null;
        }
        if (date.isAfter(LocalDate.now())) errors.add("Ngày sinh \"" + value + "\" ở tương lai.");
        else if (date.isBefore(LocalDate.of(1900, 1, 1))) errors.add("Ngày sinh \"" + value + "\" trước năm 1900.");
        else return date;
        return null;
    }
    private static void validYear(String value, List<String> errors) {
        if (!com.example.backend.common.text.InputRules.schoolYear(value)) errors.add("Năm học cần dạng 2026-2027 với hai năm liên tiếp.");
    }
    private static String csv(List<String> fields) { return String.join(",", fields.stream().map(value -> "\"" + value.replace("\"", "\"\"") + "\"").toList()); }
    private static final SecureRandom RANDOM = new SecureRandom();
    private static byte[] randomBytes(int size) { byte[] bytes = new byte[size]; RANDOM.nextBytes(bytes); return bytes; }

    // A short-lived signature binds the reviewed rows to this school and actor without storing passwords server-side.
    private String signPreview(UUID schoolId, User actor, SchoolImport.Request request, long issued) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256"); mac.init(new SecretKeySpec(previewSecret, "HmacSHA256"));
            mac.update((schoolId + "|" + actor.getId() + "|" + request.kind() + "|" + issued).getBytes(StandardCharsets.UTF_8));
            for (SchoolImport.Row row : request.rows()) {
                mac.update(("|" + row.row()).getBytes(StandardCharsets.UTF_8));
                for (String column : columns(request.kind())) {
                    byte[] value = row.data().getOrDefault(column, "").getBytes(StandardCharsets.UTF_8);
                    mac.update(("|" + value.length + ":").getBytes(StandardCharsets.UTF_8)); mac.update(value);
                }
            }
            return issued + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal());
        } catch (java.security.GeneralSecurityException ex) { throw new IllegalStateException("Cannot sign import preview", ex); }
    }
    private void requirePreview(UUID schoolId, User actor, SchoolImport.Request request) {
        try {
            String token = request.previewToken();
            if (token == null || token.length() > 100) throw new IllegalArgumentException();
            long issued = Long.parseLong(token.split("\\.", 2)[0]);
            long age = Instant.now().getEpochSecond() - issued;
            if (age < 0 || age > 900 || !MessageDigest.isEqual(token.getBytes(StandardCharsets.UTF_8), signPreview(schoolId, actor, request, issued).getBytes(StandardCharsets.UTF_8))) throw new IllegalArgumentException();
        } catch (IllegalArgumentException ex) { throw bad("Hãy kiểm tra dữ liệu trước khi nhập. Bản xem trước có hiệu lực 15 phút."); }
    }
    private static ApiException bad(String message) { return ApiException.badRequest(message); }
}
