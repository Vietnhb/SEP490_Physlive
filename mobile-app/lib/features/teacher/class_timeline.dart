import 'dart:async';

import 'package:flutter/material.dart';

import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/live_updates.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';

/// How each kind of event is named and marked; the names are the web's.
const _kinds = <String, (String, Tone, IconData)>{
  'ASSIGNMENT_ASSIGNED': ('Đã giao bài', Tone.success, Icons.assignment_outlined),
  'ASSIGNMENT_UPDATED': ('Đã cập nhật bài tập', Tone.neutral, Icons.edit_calendar_outlined),
  'ASSIGNMENT_OPENED': ('Học sinh mở bài', Tone.neutral, Icons.visibility_outlined),
  'SIMULATION_STARTED': ('Bắt đầu mô phỏng', Tone.neutral, Icons.play_circle_outline_rounded),
  'PARAMETER_TRIAL_COMPLETED': ('Ghi một lần thử', Tone.neutral, Icons.science_outlined),
  'PREDICTION_SUBMITTED': ('Đã gửi dự đoán', Tone.neutral, Icons.lightbulb_outline_rounded),
  'ASSIGNMENT_SUBMITTED': ('Đã nộp bài', Tone.success, Icons.task_alt_rounded),
  'MISSED_DEADLINE': ('Quá hạn chưa nộp – 0 điểm', Tone.danger, Icons.event_busy_outlined),
  'GRADED': ('Giáo viên đã chấm điểm', Tone.success, Icons.grading_rounded),
  'RETURNED_FOR_RETRY': ('Đã trả bài để làm lại', Tone.warning, Icons.replay_rounded),
  'ASSIGNMENT_CLOSED': ('Đã đóng bài', Tone.warning, Icons.lock_outline_rounded),
  'ASSIGNMENT_OPENED_BY_TEACHER': ('Đã mở lại bài', Tone.neutral, Icons.lock_open_rounded),
};

/// One thing that happened in the class: work given, opened, tried, handed in or graded.
class ClassEvent {
  ClassEvent(this.json);
  final Json json;

  String get id => asString(json['id']) ?? '';
  DateTime get at => asDate(json['occurredAt']) ?? DateTime(0);
  String get action => asString(json['action']) ?? '';
  String get assignmentTitle => asString(json['assignmentTitle']) ?? 'Bài tập';
  Json get _payload => asJson(json['payload']);

  String get label => _kinds[action]?.$1 ?? action;
  Tone get tone => _kinds[action]?.$2 ?? Tone.neutral;
  IconData get icon => _kinds[action]?.$3 ?? Icons.history_rounded;

  /// Who the event is about: one student, or everyone the work was given to.
  String get audience {
    final student = asString(json['studentName']);
    if (student != null) return student;
    final recipients = asInt(_payload['recipients']);
    return recipients == null ? 'Mọi học sinh được giao bài' : '$recipients học sinh';
  }

  /// Who did it, when that is not the student the event is already about.
  String? get doneBy {
    final actor = asString(json['actorName']);
    return actor == null || actor.isEmpty || actor == asString(json['studentName']) ? null : actor;
  }

  /// What changed, in the order a teacher asks for it; only what the event recorded is said.
  String get detail {
    final payload = _payload;
    final score = asDouble(payload['score']);
    final maxScore = asDouble(payload['maxScore']);
    final late = payload['allowLateSubmission'];
    final added = asInt(payload['addedRecipients']);
    final reason = asString(payload['reason'])?.trim() ?? '';
    return [
      if (action == 'GRADED' && score != null) 'Điểm ${formatScore(score)}${maxScore == null ? '' : '/${formatScore(maxScore)}'}',
      if (payload.containsKey('dueAt'))
        payload['dueAt'] == null
            ? 'Không còn hạn nộp'
            : '${action == 'ASSIGNMENT_UPDATED' ? 'Hạn nộp mới' : 'Hạn nộp'}: ${formatDateTime(asDate(payload['dueAt']))}',
      if (late is bool) late ? 'Cho phép nộp muộn' : 'Không nhận bài nộp muộn',
      if (added != null) 'Giao thêm cho $added học sinh',
      for (final tried in asJsonList(json['parameters']))
        '${asString(tried['label']) ?? ''} = ${formatNumber(asDouble(tried['value']), significant: 6)} ${prettyUnit(asString(tried['unit']) ?? '')}'.trim(),
      if (reason.isNotEmpty) 'Lý do: $reason',
    ].join(' · ');
  }
}

/// The events known so far once the newest ones have been read again. Events are only ever added on top, so what is
/// older than the part just read stays as it was; anything else missing from that part is gone (its work was deleted).
List<ClassEvent> withNewest(List<ClassEvent> newest, List<ClassEvent> known) {
  if (newest.isEmpty) return const [];
  final read = {for (final event in newest) event.id};
  final since = newest.last.at;
  return [
    ...newest,
    for (final event in known)
      if (!read.contains(event.id) && event.at.isBefore(since)) event,
  ];
}

/// "Dòng thời gian" of a class: from giving the work to grading it, newest first, for one assignment or one student
/// when asked. It follows the class live and reads the older events as the teacher scrolls to them.
class ClassTimelineTab extends StatefulWidget {
  const ClassTimelineTab({required this.classItem, super.key});
  final TeacherClass classItem;

  @override
  State<ClassTimelineTab> createState() => _ClassTimelineTabState();
}

class _ClassTimelineTabState extends State<ClassTimelineTab> {
  static const _size = 30;

  /// The most the server hands over at once.
  static const _most = 100;

  final _scroll = ScrollController();
  List<Assignment> _assignments = const [];
  List<ClassEvent> _events = const [];
  String _assignmentId = '';
  String _studentId = '';
  int _total = 0;
  bool _loaded = false;
  bool _readingOlder = false;
  String? _error;
  int _request = 0;

  bool get _filtered => _assignmentId.isNotEmpty || _studentId.isNotEmpty;

  @override
  void initState() {
    super.initState();
    _scroll.addListener(() {
      if (_scroll.position.extentAfter < 400) unawaited(_older());
    });
    dataRevision.addListener(_refresh);
    activityRevision.addListener(_refresh);
    unawaited(_refresh());
    unawaited(_readAssignments());
  }

  @override
  void dispose() {
    dataRevision.removeListener(_refresh);
    activityRevision.removeListener(_refresh);
    _scroll.dispose();
    super.dispose();
  }

  Future<Json> _read(int page, int size) async => asJson(
    await SessionScope.api(context).get(
      '/assignments/mine/teacher/classes/${widget.classItem.id}/timeline',
      query: {
        'page': '$page',
        'size': '$size',
        if (_assignmentId.isNotEmpty) 'assignmentId': _assignmentId,
        if (_studentId.isNotEmpty) 'studentId': _studentId,
      },
    ),
  );

  static List<ClassEvent> _eventsOf(Json page) => asJsonList(page['items']).map(ClassEvent.new).toList();

  /// The names to filter by; without them the timeline itself still works.
  Future<void> _readAssignments() async {
    try {
      final all = asJsonList(await SessionScope.api(context).get('/assignments/mine/teacher')).map(Assignment.new);
      if (!mounted) return;
      setState(() => _assignments = all.where((a) => a.classId == widget.classItem.id).toList()
        ..sort((a, b) => (b.assignedAt ?? DateTime(0)).compareTo(a.assignedAt ?? DateTime(0))));
    } catch (_) {
      /* the filter keeps "Tất cả bài tập" */
    }
  }

  /// Reads the newest events again, as many as are on screen.
  Future<void> _refresh() async {
    if (!mounted) return;
    final request = ++_request;
    try {
      final page = await _read(0, _events.length.clamp(_size, _most));
      if (!mounted || request != _request) return;
      setState(() {
        _events = withNewest(_eventsOf(page), _events);
        _total = asInt(page['totalElements']) ?? _events.length;
        _loaded = true;
        _readingOlder = false;
        _error = null;
      });
    } catch (error) {
      if (!mounted || request != _request) return;
      setState(() {
        _error = errorText(error);
        _readingOlder = false;
      });
    }
  }

  /// The next events back in time. New ones may have pushed the pages down, so what is already shown is left out.
  Future<void> _older() async {
    if (!_loaded || _readingOlder || _error != null || _events.length >= _total) return;
    final request = ++_request;
    setState(() => _readingOlder = true);
    try {
      final page = await _read(_events.length ~/ _size, _size);
      if (!mounted || request != _request) return;
      final known = {for (final event in _events) event.id};
      final older = _eventsOf(page).where((event) => !known.contains(event.id)).toList();
      setState(() {
        _events = [..._events, ...older];
        _total = older.isEmpty ? _events.length : asInt(page['totalElements']) ?? _events.length;
        _readingOlder = false;
      });
    } catch (error) {
      if (!mounted || request != _request) return;
      setState(() {
        _error = errorText(error);
        _readingOlder = false;
      });
    }
  }

  void _filter({String? assignmentId, String? studentId}) {
    setState(() {
      _assignmentId = assignmentId ?? _assignmentId;
      _studentId = studentId ?? _studentId;
      _events = const [];
      _loaded = false;
      _error = null;
    });
    unawaited(_refresh());
  }

  Widget _choice({
    required String label,
    required String all,
    required String value,
    required List<(String, String)> options,
    required ValueChanged<String> onChanged,
  }) {
    final known = options.any((option) => option.$1 == value);
    return DropdownButtonFormField<String>(
      // the field only reads its value once; a filter cleared elsewhere must show here too
      key: ValueKey('$label-$value-${options.length}'),
      initialValue: known ? value : '',
      isExpanded: true,
      borderRadius: BorderRadius.circular(14),
      dropdownColor: context.palette.surface,
      menuMaxHeight: 360,
      decoration: InputDecoration(labelText: label),
      selectedItemBuilder: (_) => [
        for (final name in [all, for (final option in options) option.$2]) Text(name, maxLines: 1, overflow: TextOverflow.ellipsis),
      ],
      items: [
        DropdownMenuItem(value: '', child: Text(all)),
        for (final (id, name) in options)
          DropdownMenuItem(value: id, child: Text(name, maxLines: 2, overflow: TextOverflow.ellipsis)),
      ],
      onChanged: (chosen) {
        if (chosen != null && chosen != value) onChanged(chosen);
      },
    );
  }

  List<(String, String)> get _students {
    String last(Json student) => (asString(student['fullName']) ?? '').trim().split(' ').last;
    final students = [...widget.classItem.students]..sort((a, b) => last(a).compareTo(last(b)));
    return [for (final student in students) (asString(student['id']) ?? '', asString(student['fullName']) ?? 'Học sinh')];
  }

  /// The list under the filters: headings of the days and the events between them.
  List<Object> get _rows {
    final rows = <Object>[];
    String? day;
    for (final event in _events) {
      final own = formatDay(event.at);
      if (own != day) rows.add(day = own);
      rows.add(event);
    }
    return rows;
  }

  Widget _failure() => Padding(
    padding: const EdgeInsets.symmetric(vertical: 8),
    child: Row(
      children: [
        Expanded(
          child: Text(
            _error!,
            style: TextStyle(color: context.palette.danger, fontSize: 13),
          ),
        ),
        TextButton(onPressed: _refresh, child: const Text('Thử lại')),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final rows = _rows;
    return RefreshIndicator(
      onRefresh: () => Future.wait([_refresh(), _readAssignments()]),
      child: CustomScrollView(
        controller: _scroll,
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
            sliver: SliverList.list(
              children: [
                _choice(
                  label: 'Bài tập',
                  all: 'Tất cả bài tập',
                  value: _assignmentId,
                  options: [for (final a in _assignments) (a.id, a.title)],
                  onChanged: (id) => _filter(assignmentId: id),
                ),
                const SizedBox(height: 12),
                _choice(
                  label: 'Học sinh',
                  all: 'Tất cả học sinh',
                  value: _studentId,
                  options: _students,
                  onChanged: (id) => _filter(studentId: id),
                ),
                const SizedBox(height: 10),
                if (_error != null && _events.isNotEmpty) _failure(),
                if (_loaded && _events.isNotEmpty)
                  Text(
                    '${formatInt(_total)} hoạt động${_filtered ? ' phù hợp' : ''}, mới nhất ở trên',
                    style: TextStyle(color: p.muted, fontSize: 13),
                  ),
              ],
            ),
          ),
          if (_events.isNotEmpty)
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
              sliver: SliverList.builder(
                itemCount: rows.length,
                itemBuilder: (_, i) => switch (rows[i]) {
                  final ClassEvent event => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: _EventCard(event, key: ValueKey(event.id)),
                  ),
                  final day => GroupLabel('$day'),
                },
              ),
            )
          else if (_error != null)
            SliverToBoxAdapter(
              child: EmptyState(
                art: Art.web,
                title: 'Chưa tải được',
                message: _error,
                action: FilledButton.tonal(onPressed: _refresh, child: const Text('Thử lại')),
              ),
            )
          else if (!_loaded)
            const SliverToBoxAdapter(child: SizedBox(height: 520, child: SkeletonList()))
          else
            SliverToBoxAdapter(
              child: _filtered
                  ? EmptyState(
                      art: Art.empty,
                      title: 'Không có hoạt động phù hợp',
                      action: FilledButton.tonal(
                        onPressed: () => _filter(assignmentId: '', studentId: ''),
                        child: const Text('Xem tất cả hoạt động'),
                      ),
                    )
                  : const EmptyState(
                      art: Art.assign,
                      title: 'Chưa có hoạt động nào',
                      message: 'Khi thầy cô giao bài và học sinh bắt đầu làm, từng việc sẽ hiện ở đây.',
                    ),
            ),
          SliverToBoxAdapter(
            child: _readingOlder
                ? const Padding(
                    padding: EdgeInsets.all(16),
                    child: Center(child: CircularProgressIndicator(strokeWidth: 2.4)),
                  )
                : const SizedBox(height: 28),
          ),
        ],
      ),
    );
  }
}

class _EventCard extends StatelessWidget {
  const _EventCard(this.event, {super.key});
  final ClassEvent event;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final mark = toneColors(context, event.tone);
    final detail = event.detail;
    final doneBy = event.doneBy;
    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 12, 14, 12),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(color: mark.bg, shape: BoxShape.circle),
              child: Icon(event.icon, size: 18, color: mark.fg),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Text(
                          event.label,
                          style: TextStyle(
                            color: event.tone == Tone.neutral ? p.ink : mark.fg,
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            height: 1.3,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        formatClock(event.at),
                        style: TextStyle(color: p.muted, fontSize: 12.5, height: 1.45),
                      ),
                    ],
                  ),
                  const SizedBox(height: 2),
                  Text(
                    event.audience,
                    style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, height: 1.35),
                  ),
                  Text(
                    event.assignmentTitle,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: p.muted, fontSize: 13, height: 1.35),
                  ),
                  if (detail.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(detail, style: const TextStyle(fontSize: 13, height: 1.4)),
                  ],
                  if (doneBy != null) ...[
                    const SizedBox(height: 4),
                    Text(
                      'Thực hiện bởi: $doneBy',
                      style: TextStyle(color: p.muted, fontSize: 12, height: 1.35),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
