import 'dart:async';
import 'package:flutter/widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:physlive_mobile/core/api.dart';
import 'package:physlive_mobile/core/config.dart';
import 'package:physlive_mobile/core/models.dart';

/// The signed-in account and the API client that acts for it. The token is
/// kept on the device so the app opens signed in; it is dropped on sign-out
/// or as soon as the server rejects it.
class Session extends ChangeNotifier {
  Session(this.config) : api = ApiClient(config.apiUrl) {
    api.onUnauthorized = () {
      if (_user != null) unawaited(_clear('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.'));
    };
    api.onNewToken = (token) => unawaited(_keepIfRemembered(token));
  }

  static const _tokenKey = 'physlive.token';
  static const _emailKey = 'physlive.rememberedEmail';

  final AppConfig config;
  final ApiClient api;
  User? _user;
  bool _restoring = true;
  String? notice;

  User? get user => _user;
  bool get restoring => _restoring;

  Future<void> restore() async {
    final prefs = await SharedPreferences.getInstance();
    final token = prefs.getString(_tokenKey);
    if (token != null) {
      api.token = token;
      try {
        _user = User(asJson(await api.get('/user/me')));
      } on ApiException catch (error) {
        if (error.unauthorized || error.status == 403) {
          api.token = null;
          await prefs.remove(_tokenKey);
        } else {
          notice = error.message;
        }
      }
    }
    _restoring = false;
    notifyListeners();
  }

  /// The email saved by "Ghi nhớ đăng nhập", to fill the sign-in form; null when nothing is remembered.
  Future<String?> rememberedEmail() async => (await SharedPreferences.getInstance()).getString(_emailKey);

  /// Signs in. With [remember] the session survives closing the app and the email is kept for next time;
  /// without it the token lives only in memory and nothing is left on the device.
  Future<void> signIn(String email, String password, {bool remember = true}) async {
    final data = asJson(await api.post('/auth/login', {'email': email.trim(), 'password': password},
        const Duration(seconds: 60)));
    final token = asString(data['token']);
    if (token == null) throw ApiException('Máy chủ không trả về phiên đăng nhập.');
    api.token = token;
    _user = User(asJson(data['user']));
    notice = null;
    final prefs = await SharedPreferences.getInstance();
    if (remember) {
      await prefs.setString(_tokenKey, token);
      await prefs.setString(_emailKey, email.trim());
    } else {
      await prefs.remove(_tokenKey);
      await prefs.remove(_emailKey);
    }
    notifyListeners();
  }

  Future<void> changePassword(String current, String next) async {
    _user = User(asJson(await api.put('/user/me/password', {'currentPassword': current, 'newPassword': next})));
    notifyListeners();
  }

  Future<void> updateProfile({required String fullName, String? dateOfBirth, String? avatarUrl}) async {
    final payload = <String, dynamic>{
      'fullName': fullName.trim(),
      if (dateOfBirth != null && dateOfBirth.trim().isNotEmpty) 'dateOfBirth': dateOfBirth.trim(),
    };
    _user = User(asJson(await api.put('/user/me/profile', payload)));
    // /me/profile keeps name and birth date only; a newly picked photo is a data URL saved through /me/avatar
    if (avatarUrl != null && avatarUrl.startsWith('data:') && avatarUrl != _user?.avatarUrl) {
      _user = User(asJson(await api.put('/user/me/avatar', {'avatarUrl': avatarUrl})));
    }
    notifyListeners();
  }

  Future<void> _keepIfRemembered(String token) async {
    final prefs = await SharedPreferences.getInstance();
    if (prefs.containsKey(_tokenKey)) await prefs.setString(_tokenKey, token);
  }

  Future<void> refreshUser() async {
    _user = User(asJson(await api.get('/user/me')));
    notifyListeners();
  }

  Future<void> signOut() async {
    try {
      if (api.token != null) await api.post('/auth/logout');
    } on ApiException {
      // the token is forgotten on this device either way
    }
    await _clear(null);
  }

  Future<void> _clear(String? message) async {
    _user = null;
    api.token = null;
    notice = message;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_tokenKey);
    notifyListeners();
  }
}

/// Gives every screen below it the session; screens rebuild when it changes.
class SessionScope extends InheritedNotifier<Session> {
  const SessionScope({required Session session, required super.child, super.key}) : super(notifier: session);

  static Session of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<SessionScope>()!.notifier!;

  static Session read(BuildContext context) =>
      context.getInheritedWidgetOfExactType<SessionScope>()!.notifier!;

  static ApiClient api(BuildContext context) =>
      context.getInheritedWidgetOfExactType<SessionScope>()!.notifier!.api;
}
