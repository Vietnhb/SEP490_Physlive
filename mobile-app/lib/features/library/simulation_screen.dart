import 'package:flutter/material.dart';

import 'package:physlive_mobile/core/api.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';
import 'package:physlive_mobile/features/simulation/export.dart';
import 'package:physlive_mobile/features/simulation/player.dart';
import 'package:physlive_mobile/features/simulation/scene.dart';

/// A library simulation as its author saved it. Anyone signed in can change its
/// parameters; the backend computes the new run, the app only draws it.
class SimulationScreen extends StatelessWidget {
  const SimulationScreen({required this.item, super.key, this.initialScene, this.computePath});
  final LibraryItem item;
  final SimulationScene? initialScene;

  /// Where new slider values are solved, for a scene that is not read from the library.
  final String? computePath;

  /// A teacher's run goes with the whole plan; everyone else names the shared simulation and the server opens it.
  Recompute? _solver(ApiClient api, User? user) {
    if (user == null) return null;
    if (user.isTeacher) return (scene, values) => _recompute(api, scene, values);
    final path = computePath ?? (initialScene == null ? '/simulations/shared/${item.simulationId}/compute' : null);
    return path == null ? null : (_, values) async => asJson(await api.post(path, values, const Duration(seconds: 45)));
  }

  Future<SimulationScene> _load(ApiClient api) async {
    if (initialScene != null) return initialScene!;
    Object? data;
    try {
      data = await api.get(
        '/simulations/shared/${item.simulationId}',
        query: {'view': 'generated'},
        timeout: const Duration(seconds: 30),
      );
    } on ApiException catch (error) {
      // the owner's private copy is read from their own saves
      if (error.status != 403 && error.status != 404) rethrow;
      data = await api.get(
        '/simulation/saved/${item.simulationId}',
        timeout: const Duration(seconds: 30),
      );
    }
    if (!SimulationScene.hasScene(data)) {
      throw ApiException(
        'Mô phỏng này dùng bản lưu cũ chưa có hình minh hoạ. Hãy mở trên bản web.',
      );
    }
    return SimulationScene(asJson(data));
  }

  static Future<Json> _recompute(
    ApiClient api,
    SimulationScene scene,
    Map<String, double> parameters,
  ) async {
    final result = scene.result;
    return asJson(
      await api.post('/simulation/compute', {
        'schemaId': result['schemaId'],
        'schemaVersion': result['schemaVersion'],
        'description': result['description'],
        'planSignature': result['planSignature'],
        // the plan alone: the stored run and the drawing are most of its size, and a new run reads neither
        'simulationSpec': {...asJson(result['simulationSpec'])}..remove('solverTimeline')..remove('visualProgram'),
        'parameters': parameters,
      }, const Duration(seconds: 45)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final session = SessionScope.of(context);
    final api = session.api;
    final p = context.palette;
    return Scaffold(
      appBar: AppBar(
        title: Text(item.title, maxLines: 1, overflow: TextOverflow.ellipsis),
      ),
      body: Loader<SimulationScene>(
        // a scene read again would put the stored run over the one the sliders are at
        followsChanges: false,
        load: () => _load(api),
        builder: (context, scene, _) => ListView(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
          children: [
            SimulationPlayer(
              scene: scene,
              recompute: _solver(api, session.user),
            ),
            const SizedBox(height: 12),
            _ExportBar(scene: scene, title: item.title),
            if (session.user?.isTeacher == true) ...[
              const SizedBox(height: 12),
              _TeacherSimulationActions(item: item, scene: scene),
            ],
            if (scene.description.trim().isNotEmpty) ...[
              const SizedBox(height: 16),
              Section(
                title: 'Mô tả',
                icon: Icons.notes_rounded,
                child: Text(
                  scene.description,
                  style: TextStyle(height: 1.45, color: p.ink),
                ),
              ),
            ],
            if (asString(scene.result['explanation'])?.trim().isNotEmpty ??
                false) ...[
              const SizedBox(height: 12),
              Section(
                title: 'Giải thích',
                icon: Icons.lightbulb_outline_rounded,
                child: Text(
                  scene.result['explanation'].toString(),
                  style: const TextStyle(height: 1.45),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// Hands the simulation on screen out as files, through Android's share sheet.
class _ExportBar extends StatefulWidget {
  const _ExportBar({required this.scene, required this.title});
  final SimulationScene scene;
  final String title;

  @override
  State<_ExportBar> createState() => _ExportBarState();
}

class _TeacherSimulationActions extends StatefulWidget {
  const _TeacherSimulationActions({required this.item, required this.scene});
  final LibraryItem item;
  final SimulationScene scene;
  @override
  State<_TeacherSimulationActions> createState() =>
      _TeacherSimulationActionsState();
}

class _TeacherSimulationActionsState extends State<_TeacherSimulationActions> {
  bool _busy = false;
  Future<void> _clone() async {
    setState(() => _busy = true);
    try {
      final api = SessionScope.api(context);
      final folders = asJsonList(await api.get('/library/folders'));
      if (!mounted) return;
      if (folders.isEmpty) {
        showMessage(
          context,
          'Tạo một thư mục trong thư viện trên web trước khi sao chép.',
          error: true,
        );
        return;
      }
      final folder = await showDialog<String>(
        context: context,
        builder: (ctx) => SimpleDialog(
          title: const Text('Chọn thư mục lưu bản sao'),
          children: [
            for (final f in folders)
              SimpleDialogOption(
                onPressed: () => Navigator.pop(ctx, asString(f['id'])),
                child: Text(asString(f['name']) ?? 'Thư mục'),
              ),
          ],
        ),
      );
      if (folder == null || !mounted) return;
      await api.post('/library/${widget.item.id}/clone', {'folderId': folder});
      if (mounted) showMessage(context, 'Đã sao chép vào thư viện cá nhân.');
    } catch (e) {
      if (mounted) showMessage(context, errorText(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _report() async {
    final subject = TextEditingController(text: 'Báo lỗi mô phỏng');
    final content = TextEditingController();
    final submitted = await showDialog<bool>(
      context: context,
      builder: (ctx) => OwnsFields(fields: [subject, content], child: AlertDialog(
        title: const Text('Báo lỗi cho Reviewer'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: subject,
                maxLength: 180,
                decoration: const InputDecoration(labelText: 'Tiêu đề'),
              ),
              TextField(
                controller: content,
                minLines: 3,
                maxLines: 8,
                maxLength: 10000,
                decoration: const InputDecoration(alignLabelWithHint: true, labelText: 'Mô tả lỗi'),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Hủy'),
          ),
          ListenableBuilder(
            listenable: Listenable.merge([subject, content]),
            builder: (_, _) => FilledButton(
              onPressed: subject.text.trim().isEmpty || content.text.trim().isEmpty ? null : () => Navigator.pop(ctx, true),
              child: const Text('Gửi báo lỗi'),
            ),
          ),
        ],
      )),
    );
    final title = subject.text.trim(), body = content.text.trim();
    if (submitted != true || !mounted) return;
    setState(() => _busy = true);
    try {
      await SessionScope.api(context).post('/support/complaints', {
        'subject': title,
        'content': body,
        if (widget.item.simulationId.isNotEmpty)
          'simulationId': widget.item.simulationId,
        'simulationSnapshot': widget.scene.result,
      });
      if (mounted) showMessage(context, 'Đã gửi báo lỗi đến Reviewer.');
    } catch (e) {
      if (mounted) showMessage(context, errorText(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Wrap(
    spacing: 8,
    runSpacing: 8,
    children: [
      OutlinedButton.icon(
        onPressed: _busy ? null : _clone,
        icon: const Icon(Icons.copy),
        label: const Text('Sao chép vào thư viện'),
      ),
      OutlinedButton.icon(
        onPressed: _busy ? null : _report,
        icon: const Icon(Icons.bug_report_outlined),
        label: const Text('Báo lỗi mô phỏng'),
      ),
    ],
  );
}

class _ExportBarState extends State<_ExportBar> {
  bool _busy = false;

  Future<void> _run(Future<void> Function() action) async {
    setState(() => _busy = true);
    try {
      await action();
    } catch (error) {
      if (mounted)
        showMessage(
          context,
          'Chưa xuất được: ${errorText(error)}',
          error: true,
        );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scene = widget.scene;
    final stem = SimulationExport.fileStem(scene);
    return Section(
      title: 'Xuất mô phỏng',
      icon: Icons.ios_share_rounded,
      child: Wrap(
        spacing: 10,
        runSpacing: 8,
        children: [
          OutlinedButton.icon(
            onPressed: _busy
                ? null
                : () => _run(
                    () => SimulationExport.shareTable(
                      context,
                      '$stem',
                      SimulationExport.csv(scene),
                      subject: widget.title,
                      workbook: () => SimulationExport.workbook(scene),
                    ),
                  ),
            icon: const Icon(Icons.table_chart_outlined),
            label: const Text('Số liệu (Excel, CSV)'),
          ),
          OutlinedButton.icon(
            onPressed: _busy || !scene.playable
                ? null
                : () => _run(
                    () async => SimulationExport.share(
                      '$stem-phat-lai.html',
                      await SimulationExport.replayPage(scene),
                      'text/html',
                      subject: widget.title,
                    ),
                  ),
            icon: const Icon(Icons.play_circle_outline_rounded),
            label: const Text('Trang mô phỏng (HTML)'),
          ),
        ],
      ),
    );
  }
}
