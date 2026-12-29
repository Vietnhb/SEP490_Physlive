import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/features/simulation/scene.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';

/// One run the student recorded: every slider value and what each solved quantity read at the end.
class LabTrial {
  LabTrial(this.settings, this.observations);
  final Map<String, double> settings;
  final Map<String, double> observations;

  static LabTrial? of(Object? raw) {
    final json = asJson(raw);
    Map<String, double> numbers(Object? value) => {
          for (final e in asJson(value).entries)
            if (asDouble(e.value) != null) e.key: asDouble(e.value)!,
        };
    final settings = numbers(json['settings']);
    return settings.isEmpty ? null : LabTrial(settings, numbers(json['observations']));
  }

  Json toJson() => {'settings': settings, 'observations': observations};
}

/// The runs of one assignment, counted and handed in the way the web does: an investigation counts different values of
/// one parameter, a free exploration different sets of slider values.
class LabNotebook {
  LabNotebook(this.assignment);
  final Assignment assignment;
  final List<LabTrial> trials = [];

  /// The server keeps at most 50 runs of one hand-in; a run lists at most eight readings.
  static const _maxTrials = 50, _maxReadings = 8;

  bool get exploration => assignment.activity == ActivityType.freeExploration;
  bool get used => exploration || assignment.activity == ActivityType.parameterInvestigation;

  static double _rounded(double value) => double.parse(value.toStringAsPrecision(8));

  SceneParameter? focus(SimulationScene scene) =>
      scene.parameters.where((x) => x.name == assignment.investigation?.parameterKey).firstOrNull ?? scene.parameters.firstOrNull;

  /// The quantity the teacher asked to watch, else one that tells the runs apart when they end.
  String? outcome(SimulationScene scene) {
    final asked = assignment.investigation?.outcomeSource?.replaceFirst(RegExp(r'^timeline\.'), '');
    if (asked != null && scene.fields.containsKey(asked)) return asked;
    return endQuantity(scene, [...scene.watched, ...scene.fields.keys]);
  }

  /// What a quantity is called: the teacher's own words for the one of the task, the player's for the others.
  String nameOf(String key, SimulationScene scene) {
    final investigation = assignment.investigation;
    final asked = investigation?.outcomeSource?.replaceFirst(RegExp(r'^timeline\.'), '') == key;
    final named = investigation?.outcomeLabel ?? '';
    return asked && named.isNotEmpty ? taskName(named) : scene.nameOf(key);
  }

  String _key(LabTrial trial, SimulationScene scene) {
    if (!exploration) return '${_rounded(trial.settings[focus(scene)?.name] ?? double.nan)}';
    final names = trial.settings.keys.toList()..sort();
    return names.map((name) => '$name=${_rounded(trial.settings[name]!)}').join('|');
  }

  /// The last run of each configuration, in the order they were first recorded.
  List<LabTrial> distinct(SimulationScene scene) {
    final watched = outcome(scene);
    final byKey = <String, LabTrial>{};
    for (final trial in trials) {
      if (!exploration && trial.observations[watched] == null) continue;
      byKey[_key(trial, scene)] = trial;
    }
    final all = byKey.values.toList();
    return all.length > _maxTrials ? all.sublist(all.length - _maxTrials) : all;
  }

  /// The run on screen; the scene always holds the values and the timeline of the same finished run.
  LabTrial? current(SimulationScene scene) {
    final frames = asJsonList(scene.timeline['frames']);
    if (frames.isEmpty || scene.values.isEmpty) return null;
    final end = asJson(frames.last['values']);
    final first = outcome(scene);
    final keys = {?first, ...scene.watched, ...scene.fields.keys};
    final readings = <String, double>{};
    for (final key in keys) {
      final value = asDouble(end[key]);
      if (value != null && value.isFinite && readings.length < _maxReadings) readings[key] = value;
    }
    return LabTrial(Map.of(scene.values), readings);
  }

  bool recorded(SimulationScene scene) {
    final now = current(scene);
    return now != null && trials.any((trial) => jsonEncode(trial.toJson()) == jsonEncode(now.toJson()));
  }

  /// What the hand-in carries, in the server's shape; empty for the other activities.
  Json payload(SimulationScene? scene) {
    if (!used || scene == null) return {};
    final list = distinct(scene);
    if (exploration) {
      return {
        'explorationTrials': [
          for (final trial in list)
            {
              'settings': [
                for (final p in scene.parameters)
                  if (trial.settings[p.name] != null)
                    {'key': p.name, 'label': p.label, 'value': _rounded(trial.settings[p.name]!), if (p.unit.isNotEmpty) 'unit': p.unit},
              ],
              'observations': [
                for (final e in trial.observations.entries)
                  {
                    'key': e.key,
                    'label': nameOf(e.key, scene),
                    'value': _rounded(e.value),
                    if ((scene.fields[e.key]?.unit ?? '').isNotEmpty) 'unit': scene.fields[e.key]!.unit,
                  },
              ],
            },
        ],
      };
    }
    final p = focus(scene), key = outcome(scene);
    if (p == null || key == null) return {};
    final field = scene.fields[key];
    return {
      'investigationTrials': [
        for (final trial in list)
          {
            'parameterValue': _rounded(trial.settings[p.name]!),
            'parameterLabel': p.label,
            if (p.unit.isNotEmpty) 'parameterUnit': p.unit,
            'outcomeValue': _rounded(trial.observations[key]!),
            'outcomeLabel': nameOf(key, scene),
            if ((field?.unit ?? '').isNotEmpty) 'outcomeUnit': field!.unit,
          },
      ],
    };
  }

  static String _storageKey(String user, String assignment) => 'physlive.labNotebook.$user.$assignment';

  /// Kept per account: students may share a device, and these runs are handed in with the work.
  Future<void> restore(String user) async {
    try {
      final raw = (await SharedPreferences.getInstance()).getString(_storageKey(user, assignment.id));
      if (raw == null) return;
      final saved = (jsonDecode(raw) as List).map(LabTrial.of).whereType<LabTrial>();
      trials.insertAll(0, saved);
    } catch (_) {
      // an unreadable notebook starts empty
    }
  }

  Future<void> save(String user) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_storageKey(user, assignment.id), jsonEncode([for (final trial in trials) trial.toJson()]));
  }
}

/// The student's lab notebook: the goal, the run on screen with a button that records it, and the recorded runs.
class LabNotebookCard extends StatelessWidget {
  const LabNotebookCard({required this.notebook, required this.scene, required this.onRecord, required this.onRemove, super.key});
  final LabNotebook notebook;
  final SimulationScene scene;
  final void Function(LabTrial trial) onRecord;
  final void Function(LabTrial trial) onRemove;

  /// Suggested, never required: fewer runs do not show a pattern.
  static const _goal = 3;

  String _setup(LabTrial trial) {
    final shown = notebook.exploration ? scene.parameters : [?notebook.focus(scene)];
    return shown
        .where((p) => trial.settings[p.name] != null)
        .map((p) => '${p.label} ${formatNumber(trial.settings[p.name])}${p.unit.isEmpty ? '' : '\u00a0${p.unit}'}')
        .join(' · ');
  }

  String _reading(LabTrial trial) {
    final key = notebook.outcome(scene);
    final field = scene.fields[key];
    return field == null ? '—' : '${notebook.nameOf(key!, scene)}: ${field.read(trial.observations[key])}';
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final now = notebook.current(scene);
    final count = notebook.distinct(scene).length;
    final recorded = notebook.recorded(scene);
    final what = notebook.exploration
        ? 'bộ thông số khác nhau'
        : 'giá trị khác nhau của ${inSentence(notebook.focus(scene)?.label ?? 'tham số')}';
    return Section(
      title: 'Sổ thí nghiệm',
      icon: Icons.menu_book_rounded,
      trailing: Pill('$count/$_goal lần thử', tone: count >= _goal ? Tone.success : Tone.warning),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(
            'Gợi ý: thử ít nhất $_goal $what, mỗi lần bấm “Ghi lại lần thử”. Các lần thử được gửi kèm bài nộp.',
            style: TextStyle(color: p.muted, height: 1.4)),
        const SizedBox(height: 12),
        if (now != null) ...[
          Text(_setup(now), style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 2),
          Text('${_reading(now)} lúc kết thúc', style: TextStyle(color: p.muted, fontSize: 13)),
          const SizedBox(height: 10),
          OutlinedButton.icon(
            onPressed: recorded ? null : () => onRecord(now),
            icon: const Icon(Icons.add_task_rounded),
            label: Text(recorded ? 'Đã ghi lần này' : 'Ghi lại lần thử'),
          ),
        ],
        for (final (index, trial) in notebook.trials.indexed) ...[
          Divider(height: 18, color: p.line),
          Row(children: [
            SizedBox(width: 26, child: Text('${index + 1}.', style: TextStyle(color: p.muted))),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(_setup(trial)),
                Text(_reading(trial), style: TextStyle(color: p.muted, fontSize: 13)),
              ]),
            ),
            IconButton(
              tooltip: 'Xoá lần thử ${index + 1}',
              onPressed: () => onRemove(trial),
              icon: Icon(Icons.close_rounded, size: 20, color: p.muted),
            ),
          ]),
        ],
      ]),
    );
  }
}

/// The runs a hand-in carried, for the student's finished work and the teacher's grading sheet.
class HandedInTrials extends StatelessWidget {
  const HandedInTrials({required this.predictions, super.key});
  final Json predictions;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    String reading(Object? label, Object? value, Object? unit) =>
        '${asString(label) ?? ''}: ${formatNumber(asDouble(value), significant: 6)}${(asString(unit) ?? '').isEmpty ? '' : '\u00a0${prettyUnit('$unit')}'}';
    String readings(Object? list) => asJsonList(list).map((x) => reading(x['label'], x['value'], x['unit'])).join(' · ');
    final rows = [
      for (final t in asJsonList(predictions['investigationTrials']))
        (reading(t['parameterLabel'], t['parameterValue'], t['parameterUnit']), reading(t['outcomeLabel'], t['outcomeValue'], t['outcomeUnit'])),
      for (final t in asJsonList(predictions['explorationTrials'])) (readings(t['settings']), readings(t['observations'])),
    ];
    if (rows.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Các lần thử (${rows.length})', style: TextStyle(color: p.muted, fontSize: 12)),
        for (final (index, row) in rows.indexed)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text.rich(TextSpan(children: [
              TextSpan(text: '${index + 1}. ${row.$1}'),
              if (row.$2.isNotEmpty) TextSpan(text: '\n${row.$2}', style: TextStyle(color: p.muted, fontSize: 13)),
            ], style: const TextStyle(height: 1.4))),
          ),
      ]),
    );
  }
}
