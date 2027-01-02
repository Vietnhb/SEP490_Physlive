/// The JSON the PhysLive API returns, read defensively: a missing or mistyped
/// field becomes null or a neutral default instead of a crash.
library;

import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/server_clock.dart';

typedef Json = Map<String, dynamic>;

Json asJson(Object? value) => value is Map ? value.cast<String, dynamic>() : <String, dynamic>{};
List<Json> asJsonList(Object? value) => value is List ? value.map(asJson).toList() : const [];
String? asString(Object? value) => value?.toString();
double? asDouble(Object? value) => value is num ? value.toDouble() : double.tryParse('${value ?? ''}');
int? asInt(Object? value) => value is num ? value.toInt() : int.tryParse('${value ?? ''}');
bool asBool(Object? value) => value == true;
DateTime? asDate(Object? value) => value == null ? null : DateTime.tryParse(value.toString())?.toLocal();

class User {
  User(this.json);
  final Json json;

  int get id => asInt(json['id']) ?? 0;
  String get email => asString(json['email']) ?? '';
  String get fullName => (asString(json['fullName']) ?? '').trim().isEmpty ? email : json['fullName'].toString();
  String get role => asString(json['role']) ?? '';
  String? get schoolName => asString(json['schoolName']);
  String? get schoolId => asString(json['schoolId']);
  String? get avatarUrl => asString(json['avatarUrl']);
  String? get dateOfBirth => asString(json['dateOfBirth']);
  List<String> get permissions => (json['permissions'] is List) ? (json['permissions'] as List).map((e) => '$e').toList() : const [];
  bool get mustChangePassword => asBool(json['mustChangePassword']);
  bool get billingRequired => asBool(json['billingRequired']);

  /// The day the school's plan begins, while it is still to come: until then the school only looks.
  DateTime? get planStartsOn {
    final day = asDate(json['planStartsOn']);
    return day != null && day.isAfter(DateTime.now()) ? day : null;
  }
  bool get suspended => json['active'] == false || json['accountStatus'] == 'SUSPENDED_READ_ONLY';

  /// The support screen serves a suspended account, to appeal, and a school, to ask about its plan and payments.
  bool get canUseSupport => suspended || isSchool;

  bool get isStudent => role == 'STUDENT';
  bool get isTeacher => role == 'STAFF' && permissions.contains('TEACH');
  bool get isDepartmentHead =>
      role == 'STAFF' && permissions.contains('DEPARTMENT_HEAD_PHYSICS');
  bool get isDepartmentHeadOnly => isDepartmentHead && !isTeacher;
  bool get isManager => role == 'MANAGER';
  bool get isSchool => role == 'SCHOOL';
  bool get isAdmin => role == 'ADMIN';
  bool get isReviewer => role == 'REVIEWER';
  bool get canReviewContent => isReviewer && permissions.contains('CONTENT_REVIEW');
  bool get canEditContent => isManager || (isReviewer && permissions.contains('CONTENT_EDIT'));
  bool get canHandleComplaints => isReviewer && (canReviewContent || canEditContent);

  /// Every signed-in role is supported on mobile, including department-head-only staff.
  bool get usesApp => isStudent || isTeacher || isDepartmentHead || isManager || isSchool || isAdmin || isReviewer;

  String get roleLabel => switch (role) {
        'STUDENT' => 'Học sinh',
        'STAFF' => isTeacher ? 'Giáo viên' : (isDepartmentHead ? 'Tổ trưởng bộ môn' : 'Cán bộ trường'),
        'SCHOOL' => 'Quản lý trường',
        'MANAGER' => 'Vận hành',
        'REVIEWER' => 'Kiểm duyệt',
        'ADMIN' => 'Quản trị hệ thống',
        _ => role,
      };

  String get initials {
    final words = fullName.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
    if (words.isEmpty) return '?';
    return (words.length == 1 ? words.first[0] : words.first[0] + words.last[0]).toUpperCase();
  }
}

enum ActivityType { predictObserveExplain, measurement, parameterInvestigation, freeExploration }

class Measurement {
  Measurement(Json json)
      : seriesLabel = asString(json['seriesLabel']) ?? '',
        unit = asString(json['unit']) ?? '',
        sampleTime = asDouble(json['sampleTime']) ?? 0,
        tolerance = asDouble(json['tolerance']) ?? 0;
  final String seriesLabel;
  final String unit;
  final double sampleTime;
  final double tolerance;
}

class Investigation {
  Investigation(Json json)
      : parameterKey = asString(json['parameterKey']) ?? '',
        parameterLabel = asString(json['parameterLabel']) ?? '',
        outcomeSource = asString(json['outcomeSource']),
        outcomeLabel = asString(json['outcomeLabel']);
  final String? outcomeSource;
  final String parameterKey;
  final String parameterLabel;
  final String? outcomeLabel;
}

class Assignment {
  Assignment(this.json);
  final Json json;

  String get id => asString(json['id']) ?? '';
  String? get libraryItemId => asString(json['libraryItemId']);
  String? get classId => asString(json['classId']);
  String get title => asString(json['title']) ?? 'Bài tập';
  String? get description => asString(json['description']);
  String? get className => asString(json['className']);
  String? get assignedByName => asString(json['assignedByName']);
  String? get libraryItemTitle => asString(json['libraryItemTitle']);
  String get status => asString(json['status']) ?? '';
  bool get closed => status == 'CLOSED';
  bool get canManage => json['canManage'] != false;
  bool get allowLateSubmission => json['allowLateSubmission'] != false;
  DateTime? get assignedAt => asDate(json['assignedAt']);
  DateTime? get dueAt => asDate(json['dueAt']);
  DateTime? get completedAt => asDate(json['completedAt']);
  bool get predictionSubmitted => asBool(json['predictionSubmitted']);
  bool get submissionCompleted => asBool(json['submissionCompleted']);
  bool get retryAllowed => asBool(json['retryAllowed']);

  /// Why the teacher handed the work back, while it waits to be redone.
  String? get returnReason => asString(json['returnReason']);
  double get maxScore => asDouble(json['maxScore']) ?? 10;
  double? get score => asDouble(json['score']);
  String? get feedback => asString(json['feedback']);
  String? get gradingStatus => asString(json['gradingStatus']);
  List<int> get studentIds => (json['studentIds'] is List) ? (json['studentIds'] as List).map(asInt).whereType<int>().toList() : const [];
  int get studentCount => studentIds.length;
  Json get predictions => asJson(json['predictions']);

  Json get _questions => json['questions'] is Map ? asJson(json['questions']) : const {};
  String get prompt => asString(_questions['prompt']) ?? (json['questions'] is String ? json['questions'] as String : '');
  ActivityType get activity => switch (_questions['activityType']) {
        'MEASUREMENT' => ActivityType.measurement,
        'PARAMETER_INVESTIGATION' => ActivityType.parameterInvestigation,
        'FREE_EXPLORATION' => ActivityType.freeExploration,
        _ => ActivityType.predictObserveExplain,
      };
  Measurement? get measurement => _questions['measurement'] is Map ? Measurement(asJson(_questions['measurement'])) : null;
  Investigation? get investigation =>
      _questions['investigation'] is Map ? Investigation(asJson(_questions['investigation'])) : null;

  /// Handed in and not sent back for another try.
  bool get done => submissionCompleted && !retryAllowed;
  bool get overdue => !done && dueAt != null && dueAt!.isBefore(serverNow());
  /// Past due and late submissions are disallowed (or already marked MISSED_DEADLINE = 0 score).
  bool get missedDeadline => !done && (gradingStatus == 'MISSED_DEADLINE' || (overdue && !allowLateSubmission));
  /// Past due, but the teacher allows late submission.
  bool get overdueCanSubmitLate => !done && !closed && overdue && allowLateSubmission && gradingStatus != 'MISSED_DEADLINE';
  bool get canStillDo => !done && !closed && !missedDeadline;
  bool get needsPrediction => activity == ActivityType.predictObserveExplain && !(predictionSubmitted && !retryAllowed);

  /// A predict-observe-explain task closed by a strict deadline without a prediction: nothing can be handed in,
  /// so the simulation opens for review only.
  bool get reviewOnly => needsPrediction && missedDeadline;

  /// The student's own version when the teacher gave every student different values ("Mỗi học sinh một đề").
  PersonalVersion? get personal => json['personal'] is Map && asJson(json['personal'])['values'] is Map
      ? PersonalVersion(asJson(json['personal']))
      : null;

  Assignment copyWith(Json changes) => Assignment({...json, ...changes});
}

/// One varied parameter of a personal version, as the teacher set its range.
class PersonalRange {
  PersonalRange(Json json)
      : name = asString(json['name']) ?? '',
        label = asString(json['label']) ?? asString(json['name']) ?? '',
        unit = prettyUnit(asString(json['unit']) ?? '');
  final String name;
  final String label;
  final String unit;
}

/// The student's version: its number, their values and, for an investigation, the mystery value the
/// simulation keeps locked (the answer itself never reaches the student).
class PersonalVersion {
  PersonalVersion(this.json);
  final Json json;

  int get code => asInt(json['code']) ?? 0;
  List<PersonalRange> get varied => asJsonList(json['varied']).map(PersonalRange.new).where((r) => r.name.isNotEmpty).toList();
  Map<String, double> get values => {
        for (final entry in asJson(json['values']).entries)
          if (asDouble(entry.value) != null) entry.key: asDouble(entry.value)!,
      };
  Json? get _challenge => json['challenge'] is Map ? asJson(json['challenge']) : null;
  bool get hasMystery => _challenge != null && asDouble(_challenge!['value']) != null;
  String get mysteryName => asString(_challenge?['name']) ?? '';
  String get mysteryLabel => asString(_challenge?['label']) ?? 'giá trị bí ẩn';
  String get mysteryUnit => prettyUnit(asString(_challenge?['unit']) ?? '');
  double? get mysteryValue => asDouble(_challenge?['value']);
  double get mysteryWindow => asDouble(_challenge?['window']) ?? 0;
  String? get outcomeLabel => asString(_challenge?['outcomeLabel']);

  /// The answer of this version, solved on the server (teachers only).
  double? get expected => asDouble(json['expected']);
  bool get hasGrading => json['grading'] is Map && asDouble(asJson(json['grading'])['tolerancePercent']) != null;

  /// The typical size of the class's answers, kept by the server for answers that are zero or tiny (teachers only).
  double? get reference => asDouble(asJson(json['grading'])['reference']);

  /// The "almost" band the teacher set (teachers only).
  double? get nearPercent => asDouble(asJson(json['grading'])['nearPercent']);

  /// The accepted error the teacher set, in percent of the student's own answer.
  double? get tolerancePercent => asDouble(asJson(json['grading'])['tolerancePercent']) ?? asDouble(_challenge?['tolerancePercent']);
}

class Submission {
  Submission(this.json);
  final Json json;

  String get id => asString(json['id']) ?? '';
  int? get studentId => asInt(json['studentId']);
  String get studentName => asString(json['studentName']) ?? 'Học sinh';
  DateTime? get submittedAt => asDate(json['submittedAt']);
  DateTime? get completedAt => asDate(json['completedAt']);
  double? get score => asDouble(json['score']);
  double get maxScore => asDouble(json['maxScore']) ?? 10;
  String? get feedback => asString(json['feedback']);
  String? get gradingStatus => asString(json['gradingStatus']);
  bool get retryAllowed => asBool(json['retryAllowed']);
  bool get completed => completedAt != null;
  Json get predictions => asJson(json['predictions']);

  /// The student's own version, with its answer (only the teacher receives it).
  PersonalVersion? get personal =>
      json['personal'] is Map && asJson(json['personal'])['values'] is Map ? PersonalVersion(asJson(json['personal'])) : null;
}

/// How close a personal answer came, by the percentages the teacher set (the web's answerVerdict).
class AnswerVerdict {
  AnswerVerdict._(this.allowed, this.near, this.relative, this.rule);
  final bool allowed;
  final bool near;
  final double relative;
  final String rule;

  String get label => allowed ? 'Đúng trong sai số' : (near ? 'Gần đúng' : 'Chưa đúng');
  String get mark => allowed ? '✓' : (near ? '≈' : '✗');

  /// Null when there is no number to compare. [absolute] is the measurement's tolerance of versions made
  /// before the teacher set percentages.
  static AnswerVerdict? of(double? answer, PersonalVersion? version, {double? absolute}) {
    final expected = version?.expected;
    if (answer == null || expected == null || !answer.isFinite || !expected.isFinite) return null;
    final gap = (answer - expected).abs();
    final percent = version!.tolerancePercent;
    final byPercent = version.hasGrading || version.hasMystery || absolute == null;
    final tolerance = percent ?? 5;
    // a percentage of a zero (or tiny) answer means nothing: measure against the teacher's % of the class's typical size
    final reference = version.reference ?? 0;
    final floor = reference > 0 ? tolerance / 100 * reference : 0.0;
    final base = expected.abs() > floor ? expected.abs() : floor;
    final floored = floor > expected.abs();
    final relative = base == 0 ? (gap == 0 ? 0.0 : double.infinity) : gap / base * 100;
    final allowed = byPercent ? relative <= tolerance + 1e-9 : gap <= absolute + 1e-12;
    // the teacher's own band; versions made before it was asked for keep the rule they were made with
    final nearLimit = version.nearPercent ?? (tolerance * 3 > 15 ? tolerance * 3 : 15);
    final near = !allowed && relative <= nearLimit;
    final allowedRule = byPercent ? 'lệch không quá ${_n(tolerance)}%' : 'lệch không quá ±${_n(absolute)}';
    final floorRule = floored && byPercent
        ? ' Đáp án đề này gần 0 nên % tính trên ${_n(base)} (= ${_n(tolerance)}% độ lớn điển hình ${_n(reference)} của đáp án cả lớp).'
        : '';
    // a band no wider than the tolerance can never apply, so it is not explained
    final nearRule = byPercent && nearLimit <= tolerance
        ? ''
        : ' Gần đúng: lệch không quá ${_n(nearLimit)}% — chỉ để giáo viên xem lại, không tự cho điểm.';
    return AnswerVerdict._(allowed, near, relative, 'Đúng: $allowedRule.$nearRule$floorRule');
  }

  static String _n(double value) => formatNumber(value);
}

class LibraryItem {
  LibraryItem(this.json);
  final Json json;

  String get id => asString(json['id']) ?? '';
  String get simulationId => asString(json['simulationId']) ?? '';
  String get title => asString(json['title']) ?? 'Mô phỏng';
  String? get topic => asString(json['topic']);
  String get visibility => asString(json['visibility']) ?? 'PERSONAL';

  /// The two shares are independent: with the school (department head reviews) and the community (a reviewer reviews).
  bool get schoolShared => json['schoolShared'] == true;
  bool get communityShared => visibility == 'PUBLIC';
  bool get personal => !schoolShared && !communityShared;

  /// A copy of someone else's simulation: it keeps its first author and cannot be shared.
  bool get copied => json['clonedFromId'] != null;

  /// Review state of one share, or null when the item is not shared that way.
  String? get schoolStatus => schoolShared ? (asString(json['schoolModerationStatus']) ?? 'PENDING').toUpperCase() : null;
  String? get communityStatus => communityShared ? (asString(json['moderationStatus']) ?? 'PENDING').toUpperCase() : null;
  String? get sharedByName => asString(json['sharedByName']);
  String? get schoolName => asString(json['schoolName']);
  DateTime? get createdAt => asDate(json['createdAt']);
  String get validationStatus => asString(json['validationStatus']) ?? '';
}

/// A support request (feedback, message or simulation complaint) as the operations team sees it.
class SupportItem {
  SupportItem(this.json);
  final Json json;

  String get id => asString(json['id']) ?? '';
  String get kind => asString(json['kind']) ?? '';
  String get senderName => (asString(json['senderName']) ?? '').trim().isEmpty ? senderEmail : json['senderName'].toString();
  String get senderEmail => asString(json['senderEmail']) ?? '';
  String get subject => asString(json['subject']) ?? '';
  String get content => asString(json['content']) ?? '';
  String get status => asString(json['status']) ?? 'OPEN';
  String? get response => asString(json['adminResponse']);
  String? get responderName => asString(json['responderName']);
  DateTime? get createdAt => asDate(json['createdAt']);
  DateTime? get respondedAt => asDate(json['respondedAt']);
  String? get simulationId => asString(json['simulationId']);
  bool get hasSimulationSnapshot => asBool(json['hasSimulationSnapshot']) || json['simulationSnapshot'] is Map;
  Json? get simulationSnapshot => json['simulationSnapshot'] is Map ? asJson(json['simulationSnapshot']) : null;
  int? get assignedToId => asInt(json['assignedToId']);
  String? get assignedToName => asString(json['assignedToName']);

  /// Simulation complaints belong to reviewers; the operations team only reads them.
  bool get isComplaint => kind == 'COMPLAINT';
  bool get resolved => status == 'RESOLVED';

  String get kindLabel => switch (kind) {
        'FEEDBACK' => 'Góp ý',
        'MESSAGE' => 'Tin nhắn',
        'COMPLAINT' => 'Khiếu nại mô phỏng',
        _ => kind,
      };
  String get statusLabel => switch (status) {
        'OPEN' => 'Chờ xử lý',
        'READ' => 'Đang xử lý',
        'RESOLVED' => 'Đã giải quyết',
        _ => status,
      };
}

/// An account as the operations team and administrators see it.
class ManagedUser {
  ManagedUser(this.json);
  final Json json;

  int get id => asInt(json['id']) ?? 0;
  String get email => asString(json['email']) ?? '';
  String get fullName => (asString(json['fullName']) ?? '').trim().isEmpty ? email : json['fullName'].toString().trim();
  String get role => asString(json['role']) ?? '';
  String? get schoolName => asString(json['schoolName']);
  String? get avatarUrl => asString(json['avatarUrl']);
  /// The id of the account's school; a platform account has none.
  String? get schoolId => asString(json['schoolId']) ?? asString(json['institutionId']);
  Set<String> get permissions => {if (json['permissions'] is List) for (final code in json['permissions'] as List) '$code'};
  DateTime? get lastLogin => asDate(json['lastLogin']);
  String? get suspensionReason => asString(json['suspensionReason']);
  bool get suspended => json['active'] == false || json['accountStatus'] == 'SUSPENDED_READ_ONLY';
  bool get warned => json['accountStatus'] == 'WARNED';
}

/// A school customer: its licence, plan and use.
class SchoolAccount {
  SchoolAccount(this.json);
  final Json json;

  String get id => asString(json['id']) ?? '';
  String get name => asString(json['name']) ?? 'Trường';
  String? get code => asString(json['code']);
  String? get province => asString(json['provinceCity']);
  String? get address => asString(json['address']);
  String? get phone => asString(json['phoneNumber']);
  String? get email => asString(json['contactEmail']);
  String? get planCode => asString(json['planCode']);
  DateTime? get licenseStart => asDate(json['licenseStart']);
  DateTime? get licenseEnd => asDate(json['licenseEnd']);
  bool get active => json['active'] != false;
  bool get licenseActive => asBool(json['licenseActive']);
  String get subscriptionStatus => asString(json['subscriptionStatus']) ?? '';
  int? get studentQuota => asInt(json['studentQuota']);
  int? get tokenQuota => asInt(json['monthlyTokenQuota']);
  int get usedTokens => asInt(json['usedTokens']) ?? 0;
  int? get annualPrice => asInt(json['annualPriceVnd']);
}

/// A payment a school made (or tried to make) for a plan.
class Payment {
  Payment(this.json);
  final Json json;

  String get id => asString(json['id']) ?? '';
  String get schoolName => asString(json['schoolName']) ?? 'Trường';
  String? get managerEmail => asString(json['managerEmail']);
  String get planCode => asString(json['planCode']) ?? '';
  String? get purpose => asString(json['purpose']);

  /// Recorded when an operator gave the school its plan, not paid through VNPAY.
  bool get byOperator => asBool(json['byOperator']);
  int get amount => asInt(json['amountVnd']) ?? 0;
  String get status => (asString(json['status']) ?? 'PENDING').toUpperCase();
  DateTime? get createdAt => asDate(json['createdAt']);
  DateTime? get paidAt => asDate(json['paidAt']);
  bool get paid => status == 'PAID';
  bool get failed => status == 'FAILED';
}

/// A class a teacher teaches, with its students.
class TeacherClass {
  TeacherClass(this.json);
  final Json json;

  String get id => asString(json['id']) ?? '';
  String get name => asString(json['name']) ?? 'Lớp';
  int? get gradeLevel => asInt(json['gradeLevel']);
  String? get schoolYear => asString(json['schoolYear']);
  String? get subject => asString(json['subject']);
  List<Json> get students => asJsonList(json['students']);
}
