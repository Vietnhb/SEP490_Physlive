import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

/// Complex authoring stays on the website; never put credentials in the URL.
class WebFeatureScreen extends StatefulWidget {
  const WebFeatureScreen({required this.title, required this.route, super.key});
  final String title;
  final String route;
  @override
  State<WebFeatureScreen> createState() => _WebFeatureScreenState();
}

class _WebFeatureScreenState extends State<WebFeatureScreen> {
  String? _error;
  Future<void> _open() async {
    const configured = String.fromEnvironment('PHYSLIVE_WEB_URL');
    final base = Uri.tryParse(
      configured.isNotEmpty
          ? configured
          : (kDebugMode ? 'http://10.0.2.2:5173' : ''),
    );
    if (base == null ||
        base.host.isEmpty ||
        !{'https', 'http'}.contains(base.scheme)) {
      setState(
        () =>
            _error = 'Chưa có địa chỉ website. Vui lòng liên hệ quản trị viên.',
      );
      return;
    }
    try {
      if (!await launchUrl(
        base.resolve(widget.route),
        mode: LaunchMode.externalApplication,
      ))
        throw Exception();
    } catch (_) {
      if (mounted)
        setState(() => _error = 'Không mở được trình duyệt. Hãy thử lại.');
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.title)),
    body: ListView(
      padding: const EdgeInsets.all(24),
      children: [
        const Icon(Icons.open_in_browser_rounded, size: 52),
        const SizedBox(height: 20),
        Text(widget.title, style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 12),
        const Text(
          'Sử dụng công cụ này trên website để có đầy đủ vùng làm việc và kiểm tra dữ liệu. Bạn cần đăng nhập trên trình duyệt.',
        ),
        const SizedBox(height: 20),
        FilledButton.icon(
          onPressed: _open,
          icon: const Icon(Icons.open_in_new),
          label: const Text('Mở trên website'),
        ),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Text(_error!),
          ),
      ],
    ),
  );
}
