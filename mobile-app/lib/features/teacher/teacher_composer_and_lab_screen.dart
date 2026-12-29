import 'dart:async';

import 'package:flutter/material.dart';
import 'package:physlive_mobile/ui/web_feature.dart';

import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';
import 'package:physlive_mobile/features/account/account_screens.dart';
import 'package:physlive_mobile/features/simulation/scene.dart';
import 'package:physlive_mobile/features/teacher/personal_versions.dart';

/// MTeacherComposer — Giao bài mô phỏng mới (POST /assignments).
class TeacherComposerScreen extends StatefulWidget {
  const TeacherComposerScreen({
    super.key,
    this.initialClass,
    this.duplicateFrom,
  });
  final TeacherClass? initialClass;
  final Assignment? duplicateFrom;

  @override
  State<TeacherComposerScreen> createState() => _TeacherComposerScreenState();
}

class _ComposerSource {
  _ComposerSource(this.simulations, this.classes);
  final List<LibraryItem> simulations;
  final List<TeacherClass> classes;
}

class _TeacherComposerScreenState extends State<TeacherComposerScreen> {
  final _title = TextEditingController();
  final _prompt = TextEditingController();
  final _note = TextEditingController();
  final _maxScore = TextEditingController(text: '10');

  LibraryItem? _selectedSim;
  TeacherClass? _selectedClass;
  bool _allStudents = true;
  final Set<int> _selectedStudentIds = {};
  DateTime? _dueAt;
  bool _allowLate = true;
  bool _busy = false;
  bool _prefilled = false;
  String? _error;

  // the kind of activity, read from the chosen simulation: what a measurement samples, what an investigation varies
  String _activity = 'PREDICT_OBSERVE_EXPLAIN';
  SimulationScene? _scene;
  String? _sceneFor;
  bool _sceneLoading = false;
  String? _sceneError;
  String? _seriesSource;
  String? _paramKey;
  String? _outcomeSource;
  final _sampleTime = TextEditingController();
  final _measureTolerance = TextEditingController(text: '0,1');
  PersonalDraft? _personal;

  static const _activities = {
    'PREDICT_OBSERVE_EXPLAIN': 'Dự đoán – giải thích',
    'MEASUREMENT': 'Đo đại lượng',
    'PARAMETER_INVESTIGATION': 'Khảo sát tham số',
    'FREE_EXPLORATION': 'Khám phá tự do',
  };

  /// What a measurement can sample: the run's values, the ones that change over time first.
  List<(String, String, String)> get _series {
    final scene = _scene;
    if (scene == null) return const [];
    final frames = asJsonList(scene.timeline['frames']);
    final first = frames.isEmpty ? const <String, dynamic>{} : asJson(frames.first['values']);
    bool varies(String key) => frames.any((f) => asJson(f['values'])[key] != first[key]);
    final meta = asJson(scene.spec['solverFieldMeta']);
    final keys = scene.fields.keys.toList()..sort((a, b) => (varies(b) ? 1 : 0) - (varies(a) ? 1 : 0));
    return [
      for (final key in keys)
        (
          'timeline.$key',
          [scene.labelOf(key), if ((asString(asJson(meta[key])['participantLabel']) ?? '').isNotEmpty) asString(asJson(meta[key])['participantLabel'])!].join(' · '),
          scene.fields[key]!.unit,
        ),
    ];
  }

  List<BoundedParameter> get _sliders => _scene == null ? const [] : BoundedParameter.of(_scene!);

  Future<void> _loadScene(LibraryItem? item) async {
    final id = item?.simulationId;
    if (id == null || id.isEmpty || id == _sceneFor) return;
    setState(() {
      _sceneFor = id;
      _scene = null;
      _sceneError = null;
      _sceneLoading = true;
      _personal = null;
    });
    try {
      final data = asJson(await SessionScope.api(context).get('/simulations/$id', timeout: const Duration(seconds: 30)));
      final raw = data['rawResult'] ?? data['result'];
      if (!mounted || _sceneFor != id) return;
      setState(() {
        if (SimulationScene.hasScene(raw)) {
          _scene = SimulationScene(asJson(raw));
          final series = _series;
          _seriesSource = series.isEmpty ? null : series.first.$1;
          final end = endQuantity(_scene!, [for (final item in series) item.$1.replaceFirst('timeline.', '')]);
          _outcomeSource = end == null ? null : 'timeline.$end';
          _paramKey = _sliders.isEmpty ? null : _sliders.first.name;
          // half way: at the last instant many answers are zero
          _sampleTime.text = plainNumber(double.parse((_scene!.duration / 2).toStringAsPrecision(2)));
        } else {
          _sceneError = 'Mô phỏng này dùng bản lưu cũ, chỉ giao được dạng Dự đoán – giải thích hoặc Khám phá tự do.';
        }
      });
    } catch (error) {
      if (mounted && _sceneFor == id) setState(() => _sceneError = errorText(error));
    } finally {
      if (mounted && _sceneFor == id) setState(() => _sceneLoading = false);
    }
  }

  /// The task exactly as it is sent, shared by the submit and the per-student answer check.
  Json get _questions {
    final series = _series;
    String labelOf(String? source) => series.where((x) => x.$1 == source).map((x) => x.$2).firstOrNull ?? (source ?? '');
    final param = _sliders.where((x) => x.name == _paramKey).firstOrNull;
    return {
      'activityType': _activity,
      'prompt': _prompt.text.trim().isEmpty ? _defaultPrompt : _prompt.text.trim(),
      if (_activity == 'MEASUREMENT')
        'measurement': {
          'seriesSource': _seriesSource,
          'seriesLabel': labelOf(_seriesSource),
          'unit': series.where((x) => x.$1 == _seriesSource).map((x) => x.$3).firstOrNull ?? '',
          'sampleTime': readNumber(_sampleTime.text),
          'tolerance': readNumber(_measureTolerance.text),
        },
      if (_activity == 'PARAMETER_INVESTIGATION')
        'investigation': {
          'parameterKey': _paramKey,
          'parameterLabel': param?.label ?? _paramKey,
          'outcomeSource': ?_outcomeSource,
          'outcomeLabel': ?(_outcomeSource == null ? null : labelOf(_outcomeSource)),
        },
    };
  }

  String get _defaultPrompt => switch (_activity) {
        'MEASUREMENT' => 'Đọc giá trị của đại lượng tại thời điểm đã cho và ghi kết quả đo.',
        'PARAMETER_INVESTIGATION' => 'Thay đổi tham số, ghi lại kết quả và rút ra quy luật.',
        'FREE_EXPLORATION' => 'Khám phá mô phỏng và ghi lại điều em quan sát được.',
        _ => 'Quan sát mô phỏng, đưa ra dự đoán và giải thích hiện tượng vật lý.',
      };

  List<(int, String)> _recipients(TeacherClass cls) {
    final list = [
      for (final s in cls.students)
        if (asInt(s['id']) != null && (_allStudents || _selectedStudentIds.contains(asInt(s['id']))))
          (asInt(s['id'])!, asString(s['fullName']) ?? 'Học sinh'),
    ]..sort((a, b) => a.$1.compareTo(b.$1));
    return list;
  }

  @override
  void initState() {
    super.initState();
    final src = widget.duplicateFrom;
    if (src != null) {
      final copyTitle = src.title.startsWith('[Bản sao] ')
          ? src.title
          : '[Bản sao] ${src.title}';
      _title.text = copyTitle.length > 160
          ? copyTitle.substring(0, 160)
          : copyTitle;
      _prompt.text = src.prompt;
      _note.text = src.description ?? '';
      _maxScore.text = plainNumber(src.maxScore);
      _allowLate = src.allowLateSubmission;
    }
  }

  @override
  void dispose() {
    _title.dispose();
    _prompt.dispose();
    _note.dispose();
    _maxScore.dispose();
    _sampleTime.dispose();
    _measureTolerance.dispose();
    super.dispose();
  }

  Future<_ComposerSource> _load() async {
    final api = SessionScope.api(context);
    final results = await Future.wait([
      api.get('/library/mine').then<Object?>((v) => v, onError: (_) => null),
      api.get('/library').then<Object?>((v) => v, onError: (_) => null),
      api
          .get('/library/community')
          .then<Object?>((v) => v, onError: (_) => null),
      api
          .get('/assignments/mine/teacher/classes')
          .then<Object?>((v) => v, onError: (_) => null),
    ]);
    final seen = <String>{};
    final sims = <LibraryItem>[];
    for (var i = 0; i < 3; i++) {
      for (final raw in asJsonList(results[i])) {
        final item = LibraryItem(raw);
        if (item.id.isNotEmpty && seen.add(item.id)) sims.add(item);
      }
    }
    final classes = asJsonList(results[3]).map(TeacherClass.new).toList()
      ..sort((a, b) => a.name.compareTo(b.name));

    // a reload (a live update from the server) brings new objects: keep the choices by id, or the dropdowns lose them
    if (_selectedSim != null) _selectedSim = sims.where((s) => s.id == _selectedSim!.id).firstOrNull ?? _selectedSim;
    if (_selectedClass != null) _selectedClass = classes.where((c) => c.id == _selectedClass!.id).firstOrNull ?? _selectedClass;

    final src = widget.duplicateFrom;
    if (!_prefilled) {
      _prefilled = true;
      if (_selectedSim == null && sims.isNotEmpty) {
        _selectedSim = src?.libraryItemId == null
            ? sims.first
            : sims.firstWhere(
                (s) => s.id == src!.libraryItemId,
                orElse: () => sims.first,
              );
        if (_title.text.isEmpty) _title.text = _selectedSim!.title;
      }
      if (_selectedClass == null && classes.isNotEmpty) {
        final targetClassId = widget.initialClass?.id ?? src?.classId;
        _selectedClass = targetClassId == null
            ? classes.first
            : classes.firstWhere(
                (c) => c.id == targetClassId,
                orElse: () => classes.first,
              );
      }
      if (src != null && _selectedClass != null && src.studentIds.isNotEmpty) {
        final classStudentIds = _selectedClass!.students
            .map((s) => asInt(s['id']))
            .whereType<int>()
            .toSet();
        if (src.studentIds.length < classStudentIds.length) {
          _allStudents = false;
          _selectedStudentIds
            ..clear()
            ..addAll(src.studentIds.where(classStudentIds.contains));
        }
      }
    }
    if (_selectedSim != null) WidgetsBinding.instance.addPostFrameCallback((_) => unawaited(_loadScene(_selectedSim)));
    return _ComposerSource(sims, classes);
  }

  Future<void> _pickDueDate() async {
    final now = DateTime.now();
    final date = await showDatePicker(
      context: context,
      initialDate: _dueAt ?? now.add(const Duration(days: 3)),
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

  Future<void> _submit() async {
    final sim = _selectedSim;
    final cls = _selectedClass;
    if (sim == null) {
      setState(() => _error = 'Chọn một mô phỏng để giao bài.');
      return;
    }
    if (cls == null) {
      setState(() => _error = 'Chọn lớp nhận bài.');
      return;
    }
    final title = _title.text.trim().isEmpty ? sim.title : _title.text.trim();
    final studentIds = _allStudents
        ? cls.students.map((s) => asInt(s['id'])).whereType<int>().toList()
        : _selectedStudentIds.toList();
    if (studentIds.isEmpty) {
      setState(() => _error = 'Chọn ít nhất một học sinh nhận bài.');
      return;
    }
    if ((readNumber(_maxScore.text) ?? 0) <= 0) {
      setState(() => _error = 'Thang điểm phải là số lớn hơn 0.');
      return;
    }
    if (_activity == 'MEASUREMENT' || _activity == 'PARAMETER_INVESTIGATION') {
      if (_scene == null) {
        setState(() => _error = _sceneError ?? 'Mô phỏng chưa tải xong.');
        return;
      }
      final q = _questions;
      if (_activity == 'MEASUREMENT') {
        final m = asJson(q['measurement']);
        final at = asDouble(m['sampleTime']);
        final tol = asDouble(m['tolerance']);
        if (m['seriesSource'] == null || at == null || at < 0 || at > _scene!.duration + 1e-9 || tol == null || tol < 0) {
          setState(() => _error = 'Bài đo cần chọn đại lượng, thời điểm trong 0–${plainNumber(double.parse(_scene!.duration.toStringAsFixed(3)))} s và sai số không âm.');
          return;
        }
      } else if (_paramKey == null) {
        setState(() => _error = 'Bài khảo sát cần chọn tham số thay đổi.');
        return;
      }
      final problem = _personal?.gradingProblem;
      if (problem != null) {
        setState(() => _error = 'Chưa giao được (Mỗi học sinh một đề): $problem');
        return;
      }
    }

    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await SessionScope.api(context).postOnce('/assignments', {
        'libraryItemId': sim.id,
        'classId': cls.id,
        'title': title,
        'description': _note.text.trim().isEmpty ? null : _note.text.trim(),
        'questions': _questions,
        if (_personal != null) 'personalization': _personal!.toJson(),
        'studentIds': studentIds,
        if (_dueAt != null) 'dueAt': _dueAt!.toUtc().toIso8601String(),
        'maxScore': readNumber(_maxScore.text),
        'autoGrade': false,
        'allowLateSubmission': _allowLate,
        // a version for everyone in the class is solved before the answer comes
      }, const Duration(seconds: 90));
      if (!mounted) return;
      showMessage(context, 'Đã giao bài cho lớp ${cls.name}.');
      Navigator.of(context).pop(true);
    } catch (error) {
      if (mounted) setState(() => _error = errorText(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _seriesDropdown(Palette p, String label, String? value, ValueChanged<String?> changed) => DropdownButtonFormField<String>(
        initialValue: value,
        isExpanded: true,
        borderRadius: BorderRadius.circular(14),
        dropdownColor: p.surface,
        menuMaxHeight: 320,
        decoration: InputDecoration(labelText: label),
        items: [
          for (final s in _series)
            DropdownMenuItem(value: s.$1, child: Text('${s.$2}${s.$3.isEmpty ? '' : ' (${s.$3})'}', maxLines: 1, overflow: TextOverflow.ellipsis)),
        ],
        onChanged: _busy ? null : changed,
      );

  List<Widget> _measurementFields(Palette p) => [
        _seriesDropdown(p, 'Đại lượng cần đo', _seriesSource, (v) => setState(() {
              _seriesSource = v;
              _personal = null;
            })),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(
            child: TextField(
              controller: _sampleTime,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: InputDecoration(labelText: 'Thời điểm đo (s)', helperText: 'Từ 0 đến ${plainNumber(double.parse(_scene!.duration.toStringAsFixed(3)))} s'),
              onChanged: (_) => setState(() {}),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: TextField(
              controller: _measureTolerance,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'Sai số chấp nhận', helperText: 'Cùng đơn vị đại lượng đo'),
            ),
          ),
        ]),
      ];

  List<Widget> _investigationFields(Palette p) => [
        DropdownButtonFormField<String>(
          initialValue: _paramKey,
          isExpanded: true,
          borderRadius: BorderRadius.circular(14),
          dropdownColor: p.surface,
          decoration: const InputDecoration(labelText: 'Tham số học sinh thay đổi'),
          items: [
            for (final s in _sliders)
              DropdownMenuItem(value: s.name, child: Text('${s.label}${s.unit.isEmpty ? '' : ' (${s.unit})'}', maxLines: 1, overflow: TextOverflow.ellipsis)),
          ],
          onChanged: _busy
              ? null
              : (v) => setState(() {
                    _paramKey = v;
                    _personal = null;
                  }),
        ),
        const SizedBox(height: 12),
        _seriesDropdown(p, 'Đại lượng cần quan sát', _outcomeSource, (v) => setState(() {
              _outcomeSource = v;
              _personal = null;
            })),
      ];

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Scaffold(
      appBar: const RoleTopBar(subtitle: 'Giảng dạy', showBack: true),
      body: Loader<_ComposerSource>(
        load: _load,
        builder: (context, data, reload) {
          if (data.simulations.isEmpty || data.classes.isEmpty) {
            return EmptyState(
              art: Art.assign,
              title: data.classes.isEmpty
                  ? 'Chưa có lớp phụ trách'
                  : 'Chưa có mô phỏng để giao',
              message: data.classes.isEmpty
                  ? 'Bạn cần được phân công ít nhất một lớp trước khi giao bài.'
                  : 'Hãy tạo hoặc lưu một mô phỏng vào thư viện trước.',
            );
          }

          final cls = _selectedClass ?? data.classes.first;
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 18, 16, 32),
            children: [
              Text(
                'Giao bài mô phỏng',
                style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                  fontSize: 22,
                  fontWeight: FontWeight.w800,
                  color: p.brand,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                'Nội dung, lớp nhận bài và hạn nộp.',
                style: TextStyle(color: p.muted, fontSize: 13),
              ),
              const SizedBox(height: 16),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      DropdownButtonFormField<LibraryItem>(
                        initialValue: _selectedSim,
                        isExpanded: true,
                        borderRadius: BorderRadius.circular(14),
                        dropdownColor: p.surface,
                        elevation: 4,
                        menuMaxHeight: 320,
                        decoration: const InputDecoration(
                          labelText: 'Mô phỏng dùng cho bài',
                        ),
                        items: [
                          for (final s in data.simulations)
                            DropdownMenuItem(
                              value: s,
                              child: Text(
                                s.title,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                        ],
                        onChanged: _busy
                            ? null
                            : (v) {
                                setState(() {
                                  _selectedSim = v;
                                  if (v != null && _title.text.trim().isEmpty) {
                                    _title.text = v.title;
                                  }
                                });
                                unawaited(_loadScene(v));
                              },
                      ),
                      const SizedBox(height: 14),
                      TextField(
                        controller: _title,
                        enabled: !_busy,
                        decoration: const InputDecoration(
                          labelText: 'Tiêu đề bài tập',
                        ),
                      ),
                      const SizedBox(height: 14),
                      DropdownButtonFormField<String>(
                        initialValue: _activity,
                        isExpanded: true,
                        borderRadius: BorderRadius.circular(14),
                        dropdownColor: p.surface,
                        decoration: const InputDecoration(labelText: 'Hình thức hoạt động'),
                        items: [
                          for (final e in _activities.entries)
                            DropdownMenuItem(value: e.key, child: Text(e.value)),
                        ],
                        onChanged: _busy
                            ? null
                            : (v) => setState(() {
                                  _activity = v ?? _activity;
                                  _personal = null;
                                }),
                      ),
                      if (_activity == 'MEASUREMENT' || _activity == 'PARAMETER_INVESTIGATION') ...[
                        const SizedBox(height: 12),
                        if (_sceneLoading) const LinearProgressIndicator(),
                        if (_sceneError != null) Text(_sceneError!, style: TextStyle(color: p.danger, fontSize: 12.5)),
                        if (_scene != null && _activity == 'MEASUREMENT') ..._measurementFields(p),
                        if (_scene != null && _activity == 'PARAMETER_INVESTIGATION') ..._investigationFields(p),
                      ],
                      const SizedBox(height: 14),
                      DropdownButtonFormField<TeacherClass>(
                        initialValue: cls,
                        isExpanded: true,
                        borderRadius: BorderRadius.circular(14),
                        dropdownColor: p.surface,
                        elevation: 4,
                        menuMaxHeight: 320,
                        decoration: const InputDecoration(
                          labelText: 'Lớp nhận bài',
                        ),
                        items: [
                          for (final c in data.classes)
                            DropdownMenuItem(
                              value: c,
                              child: Text(
                                '${c.name} (${c.students.length} học sinh)',
                              ),
                            ),
                        ],
                        onChanged: _busy
                            ? null
                            : (v) {
                                setState(() {
                                  _selectedClass = v;
                                  _selectedStudentIds.clear();
                                  _personal = null;
                                });
                              },
                      ),
                      const SizedBox(height: 14),
                      DropdownButtonFormField<bool>(
                        isExpanded: true,
                        initialValue: _allStudents,
                        borderRadius: BorderRadius.circular(14),
                        dropdownColor: p.surface,
                        elevation: 4,
                        decoration: const InputDecoration(
                          labelText: 'Học sinh nhận bài',
                        ),
                        items: const [
                          DropdownMenuItem(
                            value: true,
                            child: Text('Tất cả học sinh trong lớp'),
                          ),
                          DropdownMenuItem(
                            value: false,
                            child: Text('Chọn học sinh cụ thể'),
                          ),
                        ],
                        onChanged: _busy
                            ? null
                            : (v) => setState(() => _allStudents = v ?? true),
                      ),
                      if (!_allStudents) ...[
                        const SizedBox(height: 10),
                        Container(
                          constraints: const BoxConstraints(maxHeight: 200),
                          decoration: BoxDecoration(
                            border: Border.all(color: p.line),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: ListView(
                            shrinkWrap: true,
                            children: [
                              for (final s in cls.students)
                                CheckboxListTile(
                                  dense: true,
                                  value: _selectedStudentIds.contains(
                                    asInt(s['id']),
                                  ),
                                  title: Text(
                                    asString(s['fullName']) ?? 'Học sinh',
                                  ),
                                  onChanged: _busy
                                      ? null
                                      : (checked) {
                                          final id = asInt(s['id']);
                                          if (id == null) return;
                                          setState(() {
                                            if (checked == true) {
                                              _selectedStudentIds.add(id);
                                            } else {
                                              _selectedStudentIds.remove(id);
                                            }
                                          });
                                        },
                                ),
                            ],
                          ),
                        ),
                      ],
                      const SizedBox(height: 14),
                      InkWell(
                        onTap: _busy ? null : _pickDueDate,
                        borderRadius: BorderRadius.circular(12),
                        child: InputDecorator(
                          decoration: const InputDecoration(
                            labelText: 'Hạn nộp',
                            suffixIcon: Icon(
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
                      const SizedBox(height: 10),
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
                      const SizedBox(height: 10),
                      TextField(
                        controller: _prompt,
                        enabled: !_busy,
                        minLines: 2,
                        maxLines: 4,
                        decoration: const InputDecoration(
                          labelText: 'Câu hỏi / Yêu cầu thực hành',
                          hintText:
                              'Ví dụ: Dự đoán quãng đường vật đi được trước khi chạy mô phỏng...',
                        ),
                      ),
                      const SizedBox(height: 14),
                      TextField(
                        controller: _note,
                        enabled: !_busy,
                        minLines: 2,
                        maxLines: 4,
                        decoration: const InputDecoration(
                          labelText: 'Lời dặn thêm',
                          hintText: 'Không bắt buộc',
                        ),
                      ),
                      if (_scene != null && _selectedSim != null && (_activity == 'MEASUREMENT' || _activity == 'PARAMETER_INVESTIGATION')) ...[
                        const SizedBox(height: 14),
                        PersonalVersionsCard(
                          libraryItemId: _selectedSim!.id,
                          investigation: _activity == 'PARAMETER_INVESTIGATION',
                          parameters: _sliders,
                          focusKey: _activity == 'PARAMETER_INVESTIGATION' ? _paramKey : null,
                          questions: _questions,
                          students: _recipients(cls),
                          value: _personal,
                          onChanged: (d) => setState(() => _personal = d),
                        ),
                      ],
                      if (_error != null) ...[
                        const SizedBox(height: 12),
                        Text(
                          _error!,
                          style: TextStyle(color: p.danger, fontSize: 13),
                        ),
                      ],
                      const SizedBox(height: 18),
                      FilledButton(
                        onPressed: _busy ? null : _submit,
                        child: _busy
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2.4,
                                ),
                              )
                            : const Text('Giao bài ngay'),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

/// MTeacherLab + MTeacherConfirm + MTeacherSimulation — Tạo mô phỏng vật lý 3 bước.
class TeacherLabScreen extends StatelessWidget {
  const TeacherLabScreen({super.key});
  @override
  Widget build(BuildContext context) => const WebFeatureScreen(
    title: 'Tạo và chỉnh sửa mô phỏng',
    route: '/workspace',
  );
}
