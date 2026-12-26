/// What a typed value must look like: the server's own rules, told at the field instead of after sending.
String? emailError(String? value) =>
    RegExp(r'^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$').hasMatch(value?.trim() ?? '') ? null : 'Nhập email đầy đủ, ví dụ ten@truong.edu.vn.';

String? phoneError(String? value) =>
    RegExp(r'^(\+84|0)([ .-]?\d){9,10}$').hasMatch(value?.trim() ?? '') ? null : 'Nhập số điện thoại Việt Nam, ví dụ 0901234567.';

String? schoolCodeError(String? value) =>
    RegExp(r'^[A-Za-z0-9_-]+$').hasMatch(value?.trim() ?? '') ? null : 'Chỉ dùng chữ không dấu, số, dấu - hoặc _.';

/// The school year running today, "2026-2027"; a new one starts in August.
String currentSchoolYear([DateTime? today]) {
  final now = today ?? DateTime.now();
  final first = now.month >= 8 ? now.year : now.year - 1;
  return '$first-${first + 1}';
}

/// The years a class can be given: last, this and next year, and the one it already has.
List<String> schoolYearChoices(String? kept, [DateTime? today]) {
  final first = int.parse(currentSchoolYear(today).substring(0, 4));
  return {?kept, for (var year = first - 1; year <= first + 1; year++) '$year-${year + 1}'}.toList()..sort();
}
