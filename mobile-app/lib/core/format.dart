/// Numbers, units and dates as the web shows them, so both read the same.
library;

import 'dart:math' show ln10, log;
import 'package:physlive_mobile/core/server_clock.dart';

const _superscript = {
  '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
};

/// A Vietnamese decimal comma and a real minus sign; physical values take no point between thousands, because next to
/// "4,2 m/s²" a "1.000 kg" could be one kilogram or a thousand.
String _written(String number) => number.replaceAll('.', ',').replaceAll('-', '−');

/// 7.0 → "7", every other number in full.
String _bare(double value) {
  final text = value.toString();
  return text.endsWith('.0') ? text.substring(0, text.length - 2) : text;
}

/// 6,661×10⁵; a number that stands still drops its idle zeros (5×10⁻²⁹), a running reading keeps its digits in place.
String _powerOfTen(double value, int decimals, {required bool still}) {
  final parts = value.toStringAsExponential(decimals).split('e');
  final exponent = parts[1].replaceAll('+', '').split('').map((c) => _superscript[c] ?? c).join();
  return '${_written(still ? _bare(double.parse(parts[0])) : parts[0])}×10$exponent';
}

/// Significant digits, scientific form for very large or small values; values
/// negligible against [scale] (rounding noise at zero) print as 0.
String formatNumber(double? value, {int significant = 4, double scale = 0}) {
  if (value == null || !value.isFinite) return '—';
  if (value == 0 || value.abs() < (scale > 0 ? scale * 1e-9 : 1e-300)) return '0';
  final magnitude = value.abs();
  if (magnitude >= 1e5 || magnitude < 1e-3) return _powerOfTen(value, significant - 1, still: true);
  return _written(_bare(double.parse(value.toStringAsPrecision(significant))));
}

/// A reading of a quantity that changes while the run plays (the web's formatReading): the decimals come from the
/// quantity's own range [scale], so the digits stay in place (3,750, not 3,75). Values too small for those decimals,
/// and ranges written with powers of ten, keep their own significant digits.
String formatReading(double? value, {int significant = 4, double scale = 0}) {
  if (value == null || !value.isFinite) return '—';
  final magnitude = value.abs();
  final tiny = magnitude > scale * 1e-9 && magnitude < scale * 1e-3;
  if (!(scale >= 1e-3 && scale < 1e5) || tiny) {
    // three digits are enough at a glance and keep a card on one line
    return magnitude >= 1e5 || (magnitude < 1e-3 && magnitude > scale * 1e-9)
        ? _powerOfTen(value, significant > 4 ? significant - 1 : 2, still: false)
        : formatNumber(value, significant: significant, scale: scale);
  }
  final decimals = significant - 1 - (log(scale) / ln10 + 1e-9).floor();
  final text = value.toStringAsFixed(decimals < 0 ? 0 : decimals);
  return _written(double.parse(text) == 0 ? text.replaceAll('-', '') : text);
}

/// SI unit strings from the schema in display form (m/s^2 → m/s², degC → °C, ohm → Ω).
String prettyUnit(String unit) {
  if (unit.trim() == '1') return '';
  return unit
      .replaceAll(RegExp(r'\bdegC\b'), '°C')
      .replaceAll(RegExp(r'\bdegF\b'), '°F')
      .replaceAll(RegExp(r'\bohm\b'), 'Ω')
      .replaceAllMapped(RegExp(r'\^2|(?<=[a-zA-Z])2(?![0-9])'), (_) => '²')
      .replaceAllMapped(RegExp(r'\^3|(?<=[a-zA-Z])3(?![0-9])'), (_) => '³')
      .replaceAll('*', '·');
}

const _timeUnits = <(double, String)>[
  (31557600, 'năm'), (86400, 'ngày'), (3600, 'h'), (60, 'min'), (1, 's'), (1e-3, 'ms'), (1e-6, 'µs'), (1e-9, 'ns'),
];

/// A time in the unit that suits the whole run (6000 s → h, 1.3e-7 s → ns).
String formatTime(double seconds, double duration, {int digits = 2}) {
  final unit = _timeUnits.firstWhere((u) => duration / u.$1 >= 1, orElse: () => _timeUnits.last);
  return '${_written(_bare(double.parse((seconds / unit.$1).toStringAsFixed(digits))))} ${unit.$2}';
}

/// 1250000 → "1.250.000".
String formatInt(num? value) {
  if (value == null) return '—';
  final digits = value.round().abs().toString();
  final grouped = digits.replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => '.');
  return '${value < 0 ? '−' : ''}$grouped';
}

/// 1250000 → "1.250.000 ₫".
String formatVnd(num? value) {
  if (value == null) return '—';
  return '${formatInt(value)} ₫';
}

String sentenceCase(String text) => text.isEmpty ? text : text[0].toUpperCase() + text.substring(1);

String _two(int value) => value.toString().padLeft(2, '0');

/// 17/11 · 14:30 (the year only when it is not this year).
String formatDateTime(DateTime? value) {
  if (value == null) return '—';
  final year = value.year == DateTime.now().year ? '' : '/${value.year}';
  return '${_two(value.day)}/${_two(value.month)}$year · ${_two(value.hour)}:${_two(value.minute)}';
}

/// 17/11/2026.
String formatDate(DateTime? value) => value == null ? '—' : '${_two(value.day)}/${_two(value.month)}/${value.year}';

/// 14:30.
String formatClock(DateTime value) => '${_two(value.hour)}:${_two(value.minute)}';

const _weekdays = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];

/// "Hôm nay", "Hôm qua", "Thứ Ba, 15/12" (the year only when it is not this year).
String formatDay(DateTime value, {DateTime? today}) {
  final now = today ?? DateTime.now();
  final ago = DateTime.utc(now.year, now.month, now.day).difference(DateTime.utc(value.year, value.month, value.day)).inDays;
  if (ago == 0) return 'Hôm nay';
  if (ago == 1) return 'Hôm qua';
  final year = value.year == now.year ? '' : '/${value.year}';
  return '${_weekdays[value.weekday - 1]}, ${_two(value.day)}/${_two(value.month)}$year';
}

/// "còn 2 ngày", "còn 5 giờ", "quá hạn 1 ngày".
String formatDue(DateTime due) {
  final difference = due.difference(serverNow());
  final late = difference.isNegative;
  final span = difference.abs();
  final text = span.inDays >= 1
      ? '${span.inDays} ngày'
      : span.inHours >= 1
          ? '${span.inHours} giờ'
          : '${span.inMinutes.clamp(1, 59)} phút';
  return late ? 'Quá hạn $text' : 'Còn $text';
}

/// A name inside a sentence: only its first letter changes ("động lượng của xe A" keeps its A).
String inSentence(String text) => text.isEmpty ? text : text[0].toLowerCase() + text.substring(1);

/// "Động lượng · Xe 1": a quantity named with its object, unless its name already says whose it is.
String quantityName(String name, [String object = '']) {
  final label = sentenceCase(name);
  if (object.isEmpty || label.toLowerCase().contains(object.toLowerCase())) return label;
  // what sets an object apart from the others of its kind, the "R1" of "Điện trở R1", may already be in the name
  final mark = RegExp(r'(?:^|\s)(\p{L}*\d+|\p{Lu})$', unicode: true).firstMatch(object)?.group(1);
  return mark != null && label.split(RegExp(r'\s+')).skip(1).contains(mark) ? label : '$label · $object';
}

/// A task's stored name for a quantity: work given before names were tidied may still end with "· Ô tô" a second time.
String taskName(String stored) {
  final parts = stored.split(' · ');
  return quantityName(parts.first, parts.length > 1 ? parts[1] : '');
}

/// A grade or an average: at most two decimals, so 7,25 is never shown as 7,3.
String formatScore(double value) => plainNumber(double.parse(value.toStringAsFixed(2)));

/// A number as typed back into a field: every digit kept, a Vietnamese decimal comma, no trailing ".0".
String plainNumber(double value) =>
    (value == value.roundToDouble() && value.abs() < 1e15 ? value.toInt().toString() : value.toString()).replaceAll('.', ',');

/// A number typed the Vietnamese way or the English way: "2,5" and "2.5" are both two and a half.
double? readNumber(String text) {
  final value = double.tryParse(text.trim().replaceAll(',', '.').replaceAll('−', '-'));
  return value != null && value.isFinite ? value : null;
}

const _accented = 'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ';
const _plain = 'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd';

extension SearchText on String {
  /// Text as a search compares it: "Đỗ Phương Đạt" becomes "do phuong dat", as on the web and the server.
  String get folded {
    final lower = toLowerCase();
    final out = StringBuffer();
    for (var i = 0; i < lower.length; i++) {
      final at = _accented.indexOf(lower[i]);
      out.write(at < 0 ? lower[i] : _plain[at]);
    }
    return out.toString();
  }
}
