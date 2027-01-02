import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'package:physlive_mobile/features/student/lab_notebook.dart';
import 'package:physlive_mobile/features/student/teacher_replies.dart';
import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';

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
  bool _openedInitial = false;

  Future<List<Submission>> _load() async {
    final items = asJsonList(
      await SessionScope.api(context).get('/assignments/${_a.id}/submissions'),
    ).map(Submission.new).toList();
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
              : 'Học sinh sẽ không nộp được bài nữa. Bài đã nộp và điểm vẫn giữ nguyên; bạn có thể mở lại sau.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Huỷ'),
          ),
          FilledButton(
            style: open
                ? null
                : FilledButton.styleFrom(
                    backgroundColor: const Color(0xFFC62F2F),
                    foregroundColor: Colors.white,
                  ),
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

  /// Work already given is never rewritten; the teacher can only give more time.
  Future<void> _extend() async {
    final current = _a.dueAt;
    if (current == null) return;
    final now = DateTime.now();
    final from = current.isAfter(now) ? current : now;
    final date = await showDatePicker(
      context: context,
      helpText: 'Hạn hiện tại ${formatDateTime(current)}',
      initialDate: from.add(const Duration(days: 1)),
      firstDate: from,
      lastDate: from.add(const Duration(days: 365)),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(current));
    if (time == null || !mounted) return;
    final next = DateTime(date.year, date.month, date.day, time.hour, time.minute);
    if (!next.isAfter(from)) {
      showMessage(context, 'Hạn mới phải sau ${formatDateTime(from)}.', error: true);
      return;
    }
    setState(() => _toggling = true);
    try {
      final data = asJson(
        await SessionScope.api(context).put('/assignments/${_a.id}/deadline', {'dueAt': next.toUtc().toIso8601String()}),
      );
      if (!mounted) return;
      setState(() {
        _a = Assignment({..._a.json, ...data});
        _reload++;
      });
      showMessage(context, 'Đã gia hạn đến ${formatDateTime(next)}.');
    } catch (error) {
      if (mounted) showMessage(context, errorText(error), error: true);
    } finally {
      if (mounted) setState(() => _toggling = false);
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
                if (value == 'extend') {
                  unawaited(_extend());
                } else if (value == 'toggle') {
                  unawaited(_toggleOpen());
                }
              },
              itemBuilder: (_) => [
                if (a.dueAt != null) const PopupMenuItem(value: 'extend', child: Text('Gia hạn nộp')),
                PopupMenuItem(
                  value: 'toggle',
                  child: Text(
                    a.closed ? 'Mở lại bài' : 'Đóng bài',
                    style: a.closed ? null : TextStyle(color: p.danger),
                  ),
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
                if (a.canManage && a.dueAt != null) ...[
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: _toggling ? null : _extend,
                    icon: const Icon(Icons.more_time_rounded, size: 17),
                    label: const Text('Gia hạn nộp'),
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
        content: const Text('Học sinh sẽ thấy nhận xét và lý do bạn ghi, rồi nộp lại bài này. Bài trả lại không có điểm.'),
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
        {'reason': _reason.text.trim(), 'feedback': _feedback.text.trim()},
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
            if (s.gradingStatus == 'PENDING')
              TeacherReplies(
                assignmentId: widget.assignment.id,
                studentId: s.studentId,
                maxScore: s.maxScore,
                title: 'Nhận xét các lần trước',
              ),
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
                decoration: const InputDecoration(alignLabelWithHint: true, 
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
