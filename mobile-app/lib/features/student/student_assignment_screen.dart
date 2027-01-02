import 'dart:async';
import 'package:flutter/material.dart';

import 'package:physlive_mobile/core/api.dart';
import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';
import 'package:physlive_mobile/features/student/lab_notebook.dart';
import 'package:physlive_mobile/features/student/teacher_replies.dart';
import 'package:physlive_mobile/features/student/work_draft.dart';
import 'package:physlive_mobile/features/simulation/formulas.dart';
import 'package:physlive_mobile/features/simulation/player.dart';
import 'package:physlive_mobile/features/simulation/scene.dart';

/// One assignment, in the web's steps: predict (when the activity asks for it),
/// observe the simulation, then write the conclusion and hand it in.
class StudentAssignmentScreen extends StatefulWidget {
  const StudentAssignmentScreen({required this.assignment, super.key});
  final Assignment assignment;

  @override
  State<StudentAssignmentScreen> createState() => _StudentAssignmentScreenState();
}

class _StudentAssignmentScreenState extends State<StudentAssignmentScreen> {
  late Assignment _a = widget.assignment;
  final _prediction = TextEditingController();
  final _reasoning = TextEditingController();
  final _estimate = TextEditingController();
  final _conclusion = TextEditingController();
  bool _sendingPrediction = false;
  bool _submitting = false;
  bool _simLoading = false;
  String? _predictionError;
  String? _submitError;
  String? _simError;
  SimulationScene? _scene;
  bool _sceneMissing = false;

  late final ApiClient _api = SessionScope.api(context);
  late final LabNotebook _notebook = LabNotebook(_a);
  String get _account => '${SessionScope.read(context).user?.id}';
  late final WorkDraft _draft = WorkDraft(_account, _a.id);
  late final Map<String, TextEditingController> _typed = {
    'answer': _prediction, 'reasoning': _reasoning, 'estimate': _estimate, 'conclusion': _conclusion,
  };
  Timer? _keeping;

  @override
  void initState() {
    super.initState();
    final previous = _a.predictions;
    if (_a.retryAllowed) {
      _prediction.text = asString(previous['answerText']) ?? '';
      _reasoning.text = asString(previous['reasoning']) ?? '';
      final estimate = asDouble(previous['estimatedValue']);
      // the exact number handed in, never rounded (a score format would turn 57.19 into 57.2)
      if (estimate != null) _estimate.text = plainNumber(estimate);
    }
    // work handed back starts from the last attempt
    _conclusion.text = asString(previous['conclusion']) ?? '';
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _log('ASSIGNMENT_OPENED');
      unawaited(_resumeDraft());
      if (_notebook.used) {
        unawaited(_notebook.restore(_account).then((_) {
          if (mounted) setState(() {});
        }));
      }
      // a strict deadline that closed the task opens the simulation for review only
      if (!_a.needsPrediction || _a.reviewOnly) unawaited(_loadSimulation());
    });
  }

  /// What was typed before comes back; from then on every change is kept a moment after it is made.
  Future<void> _resumeDraft() async {
    if (_a.done) return _draft.clear();
    final kept = await _draft.read();
    if (!mounted) return;
    setState(() {
      for (final e in _typed.entries) {
        if (kept[e.key] != null) e.value.text = kept[e.key]!;
      }
    });
    for (final field in _typed.values) {
      field.addListener(_keepSoon);
    }
  }

  void _keepSoon() {
    _keeping?.cancel();
    _keeping = Timer(const Duration(milliseconds: 400), _keep);
  }

  void _keep() {
    _keeping?.cancel();
    if (!_a.done) unawaited(_draft.write({for (final e in _typed.entries) e.key: e.value.text}));
  }

  /// The work had already been received (another device, a request sent again after a lost answer): show it as it is now.
  Future<bool> _reopenReceived(Object error) async {
    if (error is! ApiException || error.status != 409) return false;
    final all = asJsonList(await _api.get('/assignments/mine/student')).map(Assignment.new);
    final now = all.where((x) => x.id == _a.id).firstOrNull;
    if (now == null || !mounted) return false;
    setState(() => _a = now);
    if (now.done) unawaited(_draft.clear());
    if (_scene == null && !now.needsPrediction) unawaited(_loadSimulation());
    return true;
  }

  @override
  void dispose() {
    if (_keeping?.isActive ?? false) _keep();
    _prediction.dispose();
    _reasoning.dispose();
    _estimate.dispose();
    _conclusion.dispose();
    super.dispose();
  }

  void _log(String action, [Object? payload]) {
    unawaited(_api.post('/student/action-logs', {'assignmentId': _a.id, 'action': action, 'payload': ?payload})
        .catchError((_) => null));
  }

  Future<void> _loadSimulation() async {
    setState(() {
      _simLoading = true;
      _simError = null;
    });
    try {
      final data = asJson(await _api.get('/assignments/${_a.id}/simulation', timeout: const Duration(seconds: 30)));
      final result = data['rawResult'] ?? data['result'];
      if (!mounted) return;
      if (!SimulationScene.hasScene(result)) {
        setState(() => _sceneMissing = true);
        return;
      }
      final scene = SimulationScene(asJson(result));
      final own = _a.personal;
      if (own != null && own.values.isNotEmpty) {
        // the shared run carries the class's values: the student watches the run of their own version
        final values = {...scene.values, ...own.values};
        scene.replaceRun(await _recompute(scene, values), values);
        scene.compareFromHere();
        if (!mounted) return;
      }
      setState(() => _scene = scene);
      if (!_a.reviewOnly) _log('SIMULATION_STARTED');
    } catch (error) {
      if (mounted) setState(() => _simError = errorText(error));
    } finally {
      if (mounted) setState(() => _simLoading = false);
    }
  }

  /// The sliders, like the teacher's: the server solves the stored plan of this assignment again (no AI call).
  Future<Json> _recompute(SimulationScene scene, Map<String, double> parameters) async => asJson(
        await _api.post('/assignments/${_a.id}/simulation/compute', {'parameters': parameters},
            const Duration(seconds: 45)),
      );

  void _record(LabTrial trial) {
    setState(() => _notebook.trials.add(trial));
    unawaited(_notebook.save(_account));
    _log('PARAMETER_TRIAL_COMPLETED', {'parameters': trial.settings});
  }

  void _removeTrial(LabTrial trial) {
    setState(() {
      final scene = _scene;
      scene == null ? _notebook.trials.remove(trial) : _notebook.removeRow(trial, scene);
    });
    unawaited(_notebook.save(_account));
  }

  Future<void> _sendPrediction() async {
    final answer = _prediction.text.trim();
    if (answer.isEmpty) {
      setState(() => _predictionError = 'Hãy viết dự đoán của bạn.');
      return;
    }
    final payload = {
      'answerText': answer,
      if (_reasoning.text.trim().isNotEmpty) 'reasoning': _reasoning.text.trim(),
    };
    setState(() {
      _sendingPrediction = true;
      _predictionError = null;
    });
    try {
      final submission = asJson(await _api.post('/assignments/${_a.id}/predictions', {'predictions': payload}));
      if (!mounted) return;
      setState(() => _a = _a.copyWith({
            'predictionSubmitted': true,
            'submissionCompleted': false,
            'completedAt': null,
            'retryAllowed': false,
            'predictions': payload,
            'score': submission['score'],
            'feedback': submission['feedback'],
            'gradingStatus': submission['gradingStatus'],
          }));
      unawaited(_loadSimulation());
    } catch (error) {
      if (await _reopenReceived(error).catchError((_) => false)) return;
      if (mounted) setState(() => _predictionError = errorText(error));
    } finally {
      if (mounted) setState(() => _sendingPrediction = false);
    }
  }

  Future<void> _submit() async {
    final conclusion = _conclusion.text.trim();
    final measuring = _numeric;
    final value = readNumber(_estimate.text);
    if (measuring && value == null) {
      setState(() => _submitError = _a.personal?.hasMystery == true
          ? 'Vui lòng nhập đáp số tại giá trị bí ẩn bằng số trước khi nộp bài.'
          : 'Vui lòng nhập kết quả đo bằng số trước khi nộp bài.');
      return;
    }
    if (conclusion.isEmpty) {
      setState(() => _submitError = 'Hãy viết kết luận trước khi nộp.');
      return;
    }
    final trials = _notebook.payload(_scene);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        scrollable: true,
        title: const Text('Nộp bài?'),
        content: const Text('Sau khi nộp, bạn chỉ sửa được khi giáo viên trả bài lại.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Xem lại')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Nộp bài')),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    final poe = _a.activity == ActivityType.predictObserveExplain;
    setState(() {
      _submitting = true;
      _submitError = null;
    });
    try {
      final submission = asJson(await _api.post('/assignments/${_a.id}/submit', {
        'conclusion': conclusion,
        if (poe) 'answerText': _a.predictions['answerText'],
        if (measuring) 'estimatedValue': value,
        ...trials,
      }));
      if (!mounted) return;
      setState(() => _a = _a.copyWith({
            'submissionCompleted': true,
            'completedAt': submission['completedAt'],
            'predictions': {
              ..._a.predictions,
              'conclusion': conclusion,
              if (measuring) 'estimatedValue': value,
              ...trials,
            },
            'score': submission['score'],
            'feedback': submission['feedback'],
            'gradingStatus': submission['gradingStatus'],
            'retryAllowed': false,
          }));
      _keeping?.cancel();
      unawaited(_draft.clear());
      showMessage(context, 'Đã nộp bài.');
    } catch (error) {
      if (await _reopenReceived(error).catchError((_) => false)) return;
      if (mounted) setState(() => _submitError = errorText(error));
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  /// A number has to be handed in: a measurement, or the mystery value of a personal investigation.
  bool get _numeric => _a.activity == ActivityType.measurement || (_a.personal?.hasMystery ?? false);

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final a = _a;
    final steps = a.activity == ActivityType.predictObserveExplain
        ? ['Dự đoán', 'Quan sát', 'Kết luận']
        : ['Đọc nhiệm vụ', if (a.activity == ActivityType.measurement) 'Đo đại lượng' else 'Khảo sát', 'Kết luận'];
    final step = a.done ? 3 : (a.needsPrediction ? 0 : (_conclusion.text.trim().isNotEmpty ? 2 : 1));
    return Scaffold(
      appBar: AppBar(title: const Text('Bài tập')),
      body: GestureDetector(
        onTap: () => FocusScope.of(context).unfocus(),
        child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 32), children: [
          _header(p),
          const SizedBox(height: 14),
          _Stepper(steps: steps, current: step),
          const SizedBox(height: 14),
          if (a.feedback != null || (a.score != null && !a.retryAllowed)) ...[_result(p), const SizedBox(height: 12)],
          if (a.retryAllowed) ...[
            _note(
              p,
              Icons.replay_rounded,
              a.returnReason == null || a.returnReason!.trim().isEmpty
                  ? 'Bài được trả lại. Xem nhận xét và gửi lại bài làm.'
                  : 'Bài được trả lại để làm lại.\nLý do của giáo viên: ${a.returnReason}',
              p.warning,
              p.warningSoft,
            ),
            const SizedBox(height: 12),
          ],
          TeacherReplies(
            key: ValueKey('${a.gradingStatus}|${a.completedAt}|${a.score}'),
            assignmentId: a.id,
            maxScore: a.maxScore,
            title: 'Lịch sử chấm và nhận xét',
          ),
          Section(
            title: 'Yêu cầu',
            icon: Icons.menu_book_rounded,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (a.description != null && a.description!.trim().isNotEmpty && a.description != a.prompt) ...[
                Text(a.description!, style: const TextStyle(height: 1.45)),
                const SizedBox(height: 8),
              ],
              Text(a.prompt.isEmpty ? 'Quan sát mô phỏng và trả lời theo hướng dẫn của giáo viên.' : a.prompt,
                  style: const TextStyle(height: 1.45)),
            ]),
          ),
          const SizedBox(height: 12),
          if (a.personal != null) ...[_ticket(p, a.personal!), const SizedBox(height: 12)],
          if (a.reviewOnly) ...[
            _note(p, Icons.event_busy_rounded,
                'Đã hết hạn nộp bài. Bài này không cho phép nộp trễ. Bạn chưa nộp bài hoàn chỉnh nên được ghi nhận 0/${formatScore(a.maxScore)} điểm. Bạn vẫn có thể xem lại mô phỏng bên dưới.',
                p.danger, p.dangerSoft),
            const SizedBox(height: 12),
            Section(title: 'Xem lại mô phỏng', icon: Icons.visibility_outlined, trailing: const Pill('Chỉ xem'), child: _simulation(p)),
          ] else if (a.needsPrediction) _predictionForm(p) else ...[
            Section(title: steps[1], icon: Icons.science_outlined, child: _simulation(p)),
            const SizedBox(height: 12),
            _answer(p, steps[2]),
          ],
        ]),
      ),
    );
  }

  Widget _header(Palette p) {
    final a = _a;
    Widget meta(IconData icon, String label, String value, {Color? color}) => Expanded(
          child: Row(children: [
            Icon(icon, size: 18, color: color ?? p.muted),
            const SizedBox(width: 8),
            Flexible(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(label, style: TextStyle(color: p.muted, fontSize: 12)),
                Text(value, style: TextStyle(fontWeight: FontWeight.w600, color: color ?? p.ink)),
              ]),
            ),
          ]),
        );
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (a.className != null) Pill(a.className!, tone: Tone.accent),
      const SizedBox(height: 8),
      Text(a.title, style: Theme.of(context).textTheme.titleLarge),
      if (a.assignedByName != null) ...[
        const SizedBox(height: 2),
        Text('Giáo viên: ${a.assignedByName}', style: TextStyle(color: p.muted)),
      ],
      const SizedBox(height: 12),
      Row(children: [
        meta(Icons.event_rounded, 'Hạn nộp', a.dueAt == null ? 'Không giới hạn' : formatDateTime(a.dueAt),
            color: a.overdue ? p.danger : null),
        meta(Icons.grade_outlined, 'Thang điểm', formatScore(a.maxScore)),
      ]),
    ]);
  }

  Widget _result(Palette p) {
    final a = _a;
    return Card(
      color: p.accentSoft,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (a.score != null && !a.retryAllowed) ...[
            Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text(formatScore(a.score!),
                  style: TextStyle(fontSize: 34, fontWeight: FontWeight.w800, color: p.accent, height: 1)),
              Text(' / ${formatScore(a.maxScore)}', style: TextStyle(fontSize: 16, color: p.muted)),
              const Spacer(),
              switch (a.gradingStatus) {
                'TEACHER_CONFIRMED' => const Pill('Đã xác nhận', tone: Tone.success),
                // the zero of a missed strict deadline is final, not a provisional grade
                'MISSED_DEADLINE' => const Pill('Quá hạn · không nộp', tone: Tone.danger),
                _ => const Pill('Tạm tính · chờ xác nhận', tone: Tone.warning),
              },
            ]),
            if (a.feedback != null) const SizedBox(height: 12),
          ],
          if (a.feedback != null) ...[
            Text('Nhận xét của giáo viên', style: Theme.of(context).textTheme.titleSmall),
            const SizedBox(height: 4),
            Text(a.feedback!, style: const TextStyle(height: 1.45)),
          ],
        ]),
      ),
    );
  }

  Widget _note(Palette p, IconData icon, String text, Color fg, Color bg) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12)),
        child: Row(children: [
          Icon(icon, color: fg, size: 20),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: TextStyle(color: fg))),
        ]),
      );

  Widget _predictionForm(Palette p) {
    final busy = _sendingPrediction;
    return Section(
      title: 'Dự đoán',
      icon: Icons.lightbulb_outline_rounded,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('Trước khi xem mô phỏng, hãy dự đoán kết quả. Mô phỏng sẽ mở sau khi bạn gửi.',
            style: TextStyle(color: p.muted, height: 1.4)),
        const SizedBox(height: 14),
        TextField(
          controller: _prediction,
          enabled: !busy,
          minLines: 3,
          maxLines: 8,
          maxLength: 4000,
          decoration: const InputDecoration(
              labelText: 'Dự đoán kết quả *', hintText: 'Kết quả bạn dự đoán từ dữ kiện của đề bài…',
              alignLabelWithHint: true),
        ),
        const SizedBox(height: 4),
        TextField(
          controller: _reasoning,
          enabled: !busy,
          minLines: 2,
          maxLines: 6,
          maxLength: 4000,
          decoration: const InputDecoration(
              labelText: 'Lập luận hoặc công thức (không bắt buộc)', alignLabelWithHint: true),
        ),
        if (_predictionError != null) ...[
          const SizedBox(height: 10),
          Text(_predictionError!, style: TextStyle(color: p.danger)),
        ],
        const SizedBox(height: 16),
        FilledButton.icon(
          onPressed: busy || _a.closed ? null : _sendPrediction,
          icon: busy
              ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.2))
              : const Icon(Icons.lock_open_rounded),
          label: Text(_a.closed ? 'Bài đã đóng' : 'Gửi dự đoán & mở mô phỏng'),
        ),
      ]),
    );
  }

  Widget _simulation(Palette p) {
    if (_simLoading) {
      return const Padding(padding: EdgeInsets.symmetric(vertical: 40), child: Center(child: CircularProgressIndicator()));
    }
    if (_simError != null) {
      return Column(children: [
        Text(_simError!, style: TextStyle(color: p.danger), textAlign: TextAlign.center),
        const SizedBox(height: 8),
        OutlinedButton(onPressed: _loadSimulation, child: const Text('Thử lại')),
      ]);
    }
    if (_sceneMissing) {
      return Text('Bài này dùng bản lưu cũ chưa có hình minh hoạ. Hãy mở trên bản web để xem.',
          style: TextStyle(color: p.muted));
    }
    final scene = _scene;
    if (scene == null) return const SizedBox(height: 40);
    // a measurement keeps the values its expected answer was computed with; a review only watches
    final measuring = _a.activity == ActivityType.measurement;
    final own = _a.personal;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SimulationPlayer(
        scene: scene,
        recompute: measuring || _a.reviewOnly ? null : _recompute,
        locked: own == null ? const {} : own.values.keys.toSet(),
        // every run is recorded where its sliders are, not a long scroll below the readings
        underParameters: _notebook.used && !_a.done && !_a.reviewOnly && scene.parameters.any((x) => x.adjustable)
            ? LabNotebookCard(notebook: _notebook, scene: scene, onRecord: _record, onRemove: _removeTrial)
            : null,
        onRun: () {
          if (mounted) setState(() {});
        },
      ),
      if (measuring && scene.parameters.any((x) => x.adjustable)) ...[
        const SizedBox(height: 8),
        Text(own == null
                ? 'Bài đo lường giữ nguyên thông số của đề để kết quả đo khớp với đáp án.'
                : 'Mô phỏng chạy đúng bộ số trong đề riêng của bạn.',
            style: TextStyle(color: p.muted, fontSize: 12.5)),
      ],
      if (own?.hasMystery ?? false) ...[
        const SizedBox(height: 8),
        Text('Mô phỏng khoá vùng quanh giá trị bí ẩn; thử các giá trị khác, tìm quy luật rồi suy ra đáp số.',
            style: TextStyle(color: p.muted, fontSize: 12.5)),
      ],
      if (SimulationFormulas.hasContent(scene)) ...[
        const SizedBox(height: 12),
        SimulationFormulas(scene: scene),
      ],
    ]);
  }

  Widget _answer(Palette p, String title) {
    final a = _a;
    final measurement = a.measurement;
    final investigation = a.investigation;
    final busy = _submitting;
    return Section(
      title: a.done ? 'Bài đã nộp' : title,
      icon: Icons.edit_note_rounded,
      trailing: a.done ? const Pill('Đã nộp', tone: Tone.success) : null,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (a.activity == ActivityType.measurement && measurement != null)
          _task(p, 'Nhiệm vụ đo', '${taskName(measurement.seriesLabel)} tại t = ${formatNumber(measurement.sampleTime, significant: 6)} s',
              'Đơn vị: ${measurement.unit.isEmpty ? 'không đơn vị' : measurement.unit} · Sai số: ${a.personal?.tolerancePercent == null ? '±${formatNumber(measurement.tolerance, significant: 6)}${measurement.unit.isEmpty ? '' : ' ${measurement.unit}'}' : '±${formatNumber(a.personal!.tolerancePercent)}% so với đáp án đề của bạn'}'),
        if (a.activity == ActivityType.parameterInvestigation && investigation != null)
          _task(p, 'Nhiệm vụ khảo sát', 'Thay đổi ${inSentence(investigation.parameterLabel)}',
              investigation.outcomeLabel == null ? null : 'Quan sát ${inSentence(taskName(investigation.outcomeLabel!))}'),
        if (a.activity == ActivityType.predictObserveExplain && asString(a.predictions['answerText']) != null) ...[
          Text('Dự đoán đã gửi', style: TextStyle(color: p.muted, fontSize: 12)),
          const SizedBox(height: 4),
          Text(a.predictions['answerText'].toString(), style: const TextStyle(height: 1.4)),
          const SizedBox(height: 14),
        ],
        if (a.done) ...[
          if (asDouble(a.predictions['estimatedValue']) case final double answer) ...[
            Text(a.personal?.hasMystery == true ? 'Đáp số bí ẩn của bạn' : 'Kết quả đo của bạn', style: TextStyle(color: p.muted, fontSize: 12)),
            const SizedBox(height: 4),
            Text('${formatNumber(answer, significant: 6)}${(measurement?.unit ?? '').isEmpty ? '' : ' ${measurement!.unit}'}',
                style: const TextStyle(fontWeight: FontWeight.w700)),
            const SizedBox(height: 14),
          ],
          HandedInTrials(predictions: a.predictions),
          Text('Kết luận', style: TextStyle(color: p.muted, fontSize: 12)),
          const SizedBox(height: 4),
          Text(asString(a.predictions['conclusion']) ?? _conclusion.text, style: const TextStyle(height: 1.45)),
          if (a.completedAt != null) ...[
            const SizedBox(height: 8),
            Text('Nộp lúc ${formatDateTime(a.completedAt)}', style: TextStyle(color: p.muted, fontSize: 12)),
          ],
        ] else ...[
          if (_numeric) ...[
            TextField(
              controller: _estimate,
              enabled: !busy,
              keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
              decoration: InputDecoration(
                  labelText: a.activity == ActivityType.measurement
                      ? 'Kết quả đo (${measurement?.unit ?? 'giá trị số'}) *'
                      : 'Đáp số tại giá trị bí ẩn${(a.personal?.outcomeLabel ?? '').isEmpty ? '' : ' – ${a.personal!.outcomeLabel}'} *'),
            ),
            const SizedBox(height: 12),
          ],
          TextField(
            controller: _conclusion,
            enabled: !busy && !a.closed,
            minLines: 4,
            maxLines: 10,
            maxLength: 4000,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              labelText: 'Kết luận *',
              alignLabelWithHint: true,
              hintText: a.activity == ActivityType.predictObserveExplain
                  ? 'So sánh quan sát với dự đoán và giải thích kết quả…'
                  : 'Ghi kết quả quan sát và giải thích…',
            ),
          ),
          if (_submitError != null) ...[
            const SizedBox(height: 8),
            Text(_submitError!, style: TextStyle(color: p.danger)),
          ],
          const SizedBox(height: 12),
          FilledButton.icon(
            onPressed: busy || a.closed || _conclusion.text.trim().isEmpty ? null : _submit,
            icon: busy
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.2))
                : const Icon(Icons.send_rounded),
            label: Text(a.closed ? 'Bài đã đóng' : (a.overdue ? 'Nộp muộn' : 'Nộp bài')),
          ),
        ],
      ]),
    );
  }

  /// The student's own version as a ticket: its number, their values and the mystery value.
  Widget _ticket(Palette p, PersonalVersion own) {
    final code = '#${own.code.toString().padLeft(2, '0')}';
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: p.accentSoft,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: p.accent.withValues(alpha: .35)),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(Icons.confirmation_number_outlined, color: p.accent, size: 20),
          const SizedBox(width: 8),
          Expanded(child: Text('Đề riêng của bạn', style: TextStyle(fontWeight: FontWeight.w700, color: p.accent))),
          Text(code, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 18, color: p.accent)),
        ]),
        const SizedBox(height: 4),
        Text('Cả lớp làm cùng một thí nghiệm nhưng mỗi bạn một bộ số — đáp số của bạn là duy nhất.',
            style: TextStyle(color: p.muted, fontSize: 12.5, height: 1.35)),
        for (final range in own.varied)
          if (own.values[range.name] != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Row(children: [
                Expanded(child: Text(sentenceCase(range.label))),
                Text('${formatNumber(own.values[range.name], significant: 6)}${range.unit.isEmpty ? '' : ' ${range.unit}'}',
                    style: const TextStyle(fontWeight: FontWeight.w700)),
              ]),
            ),
        if (own.hasMystery) ...[
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(color: const Color(0xFFFDF3E1), borderRadius: BorderRadius.circular(10)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Thử thách giá trị bí ẩn', style: TextStyle(fontWeight: FontWeight.w700, color: Color(0xFF8A5A12))),
              const SizedBox(height: 4),
              Text(
                  'Khi ${inSentence(own.mysteryLabel)} = ${formatNumber(own.mysteryValue, significant: 6)} ${own.mysteryUnit}, '
                  '${(own.outcomeLabel ?? '').isEmpty ? 'đại lượng quan sát' : inSentence(taskName(own.outcomeLabel!))} lúc kết thúc bằng bao nhiêu?',
                  style: const TextStyle(color: Color(0xFF5C3D0C), height: 1.4)),
              const SizedBox(height: 4),
              Text(
                  'Mô phỏng khoá vùng ${formatNumber(own.mysteryValue! - own.mysteryWindow)}–${formatNumber(own.mysteryValue! + own.mysteryWindow)} ${own.mysteryUnit}. '
                  'Ghi các lần thử ở giá trị khác, tìm quy luật rồi suy ra đáp số'
                  '${own.tolerancePercent == null ? '' : ' (sai số cho phép ±${formatNumber(own.tolerancePercent)}%)'}.',
                  style: const TextStyle(color: Color(0xFF8A5A12), fontSize: 12.5, height: 1.35)),
            ]),
          ),
        ] else if (own.tolerancePercent != null) ...[
          const SizedBox(height: 8),
          Text('Đáp số được tính đúng khi lệch không quá ${formatNumber(own.tolerancePercent)}% so với đáp án đề của bạn.',
              style: TextStyle(color: p.muted, fontSize: 12.5)),
        ],
      ]),
    );
  }

  Widget _task(Palette p, String title, String main, String? detail) => Container(
        margin: const EdgeInsets.only(bottom: 14),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: p.accentSoft, borderRadius: BorderRadius.circular(10)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: TextStyle(color: p.accent, fontWeight: FontWeight.w700, fontSize: 13)),
          const SizedBox(height: 4),
          Text(main, style: const TextStyle(fontWeight: FontWeight.w600)),
          if (detail != null) ...[
            const SizedBox(height: 2),
            Text(detail, style: TextStyle(color: p.muted, fontSize: 12)),
          ],
        ]),
      );
}

class _Stepper extends StatelessWidget {
  const _Stepper({required this.steps, required this.current});
  final List<String> steps;
  final int current;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Row(children: [
      for (var i = 0; i < steps.length; i++) ...[
        Expanded(
          child: Column(children: [
            Row(children: [
              Expanded(child: Container(height: 2, color: i == 0 ? Colors.transparent : (i <= current ? p.accent : p.line))),
              Container(
                width: 26,
                height: 26,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: i < current ? p.accent : (i == current ? p.accentSoft : p.surface),
                  border: Border.all(color: i <= current ? p.accent : p.line, width: 1.5),
                ),
                child: i < current
                    ? const Icon(Icons.check_rounded, size: 16, color: Colors.white)
                    : Text('${i + 1}',
                        style: TextStyle(
                            fontSize: 12, fontWeight: FontWeight.w700, color: i == current ? p.accent : p.muted)),
              ),
              Expanded(
                  child: Container(
                      height: 2, color: i == steps.length - 1 ? Colors.transparent : (i < current ? p.accent : p.line))),
            ]),
            const SizedBox(height: 6),
            Text(steps[i],
                textAlign: TextAlign.center,
                style: TextStyle(
                    fontSize: 12,
                    fontWeight: i == current ? FontWeight.w700 : FontWeight.w500,
                    color: i <= current ? p.ink : p.muted)),
          ]),
        ),
      ],
    ]);
  }
}
