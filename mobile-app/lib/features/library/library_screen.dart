import 'dart:async';
import 'package:flutter/material.dart';

import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';
import 'package:physlive_mobile/features/library/simulation_screen.dart';

typedef _Shelf = ({String label, String path, String empty});

/// Simulations to open and play: the teacher's own, the school's shared ones and the community's.
class LibraryScreen extends StatefulWidget {
  const LibraryScreen({super.key});

  @override
  State<LibraryScreen> createState() => _LibraryScreenState();
}

class _LibraryScreenState extends State<LibraryScreen> {
  String _query = '';
  Map<String, String> _topics = const {};

  @override
  void initState() {
    super.initState();
    unawaited(_loadTopics());
  }

  /// Topic codes (KINEMATICS) in the catalogue's own words, approved versions first, as the web shows them.
  Future<void> _loadTopics() async {
    try {
      final rows = asJsonList(
        await SessionScope.api(context).get('/schemas/topic-names'),
      )
        ..sort(
        (a, b) =>
            (b['lifecycleStatus'] == 'APPROVED' ? 1 : 0) -
            (a['lifecycleStatus'] == 'APPROVED' ? 1 : 0),
      );
      final names = <String, String>{};
      for (final row in rows) {
        final topic = asString(row['topic']);
        final name = asString(row['name']);
        if (topic != null && name != null && name.trim().isNotEmpty) {
          names.putIfAbsent(topic, name.trim);
        }
      }
      if (mounted) setState(() => _topics = names);
    } catch (_) {
      // without names the cards simply leave the topic out
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = SessionScope.of(context).user;
    if (user == null) return const Scaffold();
    final teacher = user.isTeacher;
    final shelves = <_Shelf>[
      if (teacher)
        (
          label: 'Của tôi',
          path: '/library/mine',
          empty: 'Mô phỏng bạn lưu trên bản web sẽ ở đây.',
        ),
      (
        label: 'Trường',
        path: '/library',
        empty: 'Trường chưa chia sẻ mô phỏng nào.',
      ),
      (
        label: 'Cộng đồng',
        path: '/library/community',
        empty: 'Chưa có mô phỏng cộng đồng.',
      ),
    ];
    return DefaultTabController(
      length: shelves.length,
      child: Scaffold(
        appBar: const HeroBar(
          title: 'Thư viện',
          subtitle: 'Mô phỏng đã kiểm chứng',
          art: Art.library,
        ),
        body: Column(
          children: [
            Container(
              color: context.palette.surface,
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              child: Column(
                children: [
                  SearchBox(
                    hint: 'Tìm mô phỏng theo tên hoặc chủ đề',
                    onChanged: (v) => setState(() => _query = v.toLowerCase()),
                  ),
                  TabBar(
                    tabs: [for (final shelf in shelves) Tab(text: shelf.label)],
                  ),
                ],
              ),
            ),
            Expanded(
              child: TabBarView(
                children: [
                  for (final shelf in shelves)
                    _ShelfView(
                      key: PageStorageKey(shelf.path),
                      shelf: shelf,
                      query: _query,
                      topics: _topics,
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ShelfView extends StatefulWidget {
  const _ShelfView({
    required this.shelf, required this.query, required this.topics, super.key,
  });
  final _Shelf shelf;
  final String query;
  final Map<String, String> topics;

  @override
  State<_ShelfView> createState() => _ShelfViewState();
}

class _ShelfViewState extends State<_ShelfView>
    with AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;

  Future<List<LibraryItem>> _load() async => asJsonList(
    await SessionScope.api(context).get(widget.shelf.path),
  ).map(LibraryItem.new).toList();

  String? _topic;
  int _reload = 0;

  /// PERSONAL withdraws both shares; SCHOOL and COMMUNITY switch that share on or off (or send a refused one again).
  Future<void> _share(LibraryItem item, String action) async {
    bool next(String? status) => status == null || status == 'REJECTED' || status == 'REMOVED';
    final school = switch (action) {
      'PERSONAL' => false,
      'SCHOOL' => next(item.schoolStatus),
      _ => item.schoolShared,
    };
    final community = switch (action) {
      'PERSONAL' => false,
      'COMMUNITY' => next(item.communityStatus),
      _ => item.communityShared,
    };
    try {
      await SessionScope.api(context).patch('/library/${item.id}/visibility', {'school': school, 'community': community});
      if (!mounted) return;
      final msg = switch (action) {
        'SCHOOL' when school => 'Đã gửi chia sẻ trong trường (chờ Tổ trưởng duyệt).',
        'SCHOOL' => 'Đã thu hồi chia sẻ trong trường.',
        'COMMUNITY' when community => 'Đã gửi chia sẻ kho cộng đồng (chờ Reviewer duyệt).',
        'COMMUNITY' => 'Đã thu hồi chia sẻ kho cộng đồng.',
        _ => 'Đã chuyển về chế độ Chỉ mình tôi.',
      };
      showMessage(context, msg);
      setState(() => _reload++);
    } catch (e) {
      if (mounted) showMessage(context, errorText(e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final isMine = widget.shelf.path == '/library/mine';
    return Loader<List<LibraryItem>>(
      load: _load,
      reloadKey: _reload,
      builder: (context, items, reload) {
        final query = widget.query;
        final topicsHere =
            <String>{
              for (final i in items)
                if (i.topic != null && widget.topics[i.topic] != null) i.topic!,
            }.toList()..sort(
              (a, b) => widget.topics[a]!.compareTo(widget.topics[b]!),
            );
        final shown = items
            .where((i) => _topic == null || i.topic == _topic)
            .where(
              (i) =>
                  query.isEmpty ||
                  '${i.title} ${widget.topics[i.topic] ?? ''} ${i.sharedByName ?? ''}'
                      .toLowerCase()
                      .contains(query),
            )
            .toList();
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
            children: [
              if (topicsHere.length > 1) ...[
                ChoiceRow<String?>(
                  selected: _topic,
                  onSelected: (t) => setState(() => _topic = t),
                  options: [
                    (null, 'Tất cả', items.length),
                    for (final t in topicsHere)
                      (
                        t,
                        widget.topics[t]!,
                        items.where((i) => i.topic == t).length,
                      ),
                  ],
                ),
                const SizedBox(height: 12),
              ],
              if (shown.isEmpty)
                EmptyState(
                  art: Art.library,
                  title: query.isEmpty
                      ? 'Chưa có mô phỏng'
                      : 'Không tìm thấy mô phỏng phù hợp',
                  message: query.isEmpty ? widget.shelf.empty : null,
                )
              else
                for (final item in shown) ...[
                  _ItemCard(
                    item: item,
                    topic: widget.topics[item.topic],
                    onShare: isMine && !(item.copied && item.personal) ? (vis) => _share(item, vis) : null,
                  ),
                  const SizedBox(height: 12),
                ],
            ],
          ),
        );
      },
    );
  }
}

class _ItemCard extends StatelessWidget {
  const _ItemCard({required this.item, this.topic, this.onShare});
  final LibraryItem item;
  final String? topic;
  final void Function(String action)? onShare;

  /// One pill per share; an item shared nowhere says so.
  Widget _sharePills() {
    if (item.personal) return const Pill('Chỉ mình tôi');
    Pill pill(String scope, String status, Tone approved) => switch (status) {
      'PENDING' => Pill('$scope · Chờ duyệt', tone: Tone.warning),
      'REJECTED' => Pill('$scope · Từ chối', tone: Tone.danger),
      'REMOVED' => Pill('$scope · Đã gỡ', tone: Tone.danger),
      _ => Pill(scope, tone: approved),
    };
    return Wrap(
      spacing: 4,
      runSpacing: 4,
      children: [
        if (item.schoolStatus != null) pill('Trong trường', item.schoolStatus!, Tone.accent),
        if (item.communityStatus != null) pill('Cộng đồng', item.communityStatus!, Tone.success),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final by = item.sharedByName ?? item.schoolName;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => Navigator.of(
          context,
        ).push(MaterialPageRoute(builder: (_) => SimulationScreen(item: item))),
        child: IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                width: 108,
                color: p.surface2,
                padding: const EdgeInsets.all(8),
                child: Stack(
                  children: [
                    Center(
                      child: ArtImage(
                        Art.forSimulation(item.topic, item.title),
                      ),
                    ),
                    Positioned(
                      right: 0,
                      bottom: 0,
                      child: Container(
                        width: 28,
                        height: 28,
                        decoration: BoxDecoration(
                          color: p.accent,
                          shape: BoxShape.circle,
                        ),
                        child: Icon(
                          Icons.play_arrow_rounded,
                          color: p.surface,
                          size: 18,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (topic != null)
                        Text(
                          topic!.toUpperCase(),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: p.accent,
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.5,
                          ),
                        ),
                      const SizedBox(height: 3),
                      Text(
                        item.title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.titleSmall?.copyWith(
                          fontSize: 15,
                          height: 1.3,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          if (onShare != null) ...[
                            Expanded(child: Align(alignment: Alignment.centerLeft, child: _sharePills())),
                            PopupMenuButton<String>(
                              tooltip: 'Đổi phạm vi chia sẻ',
                              padding: EdgeInsets.zero,
                              onSelected: onShare,
                              itemBuilder: (_) => [
                                PopupMenuItem(
                                  value: 'PERSONAL',
                                  enabled: !item.personal,
                                  child: const Row(
                                    children: [
                                      Icon(Icons.lock_outline_rounded, size: 18),
                                      SizedBox(width: 8),
                                      Text('Chỉ mình tôi'),
                                    ],
                                  ),
                                ),
                                // both shares can be on at once: a tick shows which, tapping one switches it
                                CheckedPopupMenuItem(
                                  value: 'SCHOOL',
                                  enabled: !item.copied,
                                  checked: item.schoolShared,
                                  child: const Text('Chia sẻ trong trường'),
                                ),
                                CheckedPopupMenuItem(
                                  value: 'COMMUNITY',
                                  enabled: !item.copied,
                                  checked: item.communityShared,
                                  child: const Text('Chia sẻ kho cộng đồng'),
                                ),
                              ],
                              child: Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(Icons.share_outlined, size: 15, color: p.accent),
                                    const SizedBox(width: 4),
                                    Text('Chia sẻ', style: TextStyle(color: p.accent, fontSize: 12, fontWeight: FontWeight.w700)),
                                  ],
                                ),
                              ),
                            ),
                          ] else ...[
                            if (by != null) ...[
                              Avatar(name: by, size: 20),
                              const SizedBox(width: 6),
                              Expanded(
                                child: Text(
                                  by,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(color: p.muted, fontSize: 12),
                                ),
                              ),
                            ] else
                              const Spacer(),
                            if (item.personal) const Pill('Riêng tư'),
                          ],
                        ],
                      ),
                      if (item.createdAt != null) ...[
                        const SizedBox(height: 4),
                        Text(
                          formatDateTime(item.createdAt),
                          style: TextStyle(color: p.muted, fontSize: 11),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
