import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/core/live_updates.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';

/// Where a request to unlock an account stands, in the words of the filter above the list.
Tone _appealTone(Object? status) => switch (status) {
  'APPROVED' => Tone.success,
  'REJECTED' => Tone.danger,
  _ => Tone.warning,
};

String _appealStatus(Object? status) => switch ('$status') {
      'PENDING' => 'Chờ xử lý',
      'APPROVED' => 'Đã chấp nhận',
      'REJECTED' => 'Đã từ chối',
      _ => 'Đã xử lý',
    };

class AppealComposeScreen extends StatefulWidget {
  const AppealComposeScreen({super.key});
  @override
  State<AppealComposeScreen> createState() => _AppealComposeScreenState();
}

class _AppealComposeScreenState extends State<AppealComposeScreen> {
  final _reason = TextEditingController(
    text: 'Yêu cầu xem xét mở khóa tài khoản',
  );
  final _content = TextEditingController();
  final List<XFile> _files = [];
  bool _busy = false;
  String? _error;
  @override
  void dispose() {
    _reason.dispose();
    _content.dispose();
    super.dispose();
  }

  Future<void> _pick() async {
    try {
      final images = await ImagePicker().pickMultiImage(
        imageQuality: 85,
        maxWidth: 1600,
      );
      for (final file in images) {
        if (_files.length >= 3) break;
        if (await file.length() > 2 * 1024 * 1024)
          throw Exception('Mỗi ảnh tối đa 2 MB.');
        final name = file.name.toLowerCase();
        if (!name.endsWith('.jpg') &&
            !name.endsWith('.jpeg') &&
            !name.endsWith('.png'))
          throw Exception('Chọn ảnh JPG hoặc PNG.');
        _files.add(file);
      }
      if (mounted) setState(() {});
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  Future<void> _send() async {
    if (_reason.text.trim().isEmpty || _content.text.trim().isEmpty) {
      setState(() => _error = 'Nhập tiêu đề và nội dung giải trình.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await SessionScope.api(
        context,
      ).sendAppeal(_reason.text.trim(), _content.text.trim(), _files);
      invalidateData();
      if (mounted) {
        showMessage(context, 'Đã gửi yêu cầu mở khóa.');
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Yêu cầu mở khóa')),
    body: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text(
          'Nhà trường xử lý quyết định khóa trong trường; Manager xử lý quyết định khóa cấp hệ thống. Mỗi tài khoản chỉ có một đơn đang chờ.',
        ),
        const SizedBox(height: 20),
        TextField(
          controller: _reason,
          enabled: !_busy,
          maxLength: 200,
          decoration: const InputDecoration(labelText: 'Tiêu đề *'),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _content,
          enabled: !_busy,
          minLines: 5,
          maxLines: 12,
          maxLength: 10000,
          decoration: const InputDecoration(alignLabelWithHint: true, labelText: 'Giải trình *'),
        ),
        OutlinedButton.icon(
          onPressed: _busy || _files.length == 3 ? null : _pick,
          icon: const Icon(Icons.image_outlined),
          label: Text('Ảnh minh chứng (${_files.length}/3)'),
        ),
        const SizedBox(height: 6),
        Text('JPG / PNG · tối đa 2 MB mỗi ảnh', style: TextStyle(color: context.palette.muted, fontSize: 13)),
        for (final file in _files)
          ListTile(
            title: Text(file.name),
            trailing: IconButton(
              tooltip: 'Bỏ tệp này',
              onPressed: _busy
                  ? null
                  : () => setState(() => _files.remove(file)),
              icon: const Icon(Icons.close),
            ),
          ),
        if (_error != null) ...[
          const SizedBox(height: 10),
          Text(
            _error!,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        ],
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _busy ? null : _send,
          child: Text(_busy ? 'Đang gửi…' : 'Gửi yêu cầu'),
        ),
      ],
    ),
  );
}

class AppealDetailScreen extends StatefulWidget {
  const AppealDetailScreen({required this.appeal, super.key});
  final Json appeal;
  @override
  State<AppealDetailScreen> createState() => _AppealDetailScreenState();
}

class _AppealDetailScreenState extends State<AppealDetailScreen> {
  late Json _item = widget.appeal;
  final _note = TextEditingController();
  bool _busy = false;
  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _resolve(bool approved) async {
    if (_note.text.trim().isEmpty) {
      showMessage(context, 'Nhập phản hồi trước khi xử lý.', error: true);
      return;
    }
    setState(() => _busy = true);
    try {
      final updated = await SessionScope.api(context)
          .put('/admin/appeals/${_item['id']}/resolve', {
            'status': approved ? 'APPROVED' : 'REJECTED',
            'resolutionNote': _note.text.trim(),
          });
      if (mounted) {
        setState(() => _item = asJson(updated));
        invalidateData();
        showMessage(context, 'Đã lưu kết quả xử lý.');
      }
    } catch (e) {
      if (mounted) showMessage(context, errorText(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Chi tiết yêu cầu mở khóa')),
    body: Loader<List<Json>>(
      load: () async => asJsonList(
        await SessionScope.api(context).get('/appeals/${_item['id']}/evidence'),
      ),
      builder: (context, evidence, reload) => ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  asString(_item['reason']) ?? 'Yêu cầu mở khóa',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              const SizedBox(width: 8),
              Pill(_appealStatus(_item['status']), tone: _appealTone(_item['status'])),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            '${_item['userName'] ?? ''} · ${_item['userEmail'] ?? ''}',
            style: TextStyle(color: context.palette.muted),
          ),
          Text(
            'Gửi lúc ${formatDateTime(asDate(_item['createdAt']))} · ${_item['authority'] == 'SCHOOL' ? 'Nhà trường xử lý' : 'Cấp hệ thống'}',
            style: TextStyle(color: context.palette.muted, fontSize: 13),
          ),
          const SizedBox(height: 14),
          Section(
            title: 'Nội dung',
            icon: Icons.notes_rounded,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SelectableText(asString(_item['content']) ?? ''),
                for (final image in evidence)
                  Padding(
                    padding: const EdgeInsets.only(top: 12),
                    child: Image.network(
                      '${SessionScope.api(context).base}/appeals/${_item['id']}/evidence/${image['id']}',
                      headers: {
                        'Authorization': 'Bearer ${SessionScope.api(context).token}',
                      },
                      fit: BoxFit.contain,
                      errorBuilder: (_, _, _) => const Text(
                        'Không tải được ảnh minh chứng. Hãy thử làm mới.',
                      ),
                    ),
                  ),
              ],
            ),
          ),
          if (_item['resolutionNote'] != null) ...[
            const SizedBox(height: 12),
            Section(
              title: 'Phản hồi',
              icon: Icons.reply_rounded,
              child: SelectableText('${_item['resolutionNote']}'),
            ),
          ],
          if (_item['status'] == 'PENDING' && _item['canResolve'] == true) ...[
            const SizedBox(height: 20),
            TextField(
              controller: _note,
              enabled: !_busy,
              minLines: 3,
              maxLines: 8,
              maxLength: 10000,
              decoration: const InputDecoration(alignLabelWithHint: true, labelText: 'Phản hồi *'),
            ),
            const SizedBox(height: 10),
            FilledButton(
              onPressed: _busy ? null : () => _resolve(true),
              child: const Text('Duyệt mở khóa'),
            ),
            const SizedBox(height: 10),
            OutlinedButton(
              onPressed: _busy ? null : () => _resolve(false),
              child: const Text('Từ chối'),
            ),
          ] else if (_item['status'] == 'PENDING')
            const Padding(
              padding: EdgeInsets.only(top: 16),
              child: Text(
                'Chỉ người có thẩm quyền với quyết định khóa hiện tại được xử lý đơn này.',
              ),
            ),
        ],
      ),
    ),
  );
}

class AppealInboxScreen extends StatefulWidget {
  const AppealInboxScreen({this.school = false, super.key});
  final bool school;
  @override
  State<AppealInboxScreen> createState() => _AppealInboxScreenState();
}

class _AppealInboxScreenState extends State<AppealInboxScreen> {
  int _page = 0;
  String _status = 'ALL';
  String _handler = 'ALL';
  String _query = '';
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Yêu cầu mở khóa')),
    body: Loader<Json>(
      reloadKey: '$_page:$_status:$_handler:$_query',
      load: () async => asJson(
        await SessionScope.api(context).get(
          '/support/inbox',
          query: {
            'page': '$_page',
            'size': '10',
            'kind': 'ACCOUNT',
            'status': _status,
            'handler': _handler,
            'query': _query,
          },
        ),
      ),
      builder: (context, data, reload) => RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            SearchBox(
              hint: 'Tìm tên, email, tiêu đề…',
              onChanged: (v) => setState(() {
                _query = v;
                _page = 0;
              }),
            ),
            const SizedBox(height: 10),
            DropdownButtonFormField<String>(
              isExpanded: true,
              initialValue: _status,
              items: const [
                DropdownMenuItem(
                  value: 'ALL',
                  child: Text('Tất cả trạng thái'),
                ),
                DropdownMenuItem(value: 'TODO', child: Text('Chờ xử lý')),
                DropdownMenuItem(value: 'DONE', child: Text('Đã xử lý')),
              ],
              onChanged: (v) => setState(() {
                _status = v!;
                _page = 0;
              }),
            ),
            if (!widget.school)
              DropdownButtonFormField<String>(
                isExpanded: true,
                initialValue: _handler,
                items: const [
                  DropdownMenuItem(
                    value: 'ALL',
                    child: Text('Tất cả đơn vị xử lý'),
                  ),
                  DropdownMenuItem(
                    value: 'SCHOOL',
                    child: Text('Nhà trường xử lý'),
                  ),
                  DropdownMenuItem(
                    value: 'MANAGER',
                    child: Text('Manager xử lý'),
                  ),
                ],
                onChanged: (v) => setState(() {
                  _handler = v!;
                  _page = 0;
                }),
              ),
            for (final item in asJsonList(data['appeals']))
              Card(
                child: ListTile(
                  title: Text(asString(item['reason']) ?? 'Yêu cầu mở khóa'),
                  subtitle: Text('${item['userName']} · ${_appealStatus(item['status'])}'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () async {
                    await Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => AppealDetailScreen(appeal: item),
                      ),
                    );
                    if (mounted) await reload();
                  },
                ),
              ),
            if (asJsonList(data['appeals']).isEmpty)
              const Padding(
                padding: EdgeInsets.all(24),
                child: Text('Không có yêu cầu phù hợp.'),
              ),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: _page > 0 ? () => setState(() => _page--) : null,
                  child: const Text('Trước'),
                ),
                Text('Trang ${_page + 1}'),
                TextButton(
                  onPressed: _page + 1 < (asInt(data['totalPages']) ?? 0)
                      ? () => setState(() => _page++)
                      : null,
                  child: const Text('Sau'),
                ),
              ],
            ),
          ],
        ),
      ),
    ),
  );
}
