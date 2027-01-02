import 'package:flutter/material.dart';

import 'package:physlive_mobile/core/api.dart';
import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/theme.dart';

/// Every time the work was graded or handed back: the student's own, or that of [studentId] for a teacher.
/// Give it a key that changes with the state of the work, so it reads again.
class TeacherReplies extends StatefulWidget {
  const TeacherReplies({required this.assignmentId, required this.maxScore, required this.title, this.studentId, super.key});

  final String assignmentId;
  final double maxScore;
  final String title;
  final int? studentId;

  @override
  State<TeacherReplies> createState() => _TeacherRepliesState();
}

class _TeacherRepliesState extends State<TeacherReplies> {
  Future<List<Json>>? _items;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _items ??= _load(SessionScope.api(context));
  }

  Future<List<Json>> _load(ApiClient api) async {
    final student = widget.studentId;
    return asJsonList(
      await api.get('/assignments/${widget.assignmentId}/replies${student == null ? '' : '?studentId=$student'}'),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return FutureBuilder<List<Json>>(
      future: _items,
      builder: (context, snapshot) {
        final items = snapshot.data ?? const <Json>[];
        if (items.isEmpty) return const SizedBox.shrink();
        return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(widget.title, style: Theme.of(context).textTheme.titleSmall),
            for (final item in items) ...[
              const SizedBox(height: 10),
              Text(
                asBool(item['returned'])
                    ? 'Trả bài làm lại'
                    : 'Chấm ${formatScore(asDouble(item['score']) ?? 0)}/${formatScore(widget.maxScore)} điểm',
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
              Text(formatDateTime(asDate(item['createdAt'])), style: TextStyle(color: p.muted, fontSize: 12)),
              if (asString(item['feedback']) != null)
                Text('Nhận xét: ${asString(item['feedback'])}', style: const TextStyle(height: 1.45)),
              if (asString(item['reason']) != null)
                Text('Lý do: ${asString(item['reason'])}', style: const TextStyle(height: 1.45)),
            ],
          ]),
        );
      },
    );
  }
}
