import 'dart:math';

import 'package:flutter/material.dart';

import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';
import 'package:physlive_mobile/features/simulation/scene.dart';

/// A slider of the saved scene that has bounds, with the value the scene was stored with.
class BoundedParameter {
  BoundedParameter(this.name, this.label, this.unit, this.min, this.max, this.step, this.start);
  final String name;
  final String label;
  final String unit;
  final double min;
  final double max;
  final double step;
  final double start;

  /// The sliders of a scene that can be given per-student values (the web's sceneParameters).
  static List<BoundedParameter> of(SimulationScene scene) => [
        for (final p in scene.parameters.where((p) => p.adjustable))
          BoundedParameter(p.name, p.label, p.unit, p.min!, p.max!, p.step != null && p.step! > 0 ? p.step! : (p.max! - p.min!) / 100,
              scene.values[p.name] ?? p.value),
      ];
}

class PersonalRange {
  PersonalRange(this.min, this.max, this.step);
  double min;
  double max;
  double step;
  Json toJson() => {'min': min, 'max': max, 'step': step};
}

/// One student's drawn version: their values and, for an investigation, their mystery value.
class PersonalEntry {
  PersonalEntry(this.values, [this.challenge]);
  final Map<String, double> values;
  double? challenge;
  String get fingerprint {
    final keys = values.keys.toList()..sort();
    return '${[for (final k in keys) '$k=${values[k]}'].join(',')}|${challenge ?? ''}';
  }

  Json toJson() => {'values': values, 'challenge': ?challenge};
}

/// "Mỗi học sinh một đề" as the composer builds it: the ranges, the teacher's percentages and each student's version.
class PersonalDraft {
  PersonalDraft({required this.varied, this.challenge});
  final Map<String, PersonalRange> varied;
  PersonalRange? challenge;
  double? tolerancePercent;
  double? nearPercent;
  Map<int, PersonalEntry> students = {};

  Json toJson() => {
        'varied': [for (final e in varied.entries) {'name': e.key, ...e.value.toJson()}],
        if (challenge != null) 'challenge': challenge!.toJson(),
        'grading': {'tolerancePercent': ?tolerancePercent, 'nearPercent': ?nearPercent},
        'students': {for (final e in students.entries) '${e.key}': e.value.toJson()},
      };

  /// Why the percentages cannot be used yet, or null when they can (the web's gradingProblem).
  String? get gradingProblem {
    final t = tolerancePercent;
    final n = nearPercent;
    if (t == null || n == null) return 'Nhập sai số chấp nhận và mức gần đúng (%) cho đáp số (số dương, ví dụ 2,5).';
    if (!(t > 0 && t <= 50)) return 'Sai số chấp nhận phải lớn hơn 0% và không quá 50%.';
    if (!(n >= t && n <= 100)) return 'Mức gần đúng phải từ ${plainNumber(t)}% (sai số chấp nhận) đến 100%.';
    return null;
  }

  int get sharedVersions {
    final counts = <String, int>{};
    for (final e in students.values) {
      counts[e.fingerprint] = (counts[e.fingerprint] ?? 0) + 1;
    }
    return counts.values.where((c) => c > 1).fold(0, (sum, c) => sum + c);
  }
}

double clean(double value) => double.parse(value.toStringAsPrecision(10));

double _niceStep(double raw) {
  final power = pow(10, (log(raw) / ln10).floor()).toDouble();
  final scaled = raw / power;
  if (scaled <= 1) return power;
  if (scaled <= 2) return 2 * power;
  if (scaled <= 5) return 5 * power;
  return 10 * power;
}

double _niceStepBelow(double raw) {
  final power = pow(10, (log(raw) / ln10).floor()).toDouble();
  final scaled = raw / power;
  if (scaled >= 5) return 5 * power;
  if (scaled >= 2) return 2 * power;
  return power;
}

/// A range around the stored value (half to [spread] times it) inside the slider's bounds, on a step giving room
/// for the class; the web's defaultRange.
PersonalRange defaultRange(BoundedParameter p, {double spread = 1.5, int minOptions = 0}) {
  var lo = p.start == 0 ? p.min + (p.max - p.min) / 4 : min(p.start * 0.5, p.start * spread);
  var hi = p.start == 0 ? p.max - (p.max - p.min) / 4 : max(p.start * 0.5, p.start * spread);
  lo = max(p.min, lo);
  hi = min(p.max, hi);
  if (hi - lo < p.step * 4) {
    lo = p.min;
    hi = p.max;
  }
  var step = max(p.step, _niceStep((hi - lo) / 24));
  if (minOptions > 0 && (hi - lo) / step + 1 < minOptions * 1.5) step = max(p.step, _niceStepBelow((hi - lo) / (minOptions * 1.5)));
  lo = clean((lo / step).ceil() * step);
  hi = clean((hi / step).floor() * step);
  if (lo >= hi) return PersonalRange(p.min, p.max, p.step);
  return PersonalRange(lo, hi, step);
}

/// Half-width of the locked zone around a mystery value (the server uses the same rule).
double mysteryWindow(PersonalRange r) => max(r.step, (r.max - r.min) * 0.04);

double _pick(PersonalRange r, Random random) {
  final steps = ((r.max - r.min) / r.step + 1e-9).floor();
  return clean(r.min + random.nextInt(steps + 1) * r.step);
}

PersonalEntry _drawOne(PersonalDraft d, double? focusStart, Random random) {
  final values = {for (final e in d.varied.entries) e.key: _pick(e.value, random)};
  final c = d.challenge;
  if (c == null) return PersonalEntry(values);
  var mystery = _pick(c, random);
  final window = mysteryWindow(c);
  for (var i = 0; i < 30 && focusStart != null && (mystery - focusStart).abs() < window; i++) {
    mystery = _pick(c, random);
  }
  return PersonalEntry(values, mystery);
}

/// A version for every student, avoiding repeats while the ranges have room; [keep] stays as it is.
Map<int, PersonalEntry> drawVersions(List<int> studentIds, PersonalDraft d, double? focusStart,
    {Map<int, PersonalEntry> keep = const {}, Random? random}) {
  final rng = random ?? Random();
  final taken = {for (final e in keep.values) e.fingerprint};
  final result = <int, PersonalEntry>{};
  for (final id in studentIds) {
    final kept = keep[id];
    if (kept != null) {
      result[id] = kept;
      continue;
    }
    var entry = _drawOne(d, focusStart, rng);
    for (var i = 0; i < 25 && taken.contains(entry.fingerprint); i++) {
      entry = _drawOne(d, focusStart, rng);
    }
    taken.add(entry.fingerprint);
    result[id] = entry;
  }
  return result;
}

/// Reads a percentage typed "2,5" or "2.5"; null when it is not a plain positive number.
double? readPercent(String raw) {
  final text = raw.trim().replaceAll(',', '.');
  return RegExp(r'^\d+(\.\d+)?$').hasMatch(text) ? double.parse(text) : null;
}

/// The composer's "Mỗi học sinh một đề" card: ranges, the teacher's percentages, drawing and checking every answer.
class PersonalVersionsCard extends StatefulWidget {
  const PersonalVersionsCard({
    required this.libraryItemId,
    required this.investigation,
    required this.parameters,
    required this.focusKey,
    required this.questions,
    required this.students,
    required this.value,
    required this.onChanged,
    super.key,
  });

  final String libraryItemId;
  final bool investigation;
  final List<BoundedParameter> parameters;
  final String? focusKey;
  final Json questions;

  /// (id, full name) of the students who get the work, in id order.
  final List<(int, String)> students;
  final PersonalDraft? value;
  final ValueChanged<PersonalDraft?> onChanged;

  @override
  State<PersonalVersionsCard> createState() => _PersonalVersionsCardState();
}

class _PersonalVersionsCardState extends State<PersonalVersionsCard> {
  static const _maxVaried = 3;
  Map<int, double>? _answers;
  String? _answersKey;
  bool _checking = false;
  String? _error;
  final _tolerance = TextEditingController();
  final _near = TextEditingController();

  BoundedParameter? get _focus => widget.parameters.where((p) => p.name == widget.focusKey).firstOrNull;
  List<BoundedParameter> get _choosable => widget.parameters.where((p) => p.name != widget.focusKey).toList();
  List<int> get _ids => [for (final s in widget.students) s.$1];

  @override
  void didUpdateWidget(covariant PersonalVersionsCard old) {
    super.didUpdateWidget(old);
    final d = widget.value;
    // students joining or leaving the work get or lose their version; the others keep theirs
    if (d != null && (d.students.length != _ids.length || !_ids.every(d.students.containsKey))) {
      final kept = {for (final e in d.students.entries) if (_ids.contains(e.key)) e.key: e.value};
      d.students = drawVersions(_ids, d, _focus?.start, keep: kept);
      WidgetsBinding.instance.addPostFrameCallback((_) => widget.onChanged(d));
    }
  }

  @override
  void dispose() {
    _tolerance.dispose();
    _near.dispose();
    super.dispose();
  }

  void _changed(PersonalDraft d) {
    setState(() {
      _error = null;
      _answers = null;
    });
    widget.onChanged(d);
  }

  void _enable() {
    final first = _choosable.firstOrNull;
    final focus = _focus;
    final d = PersonalDraft(
      varied: widget.investigation || first == null ? {} : {first.name: defaultRange(first, minOptions: _ids.length)},
      challenge: widget.investigation && focus != null ? defaultRange(focus, spread: 2.5, minOptions: _ids.length) : null,
    );
    d.students = drawVersions(_ids, d, focus?.start);
    _tolerance.clear();
    _near.clear();
    _changed(d);
  }

  void _redraw(PersonalDraft d) {
    d.students = drawVersions(_ids, d, _focus?.start);
    _changed(d);
  }

  Future<void> _check(PersonalDraft d) async {
    setState(() {
      _checking = true;
      _error = null;
    });
    try {
      final template = asJson(await SessionScope.api(context).post('/assignments/personal-preview', {
        'libraryItemId': widget.libraryItemId,
        'questions': widget.questions,
        'studentIds': _ids,
        'personalization': d.toJson(),
      }, const Duration(seconds: 120)));
      if (!mounted) return;
      setState(() {
        _answers = {
          for (final e in asJson(template['students']).entries)
            if (int.tryParse(e.key) != null && asDouble(asJson(e.value)['expected']) != null)
              int.parse(e.key): asDouble(asJson(e.value)['expected'])!,
        };
        _answersKey = d.toJson().toString();
      });
    } catch (error) {
      if (mounted) setState(() => _error = errorText(error));
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  Future<void> _editStudent(PersonalDraft d, int id, String name) async {
    final entry = d.students[id]!;
    final byName = {for (final p in widget.parameters) p.name: p};
    final controllers = {for (final k in entry.values.keys) k: TextEditingController(text: plainNumber(entry.values[k]!))};
    final mystery = TextEditingController(text: entry.challenge == null ? '' : plainNumber(entry.challenge!));
    String? problem;
    final saved = await showDialog<bool>(
      context: context,
      builder: (context) => OwnsFields(fields: [...controllers.values, mystery], child: StatefulBuilder(
        builder: (context, setDialog) => AlertDialog(
          title: Text('Đề của $name'),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              for (final e in controllers.entries)
                TextField(
                  controller: e.value,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
                  decoration: InputDecoration(labelText: '${byName[e.key]?.label ?? e.key}${(byName[e.key]?.unit ?? '').isEmpty ? '' : ' (${byName[e.key]!.unit})'}'),
                ),
              if (entry.challenge != null)
                TextField(
                  controller: mystery,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
                  decoration: InputDecoration(labelText: 'Giá trị bí ẩn – ${_focus?.label ?? ''}'),
                ),
              if (problem != null) ...[const SizedBox(height: 8), Text(problem!, style: TextStyle(color: context.palette.danger))],
            ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Huỷ')),
            FilledButton(
              onPressed: () {
                final next = <String, double>{};
                for (final e in controllers.entries) {
                  final v = readNumber(e.value.text);
                  final p = byName[e.key];
                  if (v == null || (p != null && (v < p.min || v > p.max))) {
                    setDialog(() => problem = '“${p?.label ?? e.key}” phải là số trong giới hạn ${plainNumber(p?.min ?? 0)}–${plainNumber(p?.max ?? 0)}.');
                    return;
                  }
                  next[e.key] = v;
                }
                double? secret;
                if (entry.challenge != null) {
                  secret = readNumber(mystery.text);
                  final f = _focus;
                  if (secret == null || (f != null && (secret < f.min || secret > f.max))) {
                    setDialog(() => problem = 'Giá trị bí ẩn phải là số trong giới hạn của mô phỏng.');
                    return;
                  }
                  if (f != null && d.challenge != null && (secret - f.start).abs() < mysteryWindow(d.challenge!)) {
                    setDialog(() => problem = 'Giá trị bí ẩn quá gần giá trị ban đầu của mô phỏng (${plainNumber(f.start)}), học sinh sẽ thấy ngay đáp án.');
                    return;
                  }
                }
                entry.values
                  ..clear()
                  ..addAll(next);
                entry.challenge = secret ?? entry.challenge;
                Navigator.pop(context, true);
              },
              child: const Text('Lưu'),
            ),
          ],
        ),
      )),
    );
    if (saved == true) _changed(d);
  }

  /// Every version asks for the same number: the spread is only the solver's rounding.
  static bool _sameAnswer(Iterable<double> answers) {
    final low = answers.reduce((a, b) => a < b ? a : b), high = answers.reduce((a, b) => a > b ? a : b);
    return high - low <= 1e-3 * (low.abs() > high.abs() ? low.abs() : high.abs());
  }

  Widget _rangeRow(PersonalDraft d, BoundedParameter p, PersonalRange r, {bool mystery = false}) {
    Widget field(String label, double value, void Function(double) apply) {
      var raw = plainNumber(value);
      void commit() {
        final v = readNumber(raw);
        if (v == null || v == value) return;
        apply(v);
        _changed(d);
      }

      return Expanded(
        child: TextFormField(
          key: ValueKey('${p.name}-$label-$value'),
          initialValue: raw,
          keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
          decoration: InputDecoration(labelText: label, isDense: true),
          onChanged: (text) => raw = text,
          onFieldSubmitted: (_) => commit(),
          // the next tap is often on "Tính & kiểm tra đáp án": a number typed just before it counts
          onTapOutside: (_) {
            FocusManager.instance.primaryFocus?.unfocus();
            commit();
          },
        ),
      );
    }
    return Container(
      margin: const EdgeInsets.only(top: 10),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: mystery ? const Color(0xFFFDF3E1) : null,
        border: Border.all(color: mystery ? const Color(0xFFE8A33D) : context.palette.line),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('${mystery ? 'Giá trị bí ẩn · ' : ''}${p.label}${p.unit.isEmpty ? '' : ' (${p.unit})'}', style: const TextStyle(fontWeight: FontWeight.w600)),
        const SizedBox(height: 6),
        Row(children: [
          field('Từ', r.min, (v) => r.min = v),
          const SizedBox(width: 8),
          field('Đến', r.max, (v) => r.max = v),
          const SizedBox(width: 8),
          field('Bước', r.step, (v) => r.step = v > 0 ? v : r.step),
        ]),
        const SizedBox(height: 4),
        Text('Giới hạn mô phỏng ${plainNumber(p.min)}–${plainNumber(p.max)}${mystery ? ' · vùng khoá ±${plainNumber(double.parse(mysteryWindow(r).toStringAsPrecision(3)))}' : ''}',
            style: TextStyle(color: context.palette.muted, fontSize: 12)),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final d = widget.value;
    if (d == null) {
      final possible = widget.students.isNotEmpty && (widget.investigation ? _focus != null : _choosable.isNotEmpty);
      return Section(
        title: 'Mỗi học sinh một đề',
        icon: Icons.casino_outlined,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(
              widget.investigation
                  ? 'Mỗi em khảo sát với bối cảnh khác nhau và nhận một giá trị bí ẩn bị khoá trong mô phỏng — phải tìm ra quy luật mới đoán được kết quả.'
                  : 'Mỗi em nhận thông số khác nhau, mô phỏng chạy đúng số của em và đáp án được tính sẵn cho từng em.',
              style: TextStyle(color: p.muted, height: 1.4)),
          if (widget.students.isEmpty) Text('Chọn học sinh nhận bài trước.', style: TextStyle(color: p.muted, fontSize: 12)),
          if (!widget.investigation && _choosable.isEmpty)
            Text('Mô phỏng này không có thanh trượt thông số nên chưa tạo được đề riêng.', style: TextStyle(color: p.muted, fontSize: 12)),
          if (widget.investigation && _focus == null)
            Text('Chọn tham số khảo sát trước (mô phỏng cần có thanh trượt).', style: TextStyle(color: p.muted, fontSize: 12)),
          const SizedBox(height: 10),
          OutlinedButton.icon(onPressed: possible ? _enable : null, icon: const Icon(Icons.casino_outlined), label: const Text('Bật đề riêng')),
        ]),
      );
    }
    final focus = _focus;
    final byName = {for (final x in widget.parameters) x.name: x};
    final problem = d.gradingProblem;
    final solved = _answers != null && _answersKey == d.toJson().toString() ? _answers : null;
    final repeats = d.sharedVersions;
    return Section(
      title: 'Mỗi học sinh một đề · ${_ids.length} đề',
      icon: Icons.casino_outlined,
      trailing: TextButton(onPressed: () => widget.onChanged(null), child: const Text('Tắt')),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (widget.investigation && focus != null && d.challenge != null) ...[
          Text('Mỗi em được giao một giá trị bí ẩn của ${focus.label}. Mô phỏng khoá vùng quanh giá trị đó.', style: TextStyle(color: p.muted, fontSize: 12.5)),
          _rangeRow(d, focus, d.challenge!, mystery: true),
        ],
        const SizedBox(height: 12),
        Text('Chấm đáp số (thầy cô tự đặt)', style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 6),
        Row(children: [
          Expanded(
            child: TextField(
              controller: _tolerance,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'Đúng: lệch ≤ %', isDense: true),
              onChanged: (raw) {
                d.tolerancePercent = readPercent(raw);
                _changed(d);
              },
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: TextField(
              controller: _near,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'Gần đúng: ≤ %', isDense: true),
              onChanged: (raw) {
                d.nearPercent = readPercent(raw);
                _changed(d);
              },
            ),
          ),
        ]),
        const SizedBox(height: 4),
        Text('“Gần đúng” chỉ là gợi ý khi chấm, không tự cho điểm; đặt bằng sai số chấp nhận nếu không cần.',
            style: TextStyle(color: p.muted, fontSize: 12)),
        if (problem != null) Text(problem, style: TextStyle(color: p.danger, fontSize: 12.5)),
        const SizedBox(height: 12),
        Text(widget.investigation ? 'Bối cảnh khác nhau cho từng em (không bắt buộc, tối đa $_maxVaried)' : 'Thông số đổi theo từng em (tối đa $_maxVaried)',
            style: const TextStyle(fontWeight: FontWeight.w600)),
        const SizedBox(height: 6),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (final x in _choosable)
            FilterChip(
              label: Text('${x.label}${x.unit.isEmpty ? '' : ' (${x.unit})'}'),
              selected: d.varied.containsKey(x.name),
              onSelected: !d.varied.containsKey(x.name) && d.varied.length >= _maxVaried
                  ? null
                  : (on) {
                      if (on) {
                        d.varied[x.name] = defaultRange(x, minOptions: _ids.length);
                      } else {
                        d.varied.remove(x.name);
                      }
                      _redraw(d);
                    },
            ),
        ]),
        for (final e in d.varied.entries)
          if (byName[e.key] != null) _rangeRow(d, byName[e.key]!, e.value),
        const SizedBox(height: 12),
        Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
          OutlinedButton.icon(onPressed: () => _redraw(d), icon: const Icon(Icons.casino_outlined, size: 18), label: const Text('Bốc thăm lại')),
          FilledButton(
            onPressed: _checking || problem != null || (!widget.investigation && d.varied.isEmpty) ? null : () => _check(d),
            child: Text(_checking ? 'Đang giải ${_ids.length} đề…' : (solved != null ? '✓ Đã tính đáp án' : 'Tính & kiểm tra đáp án')),
          ),
        ]),
        const SizedBox(height: 6),
        Text(repeats > 0 ? '$repeats em đang trùng đề — chạm vào dòng để đổi hoặc bốc thăm lại.' : 'Không em nào trùng đề.',
            style: TextStyle(color: p.muted, fontSize: 12)),
        if (solved != null && solved.length > 1 && _sameAnswer(solved.values))
          Text('Mọi đề cho cùng một đáp án: thông số đang đổi không ảnh hưởng tới đại lượng cần đo. Hãy chọn thông số khác.',
              style: TextStyle(color: p.danger, fontSize: 12.5)),
        if (_error != null) Text(_error!, style: TextStyle(color: p.danger, fontSize: 12.5)),
        const SizedBox(height: 8),
        for (var i = 0; i < widget.students.length; i++)
          if (d.students[widget.students[i].$1] != null)
            _row(d, i, widget.students[i], byName, solved),
        const SizedBox(height: 6),
        Text('Học sinh chỉ thấy số của mình, không thấy đáp án. Đáp án được giải lại trên máy chủ khi giao bài.',
            style: TextStyle(color: p.muted, fontSize: 12)),
      ]),
    );
  }

  Widget _row(PersonalDraft d, int index, (int, String) student, Map<String, BoundedParameter> byName, Map<int, double>? solved) {
    final entry = d.students[student.$1]!;
    final parts = [
      for (final e in entry.values.entries) '${byName[e.key]?.label ?? e.key} ${plainNumber(e.value)}',
      if (entry.challenge != null) 'bí ẩn ${plainNumber(entry.challenge!)}',
    ];
    return ListTile(
      dense: true,
      contentPadding: EdgeInsets.zero,
      leading: Text('#${(index + 1).toString().padLeft(2, '0')}', style: TextStyle(fontWeight: FontWeight.w700, color: context.palette.accent)),
      title: Text(student.$2),
      subtitle: Text(parts.join(' · ')),
      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
        Text(solved?[student.$1] == null ? '—' : formatNumber(solved![student.$1]), style: const TextStyle(fontWeight: FontWeight.w700)),
        IconButton(
          tooltip: 'Bốc lại đề này',
          icon: const Icon(Icons.casino_outlined, size: 18),
          onPressed: () {
            final others = {for (final e in d.students.entries) if (e.key != student.$1) e.key: e.value};
            d.students = drawVersions(_ids, d, _focus?.start, keep: others);
            _changed(d);
          },
        ),
      ]),
      onTap: () => _editStudent(d, student.$1, student.$2),
    );
  }
}
