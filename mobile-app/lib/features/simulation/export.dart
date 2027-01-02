import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/core/spreadsheet.dart';
import 'package:physlive_mobile/features/simulation/scene.dart';
import 'package:physlive_mobile/ui/widgets.dart';

/// Files a simulation can be handed out as, the same two the web offers: its numbers over time, and a page that
/// replays the run in any browser with no server and no new calculation.
class SimulationExport {
  SimulationExport._();

  /// Every value the run recorded, in the order it was solved, with its name on screen; a run of one thing needs no
  /// "· Vật được ném" after every name, and the key tells two quantities of one name apart.
  static List<(String key, String name, String unit)> _fields(SimulationScene scene) {
    final keys = <String>{for (final frame in asJsonList(scene.timeline['frames'])) ...asJson(frame['values']).keys}.toList();
    final alone = keys.map((key) => scene.objects[key]).nonNulls.toSet().length < 2;
    String name(String key) => alone ? scene.labelOf(key) : scene.nameOf(key);
    return [
      for (final key in keys)
        (key, '${name(key)}${keys.where((other) => name(other) == name(key)).length > 1 ? ' [$key]' : ''}', scene.fields[key]?.unit ?? ''),
    ];
  }

  /// Six digits that count: finer than any instrument of a class, without the tail a computer leaves.
  static String _tidy(Object? raw) {
    final value = asDouble(raw);
    if (value == null || !value.isFinite) return '';
    final short = double.parse(value.toStringAsPrecision(6));
    return short == short.roundToDouble() && short.abs() < 1e15 ? '${short.toInt()}' : '$short';
  }

  /// One row per solver frame: time first, then every value the run recorded under the name and unit on screen (the
  /// web's CSV layout).
  static String csv(SimulationScene scene) {
    final fields = _fields(scene);
    String cell(String value) => '"${value.replaceAll('"', '""')}"';
    // the mark at the start lets Excel read the Vietnamese letters of a CSV
    return '\uFEFF${[
      ['Thời gian (s)', for (final (_, name, unit) in fields) unit.isEmpty ? name : '$name ($unit)'].map(cell).join(','),
      for (final frame in asJsonList(scene.timeline['frames']))
        [_tidy(frame['t']), for (final (key, _, _) in fields) _tidy(asJson(frame['values'])[key])].map(cell).join(','),
    ].join('\r\n')}';
  }

  /// What was set, what came out and which laws the run meets, as tables: a title row, then the rows under it.
  static List<List<List<String>>> _tables(SimulationScene scene) {
    final frames = asJsonList(scene.timeline['frames']).map((frame) => asJson(frame['values'])).toList();
    final laws = <String, List<Json>>{};
    for (final check in asJsonList(asJson(scene.result['validation'])['lawChecks'])) {
      if (check['status'] != 'AMBIGUOUS') (laws[asString(check['title']) ?? ''] ??= []).add(check);
    }
    String gap(List<Json> checks) {
      final gaps = checks.map((check) => asDouble(check['relativeDeviation'])).nonNulls;
      if (gaps.isEmpty) return '';
      final worst = gaps.reduce(max) * 100;
      return worst < 0.01 ? '< 0,01%' : '${formatNumber(worst, significant: 3)}%';
    }

    return [
      [
        ['Thông số đã đặt', 'Giá trị', 'Đơn vị'],
        for (final p in scene.parameters) [p.label, _tidy(scene.values[p.name]), p.unit],
      ],
      [
        ['Kết quả', 'Đơn vị', 'Lúc đầu', 'Lúc kết thúc (${formatNumber(scene.duration)} s)', 'Nhỏ nhất', 'Lớn nhất'],
        if (frames.isNotEmpty)
          for (final (key, name, unit) in _fields(scene))
            if (frames.map((values) => asDouble(values[key])).nonNulls case final all when all.isNotEmpty)
              [name, unit, _tidy(frames.first[key]), _tidy(frames.last[key]), _tidy(all.reduce(min)), _tidy(all.reduce(max))],
      ],
      [
        ['Định luật đã đối chiếu', 'Kết quả', 'Lệch lớn nhất'],
        for (final MapEntry(key: title, value: checks) in laws.entries)
          [title, checks.any((check) => check['status'] == 'FAILED') ? 'Không thoả' : 'Thoả', gap(checks)],
      ],
    ].where((table) => table.length > 1).toList();
  }

  /// The web's workbook: a summary of the run, then its numbers over time.
  static Uint8List workbook(SimulationScene scene) {
    final rows = [
      ['Đề bài', scene.description],
      ['Kiểm chứng', scene.verificationBadge.$1],
    ];
    final heads = <int>[];
    for (final table in _tables(scene)) {
      rows.add([]);
      heads.add(rows.length);
      rows.addAll(table);
    }
    return workbookBytes([
      (name: 'Tóm tắt', rows: rows, heads: heads),
      (name: 'Số liệu', rows: csvRows(csv(scene)), heads: const [0]),
    ]);
  }

  /// The app's own player page with this run built in, plus play / restart buttons, and under it the same tables, the
  /// explanation and the formulas, so it makes sense on its own.
  static Future<String> replayPage(SimulationScene scene) async {
    final host = await rootBundle.loadString('assets/player/player.html');
    String script(Object? value) =>
        jsonEncode(value).replaceAll('<', r'\u003c').replaceAll('\u2028', r'\u2028').replaceAll('\u2029', r'\u2029');
    String text(String value) => const HtmlEscape().convert(value);
    final title = scene.description.trim().isEmpty ? 'Mô phỏng PhysLive' : scene.description.trim();
    final tables = [
      for (final table in _tables(scene))
        '<table><thead><tr>${table.first.map((cell) => '<th>${text(cell)}</th>').join()}</tr></thead><tbody>'
            '${table.skip(1).map((row) => '<tr>${row.map((cell) => '<td>${text(double.tryParse(cell) == null ? cell : cell.replaceAll('.', ','))}</td>').join()}</tr>').join()}</tbody></table>',
    ].join();
    final explanation = asString(scene.result['explanation'])?.trim() ?? '';
    final formulas = [
      for (final formula in asJsonList(scene.result['formulas']))
        '<h3>${text(asString(formula['label']) ?? 'Đối tượng')}</h3><pre>${text([for (final line in (formula['canonical'] as List? ?? const [])) '$line'].join('\n'))}</pre>',
    ].join();
    final extra = '''
<style>html,body{background:#f6f8fb;overflow:auto}html{height:auto}body{font:15px/1.5 system-ui,sans-serif;color:#0f172a;height:auto;max-width:960px;margin:0 auto;padding:16px;box-sizing:border-box}
h1{font-size:18px;line-height:1.4;margin:0 0 12px}h2{font-size:16px;margin:24px 0 8px}h3{font-size:14px;margin:14px 0 4px}
#bar{display:flex;gap:8px;align-items:center;padding:10px 0}#bar button{font:inherit;padding:6px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#fff}
#bar span{margin-left:auto;color:#64748b;font-size:13px}iframe{width:100%;height:56vh;background:#fff;border-radius:10px}
#about{overflow-x:auto}table{width:100%;border-collapse:collapse;margin:16px 0;background:#fff;font-size:14px}th,td{padding:8px 10px;border:1px solid #e2e8f0;text-align:left}th{background:#eef2f8}td:first-child{min-width:130px}
pre{margin:0;padding:10px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;white-space:pre-wrap}@media print{#bar{display:none}}</style>
<h1 id="title">${text(title)}</h1><div id="bar"><button id="play">Tạm dừng</button><button id="restart">Phát lại</button><span id="clock">0 s</span></div>
<div id="about">$tables${explanation.isEmpty ? '' : '<h2>Giải thích</h2><p>${text(explanation)}</p>'}${formulas.isEmpty ? '' : '<h2>Công thức áp dụng</h2>$formulas'}</div>
<script>
const SCENE = ${script(scene.stagePayload('light'))};
let playing = true;
document.title = ${script(title)};
document.getElementById('play').onclick = e => { playing = !playing; physlive.send({ type: 'play', playing }); e.target.textContent = playing ? 'Tạm dừng' : 'Phát'; };
document.getElementById('restart').onclick = () => physlive.send({ type: 'seek', t: 0 });
addEventListener('message', ({ data }) => { if (data && data.channel === 'pixi-runtime' && Number.isFinite(data.t)) document.getElementById('clock').textContent = data.t.toFixed(2).replace('.', ',') + ' s'; });
physlive.start(SCENE, { speed: ${scene.playbackRate}, loop: true, playing: true });
document.body.prepend(document.getElementById('title'), document.getElementById('bar'));
document.querySelector('iframe').after(document.getElementById('about'));
</script>''';
    final end = host.lastIndexOf('</body>');
    return end < 0 ? host + extra : host.substring(0, end) + extra + host.substring(end);
  }

  /// Writes the file to the app's cache and opens Android's share sheet (Zalo, Drive, Gmail …).
  static Future<void> share(String fileName, String content, String mimeType, {String? subject}) async {
    final directory = await getTemporaryDirectory();
    final file = File('${directory.path}/${_safe(fileName)}');
    await file.writeAsString(content, flush: true);
    await SharePlus.instance.share(ShareParams(files: [XFile(file.path, mimeType: mimeType)], subject: subject));
  }

  /// Binary content (an Excel workbook) through the same share sheet.
  static Future<void> shareBytes(String fileName, Uint8List bytes, String mimeType, {String? subject}) async {
    final directory = await getTemporaryDirectory();
    final file = File('${directory.path}/${_safe(fileName)}');
    await file.writeAsBytes(bytes, flush: true);
    await SharePlus.instance.share(ShareParams(files: [XFile(file.path, mimeType: mimeType)], subject: subject));
  }

  /// A class called 10/2 must not turn its file name into a folder.
  static String _safe(String fileName) => fileName.replaceAll(RegExp(r'[\\/:*?"<>|]'), '-');

  /// Asks which file to hand out, an Excel workbook or a CSV, then shares the table built as CSV in that format.
  /// [baseName] has no extension, and [workbook] is a fuller Excel file than the table alone. Nothing is shared when the sheet is dismissed.
  static Future<void> shareTable(BuildContext context, String baseName, String csv, {String? subject, Uint8List Function()? workbook}) async {
    final format = await _pickFormat(context);
    if (format == 'xlsx') {
      await shareBytes('$baseName.xlsx', workbook?.call() ?? xlsxBytes(csvRows(csv)), xlsxMimeType, subject: subject);
    } else if (format == 'csv') {
      await share('$baseName.csv', csv, 'text/csv', subject: subject);
    }
  }

  /// Shares a table the server builds, in the format the user picks: the same file as on the web, with every row and not
  /// only the ones on screen. A failure is told on the screen it was asked from.
  static Future<void> shareServerTable(BuildContext context, String path, String baseName,
      {Map<String, String> query = const {}, String? subject}) async {
    final api = SessionScope.api(context);
    final format = await _pickFormat(context);
    if (format == null) return;
    try {
      final bytes = await api.download(path, query: {...query, 'format': format});
      await shareBytes('$baseName.$format', bytes, format == 'xlsx' ? xlsxMimeType : 'text/csv', subject: subject);
    } catch (error) {
      if (context.mounted) showMessage(context, errorText(error), error: true);
    }
  }

  static Future<String?> _pickFormat(BuildContext context) => showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (sheet) => SafeArea(
        child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          const Padding(
            padding: EdgeInsets.fromLTRB(20, 0, 20, 8),
            child: Align(alignment: Alignment.centerLeft, child: Text('Xuất tệp', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700))),
          ),
          ListTile(
            leading: const Icon(Icons.grid_on_rounded),
            title: const Text('Excel (.xlsx)'),
            subtitle: const Text('Mở bằng Excel, Google Sheets, WPS'),
            onTap: () => Navigator.of(sheet).pop('xlsx'),
          ),
          ListTile(
            leading: const Icon(Icons.description_outlined),
            title: const Text('CSV (.csv)'),
            subtitle: const Text('Văn bản thuần, nhập lại được vào hệ thống khác'),
            onTap: () => Navigator.of(sheet).pop('csv'),
          ),
          const SizedBox(height: 8),
        ])),
      ),
    );

  /// A short ASCII file name from the simulation's description.
  static String fileStem(SimulationScene scene) {
    const accents = 'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ';
    const plain = 'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd';
    final lower = scene.description.toLowerCase().split('').map((c) {
      final i = accents.indexOf(c);
      return i < 0 ? c : plain[i];
    }).join();
    final words = lower.replaceAll(RegExp('[^a-z0-9]+'), ' ').trim().split(' ').where((w) => w.isNotEmpty).take(6);
    return words.isEmpty ? 'physlive' : 'physlive-${words.join('-')}';
  }
}
