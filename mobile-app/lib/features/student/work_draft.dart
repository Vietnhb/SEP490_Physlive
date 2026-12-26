import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import 'package:physlive_mobile/core/models.dart';

/// What the student has typed and not sent yet, kept per account and assignment on this phone until it is handed in,
/// so leaving the screen, a closed app or a lost connection does not take it away.
class WorkDraft {
  const WorkDraft(this.user, this.assignment);
  final String user;
  final String assignment;

  String get _key => 'physlive.workDraft.$user.$assignment';

  Future<Map<String, String>> read() async {
    try {
      final raw = (await SharedPreferences.getInstance()).getString(_key);
      return raw == null ? {} : {for (final e in asJson(jsonDecode(raw)).entries) e.key: '${e.value}'};
    } catch (_) {
      return {}; // an unreadable draft starts empty
    }
  }

  Future<void> write(Map<String, String> text) async =>
      (await SharedPreferences.getInstance()).setString(_key, jsonEncode(text));

  Future<void> clear() async => (await SharedPreferences.getInstance()).remove(_key);
}
