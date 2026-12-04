import 'package:flutter/material.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/widgets.dart';

/// Manager can inspect a school's classes without receiving school editing actions.
class ManagerSchoolClassesView extends StatelessWidget {
  const ManagerSchoolClassesView({required this.school, super.key});
  final SchoolAccount school;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text('Lớp học · ${school.name}')),
    body: Loader<List<Json>>(
      load: () => SessionScope.api(context).allPages(
        '/schools/${school.id}/classes/page',
        'items',
        query: {'status': 'ALL'},
      ),
      builder: (context, rows, reload) => RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (rows.isEmpty) const Text('Trường chưa có lớp học.'),
            for (final row in rows)
              Card(
                child: ListTile(
                  title: Text('${row['name'] ?? 'Lớp học'}'),
                  subtitle: Text(
                    '${row['schoolYear'] ?? ''} · ${row['studentCount'] ?? 0} học sinh',
                  ),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) =>
                          _ClassMembers(schoolId: school.id, item: row),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    ),
  );
}

class _ClassMembers extends StatelessWidget {
  const _ClassMembers({required this.schoolId, required this.item});
  final String schoolId;
  final Json item;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text('${item['name']}')),
    body: Loader<Json>(
      load: () async => asJson(
        await SessionScope.api(
          context,
        ).get('/schools/$schoolId/classes/${item['id']}'),
      ),
      builder: (context, data, reload) => RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            const Text('Giáo viên'),
            for (final member in asJsonList(data['teachers']))
              ListTile(
                leading: Avatar(
                  name: '${member['fullName'] ?? ''}',
                  url: asString(member['avatarUrl']),
                ),
                title: Text('${member['fullName'] ?? ''}'),
                subtitle: Text('${member['email'] ?? ''}'),
              ),
            const Divider(),
            const Text('Học sinh'),
            for (final member in asJsonList(data['students']))
              ListTile(
                leading: Avatar(
                  name: '${member['fullName'] ?? ''}',
                  url: asString(member['avatarUrl']),
                ),
                title: Text('${member['fullName'] ?? ''}'),
                subtitle: Text('${member['email'] ?? ''}'),
              ),
          ],
        ),
      ),
    ),
  );
}
