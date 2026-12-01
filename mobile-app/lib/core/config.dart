import 'package:flutter/foundation.dart';

/// Where the PhysLive API lives. It is fixed in code, not chosen in the app:
/// a release build gets it at build time (--dart-define=PHYSLIVE_API_URL=https://…/api);
/// a debug build talks to the backend on the developer's machine, which the
/// emulator reaches at 10.0.2.2.
class AppConfig {
  const AppConfig._(this.apiUrl);

  static const _built = String.fromEnvironment('PHYSLIVE_API_URL');
  static const _debugDefault = 'http://10.0.2.2:8080/api';

  final Uri apiUrl;

  /// The address this build was made with, or null when a release build has none.
  static AppConfig? load() {
    final address = apiAddress(_built.isNotEmpty ? _built : (kDebugMode ? _debugDefault : ''));
    return address == null ? null : AppConfig._(address);
  }
}

/// An API address the build may use: HTTPS, or plain HTTP only on this machine
/// or the emulator's host. The path is kept ("/api"), a trailing slash is not.
Uri? apiAddress(String value) {
  final uri = Uri.tryParse(value.trim());
  if (uri == null || uri.host.isEmpty || uri.userInfo.isNotEmpty) return null;
  final local = {'localhost', '127.0.0.1', '10.0.2.2'}.contains(uri.host);
  if (uri.scheme != 'https' && !(local && uri.scheme == 'http')) return null;
  final path = uri.path.endsWith('/') ? uri.path.substring(0, uri.path.length - 1) : uri.path;
  return uri.replace(path: path);
}
