import 'package:flutter/material.dart';
import 'package:physlive_mobile/ui/web_feature.dart';

import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';
import 'package:physlive_mobile/features/account/account_screens.dart';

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
      _maxScore.text = formatScore(src.maxScore);
      _allowLate = src.allowLateSubmission;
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

    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await SessionScope.api(context).post('/assignments', {
        'libraryItemId': sim.id,
        'classId': cls.id,
        'title': title,
        'description': _note.text.trim().isEmpty ? null : _note.text.trim(),
        'questions': {
          'activityType': 'PREDICT_OBSERVE_EXPLAIN',
          'prompt': _prompt.text.trim().isEmpty
              ? 'Quan sát mô phỏng, đưa ra dự đoán và giải thích hiện tượng vật lý.'
              : _prompt.text.trim(),
        },
        'studentIds': studentIds,
        if (_dueAt != null) 'dueAt': _dueAt!.toUtc().toIso8601String(),
        'maxScore': double.tryParse(_maxScore.text.trim()) ?? 10,
        'autoGrade': false,
        'allowLateSubmission': _allowLate,
      });
      if (!mounted) return;
      showMessage(context, 'Đã giao bài cho lớp ${cls.name}.');
      Navigator.of(context).pop(true);
    } catch (error) {
      if (mounted) setState(() => _error = errorText(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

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
                                  if (v != null && _title.text.trim().isEmpty)
                                    _title.text = v.title;
                                });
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
                                });
                              },
                      ),
                      const SizedBox(height: 14),
                      DropdownButtonFormField<bool>(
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
