const strongPasswordHint =
    'Ít nhất 8 ký tự, gồm 1 chữ in hoa, 1 chữ số và 1 ký tự đặc biệt.';

/// Same rule as the backend, for a password a person chooses for themselves.
String? strongPasswordError(String? value) {
  final password = value ?? '';
  bool has(String pattern) => RegExp(pattern, unicode: true).hasMatch(password);
  final strong = password.length >= 8 &&
      has(r'\p{Lu}') &&
      has(r'\p{Nd}') &&
      has(r'[^\p{L}\p{M}\p{N}\s]');
  return strong ? null : strongPasswordHint;
}
