import 'dart:async';
import 'package:flutter/material.dart';

import 'package:physlive_mobile/core/api.dart';
import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';
import 'package:physlive_mobile/features/account/account_screens.dart';
import 'package:physlive_mobile/features/library/simulation_screen.dart';
import 'package:physlive_mobile/features/simulation/scene.dart';
import 'package:physlive_mobile/features/reviewer/reviewer_topics_and_gaps_screen.dart';

class _ReviewerOverviewData {
  _ReviewerOverviewData(
    this.library,
    this.complaints,
    this.gaps,
    this.draftSchemas,
    this.openComplaints,
    this.aiUsage,
  );
  final Json library;
  final Json complaints;
  final Json gaps;
  final int draftSchemas;
  final List<SupportItem> openComplaints;
  final Json aiUsage;
}

/// MReviewer — Tổng quan (ẩn/hiện KPI theo quyền CONTENT_REVIEW và CONTENT_EDIT).
class ReviewerHomeScreen extends StatelessWidget {
  const ReviewerHomeScreen({
    super.key,
    this.onOpenModeration,
    this.onOpenComplaints,
    this.onOpenGaps,
  });
  final VoidCallback? onOpenModeration;
  final VoidCallback? onOpenComplaints;
  final VoidCallback? onOpenGaps;

  Future<_ReviewerOverviewData> _load(BuildContext context, User user) async {
    final api = SessionScope.api(context);
    Future<Json> safeObj(String path) =>
        api.get(path).then<Json>(asJson, onError: (_) => <String, dynamic>{});
    Future<List<Json>> safeList(String path) => api
        .get(path)
        .then<List<Json>>(asJsonList, onError: (_) => const <Json>[]);

    final results = await Future.wait([
      if (user.canReviewContent)
        safeObj('/reviewer/library/counts')
      else
        Future.value(<String, dynamic>{}),
      if (user.canHandleComplaints)
        safeObj('/support/complaints/counts')
      else
        Future.value(<String, dynamic>{}),
      if (user.canEditContent)
        safeObj('/reviewer/law-gaps/counts')
      else
        Future.value(<String, dynamic>{}),
      if (user.canEditContent)
        safeList('/reviewer/schemas/summary')
      else
        Future.value(const <Json>[]),
      if (user.canHandleComplaints)
        safeList('/support/complaints/review')
      else
        Future.value(const <Json>[]),
      if (user.canEditContent)
        safeObj('/reviewer/ai-usage?month=ALL')
      else
        Future.value(<String, dynamic>{}),
    ]);
    final schemas = results[3] as List<Json>;
    final draftCount = schemas
        .where(
          (s) =>
              (asString(s['lifecycleStatus']) ?? '').toUpperCase() == 'DRAFT',
        )
        .length;
    final complaintsList =
        (results[4] as List<Json>)
            .map(SupportItem.new)
            .where((i) => !i.resolved)
            .toList()
          ..sort(
            (a, b) => (a.createdAt ?? DateTime.now()).compareTo(
              b.createdAt ?? DateTime.now(),
            ),
          );
    return _ReviewerOverviewData(
      results[0] as Json,
      results[1] as Json,
      results[2] as Json,
      draftCount,
      complaintsList,
      results[5] as Json,
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final user = SessionScope.of(context).user;
    if (user == null) return const Scaffold();

    if (!user.canReviewContent && !user.canEditContent) {
      return Scaffold(
        appBar: const RoleTopBar(subtitle: 'Kiểm duyệt'),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.lock_outline_rounded, size: 36, color: p.muted),
                    const SizedBox(height: 12),
                    Text(
                      'Tài khoản chưa được cấp quyền',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Tài khoản kiểm duyệt cần ít nhất một quyền: kiểm duyệt nội dung hoặc biên soạn dữ liệu chuẩn. Hãy liên hệ bộ phận vận hành để được cấp quyền.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: p.muted, height: 1.45),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
    }

    final permissions = <String>[
      if (user.canReviewContent) 'Kiểm duyệt nội dung',
      if (user.canHandleComplaints) 'Hỗ trợ giáo viên',
      if (user.canEditContent) 'Biên soạn dữ liệu chuẩn',
    ];

    return Scaffold(
      appBar: const RoleTopBar(subtitle: 'Kiểm duyệt'),
      body: Loader<_ReviewerOverviewData>(
        load: () => _load(context, user),
        skeleton: const SkeletonList(withStats: true, count: 3),
        builder: (context, data, reload) {
          final pending = asInt(data.library['PENDING']) ?? 0;
          final approved =
              (asInt(data.library['APPROVED']) ?? 0) +
              (asInt(data.library['FEATURED']) ?? 0);
          final rejected = asInt(data.library['REJECTED']) ?? 0;
          final open =
              (asInt(data.complaints['open']) ?? 0) +
              (asInt(data.complaints['read']) ?? 0);
          final resolvedComplaints = asInt(data.complaints['resolved']) ?? 0;
          final over48 = asInt(data.complaints['over48h']) ?? 0;
          final gapsOpen =
              asInt(data.gaps['OPEN']) ?? asInt(data.gaps['open']) ?? 0;
          final decided = approved + rejected;
          final totalComplaints = open + resolvedComplaints;

          final kpiTiles = <Widget>[
            if (user.canReviewContent)
              StatTile(
                label: 'Mô phỏng chờ duyệt',
                value: '$pending',
                detail: 'Công khai từ giáo viên',
                icon: Icons.fact_check_rounded,
                tint: pending > 0 ? p.amber : p.green,
                onTap: onOpenModeration,
              ),
            if (user.canHandleComplaints)
              StatTile(
                label: 'Khiếu nại mô phỏng',
                value: '$open',
                detail: over48 > 0
                    ? '$over48 chờ quá 48 giờ'
                    : 'Không có việc trễ',
                icon: Icons.report_rounded,
                tint: open > 0 ? p.rose : p.green,
                onTap: onOpenComplaints,
              ),
            if (user.canEditContent)
              StatTile(
                label: 'Định luật cần rà soát',
                value: '$gapsOpen',
                detail: 'Cần kiểm tra dữ liệu',
                icon: Icons.functions_rounded,
                tint: gapsOpen > 0 ? p.violet : p.teal,
                onTap:
                    onOpenGaps ??
                    () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => const ReviewerLawGapsScreen(),
                      ),
                    ),
              ),
            if (user.canEditContent)
              StatTile(
                label: 'Bản nháp chờ phê duyệt',
                value: '${data.draftSchemas}',
                detail: 'Chủ đề vật lý',
                icon: Icons.science_outlined,
                tint: p.blue,
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) =>
                        const ReviewerTopicsScreen(initialStatus: 'DRAFT'),
                  ),
                ),
              ),
          ];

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
                            'Tổng quan',
                            style: Theme.of(context).textTheme.headlineSmall
                                ?.copyWith(
                                  fontSize: 22,
                                  fontWeight: FontWeight.w800,
                                  color: p.brand,
                                  letterSpacing: -0.4,
                                ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Không gian cá nhân — theo dõi kiểm duyệt, biên soạn và mức dùng AI của bạn.',
                            style: TextStyle(color: p.muted, fontSize: 13),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 10),
                    const SizedBox(
                      width: 70,
                      height: 56,
                      child: ArtImage(Art.validate),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final perm in permissions) Pill(perm, tone: Tone.info),
                  ],
                ),
                const SizedBox(height: 14),

                for (var i = 0; i < kpiTiles.length; i += 2) ...[
                  if (i > 0) const SizedBox(height: 10),
                  if (i + 1 < kpiTiles.length)
                    Pair(kpiTiles[i], kpiTiles[i + 1])
                  else
                    kpiTiles[i],
                ],
                const SizedBox(height: 14),

                // Thống kê Token AI cá nhân theo tháng (chỉ đọc, không nhập key trên Mobile)
                if (user.canEditContent) ...[
                  ReviewerPersonalAiTokenCard(
                    usage: data.aiUsage,
                    onOpenDetail: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => const ReviewerAiUsageScreen(),
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                ],

                // Ưu tiên xử lý
                Card(
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
                        child: Text(
                          'Ưu tiên xử lý',
                          style: Theme.of(context).textTheme.titleMedium
                              ?.copyWith(fontWeight: FontWeight.w700),
                        ),
                      ),
                      if ((!user.canReviewContent || pending == 0) &&
                          (!user.canHandleComplaints ||
                              data.openComplaints.isEmpty))
                        Padding(
                          padding: const EdgeInsets.fromLTRB(16, 6, 16, 16),
                          child: Text(
                            'Hiện không có mô phỏng hay khiếu nại nào đang chờ.',
                            style: TextStyle(color: p.muted, fontSize: 13),
                          ),
                        )
                      else ...[
                        if (user.canReviewContent && pending > 0) ...[
                          _PriorityTile(
                            icon: Icons.verified_user_outlined,
                            title: '$pending mô phỏng chờ duyệt',
                            subtitle:
                                'Chạy thử và kiểm tra trước khi công khai',
                            badge: '$pending',
                            badgeTone: Tone.warning,
                            onTap: onOpenModeration ?? () {},
                          ),
                          if (user.canHandleComplaints &&
                              data.openComplaints.isNotEmpty)
                            Divider(height: 1, indent: 68, color: p.line),
                        ],
                        if (user.canHandleComplaints &&
                            data.openComplaints.isNotEmpty)
                          _PriorityTile(
                            icon: Icons.chat_bubble_outline_rounded,
                            title: data.openComplaints.first.subject,
                            subtitle:
                                'Giáo viên ${data.openComplaints.first.senderName}',
                            onTap: onOpenComplaints ?? () {},
                          ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 14),

                // Tình hình kiểm duyệt
                if (user.canReviewContent || user.canHandleComplaints)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(
                            'Tình hình kiểm duyệt',
                            style: Theme.of(context).textTheme.titleMedium
                                ?.copyWith(fontWeight: FontWeight.w700),
                          ),
                          if (user.canReviewContent) ...[
                            const SizedBox(height: 12),
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    'Đã kiểm duyệt',
                                    style: TextStyle(
                                      color: p.muted,
                                      fontSize: 13,
                                    ),
                                  ),
                                ),
                                Text(
                                  '${groupDigits(decided)} mô phỏng (${groupDigits(approved)} duyệt)',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w700,
                                    fontSize: 13,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 6),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(99),
                              child: LinearProgressIndicator(
                                value: decided == 0
                                    ? 0
                                    : (approved / decided).clamp(0.0, 1.0),
                                minHeight: 7,
                                color: p.success,
                                backgroundColor: p.surface2,
                              ),
                            ),
                          ],
                          if (user.canHandleComplaints) ...[
                            const SizedBox(height: 12),
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    'Đã giải quyết khiếu nại',
                                    style: TextStyle(
                                      color: p.muted,
                                      fontSize: 13,
                                    ),
                                  ),
                                ),
                                Text(
                                  '$resolvedComplaints / $totalComplaints khiếu nại',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w700,
                                    fontSize: 13,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 6),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(99),
                              child: LinearProgressIndicator(
                                value: totalComplaints == 0
                                    ? 1
                                    : (resolvedComplaints / totalComplaints)
                                          .clamp(0.0, 1.0),
                                minHeight: 7,
                                color: p.accent,
                                backgroundColor: p.surface2,
                              ),
                            ),
                          ],
                        ],
                      ),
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

class _PriorityTile extends StatelessWidget {
  const _PriorityTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
    this.badge,
    this.badgeTone = Tone.neutral,
  });
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;
  final String? badge;
  final Tone badgeTone;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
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
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 14,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: p.muted, fontSize: 12),
                  ),
                ],
              ),
            ),
            if (badge != null) ...[
              const SizedBox(width: 8),
              Pill(badge!, tone: badgeTone),
            ],
            const SizedBox(width: 4),
            Icon(Icons.chevron_right_rounded, color: p.muted, size: 20),
          ],
        ),
      ),
    );
  }
}

class _ModerationBundle {
  _ModerationBundle(this.items, this.counts, this.topicNames);
  final List<Json> items;
  final Json counts;
  final Map<String, String> topicNames;
}

/// MReviewerModeration — Mô phỏng chờ duyệt (đủ 5 trạng thái, lọc chủ đề, lọc nhanh, nhận duyệt, 3 tiêu chí THPT).
class ModerationScreen extends StatefulWidget {
  const ModerationScreen({super.key});

  @override
  State<ModerationScreen> createState() => _ModerationScreenState();
}

class _ModerationScreenState extends State<ModerationScreen> {
  String _status = 'PENDING';
  String _quickFilter = 'ALL'; // ALL, MINE, UNASSIGNED, OVERDUE
  String _topicFilter = 'ALL';
  String _query = '';
  int _reload = 0;

  Future<_ModerationBundle> _load() async {
    final api = SessionScope.api(context);
    final results = await Future.wait([
      api
          .get('/reviewer/library', query: {'status': _status})
          .then<List<Json>>(asJsonList),
      api
          .get('/reviewer/library/counts')
          .then<Json>(asJson, onError: (_) => <String, dynamic>{}),
      api
          .get('/schemas/topic-names')
          .then<List<Json>>(asJsonList, onError: (_) => const <Json>[]),
    ]);
    final items = results[0] as List<Json>
      ..sort(
        (a, b) => (asDate(a['createdAt']) ?? DateTime(0)).compareTo(
          asDate(b['createdAt']) ?? DateTime(0),
        ),
      );
    final topicMap = <String, String>{};
    for (final row in results[2] as List<Json>) {
      final code = asString(row['topic']);
      final name = asString(row['name']);
      if (code != null && code.isNotEmpty && name != null && name.isNotEmpty) {
        topicMap.putIfAbsent(code, () => name);
      }
    }
    return _ModerationBundle(items, results[1] as Json, topicMap);
  }

  Future<void> _open(Json item, Map<String, String> topicNames) async {
    final changed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _ModerationSheet(item: item, topicNames: topicNames),
    );
    if (changed == true && mounted) setState(() => _reload++);
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final me = SessionScope.of(context).user;
    return Scaffold(
      appBar: const RoleTopBar(subtitle: 'Kiểm duyệt'),
      body: Loader<_ModerationBundle>(
        load: _load,
        reloadKey: _reload,
        builder: (context, bundle, reload) {
          final items = bundle.items;
          final counts = bundle.counts;
          final topicNames = bundle.topicNames;
          String topicLabelOf(String? code) =>
              (code != null && topicNames[code] != null)
              ? topicNames[code]!
              : (code ?? 'Chưa gắn chủ đề');

          final availableTopics =
              <String>{
                  for (final i in items)
                    if ((asString(i['topic']) ?? '').isNotEmpty)
                      asString(i['topic'])!,
                }.toList()
                ..sort((a, b) => topicLabelOf(a).compareTo(topicLabelOf(b)));
          final effectiveTopic =
              _topicFilter != 'ALL' && availableTopics.contains(_topicFilter)
              ? _topicFilter
              : 'ALL';

          final query = _query.trim().toLowerCase();
          final shown = items.where((i) {
            if (effectiveTopic != 'ALL' &&
                asString(i['topic']) != effectiveTopic)
              return false;
            if (_status == 'PENDING' && _quickFilter != 'ALL') {
              final assignedId = asInt(i['assignedToId']);
              final created = asDate(i['createdAt']);
              if (_quickFilter == 'MINE' && (me == null || assignedId != me.id))
                return false;
              if (_quickFilter == 'UNASSIGNED' && assignedId != null)
                return false;
              if (_quickFilter == 'OVERDUE' &&
                  (created == null ||
                      DateTime.now().difference(created).inHours < 24))
                return false;
            }
            if (query.isEmpty) return true;
            final hay =
                '${asString(i['title']) ?? ''} ${topicLabelOf(asString(i['topic']))} ${asString(i['sharedByName']) ?? ''} ${asString(i['schoolName']) ?? ''}'
                    .toLowerCase();
            return hay.contains(query);
          }).toList();

          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
              children: [
                Text(
                  'Mô phỏng chờ duyệt',
                  style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    color: p.brand,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Chạy thử và kiểm định mô phỏng chia sẻ cộng đồng.',
                  style: TextStyle(color: p.muted, fontSize: 13),
                ),
                const SizedBox(height: 12),
                SearchBox(
                  hint: 'Tìm tiêu đề, chủ đề, giáo viên, trường...',
                  onChanged: (v) => setState(() => _query = v),
                ),
                const SizedBox(height: 10),
                ChoiceRow<String>(
                  selected: _status,
                  onSelected: (s) => setState(() {
                    _status = s;
                    _topicFilter = 'ALL';
                    _quickFilter = 'ALL';
                    _reload++;
                  }),
                  options: [
                    ('PENDING', 'Chờ duyệt', asInt(counts['PENDING'])),
                    ('APPROVED', 'Đã duyệt', asInt(counts['APPROVED'])),
                    ('FEATURED', 'Nổi bật', asInt(counts['FEATURED'])),
                    ('REJECTED', 'Bị từ chối', asInt(counts['REJECTED'])),
                    ('REMOVED', 'Đã gỡ', asInt(counts['REMOVED'])),
                  ],
                ),
                if (availableTopics.isNotEmpty) ...[
                  const SizedBox(height: 10),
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
                      DropdownMenuItem(
                        value: 'ALL',
                        child: Text('Tất cả chủ đề (${items.length})'),
                      ),
                      for (final t in availableTopics)
                        DropdownMenuItem(
                          value: t,
                          child: Text(
                            topicLabelOf(t),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                    ],
                    onChanged: (v) => setState(() => _topicFilter = v ?? 'ALL'),
                  ),
                ],
                if (_status == 'PENDING') ...[
                  const SizedBox(height: 10),
                  ChoiceRow<String>(
                    selected: _quickFilter,
                    onSelected: (v) => setState(() => _quickFilter = v),
                    options: const [
                      ('ALL', 'Tất cả', null),
                      ('MINE', 'Của tôi', null),
                      ('UNASSIGNED', 'Chưa ai nhận', null),
                      ('OVERDUE', 'Quá 24 giờ', null),
                    ],
                  ),
                ],
                const SizedBox(height: 12),
                if (shown.isEmpty)
                  EmptyState(
                    art:
                        _status == 'PENDING' &&
                            query.isEmpty &&
                            _quickFilter == 'ALL' &&
                            effectiveTopic == 'ALL'
                        ? Art.success
                        : Art.empty,
                    title:
                        query.isNotEmpty ||
                            _quickFilter != 'ALL' ||
                            effectiveTopic != 'ALL'
                        ? 'Không có mô phỏng nào khớp bộ lọc'
                        : (_status == 'PENDING'
                              ? 'Đã duyệt hết mô phỏng'
                              : 'Chưa có mô phỏng nào'),
                  )
                else
                  for (final i in shown) ...[
                    Builder(
                      builder: (context) {
                        final assignedId = asInt(i['assignedToId']);
                        final assignedName = asString(i['assignedToName']);
                        final claimedByMe =
                            assignedId != null &&
                            me != null &&
                            assignedId == me.id;
                        final created = asDate(i['createdAt']);
                        final overdueHours = created != null
                            ? DateTime.now().difference(created).inHours
                            : 0;
                        final claimText = _status != 'PENDING'
                            ? ''
                            : claimedByMe
                            ? ' · Bạn đang nhận duyệt'
                            : assignedName != null
                            ? ' · $assignedName đang duyệt'
                            : ' · Chưa ai nhận';
                        return ListCard(
                          onTap: () => _open(i, topicNames),
                          leading: Container(
                            width: 52,
                            height: 52,
                            padding: const EdgeInsets.all(4),
                            decoration: BoxDecoration(
                              color: p.surface2,
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: ArtImage(
                              Art.forSimulation(
                                asString(i['topic']),
                                asString(i['title']) ?? '',
                              ),
                            ),
                          ),
                          title: asString(i['title']) ?? 'Mô phỏng',
                          subtitle:
                              [
                                    topicLabelOf(asString(i['topic'])),
                                    asString(i['sharedByName']),
                                    asString(i['schoolName']),
                                  ]
                                  .whereType<String>()
                                  .where((s) => s.isNotEmpty)
                                  .join(' · '),
                          trailing: _statusPill(
                            asString(i['moderationStatus']),
                          ),
                          footer: MetaLine(
                            icon: Icons.schedule_rounded,
                            text: 'Gửi ${formatDateTime(created)}$claimText',
                            color: _status == 'PENDING' && overdueHours >= 48
                                ? p.danger
                                : null,
                            trailing: Icon(
                              Icons.chevron_right_rounded,
                              color: p.muted,
                              size: 20,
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

Pill _statusPill(String? status) => switch (status) {
  'APPROVED' => const Pill('Đã duyệt', tone: Tone.success),
  'FEATURED' => const Pill('Nổi bật', tone: Tone.accent),
  'REJECTED' => const Pill('Bị từ chối', tone: Tone.danger),
  'REMOVED' => const Pill('Đã gỡ'),
  _ => const Pill('Chờ duyệt', tone: Tone.warning),
};

const _moderationChecklist = [
  'Kiến thức vật lý chính xác, đơn vị và số liệu hợp lý',
  'Mô phỏng chạy được, hiển thị rõ ràng',
  'Phù hợp học sinh THPT, không có nội dung không phù hợp',
];

const _rejectReasons = [
  'Sai kiến thức vật lý',
  'Mô phỏng không chạy hoặc hiển thị lỗi',
  'Không phù hợp chương trình THPT',
  'Tiêu đề / mô tả chưa rõ ràng',
  'Trùng với nội dung đã có',
];

const _removeReasons = [
  'Phát hiện sai sót sau khi duyệt',
  'Giáo viên yêu cầu gỡ',
  'Nội dung đã lỗi thời',
];

class _ModerationSheet extends StatefulWidget {
  const _ModerationSheet({required this.item, required this.topicNames});
  final Json item;
  final Map<String, String> topicNames;

  @override
  State<_ModerationSheet> createState() => _ModerationSheetState();
}

class _ModerationSheetState extends State<_ModerationSheet> {
  late Json _item = Map<String, dynamic>.from(widget.item);
  final _comment = TextEditingController();
  final _reason = TextEditingController();
  final List<bool> _checked = List<bool>.filled(
    _moderationChecklist.length,
    false,
  );
  String? _askingReasonFor; // 'REJECTED' or 'REMOVED'
  bool _previewed = false;
  bool _busy = false;
  List<Json>? _history;
  bool _loadingHistory = false;

  @override
  void initState() {
    super.initState();
    unawaited(_loadHistory());
  }

  @override
  void dispose() {
    _comment.dispose();
    _reason.dispose();
    super.dispose();
  }

  Future<void> _loadHistory() async {
    final id = asString(_item['id']);
    if (id == null) return;
    setState(() => _loadingHistory = true);
    try {
      final list = asJsonList(
        await SessionScope.api(context).get('/reviewer/library/$id/history'),
      );
      if (mounted) setState(() => _history = list);
    } catch (error) {
      if (mounted) showMessage(context, errorText(error), error: true);
    } finally {
      if (mounted) setState(() => _loadingHistory = false);
    }
  }

  Future<void> _toggleClaim({required bool release}) async {
    final id = asString(_item['id']);
    if (id == null) return;
    setState(() => _busy = true);
    try {
      final updated = asJson(
        await SessionScope.api(context).post(
          '/reviewer/library/$id/claim',
          null,
          const Duration(seconds: 20),
          {'release': '$release', 'force': 'false'},
        ),
      );
      if (!mounted) return;
      setState(() => _item = updated);
      showMessage(
        context,
        release ? 'Đã bỏ nhận duyệt mô phỏng.' : 'Đã nhận duyệt mô phỏng.',
      );
    } catch (error) {
      if (!mounted) return;
      showMessage(context, errorText(error), error: true);
      if (error is ApiException && error.status == 409) {
        Navigator.of(context).pop(true);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _decide(String decision, {String? reasonOverride}) async {
    final currentStatus = asString(_item['moderationStatus']) ?? 'PENDING';
    final comment = (reasonOverride ?? _comment.text).trim();
    if ((decision == 'REJECTED' || decision == 'REMOVED') && comment.isEmpty) {
      showMessage(
        context,
        decision == 'REJECTED'
            ? 'Cần nhập lý do khi từ chối.'
            : 'Cần nhập lý do khi gỡ khỏi thư viện.',
        error: true,
      );
      return;
    }
    final titleMap = {
      'APPROVED': currentStatus == 'FEATURED'
          ? 'Bỏ đánh dấu nổi bật?'
          : (currentStatus == 'REJECTED' || currentStatus == 'REMOVED')
          ? 'Duyệt lại mô phỏng?'
          : 'Phê duyệt mô phỏng?',
      'FEATURED': currentStatus == 'PENDING'
          ? 'Duyệt & đánh dấu nổi bật?'
          : 'Đánh dấu nổi bật?',
      'REJECTED': 'Từ chối mô phỏng?',
      'REMOVED': 'Gỡ khỏi thư viện?',
    };
    final msgMap = {
      'APPROVED':
          'Mô phỏng sẽ hiển thị trong thư viện cộng đồng cho mọi trường.',
      'FEATURED':
          'Mô phỏng sẽ xuất hiện ở mục Nổi bật trên thư viện cộng đồng.',
      'REJECTED':
          'Giáo viên sẽ nhận được lý do và mô phỏng không được công khai.',
      'REMOVED':
          'Mô phỏng sẽ bị gỡ khỏi thư viện cộng đồng và gửi lý do cho giáo viên.',
    };
    final ok = await confirm(
      context,
      title: titleMap[decision] ?? 'Xác nhận?',
      message: msgMap[decision] ?? '',
      action: decision == 'REJECTED'
          ? 'Từ chối'
          : decision == 'REMOVED'
          ? 'Gỡ mô phỏng'
          : 'Xác nhận',
      danger: decision == 'REJECTED' || decision == 'REMOVED',
    );
    if (!ok || !mounted) return;

    setState(() => _busy = true);
    try {
      await SessionScope.api(
        context,
      ).put('/reviewer/library/${asString(_item['id'])}', {
        'status': decision,
        if (comment.isNotEmpty) 'comment': comment,
        'expectedStatus': currentStatus,
      });
      if (!mounted) return;
      Navigator.of(context).pop(true);
      final doneMsg = switch (decision) {
        'APPROVED' => 'Đã phê duyệt mô phỏng.',
        'FEATURED' => 'Đã đánh dấu nổi bật mô phỏng.',
        'REJECTED' => 'Đã từ chối và gửi lý do cho giáo viên.',
        'REMOVED' => 'Đã gỡ mô phỏng khỏi thư viện.',
        _ => 'Đã cập nhật.',
      };
      showMessage(context, doneMsg);
    } catch (error) {
      if (!mounted) return;
      showMessage(context, errorText(error), error: true);
      if (error is ApiException && error.status == 409) {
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
    final i = _item;
    final status = asString(i['moderationStatus']) ?? 'PENDING';
    final pending = status == 'PENDING';
    final assignedId = asInt(i['assignedToId']);
    final assignedName = asString(i['assignedToName']);
    final claimedByMe = assignedId != null && me != null && assignedId == me.id;
    final claimedByOther = assignedId != null && !claimedByMe;
    final allChecked = _checked.every((c) => c);
    final approveBlocked = claimedByOther || !allChecked;
    final topicCode = asString(i['topic']);
    final topicName =
        (topicCode != null && widget.topicNames[topicCode] != null)
        ? widget.topicNames[topicCode]!
        : topicCode;

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                asString(i['title']) ?? 'Mô phỏng',
                maxLines: 3,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                  fontSize: 17,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  _statusPill(status),
                  if (pending && claimedByMe)
                    const Pill('Bạn đang nhận duyệt', tone: Tone.info),
                  if (pending && claimedByOther)
                    Pill(
                      '${assignedName ?? 'Đồng nghiệp'} đang duyệt',
                      tone: Tone.warning,
                    ),
                  if (pending && !claimedByMe && !claimedByOther)
                    const Pill('Chưa ai nhận'),
                ],
              ),
              const SizedBox(height: 8),
              if (topicName != null && topicName.isNotEmpty)
                InfoRow(label: 'Chủ đề', value: topicName),
              if (asString(i['sharedByName']) != null)
                InfoRow(
                  label: 'Giáo viên',
                  value: asString(i['sharedByName'])!,
                ),
              if (asString(i['schoolName']) != null)
                InfoRow(label: 'Trường', value: asString(i['schoolName'])!),
              InfoRow(
                label: 'Gửi lúc',
                value: formatDateTime(asDate(i['createdAt'])),
              ),
              if ((asString(i['description']) ?? '').isNotEmpty) ...[
                const SizedBox(height: 8),
                Text(
                  asString(i['description'])!,
                  style: TextStyle(color: p.muted, height: 1.45),
                ),
              ],
              if ((asString(i['moderationComment']) ?? '').isNotEmpty &&
                  !pending)
                InfoRow(
                  label: 'Ghi chú kiểm duyệt',
                  value: asString(i['moderationComment'])!,
                  strong: false,
                ),

              // Claim bar when PENDING
              if (pending) ...[
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        claimedByMe
                            ? 'Bạn đang giữ mô phỏng này để tránh duyệt trùng.'
                            : claimedByOther
                            ? 'Mô phỏng này đã được ${assignedName ?? 'đồng nghiệp'} nhận duyệt.'
                            : 'Nhận duyệt để tránh kiểm duyệt trùng với đồng nghiệp.',
                        style: TextStyle(color: p.muted, fontSize: 12.5),
                      ),
                    ),
                    if (!claimedByOther) ...[
                      const SizedBox(width: 8),
                      OutlinedButton(
                        onPressed: _busy
                            ? null
                            : () => _toggleClaim(release: claimedByMe),
                        child: Text(claimedByMe ? 'Bỏ nhận' : 'Nhận duyệt'),
                      ),
                    ],
                  ],
                ),
              ],

              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: () async {
                  await Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => SimulationScreen(item: LibraryItem(i)),
                    ),
                  );
                  if (mounted) setState(() => _previewed = true);
                },
                icon: Icon(
                  _previewed
                      ? Icons.check_circle_outline_rounded
                      : Icons.play_circle_outline_rounded,
                ),
                label: Text(
                  _previewed
                      ? 'Đã mở chạy thử (xem lại)'
                      : 'Xem và chạy thử mô phỏng',
                ),
              ),

              // Asking reason for REJECTED or REMOVED
              if (_askingReasonFor != null) ...[
                const SizedBox(height: 14),
                Text(
                  _askingReasonFor == 'REJECTED'
                      ? 'Lý do từ chối (bắt buộc)'
                      : 'Lý do gỡ khỏi thư viện (bắt buộc)',
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 14,
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final chip
                        in _askingReasonFor == 'REJECTED'
                            ? _rejectReasons
                            : _removeReasons)
                      ChoiceChip(
                        label: Text(chip, style: const TextStyle(fontSize: 12)),
                        selected: _reason.text.trim() == chip,
                        onSelected: (_) => setState(() => _reason.text = chip),
                      ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _reason,
                  enabled: !_busy,
                  minLines: 2,
                  maxLines: 4,
                  maxLength: 4000,
                  decoration: const InputDecoration(
                    hintText:
                        'Ví dụ: Gia tốc trọng trường đang đặt 98 m/s², cần sửa thành 9,8 m/s².',
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: _busy
                            ? null
                            : () => setState(() => _askingReasonFor = null),
                        child: const Text('Quay lại'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor: p.danger,
                        ),
                        onPressed: _busy
                            ? null
                            : () => _decide(
                                _askingReasonFor!,
                                reasonOverride: _reason.text,
                              ),
                        child: Text(
                          _askingReasonFor == 'REJECTED'
                              ? 'Từ chối mô phỏng'
                              : 'Gỡ mô phỏng',
                        ),
                      ),
                    ),
                  ],
                ),
              ] else if (pending) ...[
                const SizedBox(height: 14),
                const Text(
                  'Trước khi phê duyệt, xác nhận đủ 3 tiêu chí:',
                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
                ),
                const SizedBox(height: 4),
                for (var idx = 0; idx < _moderationChecklist.length; idx++)
                  CheckboxListTile(
                    value: _checked[idx],
                    onChanged: _busy || claimedByOther
                        ? null
                        : (v) => setState(() => _checked[idx] = v == true),
                    controlAffinity: ListTileControlAffinity.leading,
                    contentPadding: EdgeInsets.zero,
                    dense: true,
                    title: Text(
                      _moderationChecklist[idx],
                      style: const TextStyle(fontSize: 13),
                    ),
                  ),
                const SizedBox(height: 8),
                TextField(
                  controller: _comment,
                  enabled: !_busy && !claimedByOther,
                  minLines: 2,
                  maxLines: 4,
                  maxLength: 4000,
                  decoration: const InputDecoration(
                    labelText: 'Ghi chú kiểm duyệt (không bắt buộc)',
                    hintText:
                        'Ghi nhận điểm tốt hoặc lưu ý nhỏ cho giáo viên...',
                  ),
                ),
                if (approveBlocked)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text(
                      claimedByOther
                          ? 'Mô phỏng này đã được ${assignedName ?? 'đồng nghiệp'} nhận duyệt. Bạn chỉ có thể xem nội dung.'
                          : 'Cần đánh dấu đủ 3 tiêu chí để phê duyệt.',
                      style: TextStyle(color: p.muted, fontSize: 12),
                    ),
                  ),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: p.danger,
                          side: BorderSide(
                            color: p.danger.withValues(alpha: 0.4),
                          ),
                        ),
                        onPressed: _busy || claimedByOther
                            ? null
                            : () =>
                                  setState(() => _askingReasonFor = 'REJECTED'),
                        child: const Text('Từ chối'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: FilledButton(
                        onPressed: _busy || approveBlocked
                            ? null
                            : () => _decide('APPROVED'),
                        child: const Text('Phê duyệt'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  onPressed: _busy || approveBlocked
                      ? null
                      : () => _decide('FEATURED'),
                  icon: const Icon(Icons.star_outline_rounded, size: 18),
                  label: const Text('Duyệt & đánh dấu nổi bật'),
                ),
              ] else if (status == 'APPROVED') ...[
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: p.danger,
                          side: BorderSide(
                            color: p.danger.withValues(alpha: 0.4),
                          ),
                        ),
                        onPressed: _busy
                            ? null
                            : () =>
                                  setState(() => _askingReasonFor = 'REMOVED'),
                        child: const Text('Gỡ khỏi thư viện'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: _busy ? null : () => _decide('FEATURED'),
                        icon: const Icon(Icons.star_rounded, size: 18),
                        label: const Text('Đánh dấu nổi bật'),
                      ),
                    ),
                  ],
                ),
              ] else if (status == 'FEATURED') ...[
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: p.danger,
                          side: BorderSide(
                            color: p.danger.withValues(alpha: 0.4),
                          ),
                        ),
                        onPressed: _busy
                            ? null
                            : () =>
                                  setState(() => _askingReasonFor = 'REMOVED'),
                        child: const Text('Gỡ khỏi thư viện'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: OutlinedButton(
                        onPressed: _busy ? null : () => _decide('APPROVED'),
                        child: const Text('Bỏ nổi bật'),
                      ),
                    ),
                  ],
                ),
              ] else if (status == 'REJECTED' || status == 'REMOVED') ...[
                const SizedBox(height: 14),
                FilledButton.icon(
                  onPressed: _busy ? null : () => _decide('APPROVED'),
                  icon: const Icon(Icons.check_rounded, size: 18),
                  label: const Text('Duyệt lại'),
                ),
              ],

              // Lịch sử kiểm duyệt bài này
              if (_loadingHistory)
                const Padding(
                  padding: EdgeInsets.only(top: 16),
                  child: LinearProgressIndicator(minHeight: 2),
                )
              else if (_history != null && _history!.isNotEmpty) ...[
                const SizedBox(height: 16),
                ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  title: Text(
                    'Lịch sử kiểm duyệt (${_history!.length})',
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 13.5,
                    ),
                  ),
                  children: [
                    for (final entry in _history!)
                      ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                          '${asString(entry['fromStatus']) != null ? '${_statusName(asString(entry['fromStatus']))} → ' : ''}${_statusName(asString(entry['toStatus']))}',
                          style: const TextStyle(
                            fontWeight: FontWeight.w600,
                            fontSize: 13,
                          ),
                        ),
                        subtitle: Text(
                          [
                            asString(entry['reviewerEmail']) ?? '—',
                            formatDateTime(asDate(entry['decidedAt'])),
                            if ((asString(entry['comment']) ?? '').isNotEmpty)
                              asString(entry['comment'])!,
                          ].join(' · '),
                          style: TextStyle(color: p.muted, fontSize: 12),
                        ),
                      ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

String _statusName(String? status) => switch (status) {
  'PENDING' => 'Chờ duyệt',
  'APPROVED' => 'Đã duyệt',
  'FEATURED' => 'Nổi bật',
  'REJECTED' => 'Bị từ chối',
  'REMOVED' => 'Đã gỡ',
  _ => status ?? '—',
};

const _complaintTemplates = [
  (
    label: 'Đã cập nhật định luật',
    text:
        'Đã kiểm tra mô phỏng và cập nhật định luật vật lý liên quan. Thầy/cô vui lòng tạo lại mô phỏng để áp dụng kết quả mới.',
  ),
  (
    label: 'Mô phỏng đã đúng THPT',
    text:
        'Mô phỏng đã được kiểm tra và hiển thị đúng theo kiến thức vật lý THPT với các thông số trong đề bài.',
  ),
  (
    label: 'Thiếu dữ kiện / đơn vị',
    text:
        'Đề bài hiện còn thiếu một số dữ kiện ban đầu (đơn vị hoặc điều kiện biên). Thầy/cô vui lòng bổ sung rõ hơn rồi chạy lại.',
  ),
  (
    label: 'Chuyển đội biên soạn',
    text:
        'Đã ghi nhận lỗi hiển thị/tính toán và chuyển sang bộ phận biên soạn dữ liệu chuẩn để khắc phục.',
  ),
];

String _complaintCode(String id) =>
    'KN-${id.length >= 8 ? id.substring(0, 8).toUpperCase() : id.toUpperCase()}';

({String detail, String context}) _splitComplaintContent(String value) {
  const marker = '\n— Đề bài —';
  final idx = value.indexOf(marker);
  if (idx < 0) return (detail: value.trim(), context: '');
  return (
    detail: value.substring(0, idx).trim(),
    context: value.substring(idx + marker.length).trim(),
  );
}

/// MReviewerComplaints & MReviewerComplaint — Khiếu nại mô phỏng (xem mô phỏng đính kèm, nhận xử lý, phản hồi & chuyển rà soát định luật).
class ComplaintsScreen extends StatefulWidget {
  const ComplaintsScreen({super.key});

  @override
  State<ComplaintsScreen> createState() => _ComplaintsScreenState();
}

class _ComplaintsScreenState extends State<ComplaintsScreen> {
  int _view = 0; // 0: Cần xử lý, 1: Đã giải quyết
  String _quickFilter = 'ALL'; // ALL, MINE, UNASSIGNED, OVERDUE
  String _query = '';
  int _reload = 0;

  Future<List<SupportItem>> _load() async =>
      asJsonList(
        await SessionScope.api(context).get('/support/complaints/review'),
      ).map(SupportItem.new).toList()..sort(
        (a, b) =>
            (b.createdAt ?? DateTime(0)).compareTo(a.createdAt ?? DateTime(0)),
      );

  Future<void> _openComplaint(SupportItem item) async {
    final changed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _ComplaintReplySheet(item: item),
    );
    if (changed == true && mounted) setState(() => _reload++);
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final me = SessionScope.of(context).user;
    return Scaffold(
      appBar: const RoleTopBar(subtitle: 'Kiểm duyệt'),
      body: Loader<List<SupportItem>>(
        load: _load,
        reloadKey: _reload,
        builder: (context, items, reload) {
          final open = items.where((i) => !i.resolved).toList();
          final done = items.where((i) => i.resolved).toList();
          final query = _query.trim().toLowerCase();
          final shown = [open, done][_view].where((i) {
            if (_view == 0 && _quickFilter != 'ALL') {
              if (_quickFilter == 'MINE' &&
                  (me == null || i.assignedToId != me.id))
                return false;
              if (_quickFilter == 'UNASSIGNED' && i.assignedToId != null)
                return false;
              if (_quickFilter == 'OVERDUE' &&
                  (i.createdAt == null ||
                      DateTime.now().difference(i.createdAt!).inHours < 24))
                return false;
            }
            if (query.isEmpty) return true;
            return '${_complaintCode(i.id)} ${i.subject} ${i.senderName} ${i.senderEmail} ${i.content} ${i.assignedToName ?? ''}'
                .toLowerCase()
                .contains(query);
          }).toList();

          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
              children: [
                Text(
                  'Khiếu nại mô phỏng',
                  style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    color: p.brand,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Kiểm tra mô phỏng đính kèm, phản hồi giáo viên hoặc chuyển sang rà soát định luật.',
                  style: TextStyle(color: p.muted, fontSize: 13),
                ),
                const SizedBox(height: 12),
                SearchBox(
                  hint: 'Tìm mã, tiêu đề, giáo viên, người xử lý...',
                  onChanged: (v) => setState(() => _query = v),
                ),
                const SizedBox(height: 10),
                ChoiceRow<int>(
                  selected: _view,
                  onSelected: (v) => setState(() {
                    _view = v;
                    _quickFilter = 'ALL';
                  }),
                  options: [
                    (0, 'Cần xử lý', open.length),
                    (1, 'Đã giải quyết', done.length),
                  ],
                ),
                if (_view == 0) ...[
                  const SizedBox(height: 10),
                  ChoiceRow<String>(
                    selected: _quickFilter,
                    onSelected: (v) => setState(() => _quickFilter = v),
                    options: const [
                      ('ALL', 'Tất cả', null),
                      ('MINE', 'Tôi đang nhận', null),
                      ('UNASSIGNED', 'Chưa ai nhận', null),
                      ('OVERDUE', 'Quá 24 giờ', null),
                    ],
                  ),
                ],
                const SizedBox(height: 12),
                if (shown.isEmpty)
                  EmptyState(
                    art: _view == 0 && _quickFilter == 'ALL' && query.isEmpty
                        ? Art.success
                        : Art.empty,
                    title: query.isNotEmpty || _quickFilter != 'ALL'
                        ? 'Không có khiếu nại khớp bộ lọc'
                        : (_view == 0
                              ? 'Không còn khiếu nại cần xử lý'
                              : 'Chưa có khiếu nại đã giải quyết'),
                  )
                else
                  for (final i in shown) ...[
                    Builder(
                      builder: (context) {
                        final claimedByMe =
                            i.assignedToId != null &&
                            me != null &&
                            i.assignedToId == me.id;
                        final claimNote = i.resolved
                            ? ''
                            : claimedByMe
                            ? ' · Bạn đang nhận'
                            : i.assignedToName != null
                            ? ' · ${i.assignedToName} đang xử lý'
                            : ' · Chưa ai nhận';
                        return ListCard(
                          onTap: () => _openComplaint(i),
                          leading: Avatar(name: i.senderName),
                          title: i.subject,
                          subtitle:
                              '${_complaintCode(i.id)} · ${i.senderName}${i.lawGapId != null ? ' · Đã chuyển rà soát định luật' : ''}',
                          trailing: Pill(
                            i.statusLabel,
                            tone: i.resolved
                                ? Tone.success
                                : (i.status == 'OPEN'
                                      ? Tone.warning
                                      : Tone.info),
                          ),
                          footer: MetaLine(
                            icon: Icons.schedule_rounded,
                            text: i.resolved || i.createdAt == null
                                ? formatDateTime(i.createdAt)
                                : '${formatDateTime(i.createdAt)} · chờ ${_waited(i.createdAt!)}$claimNote',
                            color:
                                !i.resolved &&
                                    i.createdAt != null &&
                                    DateTime.now()
                                            .difference(i.createdAt!)
                                            .inHours >=
                                        48
                                ? p.danger
                                : null,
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

class ComplaintDetailScreen extends StatelessWidget {
  const ComplaintDetailScreen({required this.item, super.key});
  final Json item;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Chi tiết báo lỗi mô phỏng')),
    body: _ComplaintReplySheet(item: SupportItem(item)),
  );
}

class _ComplaintReplySheet extends StatefulWidget {
  const _ComplaintReplySheet({required this.item});
  final SupportItem item;

  @override
  State<_ComplaintReplySheet> createState() => _ComplaintReplySheetState();
}

class _ComplaintReplySheetState extends State<_ComplaintReplySheet> {
  late SupportItem _item = widget.item;
  late final _reply = TextEditingController(text: widget.item.response ?? '');
  final _escalateNote = TextEditingController();
  bool _loadingDetail = true;
  bool _showEscalate = false;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    unawaited(_loadFullDetail());
  }

  @override
  void dispose() {
    _reply.dispose();
    _escalateNote.dispose();
    super.dispose();
  }

  Future<void> _loadFullDetail() async {
    try {
      final full = SupportItem(
        asJson(
          await SessionScope.api(
            context,
          ).get('/support/complaints/review/${_item.id}'),
        ),
      );
      if (!mounted) return;
      setState(() {
        _item = full;
        if (_reply.text.isEmpty && (full.response ?? '').isNotEmpty) {
          _reply.text = full.response!;
        }
        _loadingDetail = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingDetail = false);
    }
  }

  Future<void> _toggleClaim({required bool release}) async {
    setState(() => _busy = true);
    try {
      final updated = SupportItem(
        asJson(
          await SessionScope.api(context).post(
            '/support/complaints/review/${_item.id}/claim',
            null,
            const Duration(seconds: 20),
            {'release': '$release', 'force': 'false'},
          ),
        ),
      );
      if (!mounted) return;
      setState(() => _item = updated);
      showMessage(
        context,
        release ? 'Đã bỏ nhận xử lý.' : 'Đã nhận xử lý khiếu nại.',
      );
    } catch (error) {
      if (!mounted) return;
      showMessage(context, errorText(error), error: true);
      if (error is ApiException && error.status == 409) {
        Navigator.of(context).pop(true);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _respond(String status) async {
    final text = _reply.text.trim();
    if (text.isEmpty &&
        (status != 'RESOLVED' || (_item.response ?? '').trim().isEmpty)) {
      showMessage(
        context,
        'Hãy nhập nội dung phản hồi trước khi lưu.',
        error: true,
      );
      return;
    }
    setState(() => _busy = true);
    try {
      await SessionScope.api(
        context,
      ).put('/support/complaints/review/${_item.id}', {
        'status': status,
        if (text.isNotEmpty) 'adminResponse': text,
        'expectedStatus': _item.status,
      });
      if (!mounted) return;
      Navigator.of(context).pop(true);
      showMessage(
        context,
        status == 'RESOLVED'
            ? 'Đã giải quyết khiếu nại và gửi kết quả cho giáo viên.'
            : 'Đã gửi phản hồi. Khiếu nại tiếp tục được xem xét.',
      );
    } catch (error) {
      if (!mounted) return;
      showMessage(context, errorText(error), error: true);
      if (error is ApiException && error.status == 409) {
        Navigator.of(context).pop(true);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _escalate() async {
    setState(() => _busy = true);
    try {
      final snap = _item.simulationSnapshot;
      final spec = snap != null && snap['simulationSpec'] is Map
          ? asJson(snap['simulationSpec'])
          : const <String, dynamic>{};
      final schemaId = asString(spec['schemaId']);
      final topic = asString(spec['topic']);
      final note = _escalateNote.text.trim();

      await SessionScope.api(
        context,
      ).post('/support/complaints/review/${_item.id}/escalate-law-gap', {
        if (schemaId != null && schemaId.isNotEmpty) 'schemaId': schemaId,
        if (topic != null && topic.isNotEmpty) 'topic': topic,
        if (note.isNotEmpty) 'note': note,
      });
      if (!mounted) return;
      Navigator.of(context).pop(true);
      showMessage(context, 'Đã chuyển sang danh sách Định luật cần rà soát.');
    } catch (error) {
      if (!mounted) return;
      showMessage(context, errorText(error), error: true);
      if (error is ApiException && error.status == 409) {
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
    final i = _item;
    final parts = _splitComplaintContent(i.content);
    final claimedByMe =
        i.assignedToId != null && me != null && i.assignedToId == me.id;
    final claimedByOther = i.assignedToId != null && !claimedByMe;
    final hasSnapshot =
        i.simulationSnapshot != null &&
        SimulationScene.hasScene(i.simulationSnapshot);
    final canEscalate = !i.resolved && i.lawGapId == null;

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(i.subject, style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 4),
              Text(
                '${_complaintCode(i.id)} · ${i.senderName} · ${formatDateTime(i.createdAt)}',
                style: TextStyle(color: p.muted, fontSize: 13),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  Pill(
                    i.statusLabel,
                    tone: i.resolved
                        ? Tone.success
                        : (i.status == 'OPEN' ? Tone.warning : Tone.info),
                  ),
                  if (!i.resolved && claimedByMe)
                    const Pill('Bạn đang nhận xử lý', tone: Tone.info),
                  if (!i.resolved && claimedByOther)
                    Pill(
                      '${i.assignedToName ?? 'Đồng nghiệp'} đang xử lý',
                      tone: Tone.warning,
                    ),
                  if (i.lawGapId != null)
                    Pill(
                      i.lawGapStatus == 'RESOLVED'
                          ? 'Định luật: Đã bổ sung'
                          : i.lawGapStatus == 'DISMISSED'
                          ? 'Định luật: Không cần bổ sung'
                          : 'Định luật: Đang rà soát',
                      tone: i.lawGapStatus == 'RESOLVED'
                          ? Tone.success
                          : Tone.accent,
                    ),
                ],
              ),

              // Claim bar
              if (!i.resolved) ...[
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        claimedByMe
                            ? 'Bạn đang phụ trách khiếu nại này.'
                            : claimedByOther
                            ? 'Khiếu nại này đã được ${i.assignedToName ?? 'đồng nghiệp'} nhận xử lý. Bạn chỉ có thể xem nội dung.'
                            : 'Nhận xử lý để tránh trả lời trùng.',
                        style: TextStyle(color: p.muted, fontSize: 12.5),
                      ),
                    ),
                    if (!claimedByOther) ...[
                      const SizedBox(width: 8),
                      OutlinedButton(
                        onPressed: _busy
                            ? null
                            : () => _toggleClaim(release: claimedByMe),
                        child: Text(claimedByMe ? 'Bỏ nhận' : 'Nhận xử lý'),
                      ),
                    ],
                  ],
                ),
              ],

              const SizedBox(height: 12),
              Section(
                title: 'Nội dung báo lỗi',
                icon: Icons.notes_rounded,
                child: SelectableText(
                  parts.detail,
                  style: const TextStyle(height: 1.45),
                ),
              ),

              // Đính kèm mô phỏng
              const SizedBox(height: 12),
              if (_loadingDetail && i.hasSimulationSnapshot && !hasSnapshot)
                const LinearProgressIndicator(minHeight: 2)
              else if (i.simulationId != null && i.simulationId!.isNotEmpty)
                OutlinedButton.icon(
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => SimulationScreen(
                        item: LibraryItem({
                          'simulationId': i.simulationId,
                          'title': i.subject,
                        }),
                      ),
                    ),
                  ),
                  icon: const Icon(Icons.play_circle_outline_rounded),
                  label: const Text('Xem & chạy thử mô phỏng đính kèm'),
                )
              else if (hasSnapshot)
                OutlinedButton.icon(
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => SimulationScreen(
                        item: LibraryItem({'title': i.subject}),
                        initialScene: SimulationScene(i.simulationSnapshot!),
                      ),
                    ),
                  ),
                  icon: const Icon(Icons.play_circle_outline_rounded),
                  label: const Text('Xem bản chụp mô phỏng chưa lưu'),
                )
              else
                Text(
                  'Người gửi chưa lưu hoặc không đính kèm mô phỏng cho khiếu nại này.',
                  style: TextStyle(color: p.muted, fontSize: 12.5),
                ),

              // Đề bài & thông số tách riêng
              if (parts.context.isNotEmpty) ...[
                const SizedBox(height: 8),
                ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  title: const Text(
                    'Đề bài và thông số mô phỏng',
                    style: TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 13.5,
                    ),
                  ),
                  children: [
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: SelectableText(
                        parts.context,
                        style: const TextStyle(height: 1.45, fontSize: 13),
                      ),
                    ),
                  ],
                ),
              ],

              if ((i.response ?? '').isNotEmpty && i.resolved) ...[
                const SizedBox(height: 12),
                Section(
                  title:
                      'Phản hồi đã gửi${i.responderName != null ? ' · ${i.responderName}' : ''}',
                  icon: Icons.check_circle_outline_rounded,
                  child: SelectableText(
                    i.response!,
                    style: const TextStyle(height: 1.45),
                  ),
                ),
              ],

              if (!i.resolved) ...[
                const SizedBox(height: 14),
                if (_showEscalate && canEscalate) ...[
                  const Text(
                    'Chuyển sang Định luật cần rà soát',
                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Hệ thống sẽ tạo 1 mục mới trong Định luật cần rà soát gắn với ${_complaintCode(i.id)} để đội biên soạn xử lý.',
                    style: TextStyle(color: p.muted, fontSize: 12.5),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _escalateNote,
                    enabled: !_busy && !claimedByOther,
                    minLines: 2,
                    maxLines: 4,
                    maxLength: 2000,
                    decoration: const InputDecoration(
                      labelText: 'Ghi chú chuyên môn (không bắt buộc)',
                      hintText:
                          'Ví dụ: Công thức tầm xa thiếu trường hợp ném từ độ cao h...',
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          onPressed: _busy
                              ? null
                              : () => setState(() => _showEscalate = false),
                          child: const Text('Quay lại phản hồi'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: FilledButton(
                          onPressed: _busy || claimedByOther ? null : _escalate,
                          child: const Text('Xác nhận chuyển'),
                        ),
                      ),
                    ],
                  ),
                ] else ...[
                  Text(
                    'Mẫu phản hồi nhanh',
                    style: TextStyle(
                      color: p.muted,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      for (final tpl in _complaintTemplates)
                        ActionChip(
                          label: Text(
                            tpl.label,
                            style: const TextStyle(fontSize: 12),
                          ),
                          onPressed: _busy || claimedByOther
                              ? null
                              : () => setState(() => _reply.text = tpl.text),
                        ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _reply,
                    enabled: !_busy && !claimedByOther,
                    minLines: 3,
                    maxLines: 6,
                    maxLength: 4000,
                    decoration: const InputDecoration(
                      labelText: 'Phản hồi gửi giáo viên',
                      hintText:
                          'Nhập kết quả kiểm tra, cách khắc phục hoặc thông tin cần bổ sung...',
                      alignLabelWithHint: true,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          onPressed: _busy || claimedByOther
                              ? null
                              : () => _respond('READ'),
                          child: const Text('Gửi phản hồi'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: FilledButton(
                          onPressed: _busy || claimedByOther
                              ? null
                              : () => _respond('RESOLVED'),
                          child: _busy
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2.2,
                                  ),
                                )
                              : const Text('Hoàn tất xử lý'),
                        ),
                      ),
                    ],
                  ),
                  if (canEscalate) ...[
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: _busy || claimedByOther
                          ? null
                          : () => setState(() => _showEscalate = true),
                      icon: const Icon(Icons.functions_rounded, size: 18),
                      label: const Text('Chuyển sang định luật cần rà soát'),
                    ),
                  ],
                ],
              ],
            ],
          ),
        ),
      ),
    );
  }
}

String _waited(DateTime from) {
  final d = DateTime.now().difference(from);
  return d.inDays >= 1 ? '${d.inDays} ngày' : '${d.inHours.clamp(1, 23)} giờ';
}
