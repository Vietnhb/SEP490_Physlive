import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'package:physlive_mobile/features/student/lab_notebook.dart';
import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';
import 'package:physlive_mobile/features/account/account_screens.dart';
import 'package:physlive_mobile/features/teacher/teacher_composer_and_lab_screen.dart';

/// An assignment the teacher gave: who handed in, the work, and grading.
class TeacherAssignmentScreen extends StatefulWidget {
  const TeacherAssignmentScreen({
    required this.assignment,
    this.initialStudentId,
    super.key,
  });
  final Assignment assignment;
  final int? initialStudentId;

  @override
  State<TeacherAssignmentScreen> createState() =>
      _TeacherAssignmentScreenState();
}

class _TeacherAssignmentScreenState extends State<TeacherAssignmentScreen> {
  late Assignment _a = widget.assignment;
  int _reload = 0;
  bool _toggling = false;
  bool _hasSubmissions = false;
  bool _openedInitial = false;

  Future<List<Submission>> _load() async {
    final items = asJsonList(
      await SessionScope.api(context).get('/assignments/${_a.id}/submissions'),
    ).map(Submission.new).toList();
    if (mounted && _hasSubmissions != items.isNotEmpty) {
      setState(() => _hasSubmissions = items.isNotEmpty);
    }
    // work waiting for a grade first, then the newest
    int rank(Submission s) =>
        s.completed && s.gradingStatus != 'TEACHER_CONFIRMED' && !s.retryAllowed
        ? 0
        : 1;
    items.sort((a, b) {
      final byRank = rank(a).compareTo(rank(b));
      return byRank != 0
          ? byRank
          : (b.completedAt ?? b.submittedAt ?? DateTime(0)).compareTo(
              a.completedAt ?? a.submittedAt ?? DateTime(0),
            );
    });
    if (!_openedInitial && widget.initialStudentId != null) {
      _openedInitial = true;
      final selected = items
          .where((s) => asInt(s.json['studentId']) == widget.initialStudentId)
          .firstOrNull;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && selected != null) unawaited(_grade(selected));
      });
    }
    return items;
  }

  Future<void> _toggleOpen() async {
    final open = _a.closed;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        scrollable: true,
        title: Text(open ? 'Mở lại bài?' : 'Đóng bài?'),
        content: Text(
          open
              ? 'Học sinh có thể nộp bài trở lại.'
              : 'Học sinh sẽ không nộp được bài nữa.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Huỷ'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(open ? 'Mở lại' : 'Đóng bài'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _toggling = true);
    try {
      final data = asJson(
        await SessionScope.api(
          context,
        ).post('/assignments/${_a.id}/${open ? 'open' : 'close'}'),
      );
      if (mounted) setState(() => _a = Assignment({..._a.json, ...data}));
    } catch (error) {
      if (mounted) showMessage(context, errorText(error), error: true);
    } finally {
      if (mounted) setState(() => _toggling = false);
    }
  }

  Future<void> _openEdit() async {
    final updated = await Navigator.of(context).push<Assignment>(
      MaterialPageRoute(
        builder: (_) => _EditAssignmentScreen(
          assignment: _a,
          initialLocked: _a.hasStudentActivity || _hasSubmissions,
          onDuplicate: _openDuplicate,
        ),
      ),
    );
    if (updated != null && mounted) {
      setState(() {
        _a = updated;
        _reload++;
      });
    }
  }

  Future<void> _openDuplicate() async {
    final created = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => TeacherComposerScreen(duplicateFrom: _a),
      ),
    );
    if (created == true && mounted) {
      showMessage(context, 'Đã tạo bài tập mới từ bản sao.');
    }
  }

  Future<void> _grade(Submission submission) async {
    final changed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      useSafeArea: true,
      builder: (_) => _GradeSheet(assignment: _a, submission: submission),
    );
    if (changed == true && mounted) setState(() => _reload++);
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final a = _a;
    return Scaffold(
      appBar: AppBar(
        title: Text(a.title, maxLines: 1, overflow: TextOverflow.ellipsis),
        actions: [
          if (a.canManage)
            PopupMenuButton<String>(
              enabled: !_toggling,
              onSelected: (value) {
                if (value == 'edit') {
                  unawaited(_openEdit());
                } else if (value == 'duplicate') {
                  unawaited(_openDuplicate());
                } else if (value == 'toggle') {
                  unawaited(_toggleOpen());
                }
              },
              itemBuilder: (_) => [
                const PopupMenuItem(value: 'edit', child: Text('Sửa bài tập')),
                const PopupMenuItem(
                  value: 'duplicate',
                  child: Text('Tạo bản sao để sửa đề'),
                ),
                PopupMenuItem(
                  value: 'toggle',
                  child: Text(a.closed ? 'Mở lại bài' : 'Đóng bài'),
                ),
              ],
            ),
        ],
      ),
      body: Loader<List<Submission>>(
        load: _load,
        reloadKey: _reload,
        builder: (context, items, reload) {
          final handedIn = items.where((s) => s.completed).length;
          final waiting = items
              .where(
                (s) =>
                    s.completed &&
                    s.gradingStatus != 'TEACHER_CONFIRMED' &&
                    !s.retryAllowed,
              )
              .length;
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
              children: [
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    if (a.className != null)
                      Pill(a.className!, tone: Tone.accent),
                    if (a.closed)
                      const Pill('Đã đóng')
                    else
                      const Pill('Đang mở', tone: Tone.success),
                    if (a.dueAt != null) Pill('Hạn ${formatDateTime(a.dueAt)}'),
                    if (a.dueAt != null)
                      Pill(
                        a.allowLateSubmission
                            ? 'Nhận bài trễ'
                            : 'Không nhận bài trễ',
                        tone: a.allowLateSubmission
                            ? Tone.neutral
                            : Tone.warning,
                      ),
                  ],
                ),
                if (a.prompt.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Text(a.prompt, style: TextStyle(color: p.muted, height: 1.4)),
                ],
                if (a.canManage) ...[
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: _openEdit,
                          icon: const Icon(Icons.edit_outlined, size: 17),
                          label: const Text('Sửa bài'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: _openDuplicate,
                          icon: const Icon(Icons.copy_all_outlined, size: 17),
                          label: const Text('Tạo bản sao'),
                        ),
                      ),
                    ],
                  ),
                ],
                const SizedBox(height: 14),
                Row(
                  children: [
                    _Stat(
                      label: 'Đã nộp',
                      value: '$handedIn/${a.studentCount}',
                    ),
                    const SizedBox(width: 10),
                    _Stat(
                      label: 'Chờ chấm',
                      value: '$waiting',
                      highlight: waiting > 0,
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Text('Bài làm', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 8),
                if (items.isEmpty)
                  const Padding(
                    padding: EdgeInsets.only(top: 24),
                    child: EmptyState(
                      icon: Icons.hourglass_empty_rounded,
                      title: 'Chưa có học sinh nào làm bài',
                    ),
                  )
                else
                  Card(
                    clipBehavior: Clip.antiAlias,
                    child: Column(
                      children: [
                        for (var i = 0; i < items.length; i++) ...[
                          if (i > 0) const Divider(indent: 16, endIndent: 16),
                          _SubmissionTile(
                            submission: items[i],
                            onTap: () => _grade(items[i]),
                            measurementTolerance: a.measurement?.tolerance,
                          ),
                        ],
                      ],
                    ),
                  ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat({
    required this.label,
    required this.value,
    this.highlight = false,
  });
  final String label;
  final String value;
  final bool highlight;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: highlight ? p.warningSoft : p.surface,
          border: Border.all(color: highlight ? Colors.transparent : p.line),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              label,
              style: TextStyle(
                color: highlight ? p.warning : p.muted,
                fontSize: 12,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              value,
              style: TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w800,
                color: highlight ? p.warning : p.ink,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The given name's first letter (the last word that starts with a letter: "Test 10A1 04" → T).
String _initial(String name) {
  final words = name
      .trim()
      .split(RegExp(r'\s+'))
      .where(
        (w) => w.isNotEmpty && RegExp(r'^\p{L}', unicode: true).hasMatch(w),
      );
  return words.isEmpty ? '?' : words.last.characters.first.toUpperCase();
}

class _SubmissionTile extends StatelessWidget {
  const _SubmissionTile({required this.submission, required this.onTap, this.measurementTolerance});
  final Submission submission;
  final VoidCallback onTap;
  final double? measurementTolerance;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final s = submission;
    final verdict = AnswerVerdict.of(asDouble(s.predictions['estimatedValue']), s.personal, absolute: measurementTolerance);
    final max = formatScore(s.maxScore);
    final String? scoreText;
    final String label;
    final Tone tone;
    if (s.retryAllowed || s.gradingStatus == 'RETURNED') {
      scoreText = null;
      label = 'Trả làm lại';
      tone = Tone.danger;
    } else if (s.gradingStatus == 'MISSED_DEADLINE') {
      scoreText = '0/$max';
      label = 'Quá hạn';
      tone = Tone.danger;
    } else if (!s.completed) {
      scoreText = null;
      label = 'Đang làm';
      tone = Tone.accent;
    } else if (s.gradingStatus == 'TEACHER_CONFIRMED') {
      scoreText = '${formatScore(s.score ?? 0)}/$max';
      label = 'Đã xác nhận';
      tone = Tone.success;
    } else if (s.gradingStatus == 'AI_GRADED' && s.score != null) {
      scoreText = '${formatScore(s.score!)}/$max';
      label = 'Điểm tạm tính';
      tone = Tone.warning;
    } else {
      scoreText = null;
      label = 'Chưa chấm';
      tone = Tone.warning;
    }
    return ListTile(
      onTap: s.completed ? onTap : null,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      leading: CircleAvatar(
        backgroundColor: p.accentSoft,
        child: Text(
          _initial(s.studentName),
          style: TextStyle(color: p.accent, fontWeight: FontWeight.w700),
        ),
      ),
      title: Text(
        s.studentName,
        style: const TextStyle(fontWeight: FontWeight.w600),
      ),
      subtitle: Text(
        [
          if (s.personal != null) 'Đề #${s.personal!.code.toString().padLeft(2, '0')}',
          if (s.completed && verdict != null) '${verdict.mark} ${formatNumber(asDouble(s.predictions['estimatedValue']))}',
          if (s.completed) 'Nộp ${formatDateTime(s.completedAt)}' else 'Đã gửi dự đoán ${formatDateTime(s.submittedAt)}',
        ].join(' · '),
        style: TextStyle(color: p.muted, fontSize: 12),
      ),
      trailing: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          if (scoreText != null) ...[
            Text(
              scoreText,
              style: TextStyle(
                fontWeight: FontWeight.w800,
                fontSize: 13.5,
                color: p.ink,
              ),
            ),
            const SizedBox(height: 3),
          ],
          Pill(label, tone: tone),
        ],
      ),
    );
  }
}

/// The student's work and the grade: score, comment, and confirm or send back.
class _GradeSheet extends StatefulWidget {
  const _GradeSheet({required this.assignment, required this.submission});
  final Assignment assignment;
  final Submission submission;

  @override
  State<_GradeSheet> createState() => _GradeSheetState();
}

class _GradeSheetState extends State<_GradeSheet> {
  /// The student's own version beside their number: the values, the answer solved for them and how close they came.
  Widget _personalCard(Palette p, PersonalVersion own, double? answer) {
    final verdict = AnswerVerdict.of(answer, own, absolute: widget.assignment.measurement?.tolerance);
    final tone = verdict == null ? Tone.accent : (verdict.allowed ? Tone.success : (verdict.near ? Tone.warning : Tone.danger));
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: p.accentSoft, borderRadius: BorderRadius.circular(10)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Đề riêng #${own.code.toString().padLeft(2, '0')}', style: TextStyle(color: p.accent, fontWeight: FontWeight.w700)),
        for (final range in own.varied)
          if (own.values[range.name] != null)
            Text('${sentenceCase(range.label)}: ${formatNumber(own.values[range.name], significant: 6)}${range.unit.isEmpty ? '' : ' ${range.unit}'}',
                style: const TextStyle(height: 1.5)),
        if (own.hasMystery)
          Text('Giá trị bí ẩn ${own.mysteryLabel}: ${formatNumber(own.mysteryValue, significant: 6)} ${own.mysteryUnit}', style: const TextStyle(height: 1.5)),
        const SizedBox(height: 6),
        Row(children: [
          Expanded(child: Text('Đáp án của đề này (từ mô phỏng): ${formatNumber(own.expected, significant: 6)}', style: const TextStyle(fontWeight: FontWeight.w600))),
        ]),
        if (verdict != null) ...[
          const SizedBox(height: 6),
          Pill('${verdict.label} · lệch ${!verdict.relative.isFinite ? '—' : (verdict.relative < 0.01 ? 'dưới 0,01' : formatNumber(double.parse(verdict.relative.toStringAsPrecision(3))))}%', tone: tone),
          const SizedBox(height: 4),
          Text(verdict.rule, style: TextStyle(color: p.muted, fontSize: 12)),
        ],
      ]),
    );
  }

  String get _unit {
    final unit = widget.submission.personal == null ? widget.assignment.measurement?.unit ?? '' : '';
    return unit.isEmpty ? '' : ' $unit';
  }

  /// The simulation's own value for a measurement everyone shares, and how far the student's is from it: the teacher's
  /// reference, as on the web (there is no automatic score).
  List<Widget> _reference(Palette p, double? answer, Widget Function(String, Object?) field) {
    final criteria = asJson(widget.assignment.json['gradingCriteria']);
    final expected = asDouble(criteria['expectedValue']), tolerance = asDouble(criteria['tolerance']);
    if (widget.assignment.activity != ActivityType.measurement || expected == null) return const [];
    final gap = answer == null ? null : (answer - expected).abs();
    final within = gap != null && tolerance != null ? gap <= tolerance + 1e-12 : null;
    return [
      field('Giá trị tham khảo từ mô phỏng',
          '${formatNumber(expected, significant: 6)}$_unit${tolerance == null ? '' : ' (sai số cho phép ±${formatNumber(tolerance, significant: 6)})'}'),
      if (gap != null) ...[
        field('Độ sai lệch', '${formatNumber(gap, significant: 6)}$_unit'),
        if (within != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Align(
              alignment: Alignment.centerLeft,
              child: Pill(within ? 'Trong sai số cho phép' : 'Vượt sai số cho phép', tone: within ? Tone.success : Tone.danger),
            ),
          ),
      ],
    ];
  }

  final _reason = TextEditingController();
  late final _score = TextEditingController(
    text: widget.submission.score == null
        ? ''
        : plainNumber(widget.submission.score!),
  );
  late final _feedback = TextEditingController(
    text: widget.submission.feedback ?? '',
  );
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _reason.dispose();
    _score.dispose();
    _feedback.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final max = widget.submission.maxScore;
    final score = readNumber(_score.text);
    if (score == null || score < 0 || score > max) {
      setState(() => _error = 'Điểm từ 0 đến ${formatScore(max)}.');
      return;
    }
    if (widget.submission.gradingStatus == 'TEACHER_CONFIRMED' &&
        _reason.text.trim().isEmpty) {
      setState(() => _error = 'Nhập lý do thay đổi điểm đã xác nhận.');
      return;
    }
    await _run(
      () => SessionScope.api(context).put(
        '/assignments/${widget.assignment.id}/submissions/${widget.submission.id}/grade',
        {
          'score': score,
          'feedback': _feedback.text.trim(),
          'confirm': true,
          'reason': _reason.text.trim(),
        },
      ),
    );
  }

  Future<void> _sendBack() async {
    if (widget.submission.gradingStatus == 'TEACHER_CONFIRMED' &&
        _reason.text.trim().isEmpty) {
      setState(() => _error = 'Nhập lý do trả lại bài đã chấm.');
      return;
    }
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        scrollable: true,
        title: const Text('Trả bài để học sinh làm lại?'),
        content: const Text('Học sinh sẽ được sửa và nộp lại bài này.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Huỷ'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Trả bài'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await _run(
      () => SessionScope.api(context).post(
        '/assignments/${widget.assignment.id}/submissions/${widget.submission.id}/reopen',
        {'reason': _reason.text.trim()},
      ),
    );
  }

  Future<void> _run(Future<dynamic> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
      if (mounted) Navigator.of(context).pop(true);
    } catch (error) {
      if (mounted) setState(() => _error = errorText(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final s = widget.submission;
    final work = s.predictions;
    Widget field(String label, Object? value) {
      final text = asString(value);
      if (text == null || text.trim().isEmpty) return const SizedBox.shrink();
      return Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: TextStyle(color: p.muted, fontSize: 12)),
            const SizedBox(height: 3),
            Text(text, style: const TextStyle(height: 1.45)),
          ],
        ),
      );
    }

    final estimate = asDouble(work['estimatedValue']);
    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(s.studentName, style: Theme.of(context).textTheme.titleLarge),
            Text(
              'Nộp ${formatDateTime(s.completedAt)}',
              style: TextStyle(color: p.muted),
            ),
            const SizedBox(height: 16),
            field(
              'Dự đoán',
              widget.assignment.activity == ActivityType.predictObserveExplain
                  ? work['answerText']
                  : null,
            ),
            field('Lập luận', work['reasoning']),
            if (estimate != null)
              field(
                s.personal?.hasMystery == true ? 'Đáp số bí ẩn của học sinh' : 'Kết quả học sinh đo',
                '${formatNumber(estimate, significant: 6)}$_unit',
              ),
            if (s.personal != null) _personalCard(p, s.personal!, estimate) else ..._reference(p, estimate, field),
            HandedInTrials(predictions: work),
            field('Kết luận', work['conclusion']),
            if (s.gradingStatus == 'AI_GRADED')
              Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: p.accentSoft,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  'Điểm này mới lưu tạm, chưa xác nhận. Lưu để xác nhận.',
                  style: TextStyle(color: p.accent),
                ),
              ),
            const Divider(),
            const SizedBox(height: 14),
            TextField(
              controller: _score,
              enabled: !_busy,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              inputFormatters: [
                FilteringTextInputFormatter.allow(RegExp('[0-9.,]')),
              ],
              decoration: InputDecoration(
                labelText: 'Điểm',
                suffixText: '/ ${formatScore(s.maxScore)}',
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _feedback,
              enabled: !_busy,
              minLines: 3,
              maxLines: 8,
              maxLength: 4000,
              decoration: const InputDecoration(
                labelText: 'Nhận xét',
                alignLabelWithHint: true,
              ),
            ),
            if (s.gradingStatus == 'TEACHER_CONFIRMED') ...[
              const SizedBox(height: 12),
              TextField(
                controller: _reason,
                enabled: !_busy,
                maxLength: 1000,
                minLines: 2,
                maxLines: 4,
                decoration: const InputDecoration(
                  labelText: 'Lý do sửa điểm / trả bài *',
                ),
              ),
            ],
            if (_error != null)
              Text(_error!, style: TextStyle(color: p.danger)),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _busy ? null : _save,
              child: _busy
                  ? const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(strokeWidth: 2.4),
                    )
                  : const Text('Lưu điểm'),
            ),
            const SizedBox(height: 8),
            if (!s.retryAllowed)
              OutlinedButton(
                onPressed: _busy ? null : _sendBack,
                child: const Text('Trả bài để làm lại'),
              ),
          ],
        ),
      ),
    );
  }
}

/// Sửa bài tập theo chuẩn LMS 2 trạng thái (PUT /assignments/{id}).
class _EditAssignmentScreen extends StatefulWidget {
  const _EditAssignmentScreen({
    required this.assignment,
    required this.initialLocked,
    required this.onDuplicate,
  });
  final Assignment assignment;
  final bool initialLocked;
  final VoidCallback onDuplicate;

  @override
  State<_EditAssignmentScreen> createState() => _EditAssignmentScreenState();
}

class _EditAssignmentScreenState extends State<_EditAssignmentScreen> {
  late final _title = TextEditingController(text: widget.assignment.title);
  late final _prompt = TextEditingController(text: widget.assignment.prompt);
  late final _note = TextEditingController(
    text: widget.assignment.description ?? '',
  );
  late final _maxScore = TextEditingController(
    text: plainNumber(widget.assignment.maxScore),
  );
  late DateTime? _dueAt = widget.assignment.dueAt;
  late bool _allowLate = widget.assignment.allowLateSubmission;
  late bool _locked = widget.initialLocked;
  late String? _libraryItemId = widget.assignment.libraryItemId;
  late final Set<int> _selectedIds = widget.assignment.studentIds.toSet();
  late final Set<int> _originalIds = widget.assignment.studentIds.toSet();
  List<Json> _classStudents = const [];
  List<LibraryItem> _simulations = const [];
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    unawaited(_loadLiveState());
  }

  Future<void> _loadLiveState() async {
    final api = SessionScope.api(context);
    final cid = widget.assignment.classId;
    try {
      final results = await Future.wait([
        api
            .get('/assignments/${widget.assignment.id}/submissions')
            .then<Object?>((v) => v, onError: (_) => null),
        api.get('/library/mine').then<Object?>((v) => v, onError: (_) => null),
        if (cid != null && cid.isNotEmpty)
          api
              .get('/assignments/mine/teacher/classes')
              .then<Object?>((v) => v, onError: (_) => null),
      ]);
      if (!mounted) return;
      final subs = asJsonList(results[0]);
      final hasActivity = widget.initialLocked || subs.isNotEmpty;
      final sims = asJsonList(
        results[1],
      ).map(LibraryItem.new).where((s) => s.id.isNotEmpty).toList();
      if (_libraryItemId != null &&
          _libraryItemId!.isNotEmpty &&
          !sims.any((s) => s.id == _libraryItemId)) {
        sims.insert(
          0,
          LibraryItem({
            'id': _libraryItemId,
            'title': widget.assignment.libraryItemTitle ?? 'Mô phỏng hiện tại',
          }),
        );
      }
      var classStudents = _classStudents;
      if (results.length > 2 && results[2] != null) {
        final classes = asJsonList(results[2]).map(TeacherClass.new).toList();
        final match = classes.where((c) => c.id == cid).firstOrNull;
        if (match != null) classStudents = match.students;
      }
      setState(() {
        _locked = hasActivity;
        _simulations = sims;
        _classStudents = classStudents;
        // someone who has left the class cannot be given work
        if (!hasActivity && classStudents.isNotEmpty) {
          _selectedIds.retainAll(classStudents.map((s) => asInt(s['id'])).whereType<int>().toSet());
        }
      });
    } catch (error) {
      if (mounted) showMessage(context, errorText(error), error: true);
    }
  }

  @override
  void dispose() {
    _title.dispose();
    _prompt.dispose();
    _note.dispose();
    _maxScore.dispose();
    super.dispose();
  }

  Future<void> _pickDueDate() async {
    final now = DateTime.now();
    final initial = (_dueAt != null && _dueAt!.isAfter(now))
        ? _dueAt!
        : now.add(const Duration(days: 3));
    final date = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: now,
      lastDate: now.add(const Duration(days: 365)),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(
        _dueAt ?? DateTime(date.year, date.month, date.day, 23, 59),
      ),
    );
    if (!mounted) return;
    setState(() {
      _dueAt = DateTime(
        date.year,
        date.month,
        date.day,
        time?.hour ?? 23,
        time?.minute ?? 59,
      );
    });
  }

  Future<void> _save() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final a = widget.assignment;
      if (!_locked) {
        if (_title.text.trim().isEmpty) {
          setState(() {
            _busy = false;
            _error = 'Vui lòng nhập tiêu đề bài tập.';
          });
          return;
        }
        if (_prompt.text.trim().isEmpty) {
          setState(() {
            _busy = false;
            _error = 'Vui lòng nhập yêu cầu cho học sinh.';
          });
          return;
        }
        if ((readNumber(_maxScore.text) ?? 0) <= 0) {
          setState(() {
            _busy = false;
            _error = 'Thang điểm phải là số lớn hơn 0.';
          });
          return;
        }
      }
      if (_selectedIds.isEmpty) {
        setState(() {
          _busy = false;
          _error = 'Chọn ít nhất một học sinh nhận bài.';
        });
        return;
      }

      final existingQ = a.json['questions'] is Map
          ? Map<String, dynamic>.from(asJson(a.json['questions']))
          : <String, dynamic>{};
      final payload = _locked
          ? <String, dynamic>{
              'description': _note.text.trim().isEmpty
                  ? null
                  : _note.text.trim(),
              'dueAt': _dueAt?.toUtc().toIso8601String(),
              'allowLateSubmission': _allowLate,
              'studentIds': _selectedIds.toList(),
            }
          : <String, dynamic>{
              if (_libraryItemId != null && _libraryItemId!.isNotEmpty)
                'libraryItemId': _libraryItemId,
              'title': _title.text.trim(),
              'description': _note.text.trim().isEmpty
                  ? null
                  : _note.text.trim(),
              'questions': {...existingQ, 'prompt': _prompt.text.trim()},
              'maxScore': readNumber(_maxScore.text),
              'dueAt': _dueAt?.toUtc().toIso8601String(),
              'allowLateSubmission': _allowLate,
              'studentIds': _selectedIds.toList(),
            };

      final data = asJson(
        await SessionScope.api(context).put('/assignments/${a.id}', payload),
      );
      if (!mounted) return;
      showMessage(context, 'Đã cập nhật bài tập.');
      Navigator.of(context).pop(Assignment({...a.json, ...data}));
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Scaffold(
      appBar: const RoleTopBar(subtitle: 'Giảng dạy', showBack: true),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  'Sửa bài tập',
                  style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    color: p.brand,
                  ),
                ),
              ),
              TextButton.icon(
                onPressed: _busy
                    ? null
                    : () {
                        Navigator.of(context).pop();
                        widget.onDuplicate();
                      },
                icon: const Icon(Icons.copy_all_outlined, size: 17),
                label: const Text('Tạo bản sao'),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: _locked ? p.amber.bg : p.green.bg,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(
                  _locked
                      ? Icons.lock_outline_rounded
                      : Icons.check_circle_outline_rounded,
                  color: _locked ? p.amber.fg : p.green.fg,
                  size: 20,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    _locked
                        ? 'Đã có học sinh bắt đầu/nộp bài: đề bài, mô phỏng và thang điểm đã được khóa. Bạn vẫn có thể gia hạn hạn nộp, đổi quyền nộp trễ, bổ sung lời dặn hoặc thêm học sinh mới.'
                        : 'Chưa có học sinh nào bắt đầu làm bài: bạn có thể chỉnh sửa toàn bộ nội dung bài tập.',
                    style: TextStyle(
                      color: _locked ? p.amber.fg : p.green.fg,
                      fontSize: 12.5,
                      height: 1.4,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (_simulations.isNotEmpty) ...[
                    DropdownButtonFormField<String>(
                      initialValue:
                          _simulations.any((s) => s.id == _libraryItemId)
                          ? _libraryItemId
                          : _simulations.first.id,
                      isExpanded: true,
                      borderRadius: BorderRadius.circular(14),
                      dropdownColor: p.surface,
                      elevation: 4,
                      menuMaxHeight: 300,
                      decoration: const InputDecoration(
                        labelText: 'Mô phỏng dùng cho bài',
                      ),
                      items: [
                        for (final sim in _simulations)
                          DropdownMenuItem(
                            value: sim.id,
                            child: Text(
                              sim.title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                      ],
                      onChanged: (_busy || _locked)
                          ? null
                          : (v) => setState(() => _libraryItemId = v),
                    ),
                    const SizedBox(height: 12),
                  ],
                  TextField(
                    controller: _title,
                    enabled: !_busy && !_locked,
                    decoration: const InputDecoration(
                      labelText: 'Tiêu đề bài tập',
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _prompt,
                    enabled: !_busy && !_locked,
                    minLines: 2,
                    maxLines: 5,
                    decoration: const InputDecoration(
                      labelText: 'Yêu cầu / câu hỏi cho học sinh',
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _maxScore,
                    enabled: !_busy && !_locked,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: const InputDecoration(labelText: 'Thang điểm'),
                  ),
                  const SizedBox(height: 12),
                  InkWell(
                    onTap: _busy ? null : _pickDueDate,
                    borderRadius: BorderRadius.circular(12),
                    child: InputDecorator(
                      decoration: InputDecoration(
                        labelText: 'Hạn nộp',
                        suffixIcon: _dueAt != null
                            ? IconButton(
                                tooltip: 'Bỏ hạn nộp',
                                icon: const Icon(Icons.clear_rounded, size: 18),
                                onPressed: _busy
                                    ? null
                                    : () => setState(() => _dueAt = null),
                              )
                            : const Icon(
                                Icons.calendar_today_outlined,
                                size: 18,
                              ),
                      ),
                      child: Text(
                        _dueAt == null
                            ? 'Không giới hạn (chạm để chọn)'
                            : formatDateTime(_dueAt),
                        style: TextStyle(
                          color: _dueAt == null ? p.muted : p.ink,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text(
                      'Cho phép nộp trễ',
                      style: TextStyle(
                        fontWeight: FontWeight.w600,
                        fontSize: 14,
                      ),
                    ),
                    subtitle: Text(
                      'Nếu tắt, bài chưa nộp khi quá hạn được ghi nhận 0 điểm.',
                      style: TextStyle(color: p.muted, fontSize: 12),
                    ),
                    value: _allowLate,
                    onChanged: _busy
                        ? null
                        : (v) => setState(() => _allowLate = v),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: _note,
                    enabled: !_busy,
                    minLines: 2,
                    maxLines: 4,
                    decoration: const InputDecoration(
                      labelText: 'Lời dặn thêm',
                    ),
                  ),
                  if (_classStudents.isNotEmpty) ...[
                    const SizedBox(height: 14),
                    Text(
                      'Học sinh nhận bài (${_selectedIds.length}/${_classStudents.length})${_locked ? ' · chỉ thêm mới' : ''}',
                      style: TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 13,
                        color: p.ink,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Container(
                      constraints: const BoxConstraints(maxHeight: 200),
                      decoration: BoxDecoration(
                        border: Border.all(color: p.line),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: ListView(
                        shrinkWrap: true,
                        children: [
                          for (final s in _classStudents)
                            () {
                              final sid = asInt(s['id']);
                              if (sid == null) return const SizedBox.shrink();
                              final studentLocked =
                                  _locked && _originalIds.contains(sid);
                              return CheckboxListTile(
                                dense: true,
                                value: _selectedIds.contains(sid),
                                title: Text(
                                  asString(s['fullName']) ?? 'Học sinh',
                                ),
                                onChanged: (_busy || studentLocked)
                                    ? null
                                    : (checked) {
                                        setState(() {
                                          if (checked == true) {
                                            _selectedIds.add(sid);
                                          } else {
                                            _selectedIds.remove(sid);
                                          }
                                        });
                                      },
                              );
                            }(),
                        ],
                      ),
                    ),
                  ],
                  if (_error != null) ...[
                    const SizedBox(height: 10),
                    Text(
                      _error!,
                      style: TextStyle(color: p.danger, fontSize: 13),
                    ),
                  ],
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _busy ? null : _save,
                    child: _busy
                        ? const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(strokeWidth: 2.4),
                          )
                        : const Text('Lưu thay đổi'),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
