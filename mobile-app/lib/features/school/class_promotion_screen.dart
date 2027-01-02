import 'package:flutter/material.dart';
import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/widgets.dart';

class ClassPromotionScreen extends StatefulWidget {
  const ClassPromotionScreen({
    super.key,
    required this.source,
    required this.preview,
    required this.path,
  });
  final Json source, preview;
  final String path;
  @override
  State<ClassPromotionScreen> createState() => _ClassPromotionState();
}

class _ClassPromotionState extends State<ClassPromotionScreen> {
  static const labels = {
    'PROMOTED': 'Lên lớp',
    'RETAINED': 'Ở lại lớp',
    'TRANSFERRED': 'Chuyển trường',
    'UNPLACED': 'Chưa xếp lớp',
    'ADDED': 'Thêm mới',
  };
  Json get data => widget.preview;
  late final roster = asJsonList(data['roster']);
  late final available = asJsonList(data['available']);
  late final eligible = available.map((p) => p['id']).toSet();
  late final teachers = asJsonList(data['teachers']);
  late final targets = asJsonList(data['targets']);
  late final choices = <int, String>{
    for (final p in roster)
      p['id'] as int: eligible.contains(p['id']) ? 'PROMOTED' : 'UNPLACED',
  };
  late String name = widget.source['name'].toString().replaceFirst(
    RegExp(r'^1[01]'),
    data['gradeLevel'].toString(),
  );
  late String subject = asString(widget.source['subject']) ?? '';
  late String teacher = teachers.any((p) => p['id'] == data['teacherId'])
      ? data['teacherId'].toString()
      : '';
  String target = '', query = '';
  int step = 0;
  bool confirmed = false, busy = false, adding = false;

  void go(int next) => setState(() {
    step = next;
    confirmed = false;
    query = '';
    adding = false;
  });

  Future<void> submit() async {
    if (busy || !confirmed) return;
    setState(() => busy = true);
    try {
      await SessionScope.api(context).post(widget.path, {
        'gradeLevel': data['gradeLevel'],
        'schoolYear': data['schoolYear'],
        if (target.isEmpty) ...{
          'name': name.trim(),
          'subject': subject.trim(),
          'teacherId': int.tryParse(teacher),
        } else
          'targetId': target,
        'students': [
          for (final e in choices.entries)
            {'studentId': e.key, 'status': e.value},
        ],
      });
      if (mounted) Navigator.pop(context, true);
    } catch (error) {
      if (mounted) {
        setState(() {
          busy = false;
          confirmed = false;
        });
        showMessage(context, errorText(error), error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final total = choices.values
        .where((v) => v == 'PROMOTED' || v == 'ADDED')
        .length;
    final rows = [
      ...roster,
      ...available.where((p) => choices[p['id']] == 'ADDED'),
    ];
    final destination = target.isEmpty
        ? name.trim()
        : targets.firstWhere((t) => t['id'] == target)['name'];
    final blocked =
        widget.source['active'] == true && (asInt(data['pending']) ?? 0) > 0;
    final duplicate =
        target.isEmpty &&
        targets.any(
          (t) =>
              t['name'].toString().toLowerCase() == name.trim().toLowerCase(),
        );
    final list = adding
        ? available.where((p) => !choices.containsKey(p['id']))
        : rows;
    return PopScope(
      canPop: !busy,
      child: Scaffold(
        appBar: AppBar(title: Text('Lên lớp · ${widget.source['name']}')),
        body: ListView(
          key: ValueKey(step),
          padding: const EdgeInsets.all(16),
          children: [
            LinearProgressIndicator(value: (step + 1) / 3),
            const SizedBox(height: 12),
            Text(
              ['1. Thông tin lớp', '2. Học sinh', '3. Xác nhận'][step],
              style: Theme.of(context).textTheme.titleLarge,
            ),
            Text('Khối ${data['gradeLevel']} · ${data['schoolYear']}'),
            const SizedBox(height: 16),
            if (blocked)
              const Text(
                'Còn bài nộp chưa xác nhận điểm. Hãy chấm xong trước khi lên lớp.',
              ),
            if (step == 0) ...[
              DropdownButtonFormField<String>(
                initialValue: target,
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Lớp đích'),
                items: [
                  const DropdownMenuItem(value: '', child: Text('Tạo lớp mới')),
                  for (final t in targets)
                    DropdownMenuItem(
                      value: t['id'].toString(),
                      child: Text(
                        '${t['name']} · ${t['studentCount']} học sinh',
                      ),
                    ),
                ],
                onChanged: (v) => setState(() => target = v ?? ''),
              ),
              const SizedBox(height: 14),
              if (target.isEmpty) ...[
                TextFormField(
                  initialValue: name,
                  maxLength: 100,
                  decoration: InputDecoration(
                    labelText: 'Tên lớp',
                    errorText: duplicate
                        ? 'Chọn lớp đã có hoặc đổi tên.'
                        : null,
                  ),
                  onChanged: (v) => setState(() => name = v),
                ),
                const SizedBox(height: 8),
                TextFormField(
                  initialValue: subject,
                  maxLength: 50,
                  decoration: const InputDecoration(labelText: 'Môn học'),
                  onChanged: (v) => subject = v,
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: teacher,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Giáo viên'),
                  items: [
                    const DropdownMenuItem(
                      value: '',
                      child: Text('Chưa phân công'),
                    ),
                    for (final t in teachers)
                      DropdownMenuItem(
                        value: t['id'].toString(),
                        child: Text(
                          '${t['fullName']} · ${t['email']}',
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                  ],
                  onChanged: (v) => setState(() => teacher = v ?? ''),
                ),
              ] else
                const Text(
                  'Giữ nguyên dữ liệu lớp đích. Học sinh được thêm sẽ nhận các bài đang mở còn hạn.',
                ),
            ] else ...[
              Text('$total học sinh vào lớp $destination'),
              if (step == 1) ...[
                TextButton(
                  onPressed: () => setState(() {
                    adding = !adding;
                    query = '';
                  }),
                  child: Text(adding ? 'Xong' : '+ Thêm học sinh'),
                ),
                TextField(
                  key: ValueKey(adding),
                  decoration: const InputDecoration(
                    hintText: 'Tìm tên hoặc email',
                  ),
                  onChanged: (v) => setState(() => query = v.trim().folded),
                ),
                for (final p in list.where(
                  (p) => '${p['fullName']} ${p['email']}'.folded.contains(query),
                ))
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(p['fullName'].toString()),
                    subtitle: Text(
                      eligible.contains(p['id'])
                          ? p['email'].toString()
                          : 'Đã xếp lớp hoặc không hoạt động',
                    ),
                    trailing: adding
                        ? TextButton(
                            onPressed: () => setState(
                              () => choices[p['id'] as int] = 'ADDED',
                            ),
                            child: const Text('Thêm'),
                          )
                        : choices[p['id']] == 'ADDED'
                        ? TextButton(
                            onPressed: () =>
                                setState(() => choices.remove(p['id'])),
                            child: const Text('Bỏ thêm'),
                          )
                        : DropdownButton<String>(
                            value: choices[p['id']],
                            items: [
                              for (final e in labels.entries)
                                if (e.key != 'ADDED' &&
                                    (e.key != 'PROMOTED' ||
                                        eligible.contains(p['id'])))
                                  DropdownMenuItem(
                                    value: e.key,
                                    child: Text(e.value),
                                  ),
                            ],
                            onChanged: (v) =>
                                setState(() => choices[p['id'] as int] = v!),
                          ),
                  ),
              ] else ...[
                for (final e in labels.entries)
                  if (choices.containsValue(e.key))
                    ExpansionTile(
                      title: Text(
                        '${e.value} (${choices.values.where((v) => v == e.key).length})',
                      ),
                      children: [
                        for (final p in rows.where(
                          (p) => choices[p['id']] == e.key,
                        ))
                          ListTile(
                            title: Text(p['fullName'].toString()),
                            subtitle: Text(p['email'].toString()),
                          ),
                      ],
                    ),
                if (widget.source['active'] == true)
                  Text(
                    'Lớp cũ sẽ kết thúc. Số bài tập đang mở sẽ đóng: ${data['openWork']}.',
                  ),
                const Text(
                  'Lịch sử lớp cũ chỉ được xem. Không thể hoàn tác lên lớp.',
                ),
                CheckboxListTile(
                  value: confirmed,
                  onChanged: busy
                      ? null
                      : (v) => setState(() => confirmed = v == true),
                  title: const Text(
                    'Tôi đã kiểm tra danh sách và thông tin lớp.',
                  ),
                ),
              ],
            ],
          ],
        ),
        bottomNavigationBar: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                if (step > 0)
                  TextButton(
                    onPressed: busy ? null : () => go(step - 1),
                    child: const Text('Quay lại'),
                  ),
                FilledButton(
                  onPressed:
                      blocked ||
                          busy ||
                          duplicate ||
                          destination == '' ||
                          adding ||
                          (step > 0 && total == 0) ||
                          (step == 2 && !confirmed)
                      ? null
                      : step == 2
                      ? submit
                      : () => go(step + 1),
                  child: Text(step == 2 ? 'Xác nhận lên lớp' : 'Tiếp theo'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
