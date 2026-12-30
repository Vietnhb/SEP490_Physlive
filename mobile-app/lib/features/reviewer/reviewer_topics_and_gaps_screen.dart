import 'package:flutter/material.dart';
import 'package:physlive_mobile/ui/web_feature.dart';

import 'package:physlive_mobile/core/api.dart';
import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';
import 'package:physlive_mobile/features/account/account_screens.dart';

/// MReviewerMore — Tab "Thêm" cho Kiểm duyệt (ẩn mục biên soạn nếu không có quyền CONTENT_EDIT).
class ReviewerMoreScreen extends StatelessWidget {
  const ReviewerMoreScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final user = SessionScope.of(context).user;
    final canEdit = user?.canEditContent ?? false;

    return Scaffold(
      appBar: const RoleTopBar(subtitle: 'Kiểm duyệt'),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 18, 16, 28),
        children: [
          Text(
            'Không gian kiểm duyệt',
            style: Theme.of(context).textTheme.headlineSmall?.copyWith(
              fontSize: 22,
              fontWeight: FontWeight.w800,
              color: p.brand,
            ),
          ),
          const SizedBox(height: 14),
          if (canEdit) ...[
            Card(
              clipBehavior: Clip.antiAlias,
              child: Column(
                children: [
                  _MoreTile(
                    icon: Icons.science_outlined,
                    title: 'Chủ đề vật lý',
                    subtitle: 'Phiên bản đang dùng, bản nháp và ngừng dùng',
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => const ReviewerTopicsScreen(),
                      ),
                    ),
                  ),
                  Divider(height: 1, indent: 68, color: p.line),
                  _MoreTile(
                    icon: Icons.functions_rounded,
                    title: 'Định luật cần rà soát',
                    subtitle:
                        'Các trường hợp mô phỏng chưa có định luật đối chiếu',
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => const ReviewerLawGapsScreen(),
                      ),
                    ),
                  ),
                  Divider(height: 1, indent: 68, color: p.line),
                  _MoreTile(
                    icon: Icons.bar_chart_rounded,
                    title: 'Token AI cá nhân',
                    subtitle: 'Thống kê token theo tháng, model & lịch sử của bạn',
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => const ReviewerAiUsageScreen(),
                      ),
                    ),
                  ),
                  Divider(height: 1, indent: 68, color: p.line),
                  _MoreTile(
                    icon: Icons.history_rounded,
                    title: 'Lịch sử thay đổi chủ đề',
                    subtitle:
                        'Nhật ký tạo mới, chỉnh sửa, phê duyệt và ngừng dùng',
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => const ReviewerSchemaHistoryScreen(),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
          ],
          Card(
            clipBehavior: Clip.antiAlias,
            child: Column(
              children: [
                _MoreTile(
                  icon: Icons.person_outline_rounded,
                  title: 'Hồ sơ & bảo mật',
                  subtitle: 'Thông tin cá nhân, mật khẩu, giao diện',
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => const AccountScreen()),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// MReviewerTopics & MReviewerTopic — Chủ đề vật lý (dùng đúng API /reviewer/schemas & lifecycle RETIRED theo version UUID).
class ReviewerTopicsScreen extends StatefulWidget {
  const ReviewerTopicsScreen({super.key, this.initialStatus = 'APPROVED'});
  final String initialStatus;

  @override
  State<ReviewerTopicsScreen> createState() => _ReviewerTopicsScreenState();
}

class _ReviewerTopicsScreenState extends State<ReviewerTopicsScreen> {
  late String _status = widget.initialStatus == 'DEPRECATED'
      ? 'RETIRED'
      : widget.initialStatus;
  String _gradeFilter = 'ALL';
  String _query = '';
  int _reload = 0;

  String _rawGradeOf(Json schema) {
    final def = schema['definition'] is Map
        ? asJson(schema['definition'])
        : const <String, dynamic>{};
    return (asString(def['grade']) ?? '').trim();
  }

  Future<List<Json>> _load() async =>
      asJsonList(await SessionScope.api(context).get('/reviewer/schemas'));

  Future<void> _openTopic(Json schema) async {
    final p = context.palette;
    final versionUuid = asString(schema['id']) ?? '';
    final schemaId = asString(schema['schemaId']) ?? versionUuid;
    final status = _normLifecycle(asString(schema['lifecycleStatus']));
    final def = schema['definition'] is Map
        ? asJson(schema['definition'])
        : const <String, dynamic>{};
    final grade = asString(def['grade']);
    final cat = def['lawCatalogue'] is Map
        ? asJson(def['lawCatalogue'])
        : const <String, dynamic>{};
    final laws = cat['laws'] is List
        ? (cat['laws'] as List).map(asJson).toList()
        : const <Json>[];
    final roles = cat['roles'] is Map
        ? asJson(cat['roles'])
        : const <String, dynamic>{};
    final objects = def['objectTypes'] is List
        ? (def['objectTypes'] as List).length
        : 0;

    final changed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      asString(schema['name']) ??
                          asString(schema['topic']) ??
                          schemaId,
                      style: Theme.of(ctx).textTheme.titleLarge,
                    ),
                  ),
                  const SizedBox(width: 8),
                  _lifecyclePill(status),
                ],
              ),
              const SizedBox(height: 8),
              InfoRow(label: 'Mã định danh', value: schemaId),
              if (grade != null && grade.isNotEmpty)
                InfoRow(label: 'Khối lớp', value: 'Lớp $grade'),
              InfoRow(
                label: 'Phiên bản',
                value: 'v${asString(schema['version']) ?? '1.0'}',
              ),
              InfoRow(
                label: 'Cấu trúc',
                value:
                    '${laws.length} định luật · ${roles.length} đại lượng · $objects đối tượng',
              ),
              if ((asString(schema['description']) ?? '').isNotEmpty) ...[
                const SizedBox(height: 8),
                Text(
                  asString(schema['description'])!,
                  style: TextStyle(color: p.muted, height: 1.45),
                ),
              ],
              if (laws.isNotEmpty) ...[
                const SizedBox(height: 12),
                Text(
                  'Sổ tay định luật (${laws.length})',
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 13.5,
                  ),
                ),
                const SizedBox(height: 4),
                Builder(
                  builder: (_) {
                    final grouped = <String, List<Json>>{};
                    for (final law in laws) {
                      final rawCur = asString(law['curriculum']) ?? '';
                      final part = rawCur.split(' – ').first.trim();
                      final key = part.isEmpty ? 'Chưa xếp vào phần nào' : part;
                      grouped.putIfAbsent(key, () => <Json>[]).add(law);
                    }
                    return Column(
                      children: [
                        for (final entry in grouped.entries)
                          ExpansionTile(
                            tilePadding: EdgeInsets.zero,
                            initiallyExpanded: grouped.length == 1,
                            title: Text(
                              '${entry.key} (${entry.value.length})',
                              style: const TextStyle(
                                fontWeight: FontWeight.w600,
                                fontSize: 13,
                              ),
                            ),
                            children: [
                              for (final law in entry.value)
                                ListTile(
                                  dense: true,
                                  contentPadding: const EdgeInsets.only(left: 8),
                                  title: Text(
                                    asString(law['title']) ??
                                        asString(law['id']) ??
                                        'Định luật',
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w600,
                                      fontSize: 13,
                                    ),
                                  ),
                                  subtitle:
                                      (asString(law['equation']) ??
                                              asString(law['formula']) ??
                                              '')
                                          .isNotEmpty
                                      ? Text(
                                          asString(law['equation']) ??
                                              asString(law['formula'])!,
                                          style: const TextStyle(
                                            fontFamily: 'monospace',
                                            fontSize: 12,
                                          ),
                                        )
                                      : null,
                                ),
                            ],
                          ),
                      ],
                    );
                  },
                ),
              ],
              const SizedBox(height: 8),
              Text(
                'Để thêm mới, nhân bản hoặc chỉnh sửa công thức định luật chi tiết, vui lòng thao tác trên bản Web.',
                style: TextStyle(color: p.muted, fontSize: 12),
              ),
              const SizedBox(height: 14),
              OutlinedButton.icon(
                onPressed: () => Navigator.push(
                  ctx,
                  MaterialPageRoute(
                    builder: (_) => const WebFeatureScreen(
                      title: 'Biên soạn chủ đề vật lý',
                      route: '/reviewer/topics',
                    ),
                  ),
                ),
                icon: const Icon(Icons.open_in_browser),
                label: const Text('Biên soạn trên website'),
              ),
            ],
          ),
        ),
      ),
    );
    if (changed == true && mounted) {
      showMessage(context, 'Đã cập nhật trạng thái phiên bản chủ đề.');
      setState(() => _reload++);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Scaffold(
      appBar: const RoleTopBar(subtitle: 'Kiểm duyệt', showBack: true),
      body: Loader<List<Json>>(
        load: _load,
        reloadKey: _reload,
        builder: (context, items, reload) {
          final allApproved = items
              .where(
                (s) =>
                    _normLifecycle(asString(s['lifecycleStatus'])) ==
                    'APPROVED',
              )
              .toList();

          // Unique topics approved within the last 30 days
          final cutoff = DateTime.now().subtract(const Duration(days: 30));
          final recentSchemas = <String>{};
          for (final s in items) {
            final stamp =
                asString(s['approvedAt']) ??
                (_normLifecycle(asString(s['lifecycleStatus'])) == 'APPROVED'
                    ? asString(s['createdAt'])
                    : null);
            if (stamp == null || stamp.isEmpty) continue;
            final dt = DateTime.tryParse(stamp);
            if (dt != null && !dt.isBefore(cutoff)) {
              final sid = (asString(s['schemaId']) ?? asString(s['id']) ?? '')
                  .toLowerCase();
              if (sid.isNotEmpty) recentSchemas.add(sid);
            }
          }

          // Grade counts across active (APPROVED) topics & available filter grades
          final gradeCounts = <String, int>{'10': 0, '11': 0, '12': 0};
          var approvedUnset = 0;
          for (final s in allApproved) {
            final g = _rawGradeOf(s);
            if (g.isEmpty) {
              approvedUnset += 1;
            } else {
              gradeCounts[g] = (gradeCounts[g] ?? 0) + 1;
            }
          }
          final extraGrades = <String>{};
          var anyUnset = false;
          for (final s in items) {
            final g = _rawGradeOf(s);
            if (g.isEmpty) {
              anyUnset = true;
            } else if (g != '10' && g != '11' && g != '12') {
              extraGrades.add(g);
            }
          }
          final sortedExtra = extraGrades.toList()..sort();
          final filterGrades = ['10', '11', '12', ...sortedExtra];

          // Scope status counts by selected grade filter
          final gradeScoped = _gradeFilter == 'ALL'
              ? items
              : items.where((s) {
                  final g = _rawGradeOf(s);
                  return _gradeFilter == 'UNSET'
                      ? g.isEmpty
                      : g == _gradeFilter;
                }).toList();

          final approved = gradeScoped
              .where(
                (s) =>
                    _normLifecycle(asString(s['lifecycleStatus'])) ==
                    'APPROVED',
              )
              .toList();
          final draft = gradeScoped
              .where(
                (s) =>
                    _normLifecycle(asString(s['lifecycleStatus'])) == 'DRAFT',
              )
              .toList();
          final retired = gradeScoped
              .where(
                (s) =>
                    _normLifecycle(asString(s['lifecycleStatus'])) == 'RETIRED',
              )
              .toList();
          final q = _query.trim().folded;
          final shown =
              switch (_status) {
                    'DRAFT' => draft,
                    'RETIRED' => retired,
                    'ALL' => gradeScoped,
                    _ => approved,
                  }
                  .where((s) {
                    if (q.isEmpty) return true;
                    final g = _rawGradeOf(s);
                    final hay =
                        '${asString(s['name']) ?? ''} ${asString(s['topic']) ?? ''} ${asString(s['schemaId']) ?? ''} ${g.isNotEmpty ? 'lớp $g' : ''}'
                            .toLowerCase();
                    return hay.folded.contains(q);
                  })
                  .toList();

          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Chủ đề vật lý',
                            style: Theme.of(context).textTheme.headlineSmall
                                ?.copyWith(
                                  fontSize: 22,
                                  fontWeight: FontWeight.w800,
                                  color: p.brand,
                                ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Mỗi chủ đề chỉ có một phiên bản đang dùng.',
                            style: TextStyle(color: p.muted, fontSize: 13),
                          ),
                        ],
                      ),
                    ),
                    OutlinedButton.icon(
                      onPressed: () => Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => const ReviewerSchemaHistoryScreen(),
                        ),
                      ),
                      icon: const Icon(Icons.history_rounded, size: 17),
                      label: const Text('Lịch sử'),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 12,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Số lượng chủ đề có trong từng lớp',
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w600,
                            color: p.muted,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Wrap(
                          spacing: 14,
                          runSpacing: 6,
                          children: [
                            for (final entry in gradeCounts.entries)
                              RichText(
                                text: TextSpan(
                                  style: TextStyle(
                                    fontSize: 13.5,
                                    color: p.muted,
                                  ),
                                  children: [
                                    TextSpan(text: 'Lớp ${entry.key}: '),
                                    TextSpan(
                                      text: '${entry.value}',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w700,
                                        color: p.ink,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            if (approvedUnset > 0)
                              RichText(
                                text: TextSpan(
                                  style: TextStyle(
                                    fontSize: 13.5,
                                    color: p.muted,
                                  ),
                                  children: [
                                    const TextSpan(text: 'Chưa gắn lớp: '),
                                    TextSpan(
                                      text: '$approvedUnset',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w700,
                                        color: p.ink,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                          ],
                        ),
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 10),
                          child: Divider(height: 1, color: p.line),
                        ),
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                'Đã duyệt gần đây (30 ngày qua)',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w600,
                                  color: p.muted,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Text(
                              '${recentSchemas.length} chủ đề',
                              style: TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w700,
                                color: p.brand,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                SearchBox(
                  hint: 'Tìm tên hoặc mã chủ đề...',
                  onChanged: (v) => setState(() => _query = v),
                ),
                const SizedBox(height: 10),
                ChoiceRow<String>(
                  selected: _gradeFilter,
                  onSelected: (v) => setState(() => _gradeFilter = v),
                  options: [
                    ('ALL', 'Tất cả lớp', null),
                    for (final g in filterGrades) (g, 'Lớp $g', null),
                    if (anyUnset) ('UNSET', 'Chưa gắn lớp', null),
                  ],
                ),
                const SizedBox(height: 8),
                ChoiceRow<String>(
                  selected: _status,
                  onSelected: (v) => setState(() => _status = v),
                  options: [
                    ('APPROVED', 'Đang dùng', approved.length),
                    ('DRAFT', 'Bản nháp', draft.length),
                    ('RETIRED', 'Ngừng dùng', retired.length),
                    ('ALL', 'Tất cả', gradeScoped.length),
                  ],
                ),
                const SizedBox(height: 12),
                if (shown.isEmpty)
                  const EmptyState(
                    art: Art.library,
                    title: 'Không có chủ đề nào trong mục này',
                  )
                else
                  Card(
                    clipBehavior: Clip.antiAlias,
                    child: Column(
                      children: [
                        for (var i = 0; i < shown.length; i++) ...[
                          if (i > 0)
                            Divider(height: 1, indent: 68, color: p.line),
                          Builder(
                            builder: (context) {
                              final item = shown[i];
                              final grade = _rawGradeOf(item);
                              final st = _normLifecycle(
                                asString(item['lifecycleStatus']),
                              );
                              return ListTile(
                                onTap: () => _openTopic(item),
                                leading: Container(
                                  width: 40,
                                  height: 40,
                                  decoration: BoxDecoration(
                                    color: p.blue.bg,
                                    shape: BoxShape.circle,
                                  ),
                                  child: Icon(
                                    Icons.science_outlined,
                                    color: p.blue.fg,
                                    size: 20,
                                  ),
                                ),
                                title: Text(
                                  asString(item['name']) ??
                                      asString(item['topic']) ??
                                      'Chủ đề',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                subtitle: Text(
                                  [
                                    asString(item['schemaId']) ??
                                        asString(item['topic']) ??
                                        '',
                                    if (grade.isNotEmpty) 'Lớp $grade',
                                    'v${asString(item['version']) ?? '1.0'}',
                                  ].where((s) => s.isNotEmpty).join(' · '),
                                  style: TextStyle(
                                    color: p.muted,
                                    fontSize: 12,
                                  ),
                                ),
                                trailing: _lifecyclePill(st),
                              );
                            },
                          ),
                        ],
                      ],
                    ),
                  ),
              ],
            ),
          );
        },
      ),
    );
  }
}

String _normLifecycle(String? raw) {
  final upper = (raw ?? 'DRAFT').toUpperCase();
  if (upper == 'DEPRECATED') return 'RETIRED';
  return upper;
}

Pill _lifecyclePill(String status) => switch (_normLifecycle(status)) {
  'APPROVED' => const Pill('Đang dùng', tone: Tone.success),
  'DRAFT' => const Pill('Bản nháp', tone: Tone.warning),
  _ => const Pill('Ngừng dùng'),
};

/// Lịch sử thay đổi phiên bản chủ đề thật từ GET /reviewer/schemas/history.
class ReviewerSchemaHistoryScreen extends StatefulWidget {
  const ReviewerSchemaHistoryScreen({super.key});

  @override
  State<ReviewerSchemaHistoryScreen> createState() =>
      _ReviewerSchemaHistoryScreenState();
}

class _ReviewerSchemaHistoryScreenState
    extends State<ReviewerSchemaHistoryScreen> {
  String _action = 'ALL'; // ALL, CREATE, UPDATE, APPROVE, RETIRE
  String _query = '';

  Future<List<Json>> _load() async => asJsonList(
    await SessionScope.api(context).get('/reviewer/schemas/history'),
  );

  bool _matchesAction(String action) => switch (_action) {
    'CREATE' => action == 'CREATE_DRAFT',
    'UPDATE' => action == 'UPDATE_DRAFT',
    'APPROVE' => action == 'APPROVE',
    'RETIRE' => action == 'RETIRE' || action == 'AUTO_RETIRE',
    _ => true,
  };

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Scaffold(
      appBar: const RoleTopBar(subtitle: 'Kiểm duyệt', showBack: true),
      body: Loader<List<Json>>(
        load: _load,
        builder: (context, items, reload) {
          final q = _query.trim().folded;
          final shown = items.where((e) {
            final act = (asString(e['action']) ?? '').toUpperCase();
            if (!_matchesAction(act)) return false;
            if (q.isEmpty) return true;
            return '${asString(e['topicName']) ?? ''} ${asString(e['schemaId']) ?? ''} ${asString(e['version']) ?? ''} ${asString(e['actorName']) ?? ''} ${asString(e['actorEmail']) ?? ''} ${asString(e['note']) ?? ''}'
                .folded
                .contains(q);
          }).toList();

          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
              children: [
                Text(
                  'Lịch sử thay đổi chủ đề',
                  style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    color: p.brand,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Ghi nhận người tạo, người sửa và người phê duyệt từng phiên bản chủ đề.',
                  style: TextStyle(color: p.muted, fontSize: 13),
                ),
                const SizedBox(height: 12),
                SearchBox(
                  hint: 'Tìm chủ đề, phiên bản, người thực hiện...',
                  onChanged: (v) => setState(() => _query = v),
                ),
                const SizedBox(height: 10),
                ChoiceRow<String>(
                  selected: _action,
                  onSelected: (v) => setState(() => _action = v),
                  options: const [
                    ('ALL', 'Tất cả', null),
                    ('CREATE', 'Tạo mới', null),
                    ('UPDATE', 'Chỉnh sửa', null),
                    ('APPROVE', 'Phê duyệt', null),
                    ('RETIRE', 'Ngừng dùng', null),
                  ],
                ),
                const SizedBox(height: 12),
                if (shown.isEmpty)
                  const EmptyState(
                    art: Art.empty,
                    title: 'Chưa có lịch sử thay đổi phù hợp',
                  )
                else
                  for (final entry in shown) ...[
                    Builder(
                      builder: (context) {
                        final act = (asString(entry['action']) ?? '')
                            .toUpperCase();
                        final actor =
                            asString(entry['actorName']) ??
                            asString(entry['actorEmail']) ??
                            'Hệ thống';
                        final fromSt = asString(entry['fromStatus']);
                        final toSt = asString(entry['toStatus']);
                        final note = asString(entry['note']);
                        return ListCard(
                          title:
                              '${asString(entry['topicName']) ?? asString(entry['schemaId']) ?? 'Chủ đề'} · v${asString(entry['version']) ?? ''}',
                          subtitle: [
                            actor,
                            if (fromSt != null || toSt != null)
                              '${fromSt != null ? '${_lifecycleText(fromSt)} → ' : ''}${_lifecycleText(toSt)}',
                            if (note != null && note.isNotEmpty) note,
                          ].join(' · '),
                          trailing: _auditActionPill(act),
                          footer: MetaLine(
                            icon: Icons.schedule_rounded,
                            text: formatDateTime(asDate(entry['createdAt'])),
                          ),
                        );
                      },
                    ),
                    const SizedBox(height: 10),
                  ],
              ],
            ),
          );
        },
      ),
    );
  }
}

String _lifecycleText(String? status) => switch (_normLifecycle(status)) {
  'APPROVED' => 'Đang dùng',
  'DRAFT' => 'Bản nháp',
  'RETIRED' => 'Ngừng dùng',
  _ => status ?? '—',
};

Pill _auditActionPill(String action) => switch (action) {
  'CREATE_DRAFT' => const Pill('Tạo bản nháp', tone: Tone.warning),
  'UPDATE_DRAFT' => const Pill('Cập nhật nháp', tone: Tone.info),
  'APPROVE' => const Pill('Phê duyệt', tone: Tone.success),
  'RETIRE' => const Pill('Ngừng dùng'),
  'AUTO_RETIRE' => const Pill('Tự ngừng dùng'),
  _ => Pill(action),
};

const _gapKinds = <String, ({String short, String todo})>{
  'UNCHECKED': (
    short: 'Đại lượng chưa có định luật kiểm chứng',
    todo: 'Thêm định luật kiểm chứng cho đại lượng này vào chủ đề liên quan.',
  ),
  'NO_ROLE': (
    short: 'Đại lượng chưa có trong danh mục',
    todo:
        'Bổ sung đại lượng này vào danh mục của chủ đề, rồi thêm định luật tương ứng.',
  ),
  'AMBIGUOUS': (
    short: 'Chưa phân biệt được đại lượng áp dụng',
    todo:
        'Bổ sung điều kiện áp dụng và phạm vi cho định luật để hệ thống chọn đúng một đại lượng.',
  ),
  'VIOLATION': (
    short: 'Kết quả không thỏa mãn định luật',
    todo:
        'Kiểm tra xem mô hình AI tính sai hay định luật đang viết quá chặt, rồi điều chỉnh nếu cần.',
  ),
  'COMPLAINT': (
    short: 'Chuyển từ khiếu nại mô phỏng',
    todo:
        'Kiểm tra lại định luật và dữ liệu chuẩn của chủ đề liên quan; nếu mô phỏng đúng thì chọn Không cần bổ sung.',
  ),
};

class _LawGapsBundle {
  _LawGapsBundle(this.items, this.counts, this.topicNames);
  final List<Json> items;
  final Json counts;
  final Map<String, String> topicNames;
}

/// MReviewerGaps — Định luật cần rà soát (đủ lọc loại, chủ đề, người nhận, claim/release, mở lại, thống nhất thuật ngữ).
class ReviewerLawGapsScreen extends StatefulWidget {
  const ReviewerLawGapsScreen({super.key, this.embedded = false});
  final bool embedded;

  @override
  State<ReviewerLawGapsScreen> createState() => _ReviewerLawGapsScreenState();
}

class _ReviewerLawGapsScreenState extends State<ReviewerLawGapsScreen> {
  String _status = 'OPEN';
  String _claimFilter = 'ALL'; // ALL, MINE, UNASSIGNED
  String _kindFilter = 'ALL';
  String _topicFilter = 'ALL';
  String _query = '';
  int _reload = 0;

  Future<_LawGapsBundle> _load() async {
    final api = SessionScope.api(context);
    final results = await Future.wait([
      api
          .get('/reviewer/law-gaps', query: {'status': _status})
          .then<List<Json>>(asJsonList),
      api
          .get('/reviewer/law-gaps/counts')
          .then<Json>(asJson, onError: (_) => <String, dynamic>{}),
      api
          .get('/schemas/topic-names')
          .then<List<Json>>(asJsonList, onError: (_) => const <Json>[]),
    ]);
    final topicMap = <String, String>{};
    for (final row in results[2] as List<Json>) {
      final code = asString(row['topic']);
      final name = asString(row['name']);
      if (code != null && code.isNotEmpty && name != null && name.isNotEmpty) {
        topicMap.putIfAbsent(code, () => name);
      }
    }
    return _LawGapsBundle(
      results[0] as List<Json>,
      results[1] as Json,
      topicMap,
    );
  }

  Future<void> _openGap(Json gap, Map<String, String> topicNames) async {
    final changed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _LawGapSheet(gap: gap, topicNames: topicNames),
    );
    if (changed == true && mounted) setState(() => _reload++);
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final me = SessionScope.of(context).user;
    return Scaffold(
      appBar: RoleTopBar(subtitle: 'Kiểm duyệt', showBack: !widget.embedded),
      body: Loader<_LawGapsBundle>(
        load: _load,
        reloadKey: _reload,
        builder: (context, bundle, reload) {
          final counts = bundle.counts;
          final topicNames = bundle.topicNames;
          String topicLabel(String? code) =>
              (code != null && topicNames[code] != null)
              ? topicNames[code]!
              : (code ?? 'Chưa gắn chủ đề');

          final visibleByClaim = _status == 'OPEN'
              ? bundle.items.where((g) {
                  final assignedId = asInt(g['assignedToId']);
                  return assignedId == null ||
                      (me != null && assignedId == me.id);
                }).toList()
              : bundle.items;

          final availableTopics = <String>{
            for (final g in visibleByClaim)
              if ((asString(g['topic']) ?? '').isNotEmpty)
                asString(g['topic'])!,
          }.toList()..sort((a, b) => topicLabel(a).compareTo(topicLabel(b)));
          final effectiveTopic =
              _topicFilter != 'ALL' && availableTopics.contains(_topicFilter)
              ? _topicFilter
              : 'ALL';

          final q = _query.trim().folded;
          final shown = visibleByClaim.where((g) {
            if (_status == 'OPEN' && _claimFilter != 'ALL') {
              final assignedId = asInt(g['assignedToId']);
              if (_claimFilter == 'MINE' && (me == null || assignedId != me.id))
                return false;
              if (_claimFilter == 'UNASSIGNED' && assignedId != null)
                return false;
            }
            final kind = (asString(g['kind']) ?? '').toUpperCase();
            if (_kindFilter != 'ALL' && kind != _kindFilter) return false;
            if (effectiveTopic != 'ALL' &&
                asString(g['topic']) != effectiveTopic)
              return false;
            if (q.isEmpty) return true;
            final kindText = _gapKinds[kind]?.short ?? kind;
            return '${asString(g['label']) ?? ''} ${asString(g['role']) ?? ''} ${asString(g['unit']) ?? ''} ${topicLabel(asString(g['topic']))} ${asString(g['exampleDescription']) ?? ''} ${asString(g['exampleFormula']) ?? ''} $kindText'
                .folded
                .contains(q);
          }).toList();

          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
              children: [
                Text(
                  'Định luật cần rà soát',
                  style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    color: p.brand,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Các trường hợp định luật chưa kiểm được mô phỏng. Mục "Đã bổ sung" tự mở lại nếu lỗi tái diễn.',
                  style: TextStyle(color: p.muted, fontSize: 13),
                ),
                const SizedBox(height: 12),
                SearchBox(
                  hint: 'Tìm đại lượng, đơn vị, công thức, chủ đề...',
                  onChanged: (v) => setState(() => _query = v),
                ),
                const SizedBox(height: 10),
                ChoiceRow<String>(
                  selected: _status,
                  onSelected: (v) => setState(() {
                    _status = v;
                    _claimFilter = 'ALL';
                    _topicFilter = 'ALL';
                    _reload++;
                  }),
                  options: [
                    ('OPEN', 'Cần xử lý', asInt(counts['OPEN'])),
                    ('RESOLVED', 'Đã bổ sung', asInt(counts['RESOLVED'])),
                    (
                      'DISMISSED',
                      'Không cần bổ sung',
                      asInt(counts['DISMISSED']),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: _kindFilter,
                  isExpanded: true,
                  decoration: const InputDecoration(
                    labelText: 'Lọc theo loại khoảng trống',
                    isDense: true,
                    contentPadding: EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 10,
                    ),
                  ),
                  items: [
                    const DropdownMenuItem(
                      value: 'ALL',
                      child: Text('Tất cả loại'),
                    ),
                    for (final entry in _gapKinds.entries)
                      DropdownMenuItem(
                        value: entry.key,
                        child: Text(
                          entry.value.short,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                  ],
                  onChanged: (v) => setState(() => _kindFilter = v ?? 'ALL'),
                ),
                if (availableTopics.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: effectiveTopic,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Lọc theo chủ đề vật lý',
                      isDense: true,
                      contentPadding: EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 10,
                      ),
                    ),
                    items: [
                      const DropdownMenuItem(
                        value: 'ALL',
                        child: Text('Tất cả chủ đề'),
                      ),
                      for (final t in availableTopics)
                        DropdownMenuItem(
                          value: t,
                          child: Text(
                            topicLabel(t),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                    ],
                    onChanged: (v) => setState(() => _topicFilter = v ?? 'ALL'),
                  ),
                ],
                if (_status == 'OPEN') ...[
                  const SizedBox(height: 10),
                  ChoiceRow<String>(
                    selected: _claimFilter,
                    onSelected: (v) => setState(() => _claimFilter = v),
                    options: const [
                      ('ALL', 'Tất cả', null),
                      ('MINE', 'Tôi đã nhận', null),
                      ('UNASSIGNED', 'Chưa ai nhận', null),
                    ],
                  ),
                ],
                const SizedBox(height: 12),
                if (shown.isEmpty)
                  EmptyState(
                    art:
                        _status == 'OPEN' &&
                            _kindFilter == 'ALL' &&
                            effectiveTopic == 'ALL' &&
                            _claimFilter == 'ALL' &&
                            q.isEmpty
                        ? Art.success
                        : Art.empty,
                    title:
                        _kindFilter != 'ALL' ||
                            effectiveTopic != 'ALL' ||
                            _claimFilter != 'ALL' ||
                            q.isNotEmpty
                        ? 'Không có mục nào khớp bộ lọc'
                        : (_status == 'OPEN'
                              ? 'Không còn mục cần xử lý'
                              : 'Chưa có mục nào'),
                  )
                else
                  for (final g in shown) ...[
                    Builder(
                      builder: (context) {
                        final kind = (asString(g['kind']) ?? '').toUpperCase();
                        final kindLabel = _gapKinds[kind]?.short ?? kind;
                        final roleOrLabel = kind == 'UNCHECKED'
                            ? (asString(g['role']) ??
                                  asString(g['label']) ??
                                  '')
                            : (asString(g['label']) ??
                                  asString(g['role']) ??
                                  '');
                        final unit = asString(g['unit']);
                        final assignedId = asInt(g['assignedToId']);
                        final claimedByMe =
                            assignedId != null &&
                            me != null &&
                            assignedId == me.id;
                        final claimLabel = _status == 'OPEN'
                            ? (claimedByMe
                                  ? ' · Bạn đang nhận'
                                  : ' · Chưa ai nhận')
                            : '';
                        return ListCard(
                          onTap: () => _openGap(g, topicNames),
                          title: [
                            kindLabel,
                            if (roleOrLabel.isNotEmpty) roleOrLabel,
                            if (unit != null && unit.isNotEmpty) '($unit)',
                          ].join(' · '),
                          subtitle:
                              '${topicLabel(asString(g['topic']))} · gặp ${g['occurrences'] ?? 1} lần$claimLabel',
                          trailing: _status == 'OPEN'
                              ? const Pill('Cần xử lý', tone: Tone.warning)
                              : _status == 'RESOLVED'
                              ? const Pill('Đã bổ sung', tone: Tone.success)
                              : const Pill('Không cần bổ sung'),
                          footer: MetaLine(
                            icon: Icons.schedule_rounded,
                            text: formatDateTime(
                              asDate(g['updatedAt']) ?? asDate(g['createdAt']),
                            ),
                            trailing: Icon(
                              Icons.chevron_right_rounded,
                              color: p.muted,
                              size: 18,
                            ),
                          ),
                        );
                      },
                    ),
                    const SizedBox(height: 10),
                  ],
              ],
            ),
          );
        },
      ),
    );
  }
}

class _LawGapSheet extends StatefulWidget {
  const _LawGapSheet({required this.gap, required this.topicNames});
  final Json gap;
  final Map<String, String> topicNames;

  @override
  State<_LawGapSheet> createState() => _LawGapSheetState();
}

class _LawGapSheetState extends State<_LawGapSheet> {
  late Json _gap = Map<String, dynamic>.from(widget.gap);
  late final _note = TextEditingController(
    text: asString(widget.gap['note']) ?? '',
  );
  bool _busy = false;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _toggleClaim(bool release) async {
    final id = asString(_gap['id']) ?? '';
    setState(() => _busy = true);
    try {
      final updated = asJson(
        await SessionScope.api(context).post(
          '/reviewer/law-gaps/$id/claim',
          null,
          const Duration(seconds: 20),
          {'release': '$release', 'force': 'false'},
        ),
      );
      if (!mounted) return;
      setState(() => _gap = updated);
      showMessage(
        context,
        release ? 'Đã bỏ nhận xử lý.' : 'Đã nhận xử lý mục rà soát.',
      );
    } catch (e) {
      if (!mounted) return;
      showMessage(context, errorText(e), error: true);
      if (e is ApiException && e.status == 409) {
        Navigator.of(context).pop(true);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _decide(String nextStatus) async {
    final id = asString(_gap['id']) ?? '';
    setState(() => _busy = true);
    try {
      await SessionScope.api(context).put('/reviewer/law-gaps/$id', {
        'status': nextStatus,
        'note': _note.text.trim(),
      });
      if (!mounted) return;
      Navigator.of(context).pop(true);
      final msg = switch (nextStatus) {
        'RESOLVED' => 'Đã đánh dấu bổ sung định luật.',
        'DISMISSED' => 'Đã đánh dấu không cần bổ sung.',
        'OPEN' => 'Đã mở lại mục rà soát.',
        _ => 'Đã cập nhật.',
      };
      showMessage(context, msg);
    } catch (e) {
      if (!mounted) return;
      showMessage(context, errorText(e), error: true);
      if (e is ApiException && e.status == 409) {
        Navigator.of(context).pop(true);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final me = SessionScope.of(context).user;
    final g = _gap;
    final status = (asString(g['status']) ?? 'OPEN').toUpperCase();
    final kind = (asString(g['kind']) ?? '').toUpperCase();
    final kindMeta = _gapKinds[kind];
    final topicCode = asString(g['topic']);
    final topicLabel =
        (topicCode != null && widget.topicNames[topicCode] != null)
        ? widget.topicNames[topicCode]!
        : (topicCode ?? 'Chưa gắn chủ đề');
    final unit = asString(g['unit']);
    final role = asString(g['role']);
    final label = asString(g['label']);
    final complaintId = asString(g['sourceComplaintId']);
    final assignedId = asInt(g['assignedToId']);
    final claimedByMe = assignedId != null && me != null && assignedId == me.id;

    return Padding(
      padding: EdgeInsets.fromLTRB(
        20,
        4,
        20,
        MediaQuery.of(context).viewInsets.bottom + 24,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              kindMeta?.short ?? 'Định luật cần rà soát',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                Pill('Gặp ${g['occurrences'] ?? 1} lần', tone: Tone.warning),
                if (status == 'OPEN')
                  Pill(
                    claimedByMe ? 'Bạn đang nhận xử lý' : 'Chưa ai nhận',
                    tone: claimedByMe ? Tone.info : Tone.neutral,
                  ),
                if (complaintId != null && complaintId.isNotEmpty)
                  Pill(
                    'Từ khiếu nại KN-${complaintId.length >= 8 ? complaintId.substring(0, 8).toUpperCase() : complaintId.toUpperCase()}',
                    tone: Tone.accent,
                  ),
              ],
            ),
            const SizedBox(height: 8),
            InfoRow(label: 'Chủ đề', value: topicLabel),
            if ((label ?? role ?? '').isNotEmpty)
              InfoRow(
                label: 'Đại lượng',
                value:
                    '${label ?? role}${unit != null && unit.isNotEmpty ? ' ($unit)' : ''}',
              ),
            if (kindMeta != null) ...[
              const SizedBox(height: 8),
              Text(
                'Việc cần làm: ${kindMeta.todo}',
                style: TextStyle(color: p.muted, fontSize: 13, height: 1.4),
              ),
            ],
            if ((asString(g['exampleDescription']) ?? '').isNotEmpty) ...[
              const SizedBox(height: 12),
              Text(
                kind == 'COMPLAINT'
                    ? 'Nội dung khiếu nại'
                    : 'Mô tả của giáo viên (ví dụ gần nhất)',
                style: TextStyle(
                  color: p.muted,
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 4),
              SelectableText(
                asString(g['exampleDescription'])!,
                style: const TextStyle(height: 1.45),
              ),
            ],
            if ((asString(g['exampleFormula']) ?? '').isNotEmpty) ...[
              const SizedBox(height: 10),
              Text(
                kind == 'COMPLAINT'
                    ? 'Ghi chú từ người kiểm duyệt'
                    : 'Công thức AI đã viết',
                style: TextStyle(
                  color: p.muted,
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 4),
              SelectableText(
                asString(g['exampleFormula'])!,
                style: const TextStyle(fontFamily: 'monospace'),
              ),
            ],
            if (status == 'OPEN') ...[
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: _busy ? null : () => _toggleClaim(claimedByMe),
                child: Text(claimedByMe ? 'Bỏ nhận xử lý' : 'Nhận xử lý'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _note,
                enabled: !_busy,
                minLines: 2,
                maxLines: 4,
                decoration: const InputDecoration(
                  labelText: 'Ghi chú xử lý (không bắt buộc)',
                  hintText: 'Ví dụ: Đã thêm định luật ... vào chủ đề ...',
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: _busy ? null : () => _decide('DISMISSED'),
                      child: const Text('Không cần bổ sung'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton(
                      onPressed: _busy ? null : () => _decide('RESOLVED'),
                      child: const Text('Đã bổ sung định luật'),
                    ),
                  ),
                ],
              ),
            ] else ...[
              if ((asString(g['decidedByName']) ?? '').isNotEmpty) ...[
                const SizedBox(height: 10),
                InfoRow(
                  label: 'Người xử lý',
                  value:
                      '${asString(g['decidedByName'])}${asDate(g['decidedAt']) != null ? ' · ${formatDateTime(asDate(g['decidedAt']))}' : ''}',
                  strong: false,
                ),
              ],
              if ((asString(g['note']) ?? '').isNotEmpty)
                InfoRow(
                  label: 'Ghi chú xử lý',
                  value: asString(g['note'])!,
                  strong: false,
                ),
              const SizedBox(height: 14),
              OutlinedButton.icon(
                onPressed: _busy ? null : () => _decide('OPEN'),
                icon: const Icon(Icons.refresh_rounded, size: 18),
                label: const Text('Mở lại rà soát'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _MoreTile extends StatelessWidget {
  const _MoreTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Row(
          children: [
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(
                color: p.blue.bg,
                shape: BoxShape.circle,
              ),
              child: Icon(icon, color: p.blue.fg, size: 20),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 14.5,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    style: TextStyle(color: p.muted, fontSize: 12),
                  ),
                ],
              ),
            ),
            Icon(Icons.chevron_right_rounded, color: p.muted, size: 20),
          ],
        ),
      ),
    );
  }
}

String _formatTokenCount(int value) {
  final str = value.toString();
  final buf = StringBuffer();
  for (var i = 0; i < str.length; i++) {
    final fromRight = str.length - i;
    if (i > 0 && fromRight % 3 == 0) buf.write('.');
    buf.write(str[i]);
  }
  return buf.toString();
}

String _formatMonthYm(String? ym) {
  if (ym == null || ym.isEmpty || ym == 'ALL') return 'Tất cả thời gian';
  final parts = ym.split('-');
  if (parts.length == 2) {
    return 'Tháng ${int.tryParse(parts[1]) ?? parts[1]}/${parts[0]}';
  }
  return ym;
}

String _operationTitle(String op) {
  switch (op) {
    case 'SANDBOX_MODEL':
    case 'MODEL':
      return 'Phân tích đề';
    case 'SANDBOX_SCENE':
    case 'SCENE':
      return 'Dựng mô phỏng';
    case 'SANDBOX_OCR':
    case 'OCR':
      return 'Đọc ảnh đề';
    case 'SANDBOX_EXTRACT_MODEL':
      return 'Trích xuất chủ đề';
    case 'SANDBOX_EXTRACT_OCR':
      return 'Đọc ảnh tài liệu';
    default:
      return op;
  }
}

String _schemaStatusText(String? status) {
  switch (status) {
    case 'APPROVED':
      return 'Đang dùng';
    case 'DRAFT':
      return 'Bản nháp';
    case 'RETIRED':
      return 'Ngừng dùng';
    case 'UNSAVED_DRAFT':
      return 'Nháp chưa lưu';
    case 'DELETED':
      return 'Bản nháp đã xóa';
    default:
      return '';
  }
}

Tone _schemaStatusTone(String? status) {
  switch (status) {
    case 'APPROVED':
      return Tone.success;
    case 'DRAFT':
    case 'UNSAVED_DRAFT':
      return Tone.warning;
    case 'DELETED':
      return Tone.danger;
    default:
      return Tone.neutral;
  }
}

/// Thẻ tóm tắt Token AI cá nhân trên trang Tổng quan (chỉ đọc, không nhập key trên Mobile).
class ReviewerPersonalAiTokenCard extends StatelessWidget {
  const ReviewerPersonalAiTokenCard({
    super.key,
    required this.usage,
    required this.onOpenDetail,
  });

  final Json usage;
  final VoidCallback onOpenDetail;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final currentMonth = asString(usage['currentMonth']);
    final currentTokens = asInt(usage['currentMonthTokens']) ?? 0;
    final currentCalls = asInt(usage['currentMonthCalls']) ?? 0;
    final totalTokens = asInt(usage['totalTokens']) ?? 0;
    final totalCalls = asInt(usage['totalCalls']) ?? 0;
    final history = usage['monthlyHistory'] is List
        ? (usage['monthlyHistory'] as List).map(asJson).take(4).toList()
        : const <Json>[];
    final maxTokens = history.fold<int>(
      1,
      (prev, item) => (asInt(item['tokens']) ?? 0) > prev
          ? (asInt(item['tokens']) ?? 0)
          : prev,
    );

    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onOpenDetail,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'Token AI cá nhân theo tháng',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  Text(
                    'Chi tiết →',
                    style: TextStyle(
                      color: p.brand,
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: p.teal.bg,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _formatMonthYm(currentMonth),
                            style: TextStyle(color: p.muted, fontSize: 11.5),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            _formatTokenCount(currentTokens),
                            style: TextStyle(
                              color: p.teal.fg,
                              fontWeight: FontWeight.w700,
                              fontSize: 18,
                            ),
                          ),
                          Text(
                            '$currentCalls lượt gọi',
                            style: TextStyle(color: p.muted, fontSize: 11),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: p.blue.bg,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Tổng tích luỹ',
                            style: TextStyle(color: p.muted, fontSize: 11.5),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            _formatTokenCount(totalTokens),
                            style: TextStyle(
                              color: p.blue.fg,
                              fontWeight: FontWeight.w700,
                              fontSize: 18,
                            ),
                          ),
                          Text(
                            '$totalCalls lượt từ trước đến nay',
                            style: TextStyle(color: p.muted, fontSize: 11),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
              if (history.isNotEmpty) ...[
                const SizedBox(height: 12),
                for (final item in history) ...[
                  Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              '${_formatMonthYm(asString(item['month']))} (${asInt(item['calls']) ?? 0} lượt)',
                              style: const TextStyle(fontSize: 12),
                            ),
                            Text(
                              _formatTokenCount(asInt(item['tokens']) ?? 0),
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 4),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(999),
                          child: LinearProgressIndicator(
                            minHeight: 5,
                            value: ((asInt(item['tokens']) ?? 0) / maxTokens)
                                .clamp(0.06, 1.0),
                            color: asString(item['month']) == currentMonth
                                ? p.teal.fg
                                : p.blue.fg,
                            backgroundColor: p.line,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// MReviewerAiUsage — Xem thống kê & lịch sử Token AI cá nhân (chỉ đọc, không cấu hình API Key trên Mobile).
class ReviewerAiUsageScreen extends StatefulWidget {
  const ReviewerAiUsageScreen({super.key});

  @override
  State<ReviewerAiUsageScreen> createState() => _ReviewerAiUsageScreenState();
}

class _ReviewerAiUsageScreenState extends State<ReviewerAiUsageScreen> {
  String _selectedMonth = '';
  int _reloadTick = 0;

  Future<Json> _load(BuildContext context) async {
    final raw = await SessionScope.api(
      context,
    ).get('/reviewer/ai-usage', query: _selectedMonth.isEmpty ? null : {'month': _selectedMonth});
    return asJson(raw);
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;

    return Scaffold(
      appBar: AppBar(title: const Text('Token AI cá nhân')),
      body: Loader<Json>(
        key: ValueKey('ai_usage_${_selectedMonth}_$_reloadTick'),
        load: () => _load(context),
        builder: (context, data, reload) {
          final currentMonth = asString(data['currentMonth']) ?? '';
          final selectedMonth = asString(data['selectedMonth']) ?? currentMonth;
          final tokens = asInt(data['selectedMonthTokens']) ?? 0;
          final calls = asInt(data['selectedMonthCalls']) ?? 0;
          final avg = calls > 0 ? (tokens / calls).round() : 0;

          final history = data['monthlyHistory'] is List
              ? (data['monthlyHistory'] as List).map(asJson).toList()
              : const <Json>[];
          final months = <String>{
            if (currentMonth.isNotEmpty) currentMonth,
            for (final h in history)
              if ((asString(h['month']) ?? '').isNotEmpty)
                asString(h['month'])!,
          }.toList()..sort((a, b) => b.compareTo(a));

          final bestPerOp = data['bestModelByOperation'] is List
              ? (data['bestModelByOperation'] as List).map(asJson).toList()
              : const <Json>[];
          final byModel = data['byModel'] is List
              ? (data['byModel'] as List).map(asJson).toList()
              : const <Json>[];
          final recent = data['recent'] is List
              ? (data['recent'] as List).map(asJson).toList()
              : const <Json>[];
          final maxModelTokens = byModel.fold<int>(
            1,
            (prev, item) => (asInt(item['tokens']) ?? 0) > prev
                ? (asInt(item['tokens']) ?? 0)
                : prev,
          );

          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
              children: [
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        isExpanded: true,
                        initialValue: _selectedMonth.isEmpty
                            ? selectedMonth
                            : _selectedMonth,
                        decoration: const InputDecoration(
                          labelText: 'Kỳ thống kê',
                          isDense: true,
                        ),
                        items: [
                          const DropdownMenuItem(
                            value: 'ALL',
                            child: Text('Tất cả thời gian'),
                          ),
                          for (final m in months)
                            DropdownMenuItem(
                              value: m,
                              child: Text(_formatMonthYm(m)),
                            ),
                        ],
                        onChanged: (val) {
                          if (val == null) return;
                          setState(() {
                            _selectedMonth = val;
                            _reloadTick += 1;
                          });
                        },
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Pair(
                  StatTile(
                    label: 'Tổng token',
                    value: _formatTokenCount(tokens),
                    detail: '$calls lượt gọi của bạn',
                    icon: Icons.bolt_rounded,
                    tint: p.teal,
                  ),
                  StatTile(
                    label: 'Trung bình / lượt',
                    value: calls > 0 ? _formatTokenCount(avg) : '—',
                    detail: 'token mỗi lần gọi AI',
                    icon: Icons.analytics_outlined,
                    tint: p.blue,
                  ),
                ),
                const SizedBox(height: 14),

                if (bestPerOp.isNotEmpty) ...[
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text(
                            'Model ít token nhất theo công đoạn',
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 14,
                            ),
                          ),
                          const SizedBox(height: 10),
                          for (final item in bestPerOp)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          _operationTitle(
                                            asString(item['operation']) ?? '',
                                          ),
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w600,
                                            fontSize: 13,
                                          ),
                                        ),
                                        Text(
                                          asString(item['modelName']) ?? '—',
                                          style: TextStyle(
                                            color: p.muted,
                                            fontFamily: 'monospace',
                                            fontSize: 11.5,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  Pill(
                                    '~${_formatTokenCount(asInt(item['avgTokens']) ?? 0)}/lượt',
                                    tone: Tone.success,
                                  ),
                                ],
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                ],

                if (byModel.isNotEmpty) ...[
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text(
                            'Theo Model AI',
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 14,
                            ),
                          ),
                          const SizedBox(height: 10),
                          for (final item in byModel) ...[
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Expanded(
                                  child: Text(
                                    '${asString(item['key']) ?? '—'} (${asInt(item['calls']) ?? 0})',
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontSize: 12.5),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Text(
                                  _formatTokenCount(asInt(item['tokens']) ?? 0),
                                  style: const TextStyle(
                                    fontSize: 12.5,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 4),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(999),
                              child: LinearProgressIndicator(
                                minHeight: 5,
                                value: ((asInt(item['tokens']) ?? 0) /
                                        maxModelTokens)
                                    .clamp(0.06, 1.0),
                                color: p.teal.fg,
                                backgroundColor: p.line,
                              ),
                            ),
                            const SizedBox(height: 8),
                          ],
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                ],

                Card(
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Padding(
                        padding: const EdgeInsets.fromLTRB(14, 14, 14, 8),
                        child: Text(
                          'Lịch sử chạy thử (${recent.length})',
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 14,
                          ),
                        ),
                      ),
                      if (recent.isEmpty)
                        Padding(
                          padding: const EdgeInsets.fromLTRB(14, 4, 14, 16),
                          child: Text(
                            'Chưa có lượt gọi AI nào trong kỳ này.',
                            style: TextStyle(color: p.muted, fontSize: 13),
                          ),
                        )
                      else
                        for (final row in recent.take(30)) ...[
                          Divider(height: 1, color: p.line),
                          Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 14,
                              vertical: 10,
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        '${asString(row['topicName']) ?? asString(row['schemaId']) ?? 'Chủ đề'}${(asString(row['schemaVersion']) ?? '').isNotEmpty ? ' · v${asString(row['schemaVersion'])}' : ''}',
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w600,
                                          fontSize: 13.5,
                                        ),
                                      ),
                                    ),
                                    Text(
                                      _formatTokenCount(
                                        asInt(row['tokens']) ?? 0,
                                      ),
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                        fontSize: 13,
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 4),
                                Wrap(
                                  spacing: 6,
                                  runSpacing: 4,
                                  children: [
                                    if (_schemaStatusText(
                                      asString(row['schemaStatus']),
                                    ).isNotEmpty)
                                      Pill(
                                        _schemaStatusText(
                                          asString(row['schemaStatus']),
                                        ),
                                        tone: _schemaStatusTone(
                                          asString(row['schemaStatus']),
                                        ),
                                      ),
                                    Pill(
                                      _operationTitle(
                                        asString(row['operation']) ?? '',
                                      ),
                                      tone: Tone.neutral,
                                    ),
                                    if ((asString(row['modelName']) ?? '')
                                        .isNotEmpty)
                                      Text(
                                        asString(row['modelName'])!,
                                        style: TextStyle(
                                          color: p.muted,
                                          fontFamily: 'monospace',
                                          fontSize: 11.5,
                                        ),
                                      ),
                                  ],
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
          );
        },
      ),
    );
  }
}
