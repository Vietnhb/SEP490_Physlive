import 'package:flutter/material.dart';
import 'package:physlive_mobile/features/school/class_promotion_screen.dart';

import 'package:physlive_mobile/core/input_rules.dart';
import 'package:physlive_mobile/core/api.dart';
import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';
import 'package:physlive_mobile/features/account/account_screens.dart';
import 'package:physlive_mobile/features/simulation/export.dart';

/// MSchoolClasses — Quản lý lớp học (KPI, tìm kiếm, tạo lớp, chỉnh sửa, sĩ số theo khối).
class SchoolClassesScreen extends StatefulWidget {
  const SchoolClassesScreen({super.key});

  @override
  State<SchoolClassesScreen> createState() => _SchoolClassesScreenState();
}

class _SchoolClassesScreenState extends State<SchoolClassesScreen> {
  int? _grade;
  String _query = '';
  bool _includeArchived = false;
  int _reload = 0;

  Future<List<Json>> _load() async {
    final schoolId = SessionScope.read(context).user?.schoolId;
    if (schoolId == null) throw ApiException('Tài khoản chưa gắn với trường nào.');
    final items = asJsonList(await SessionScope.api(context).get(
      '/schools/$schoolId/classes',
      query: {'includeInactive': '$_includeArchived'},
    ))
      ..sort((a, b) {
      final activeCmp = (b['active'] != false ? 1 : 0).compareTo(a['active'] != false ? 1 : 0);
      if (activeCmp != 0) return activeCmp;
      final g = (asInt(a['gradeLevel']) ?? 0).compareTo(asInt(b['gradeLevel']) ?? 0);
      return g != 0 ? g : (asString(a['name']) ?? '').compareTo(asString(b['name']) ?? '');
    });
    return items;
  }

  Future<void> _archive(Json c) async {
    final schoolId = SessionScope.read(context).user?.schoolId;
    if (schoolId == null || c['active'] == false) return;
    final name = asString(c['name']) ?? 'lớp';
    try {
      final path = '/schools/$schoolId/classes/${c['id']}';
      final check = asJson(await SessionScope.api(context).get('$path/closing-check'));
      if (!mounted) return;
      if ((asInt(check['pending']) ?? 0) > 0) {
        showMessage(context, 'Còn ${check['pending']} bài nộp chưa xác nhận điểm. Giáo viên cần chấm xong trước khi kết thúc lớp.', error: true);
        return;
      }
      final ok = await confirm(
        context,
        title: 'Kết thúc lớp $name?',
        message: 'Phân công giáo viên và xếp lớp học sinh sẽ kết thúc, ${check['openWork']} bài tập đang mở được đóng lại. Danh sách, bài tập và bảng điểm vẫn được lưu để tra cứu, nhưng lớp không mở lại được.',
        action: 'Kết thúc lớp',
      );
      if (!ok || !mounted) return;
      await SessionScope.api(context).delete(path);
      if (!mounted) return;
      showMessage(context, 'Đã kết thúc lớp $name.');
      setState(() => _reload++);
    } catch (error) {
      if (mounted) showMessage(context, errorText(error), error: true);
    }
  }

  Future<void> _promote(Json c) async {
    final schoolId = SessionScope.read(context).user?.schoolId;
    if (schoolId == null) return;
    if (c['nextClassId'] != null) {
      return _openDetail({'id': c['nextClassId'], 'name': c['nextClassName']});
    }
    final path = '/schools/$schoolId/classes/${c['id']}/promotion';
    try {
      final preview = asJson(await SessionScope.api(context).get(path));
      if (!mounted) return;
      final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(
        builder: (_) => ClassPromotionScreen(source: c, preview: preview, path: path),
      ));
      if (mounted && changed == true) {
        showMessage(context, 'Đã lên lớp thành công.');
        setState(() => _reload++);
      }
    } catch (error) {
      if (mounted) showMessage(context, errorText(error), error: true);
    }
  }

  Future<void> _openForm([Json? existing]) async {
    final changed = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => SchoolClassFormScreen(existing: existing)),
    );
    if (changed == true && mounted) setState(() => _reload++);
  }

  Future<void> _openDetail(Json c) async {
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => SchoolClassDetailScreen(
          classId: asString(c['id']) ?? '',
          className: asString(c['name']) ?? 'Lớp',
        ),
      ),
    );
    if (mounted) setState(() => _reload++);
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Scaffold(
      appBar: const RoleTopBar(subtitle: 'Quản lý trường'),
      body: Loader<List<Json>>(
        load: _load,
        reloadKey: _reload,
        skeleton: const SkeletonList(withStats: true),
        builder: (context, items, reload) {
          final grades = <int>{for (final c in items) if (asInt(c['gradeLevel']) != null) asInt(c['gradeLevel'])!}.toList()..sort();
          final students = items.fold<int>(0, (sum, c) => sum + (asInt(c['studentCount']) ?? 0));
          final noTeacher = items.where((c) => (asInt(c['teacherCount']) ?? 0) == 0).toList();
          final query = _query.folded;
          final shown = items
              .where((c) => _grade == null || asInt(c['gradeLevel']) == _grade)
              .where((c) => query.isEmpty ||
                  '${asString(c['name']) ?? ''} ${(c['teacherNames'] as List?)?.join(' ') ?? ''}'.folded.contains(query))
              .toList();

          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 28), children: [
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Quản lý lớp học',
                          style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                            fontSize: 22,
                            fontWeight: FontWeight.w800,
                            color: p.brand,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text('Lớp học, giáo viên và học sinh trong trường.', style: TextStyle(color: p.muted, fontSize: 13)),
                      ],
                    ),
                  ),
                  const SizedBox(width: 10),
                  const SizedBox(width: 68, height: 54, child: ArtImage(Art.classes)),
                ],
              ),
              const SizedBox(height: 14),
              Pair(
                StatTile(
                  label: 'Lớp hoạt động',
                  value: '${items.length}',
                  detail: '${groupDigits(students)} học sinh',
                  icon: Icons.class_rounded,
                  tint: p.violet,
                ),
                StatTile(
                  label: 'Chưa có giáo viên',
                  value: '${noTeacher.length}',
                  detail: noTeacher.isEmpty ? 'Đã phân công đủ' : 'Lớp ${asString(noTeacher.first['name']) ?? ''}',
                  icon: Icons.person_search_rounded,
                  tint: noTeacher.isNotEmpty ? p.rose : p.green,
                ),
              ),
              const SizedBox(height: 14),
              SearchBox(hint: 'Tìm lớp hoặc giáo viên...', onChanged: (v) => setState(() => _query = v)),
              const SizedBox(height: 10),
              ChoiceRow<bool>(
                selected: _includeArchived,
                onSelected: (v) => setState(() {
                  _includeArchived = v;
                  _reload++;
                }),
                options: const [
                  (false, 'Đang hoạt động', null),
                  (true, 'Gồm lớp đã kết thúc', null),
                ],
              ),
              if (grades.length > 1) ...[
                const SizedBox(height: 8),
                ChoiceRow<int?>(
                  selected: _grade,
                  onSelected: (g) => setState(() => _grade = g),
                  options: [
                    (null, 'Tất cả khối', items.length),
                    for (final g in grades) (g, 'Khối $g', items.where((c) => asInt(c['gradeLevel']) == g).length),
                  ],
                ),
              ],
              const SizedBox(height: 12),
              FilledButton.icon(
                onPressed: _openForm,
                icon: const Icon(Icons.add_rounded, size: 18),
                label: const Text('Tạo lớp học'),
              ),
              const SizedBox(height: 12),
              if (shown.isEmpty)
                EmptyState(
                  art: Art.classes,
                  title: _query.isEmpty ? 'Trường chưa có lớp nào' : 'Không tìm thấy lớp phù hợp',
                  message: _query.isEmpty ? 'Bấm “Tạo lớp học” để thêm lớp mới.' : null,
                )
              else
                for (final c in shown) ...[
                  _SchoolClassCard(
                    item: c,
                    onView: () => _openDetail(c),
                    onEdit: () => _openForm(c),
                    onArchive: () => _archive(c),
                    onPromote: () => _promote(c),
                  ),
                  const SizedBox(height: 10),
                ],
              if (grades.isNotEmpty) ...[
                const SizedBox(height: 6),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Sĩ số trung bình theo khối', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
                        const SizedBox(height: 12),
                        for (var i = 0; i < grades.length; i++) ...[
                          if (i > 0) const SizedBox(height: 10),
                          () {
                            final g = grades[i];
                            final inGrade = items.where((c) => asInt(c['gradeLevel']) == g).toList();
                            final avg = inGrade.isEmpty
                                ? 0.0
                                : inGrade.fold<int>(0, (s, c) => s + (asInt(c['studentCount']) ?? 0)) / inGrade.length;
                            return Column(
                              children: [
                                Row(
                                  children: [
                                    Expanded(child: Text('Khối $g (${inGrade.length} lớp)', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13))),
                                    Text('${avg.round()} học sinh/lớp', style: TextStyle(color: p.ink, fontWeight: FontWeight.w700, fontSize: 13)),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                ClipRRect(
                                  borderRadius: BorderRadius.circular(99),
                                  child: LinearProgressIndicator(
                                    value: (avg / 45.0).clamp(0.05, 1.0),
                                    minHeight: 7,
                                    color: p.accent,
                                    backgroundColor: p.surface2,
                                  ),
                                ),
                              ],
                            );
                          }(),
                        ],
                      ],
                    ),
                  ),
                ),
              ],
            ]),
          );
        },
      ),
    );
  }
}

class _SchoolClassCard extends StatelessWidget {
  const _SchoolClassCard({
    required this.item,
    required this.onView,
    required this.onEdit,
    required this.onArchive,
    required this.onPromote,
  });
  final Json item;
  final VoidCallback onView;
  final VoidCallback onEdit;
  final VoidCallback onArchive;
  final VoidCallback onPromote;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final teachers = (item['teacherNames'] as List?)?.map((e) => '$e').toList() ?? const <String>[];
    final active = item['active'] != false;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    asString(item['name']) ?? 'Lớp',
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
                  ),
                ),
                Pill(active ? 'Hoạt động' : 'Đã kết thúc', tone: active ? Tone.success : Tone.neutral),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              [
                asString(item['subject']) ?? 'Vật lý',
                if (asString(item['schoolYear']) != null) 'Năm học ${asString(item['schoolYear'])}',
              ].join(' · '),
              style: TextStyle(color: p.muted, fontSize: 12.5),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Text('Giáo viên', style: TextStyle(color: p.muted, fontSize: 13)),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    teachers.isEmpty ? 'Chưa phân công' : teachers.join(', '),
                    textAlign: TextAlign.end,
                    style: TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 13,
                      color: teachers.isEmpty ? p.danger : p.ink,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Row(
              children: [
                Expanded(child: Text('Học sinh', style: TextStyle(color: p.muted, fontSize: 13))),
                Text('${asInt(item['studentCount']) ?? 0}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: onView,
                    icon: const Icon(Icons.menu_book_rounded, size: 16),
                    label: Text(active ? 'Xem lớp' : 'Xem lịch sử'),
                  ),
                ),
                if (active) ...[
                  const SizedBox(width: 8),
                  Expanded(
                    child: FilledButton.tonalIcon(
                      onPressed: onEdit,
                      icon: const Icon(Icons.tune_rounded, size: 16),
                      label: const Text('Sửa lớp'),
                    ),
                  ),
                ],
                if (active) ...[
                  const SizedBox(width: 4),
                  IconButton(
                    tooltip: 'Kết thúc lớp',
                    onPressed: onArchive,
                    icon: Icon(Icons.archive_outlined, color: p.muted),
                  ),
                ],
                if (item['nextClassId'] != null || (asInt(item['gradeLevel']) ?? 12) < 12)
                  IconButton(
                    tooltip: item['nextClassId'] != null ? 'Xem lớp kế tiếp' : 'Lên lớp',
                    onPressed: onPromote,
                    icon: Icon(item['nextClassId'] != null ? Icons.north_east : Icons.arrow_upward, color: p.accent),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// MSchoolCreateClass & MSchoolClassEdit — Tạo hoặc chỉnh sửa lớp học.
class SchoolClassFormScreen extends StatefulWidget {
  const SchoolClassFormScreen({super.key, this.existing});
  final Json? existing;

  @override
  State<SchoolClassFormScreen> createState() => _SchoolClassFormScreenState();
}

class _SchoolClassFormScreenState extends State<SchoolClassFormScreen> {
  final _form = GlobalKey<FormState>();
  late final _name = TextEditingController(text: asString(widget.existing?['name']) ?? '');
  late String _year = asString(widget.existing?['schoolYear']) ?? currentSchoolYear();
  late final _subject = TextEditingController(text: asString(widget.existing?['subject']) ?? 'Vật lý');
  late int _grade = asInt(widget.existing?['gradeLevel']) ?? 10;
  bool _busy = false;
  String? _error;

  bool get _editing => widget.existing != null;

  @override
  void dispose() {
    _name.dispose();
    _subject.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    final schoolId = SessionScope.read(context).user?.schoolId;
    if (schoolId == null) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final body = {
        'name': _name.text.trim(),
        'gradeLevel': _grade,
        'schoolYear': _year,
        'subject': _subject.text.trim().isEmpty ? 'Vật lý' : _subject.text.trim(),
      };
      if (_editing) {
        final classId = asString(widget.existing!['id']);
        await SessionScope.api(context).put('/schools/$schoolId/classes/$classId', body);
      } else {
        await SessionScope.api(context).post('/schools/$schoolId/classes', body);
      }
      if (!mounted) return;
      showMessage(context, _editing ? 'Đã cập nhật lớp học.' : 'Đã tạo lớp học mới.');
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
      appBar: const RoleTopBar(subtitle: 'Quản lý trường', showBack: true),
      body: Form(
        autovalidateMode: AutovalidateMode.onUserInteractionIfError,
        key: _form,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 18, 16, 32),
          children: [
            Text(
              _editing ? 'Chỉnh sửa lớp học' : 'Tạo lớp học mới',
              style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                fontSize: 22,
                fontWeight: FontWeight.w800,
                color: p.brand,
              ),
            ),
            const SizedBox(height: 16),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    TextFormField(
                      controller: _name,
                      enabled: !_busy,
                      decoration: const InputDecoration(labelText: 'Tên lớp', hintText: 'Ví dụ: 10A1, 11B3'),
                      validator: (v) => v == null || v.trim().isEmpty ? 'Nhập tên lớp.' : null,
                    ),
                    const SizedBox(height: 14),
                    DropdownButtonFormField<int>(
                      isExpanded: true,
                      initialValue: _grade,
                      borderRadius: BorderRadius.circular(14),
                      dropdownColor: p.surface,
                      elevation: 4,
                      decoration: const InputDecoration(labelText: 'Khối lớp'),
                      items: const [
                        DropdownMenuItem(value: 10, child: Text('Khối 10')),
                        DropdownMenuItem(value: 11, child: Text('Khối 11')),
                        DropdownMenuItem(value: 12, child: Text('Khối 12')),
                      ],
                      onChanged: _busy ? null : (v) => setState(() => _grade = v ?? 10),
                    ),
                    const SizedBox(height: 14),
                    DropdownButtonFormField<String>(
                      isExpanded: true,
                      initialValue: _year,
                      borderRadius: BorderRadius.circular(14),
                      dropdownColor: p.surface,
                      elevation: 4,
                      decoration: const InputDecoration(labelText: 'Năm học'),
                      items: [
                        for (final year in schoolYearChoices(asString(widget.existing?['schoolYear'])))
                          DropdownMenuItem(value: year, child: Text(year)),
                      ],
                      onChanged: _busy ? null : (v) => setState(() => _year = v ?? _year),
                    ),
                    const SizedBox(height: 14),
                    TextFormField(
                      controller: _subject,
                      enabled: !_busy,
                      decoration: const InputDecoration(labelText: 'Môn học'),
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 12),
                      Text(_error!, style: TextStyle(color: p.danger, fontSize: 13)),
                    ],
                    const SizedBox(height: 18),
                    FilledButton(
                      onPressed: _busy ? null : _save,
                      child: _busy
                          ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.4))
                          : Text(_editing ? 'Lưu thay đổi' : 'Tạo lớp học'),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// MSchoolClass + MSchoolGrades — Thành viên lớp (Học sinh, Giáo viên, Bảng điểm).
class SchoolClassDetailScreen extends StatefulWidget {
  const SchoolClassDetailScreen({required this.classId, required this.className, super.key});
  final String classId;
  final String className;

  @override
  State<SchoolClassDetailScreen> createState() => _SchoolClassDetailScreenState();
}

class _SchoolClassDetailScreenState extends State<SchoolClassDetailScreen> {
  int _reload = 0;
  String _query = '';
  String _gradeQuery = '';
  String? _selectedAssignmentId; // null = Tất cả bài (TB)

  Future<(Json, Json?)> _load() async {
    final schoolId = SessionScope.read(context).user!.schoolId!;
    final api = SessionScope.api(context);
    final res = await Future.wait([
      api.get('/schools/$schoolId/classes/${widget.classId}'),
      api.get('/schools/$schoolId/classes/${widget.classId}/grades').then<Object?>((v) => v, onError: (_) => null),
    ]);
    return (asJson(res[0]), res[1] == null ? null : asJson(res[1]));
  }

  /// [replacing] is the class's present teacher: a class has one, so choosing another hands the class over.
  Future<void> _pickAndAddMember({required bool isTeacher, required Set<int> existingIds, Json? replacing}) async {
    final schoolId = SessionScope.read(context).user!.schoolId!;
    final api = SessionScope.api(context);
    try {
      final allUsers = asJsonList(await api.get('/schools/$schoolId/users'));
      final candidates = allUsers.where((u) {
        final id = asInt(u['id']);
        if (id == null || existingIds.contains(id) || u['active'] == false) return false;
        final role = asString(u['role']) ?? '';
        return isTeacher ? role == 'STAFF' : role == 'STUDENT';
      }).toList();

      if (!mounted) return;
      if (candidates.isEmpty) {
        showMessage(context, isTeacher ? 'Không còn giáo viên khả dụng.' : 'Không còn học sinh khả dụng.');
        return;
      }

      final chosenId = await showModalBottomSheet<int>(
        context: context,
        isScrollControlled: true,
        showDragHandle: true,
        builder: (_) => _MemberPicker(
          title: replacing != null ? 'Chọn giáo viên thay thế' : (isTeacher ? 'Phân công giáo viên' : 'Thêm học sinh vào lớp'),
          people: candidates,
        ),
      );

      if (chosenId == null || !mounted) return;
      if (replacing != null) {
        final next = candidates.firstWhere((u) => asInt(u['id']) == chosenId);
        final ok = await confirm(
          context,
          title: 'Thay giáo viên?',
          message: 'Thay ${asString(replacing['fullName']) ?? 'giáo viên hiện tại'} bằng '
              '${asString(next['fullName']) ?? asString(next['email']) ?? 'giáo viên mới'} cho lớp ${widget.className}? '
              'Bài đã giao và bài nộp của lớp được giữ nguyên.',
          action: 'Thay giáo viên',
        );
        if (!ok || !mounted) return;
        await api.put('/schools/$schoolId/classes/${widget.classId}/teacher', {
          'teacherId': chosenId,
          'expectedTeacherId': asInt(replacing['id']),
        });
      } else if (isTeacher) {
        await api.post('/schools/$schoolId/classes/${widget.classId}/teachers', {'teacherId': chosenId});
      } else {
        await api.post('/schools/$schoolId/classes/${widget.classId}/students', {'studentId': chosenId});
      }
      if (!mounted) return;
      showMessage(context, replacing != null ? 'Đã thay giáo viên.' : (isTeacher ? 'Đã phân công giáo viên.' : 'Đã thêm học sinh vào lớp.'));
      setState(() => _reload++);
    } catch (error) {
      if (mounted) showMessage(context, errorText(error), error: true);
    }
  }

  Future<void> _transferStudent({required int studentId, required String studentName}) async {
    final schoolId = SessionScope.read(context).user!.schoolId!;
    final api = SessionScope.api(context);
    try {
      final classes = asJsonList(await api.get('/schools/$schoolId/classes'));
      final year = classes.where((c) => asString(c['id']) == widget.classId).map((c) => asString(c['schoolYear'])).firstOrNull;
      // the server moves a student only between classes of one school year
      final allClasses = classes
          .where((c) => asString(c['id']) != widget.classId && c['active'] != false && asString(c['schoolYear']) == year)
          .toList();
      if (!mounted) return;
      if (allClasses.isEmpty) {
        showMessage(context, 'Không còn lớp hoạt động nào khác để chuyển.');
        return;
      }
      final target = await showModalBottomSheet<Json>(
        context: context,
        showDragHandle: true,
        builder: (ctx) => SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 4, 20, 10),
                child: Text('Chuyển $studentName sang lớp', style: Theme.of(ctx).textTheme.titleLarge),
              ),
              Flexible(
                child: ListView.separated(
                  shrinkWrap: true,
                  itemCount: allClasses.length,
                  separatorBuilder: (_, _) => const Divider(height: 1, indent: 16, endIndent: 16),
                  itemBuilder: (ctx, i) {
                    final c = allClasses[i];
                    return ListTile(
                      title: Text('Lớp ${asString(c['name']) ?? ''}', style: const TextStyle(fontWeight: FontWeight.w600)),
                      subtitle: Text('Khối ${c['gradeLevel'] ?? '—'} · ${c['studentCount'] ?? 0} học sinh'),
                      trailing: const Icon(Icons.chevron_right_rounded),
                      onTap: () => Navigator.of(ctx).pop(c),
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      );
      if (target == null || !mounted) return;
      final targetId = asString(target['id']);
      final ok = await confirm(
        context,
        title: 'Xác nhận chuyển lớp',
        message: 'Chuyển $studentName sang lớp ${asString(target['name']) ?? ''}? Điểm và bài nộp ở lớp cũ được giữ nguyên.',
        action: 'Chuyển lớp',
      );
      if (!ok || !mounted) return;
      await api.put('/schools/$schoolId/classes/$targetId/students/$studentId/transfer');
      if (!mounted) return;
      showMessage(context, 'Đã chuyển $studentName sang lớp ${asString(target['name']) ?? ''}.');
      setState(() => _reload++);
    } catch (error) {
      if (mounted) showMessage(context, errorText(error), error: true);
    }
  }

  Future<void> _removeMember({required bool isTeacher, required int id, required String name}) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        scrollable: true,
        title: Text(isTeacher ? 'Gỡ giáo viên khỏi lớp?' : 'Xóa học sinh khỏi lớp?'),
        content: Text('Xác nhận gỡ $name khỏi lớp ${widget.className}.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Huỷ')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Xác nhận')),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    final schoolId = SessionScope.read(context).user!.schoolId!;
    try {
      await SessionScope.api(context).delete(
        '/schools/$schoolId/classes/${widget.classId}/${isTeacher ? 'teachers' : 'students'}/$id',
      );
      if (mounted) {
        showMessage(context, 'Đã cập nhật danh sách lớp.');
        setState(() => _reload++);
      }
    } catch (error) {
      if (mounted) showMessage(context, errorText(error), error: true);
    }
  }

  Future<void> _exportGradebook() => SimulationExport.shareServerTable(
        context,
        '/schools/${SessionScope.read(context).user!.schoolId}/classes/${widget.classId}/grades.csv',
        'bang-diem-${widget.className}',
        subject: 'Bảng điểm lớp ${widget.className}',
      );

  Widget _buildGradebookTab(BuildContext context, Json? gradebook, Future<void> Function() reload) {
    final p = context.palette;
    final assignments = gradebook == null ? const <Json>[] : asJsonList(gradebook['assignments']);
    final students = gradebook == null ? const <Json>[] : asJsonList(gradebook['students']);

    if (gradebook == null || students.isEmpty) {
      return RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          children: const [
            SizedBox(height: 60),
            EmptyState(art: Art.assign, title: 'Chưa có dữ liệu bảng điểm'),
          ],
        ),
      );
    }

    final validSelected = assignments.any((a) => asString(a['id']) == _selectedAssignmentId)
        ? _selectedAssignmentId
        : null;
    final q = _gradeQuery.folded;
    final shown = students
        .where((s) => q.isEmpty || '${asString(s['fullName']) ?? ''} ${asString(s['email']) ?? ''}'.folded.contains(q))
        .toList();

    return RefreshIndicator(
      onRefresh: reload,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
        children: [
          DropdownButtonFormField<String?>(
            initialValue: validSelected,
            isExpanded: true,
            borderRadius: BorderRadius.circular(14),
            dropdownColor: p.surface,
            elevation: 4,
            menuMaxHeight: 320,
            decoration: const InputDecoration(labelText: 'Bài tập'),
            items: [
              const DropdownMenuItem<String?>(child: Text('Tất cả bài (Điểm trung bình)')),
              for (final a in assignments)
                DropdownMenuItem<String?>(
                  value: asString(a['id']),
                  child: Text(asString(a['title']) ?? 'Bài tập', maxLines: 1, overflow: TextOverflow.ellipsis),
                ),
            ],
            onChanged: (v) => setState(() => _selectedAssignmentId = v),
          ),
          const SizedBox(height: 10),
          SearchBox(hint: 'Tìm học sinh...', onChanged: (v) => setState(() => _gradeQuery = v)),
          const SizedBox(height: 12),
          Card(
            clipBehavior: Clip.antiAlias,
            child: Column(
              children: [
                for (var i = 0; i < shown.length; i++) ...[
                  if (i > 0) Divider(height: 1, indent: 16, endIndent: 16, color: p.line),
                  () {
                    final st = shown[i];
                    final cells = asJsonList(st['cells']);
                    var subtitle = asString(st['email']) ?? '';
                    Pill trailing;
                    if (validSelected == null) {
                      final graded = cells.where((c) => asDouble(c['score']) != null).toList();
                      final avg = graded.isEmpty
                          ? null
                          : graded.fold<double>(0, (sum, c) {
                                final sc = asDouble(c['score']) ?? 0;
                                final mx = asDouble(c['maxScore']) ?? 10;
                                return sum + (mx > 0 ? sc * 10 / mx : sc);
                              }) /
                              graded.length;
                      subtitle = '${graded.length}/${assignments.length} bài đã chấm · $subtitle';
                      trailing = Pill(
                        avg == null ? 'Chưa có điểm' : 'TB ${formatScore(avg)}',
                        tone: avg == null ? Tone.neutral : Tone.success,
                      );
                    } else {
                      final cell = cells.where((c) => asString(c['assignmentId']) == validSelected).firstOrNull;
                      final state = (asString(cell?['state']) ?? '').toUpperCase();
                      final score = asDouble(cell?['score']);
                      final maxScore = asDouble(cell?['maxScore']) ?? 10;
                      if (score != null && (state == 'CONFIRMED' || state == 'GRADED' || state == 'TEACHER_CONFIRMED' || state == 'MISSED')) {
                        trailing = Pill(
                          '${formatScore(score)}/${formatScore(maxScore)}',
                          tone: state == 'MISSED' ? Tone.danger : Tone.success,
                        );
                      } else if (state == 'AWAITING_GRADE' || state == 'AI_GRADED' || state == 'SUBMITTED') {
                        trailing = const Pill('Chờ chấm', tone: Tone.warning);
                      } else if (state == 'RETURNED' || state == 'RETRY') {
                        trailing = const Pill('Trả lại', tone: Tone.warning);
                      } else if (state == 'MISSED') {
                        trailing = const Pill('Quá hạn (0đ)', tone: Tone.danger);
                      } else if (score != null) {
                        trailing = Pill('${formatScore(score)}/${formatScore(maxScore)}', tone: Tone.accent);
                      } else {
                        trailing = const Pill('Chưa nộp');
                      }
                    }
                    if (st['current'] == false) subtitle = 'Đã rời lớp · $subtitle';
                    return ListTile(
                      leading: Avatar(name: asString(st['fullName']) ?? '?'),
                      title: Text(asString(st['fullName']) ?? 'Học sinh', style: const TextStyle(fontWeight: FontWeight.w600)),
                      subtitle: Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: p.muted, fontSize: 12)),
                      trailing: trailing,
                    );
                  }(),
                ],
              ],
            ),
          ),
          const SizedBox(height: 14),
          OutlinedButton.icon(
            onPressed: _exportGradebook,
            icon: const Icon(Icons.download_rounded, size: 18),
            label: const Text('Xuất bảng điểm'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(
          title: Text('Lớp ${widget.className}'),
          bottom: const TabBar(
            tabs: [
              Tab(text: 'Học sinh'),
              Tab(text: 'Giáo viên'),
              Tab(text: 'Bảng điểm'),
            ],
          ),
        ),
        body: Loader<(Json, Json?)>(
          load: _load,
          reloadKey: _reload,
          builder: (context, data, reload) {
            final (detail, gradebook) = data;
            final students = asJsonList(detail['students']);
            final teachers = asJsonList(detail['teachers']);
            // an ended class is a record: its members can be read but no longer changed
            final open = detail['active'] != false;
            final studentIds = {for (final s in students) if (asInt(s['id']) != null) asInt(s['id'])!};
            final teacherIds = {for (final t in teachers) if (asInt(t['id']) != null) asInt(t['id'])!};
            final q = _query.folded;
            final shownStudents = students
                .where((s) => q.isEmpty || '${asString(s['fullName']) ?? ''} ${asString(s['email']) ?? ''}'.folded.contains(q))
                .toList();

            return TabBarView(
              children: [
                // Tab 1: Students
                RefreshIndicator(
                  onRefresh: reload,
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
                    children: [
                      if (open) ...[
                        FilledButton.icon(
                          onPressed: () => _pickAndAddMember(isTeacher: false, existingIds: studentIds),
                          icon: const Icon(Icons.person_add_alt_1_rounded, size: 18),
                          label: const Text('Thêm học sinh vào lớp'),
                        ),
                        const SizedBox(height: 12),
                      ],
                      SearchBox(hint: 'Tìm học sinh...', onChanged: (v) => setState(() => _query = v)),
                      const SizedBox(height: 12),
                      if (shownStudents.isEmpty)
                        EmptyState(art: Art.users, title: _query.isEmpty ? 'Chưa có học sinh trong lớp' : 'Không tìm thấy học sinh phù hợp')
                      else
                        Card(
                          clipBehavior: Clip.antiAlias,
                          child: Column(
                            children: [
                              for (var i = 0; i < shownStudents.length; i++) ...[
                                if (i > 0) Divider(height: 1, indent: 72, color: p.line),
                                ListTile(
                                  leading: Avatar(
                                    name: asString(shownStudents[i]['fullName']) ?? '?',
                                    url: asString(shownStudents[i]['avatarUrl']),
                                  ),
                                  title: Text(asString(shownStudents[i]['fullName']) ?? 'Học sinh', style: const TextStyle(fontWeight: FontWeight.w600)),
                                  subtitle: Text(asString(shownStudents[i]['email']) ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: p.muted, fontSize: 12)),
                                  trailing: !open ? null : Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      IconButton(
                                        tooltip: 'Chuyển lớp',
                                        icon: Icon(Icons.swap_horiz_rounded, color: p.accent, size: 20),
                                        onPressed: () => _transferStudent(
                                          studentId: asInt(shownStudents[i]['id']) ?? 0,
                                          studentName: asString(shownStudents[i]['fullName']) ?? 'học sinh',
                                        ),
                                      ),
                                      IconButton(
                                        tooltip: 'Gỡ khỏi lớp',
                                        icon: Icon(Icons.close_rounded, color: p.muted, size: 19),
                                        onPressed: () => _removeMember(
                                          isTeacher: false,
                                          id: asInt(shownStudents[i]['id']) ?? 0,
                                          name: asString(shownStudents[i]['fullName']) ?? 'học sinh',
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                    ],
                  ),
                ),

                // Tab 2: Teachers
                RefreshIndicator(
                  onRefresh: reload,
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
                    children: [
                      if (open) ...[
                        FilledButton.icon(
                          onPressed: () => _pickAndAddMember(
                            isTeacher: true,
                            existingIds: teacherIds,
                            replacing: teachers.isEmpty ? null : teachers.first,
                          ),
                          icon: const Icon(Icons.person_add_alt_1_rounded, size: 18),
                          label: Text(teachers.isEmpty ? 'Phân công giáo viên' : 'Thay giáo viên'),
                        ),
                        const SizedBox(height: 12),
                      ],
                      if (teachers.isEmpty)
                        const EmptyState(art: Art.users, title: 'Chưa phân công giáo viên cho lớp này')
                      else
                        Card(
                          clipBehavior: Clip.antiAlias,
                          child: Column(
                            children: [
                              for (var i = 0; i < teachers.length; i++) ...[
                                if (i > 0) Divider(height: 1, indent: 72, color: p.line),
                                ListTile(
                                  leading: Avatar(
                                    name: asString(teachers[i]['fullName']) ?? '?',
                                    url: asString(teachers[i]['avatarUrl']),
                                  ),
                                  title: Text(asString(teachers[i]['fullName']) ?? 'Giáo viên', style: const TextStyle(fontWeight: FontWeight.w600)),
                                  subtitle: Text(asString(teachers[i]['email']) ?? '', style: TextStyle(color: p.muted, fontSize: 12)),
                                  trailing: !open ? null : IconButton(
                                    tooltip: 'Gỡ giáo viên',
                                    icon: Icon(Icons.close_rounded, color: p.muted, size: 19),
                                    onPressed: () => _removeMember(
                                      isTeacher: true,
                                      id: asInt(teachers[i]['id']) ?? 0,
                                      name: asString(teachers[i]['fullName']) ?? 'giáo viên',
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                    ],
                  ),
                ),

                // Tab 3: Gradebook (MSchoolGrades)
                _buildGradebookTab(context, gradebook, reload),
              ],
            );
          },
        ),
      ),
    );
  }
}

/// The people who can be put in the class, found by name or email: a school has hundreds.
class _MemberPicker extends StatefulWidget {
  const _MemberPicker({required this.title, required this.people});
  final String title;
  final List<Json> people;

  @override
  State<_MemberPicker> createState() => _MemberPickerState();
}

class _MemberPickerState extends State<_MemberPicker> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final q = _query.trim().folded;
    final shown = widget.people
        .where((u) => '${asString(u['fullName']) ?? ''} ${asString(u['email']) ?? ''}'.folded.contains(q))
        .toList();
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SafeArea(
        child: SizedBox(
          height: MediaQuery.sizeOf(context).height * 0.6,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 4, 20, 12),
                child: Text(widget.title, style: Theme.of(context).textTheme.titleLarge),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                child: SearchBox(hint: 'Tìm theo tên hoặc email', onChanged: (v) => setState(() => _query = v)),
              ),
              Expanded(
                child: shown.isEmpty
                    ? const Center(child: Text('Không tìm thấy ai phù hợp.'))
                    : ListView.separated(
                        itemCount: shown.length,
                        separatorBuilder: (_, _) => const Divider(height: 1, indent: 72),
                        itemBuilder: (context, i) {
                          final u = shown[i];
                          return ListTile(
                            leading: Avatar(name: asString(u['fullName']) ?? '?', url: asString(u['avatarUrl'])),
                            title: Text(asString(u['fullName']) ?? asString(u['email']) ?? ''),
                            subtitle: Text(asString(u['email']) ?? ''),
                            onTap: () => Navigator.of(context).pop(asInt(u['id'])),
                          );
                        },
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
