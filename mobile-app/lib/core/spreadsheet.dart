import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

/// The Excel workbook type, for the share sheet.
const xlsxMimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/// RFC 4180 rows: quoted cells may hold commas, doubled quotes and line breaks; a leading byte-order mark is dropped.
List<List<String>> csvRows(String text) {
  final source = text.startsWith('\uFEFF') ? text.substring(1) : text;
  final rows = <List<String>>[];
  var row = <String>[];
  final cell = StringBuffer();
  var quoted = false;
  for (var index = 0; index < source.length; index++) {
    final ch = source[index];
    if (quoted) {
      if (ch != '"') {
        cell.write(ch);
      } else if (index + 1 < source.length && source[index + 1] == '"') {
        cell.write('"');
        index++;
      } else {
        quoted = false;
      }
    } else if (ch == '"') {
      quoted = true;
    } else if (ch == ',') {
      row.add(cell.toString());
      cell.clear();
    } else if (ch == '\r' || ch == '\n') {
      if (ch == '\r' && index + 1 < source.length && source[index + 1] == '\n') index++;
      row.add(cell.toString());
      cell.clear();
      rows.add(row);
      row = <String>[];
    } else {
      cell.write(ch);
    }
  }
  if (cell.isNotEmpty || row.isNotEmpty) {
    row.add(cell.toString());
    rows.add(row);
  }
  return rows.where((values) => values.any((value) => value.isNotEmpty)).toList();
}

/// A plain number Excel may treat as one, with every decimal a solver writes (158.59304374999998, 1.2e-7): no leading
/// zero (codes like 0912… stay text), at most 15 digits before the point, and a class called 10E1 is not a power of ten.
final _number = RegExp(r'^-?(0|[1-9]\d{0,14})(\.\d+)?(e[+-]\d{1,3})?$');

String _escape(String value) => value.runes
    .where((code) => code >= 32 || code == 9 || code == 10 || code == 13)
    .map(String.fromCharCode)
    .join()
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

String _column(int index) {
  var name = '';
  for (var n = index + 1; n > 0; n = (n - 1) ~/ 26) {
    name = String.fromCharCode(65 + (n - 1) % 26) + name;
  }
  return name;
}

/// One sheet of a workbook: the rows named in [heads] are bold, and a sheet whose first row is its only head keeps it in
/// view.
typedef Sheet = ({String name, List<List<String>> rows, List<int> heads});

/// Columns as wide as what they hold, within reason; a longer head or text wraps.
String _columns(List<List<String>> rows) {
  final widths = <int>[];
  for (final row in rows) {
    for (var c = 0; c < row.length; c++) {
      if (widths.length <= c) widths.add(9);
      widths[c] = max(widths[c], min(row.length == 2 && c == 1 ? 60 : 24, row[c].length + 2));
    }
  }
  if (widths.isEmpty) return '';
  return '<cols>${[for (var c = 0; c < widths.length; c++) '<col min="${c + 1}" max="${c + 1}" width="${widths[c]}" customWidth="1"/>'].join()}</cols>';
}

String _sheet(Sheet sheet) {
  final rows = sheet.rows, heads = sheet.heads;
  final body = StringBuffer();
  for (var r = 0; r < rows.length; r++) {
    body.write('<row r="${r + 1}">');
    for (var c = 0; c < rows[r].length; c++) {
      final value = rows[r][c];
      final ref = '${_column(c)}${r + 1}';
      if (!heads.contains(r) && _number.hasMatch(value)) {
        body.write('<c r="$ref" s="2"><v>$value</v></c>');
      } else {
        body.write('<c r="$ref" t="inlineStr" s="${heads.contains(r) ? 1 : 2}"><is><t xml:space="preserve">${_escape(value)}</t></is></c>');
      }
    }
    body.write('</row>');
  }
  final freeze = rows.isEmpty || heads.length != 1 || heads.single != 0
      ? ''
      : '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">$freeze${_columns(rows)}<sheetData>$body</sheetData></worksheet>';
}

List<(String, String)> _files(List<Sheet> sheets) => [
      ('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${[for (var i = 1; i <= sheets.length; i++) '<Override PartName="/xl/worksheets/sheet$i.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'].join()}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'),
      ('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
      ('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${[for (var i = 1; i <= sheets.length; i++) '<sheet name="${_escape(sheets[i - 1].name)}" sheetId="$i" r:id="rId$i"/>'].join()}</sheets></workbook>'),
      ('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${[for (var i = 1; i <= sheets.length; i++) '<Relationship Id="rId$i" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet$i.xml"/>'].join()}<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'),
      ('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${[for (final font in [1, 0]) '<xf numFmtId="0" fontId="$font" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'].join()}</cellXfs></styleSheet>'),
      for (var i = 1; i <= sheets.length; i++) ('xl/worksheets/sheet$i.xml', _sheet(sheets[i - 1])),
    ];

final List<int> _crcTable = List<int>.generate(256, (n) {
  var c = n;
  for (var k = 0; k < 8; k++) {
    c = (c & 1) != 0 ? 0xEDB88320 ^ (c >> 1) : c >> 1;
  }
  return c;
});

int _crc32(List<int> bytes) {
  var crc = 0xFFFFFFFF;
  for (final byte in bytes) {
    crc = _crcTable[(crc ^ byte) & 0xFF] ^ (crc >> 8);
  }
  return crc ^ 0xFFFFFFFF;
}

/// A zip archive whose entries are stored (not compressed): all an .xlsx needs, with no package.
Uint8List _zip(List<(String, String)> entries) {
  final out = BytesBuilder();
  final central = BytesBuilder();
  var offset = 0;
  for (final (name, content) in entries) {
    final nameBytes = utf8.encode(name);
    final data = utf8.encode(content);
    final crc = _crc32(data);
    final local = ByteData(30)
      ..setUint32(0, 0x04034B50, Endian.little)
      ..setUint16(4, 20, Endian.little)
      ..setUint16(6, 0x0800, Endian.little)
      ..setUint32(14, crc, Endian.little)
      ..setUint32(18, data.length, Endian.little)
      ..setUint32(22, data.length, Endian.little)
      ..setUint16(26, nameBytes.length, Endian.little);
    out
      ..add(local.buffer.asUint8List())
      ..add(nameBytes)
      ..add(data);
    final entry = ByteData(46)
      ..setUint32(0, 0x02014B50, Endian.little)
      ..setUint16(4, 20, Endian.little)
      ..setUint16(6, 20, Endian.little)
      ..setUint16(8, 0x0800, Endian.little)
      ..setUint32(16, crc, Endian.little)
      ..setUint32(20, data.length, Endian.little)
      ..setUint32(24, data.length, Endian.little)
      ..setUint16(28, nameBytes.length, Endian.little)
      ..setUint32(42, offset, Endian.little);
    central
      ..add(entry.buffer.asUint8List())
      ..add(nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  final centralBytes = central.toBytes();
  final end = ByteData(22)
    ..setUint32(0, 0x06054B50, Endian.little)
    ..setUint16(8, entries.length, Endian.little)
    ..setUint16(10, entries.length, Endian.little)
    ..setUint32(12, centralBytes.length, Endian.little)
    ..setUint32(16, offset, Endian.little);
  out
    ..add(centralBytes)
    ..add(end.buffer.asUint8List());
  return out.toBytes();
}

/// The rows as an Excel workbook: one sheet, the first row bold and frozen, plain numbers as number cells.
Uint8List xlsxBytes(List<List<String>> rows) => workbookBytes([(name: 'Dữ liệu', rows: rows, heads: const [0])]);

/// The sheets as an Excel workbook, plain numbers as number cells.
Uint8List workbookBytes(List<Sheet> sheets) => _zip(_files(sheets));
