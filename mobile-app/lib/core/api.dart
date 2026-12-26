import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import 'package:image_picker/image_picker.dart';
import 'package:physlive_mobile/core/live_updates.dart';
import 'package:physlive_mobile/core/server_clock.dart';

/// A request that did not succeed, with a message the user can read.
class ApiException implements Exception {
  ApiException(this.message, {this.status, this.code});
  final String message;
  final int? status;
  final String? code;

  bool get unauthorized => status == 401;

  @override
  String toString() => message;
}

/// JSON over HTTP with the signed-in user's token. Every failure becomes an
/// [ApiException] in Vietnamese; a rejected token is reported once through
/// [onUnauthorized] so the app can return to the sign-in screen.
class ApiClient {
  ApiClient(this.base, {this.onUnauthorized});

  final Uri base;
  void Function()? onUnauthorized;

  /// A password change ended the token in use; this one goes on in its place.
  void Function(String token)? onNewToken;
  String? token;
  final http.Client _http = http.Client();

  Uri _uri(String path, [Map<String, String>? query]) {
    final full = base.replace(path: base.path + path, queryParameters: query);
    return full;
  }

  Map<String, String> get _headers => {
    'Accept': 'application/json',
    'Content-Type': 'application/json',
    'X-PhysLive-Client': 'android',
    if (token != null) 'Authorization': 'Bearer $token',
  };

  Future<dynamic> get(
    String path, {
    Map<String, String>? query,
    Duration timeout = const Duration(seconds: 20),
  }) => _send(() => _http.get(_uri(path, query), headers: _headers), timeout);

  /// A file the server builds (a CSV or an Excel workbook), as its bytes.
  Future<Uint8List> download(String path, {Map<String, String>? query}) async {
    var bytes = Uint8List(0);
    await _send(() async {
      final response = await _http.get(_uri(path, query), headers: {..._headers, 'Accept': '*/*'});
      if (response.statusCode != 200) return response; // an error still arrives as JSON
      bytes = response.bodyBytes;
      return http.Response('', 200, request: response.request);
    }, const Duration(seconds: 40));
    return bytes;
  }

  Future<dynamic> post(
    String path, [
    Object? body,
    Duration timeout = const Duration(seconds: 30),
    Map<String, String>? query,
  ]) => _send(
    () => _http.post(
      _uri(path, query),
      headers: _headers,
      body: body == null ? null : jsonEncode(body),
    ),
    timeout,
  );

  String _sentBody = '';
  String _sentKey = '';

  /// Creates something once: sent again unchanged because the answer was lost, the server answers with what it
  /// already made.
  Future<dynamic> postOnce(String path, Object body, Duration timeout) async {
    final text = jsonEncode(body);
    if (_sentBody != path + text) {
      _sentBody = path + text;
      _sentKey = '${DateTime.now().microsecondsSinceEpoch}-${text.hashCode}';
    }
    final result = await _send(
      () => _http.post(_uri(path), headers: {..._headers, 'Idempotency-Key': _sentKey}, body: text),
      timeout,
    );
    _sentBody = '';
    return result;
  }

  Future<dynamic> put(
    String path, [
    Object? body,
    Map<String, String>? query,
  ]) => _send(
    () => _http.put(
      _uri(path, query),
      headers: _headers,
      body: body == null ? null : jsonEncode(body),
    ),
    const Duration(seconds: 30),
  );

  Future<dynamic> patch(
    String path, [
    Object? body,
    Map<String, String>? query,
  ]) => _send(
    () => _http.patch(
      _uri(path, query),
      headers: _headers,
      body: body == null ? null : jsonEncode(body),
    ),
    const Duration(seconds: 30),
  );

  Future<dynamic> delete(String path) => _send(
    () => _http.delete(_uri(path), headers: _headers),
    const Duration(seconds: 20),
  );

  Future<dynamic> sendAppeal(
    String reason,
    String content,
    List<XFile> files,
  ) async {
    final request = http.MultipartRequest('POST', _uri('/appeals'));
    request.headers.addAll({..._headers}..remove('Content-Type'));
    request.files.add(
      http.MultipartFile.fromString(
        'request',
        jsonEncode({'reason': reason, 'content': content}),
        contentType: MediaType('application', 'json'),
      ),
    );
    for (final file in files) {
      final bytes = await file.readAsBytes();
      if (bytes.length > 2 * 1024 * 1024)
        throw ApiException('Mỗi ảnh tối đa 2 MB.');
      request.files.add(
        http.MultipartFile.fromBytes(
          'files',
          bytes,
          filename: file.name,
          contentType: MediaType(
            'image',
            file.name.toLowerCase().endsWith('.png') ? 'png' : 'jpeg',
          ),
        ),
      );
    }
    return _send(
      () async => http.Response.fromStream(await _http.send(request)),
      const Duration(seconds: 60),
    );
  }

  /// The address of each change other people make, as the server announces it.
  Stream<String> changes() async* {
    final client = http.Client();
    try {
      final request = http.Request('GET', _uri('/realtime/events'));
      request.headers.addAll({..._headers, 'Accept': 'text/event-stream'});
      final response = await client
          .send(request)
          .timeout(const Duration(seconds: 20));
      if (response.statusCode != 200)
        throw ApiException(
          'Không kết nối được cập nhật trực tiếp.',
          status: response.statusCode,
        );
      var change = false;
      await for (final line
          in response.stream
              .transform(utf8.decoder)
              .transform(const LineSplitter())
              .timeout(const Duration(seconds: 45))) {
        if (line.startsWith('event:')) {
          change = line.substring(6).trim() == 'change';
        } else if (change && line.startsWith('data:')) {
          change = false;
          String? path;
          try {
            path = (jsonDecode(line.substring(5)) as Map)['path']?.toString();
          } on FormatException {
            path = null;
          }
          yield path ?? '';
        }
      }
    } finally {
      client.close();
    }
  }

  Future<List<Map<String, dynamic>>> allPages(
    String path,
    String key, {
    Map<String, String> query = const {},
  }) async {
    final rows = <Map<String, dynamic>>[];
    for (var page = 0; ; page++) {
      final data = await get(
        path,
        query: {...query, 'page': '$page', 'size': '50'},
      );
      final values = (data[key] as List? ?? []).cast<Map<String, dynamic>>();
      rows.addAll(values);
      final totalPages = data['totalPages'] as int?;
      final total = data['totalElements'] as int? ?? data['total'] as int?;
      if (values.isEmpty ||
          (totalPages != null && page + 1 >= totalPages) ||
          (total != null && rows.length >= total) ||
          (totalPages == null && total == null && values.length < 50))
        break;
    }
    return rows;
  }

  Future<dynamic> _send(
    Future<http.Response> Function() request,
    Duration timeout,
  ) async {
    final sentWith = token;
    http.Response response;
    try {
      response = await request().timeout(timeout);
    } on TimeoutException {
      throw ApiException('Máy chủ phản hồi quá lâu. Hãy thử lại.');
    } on SocketException {
      throw ApiException(
        'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.',
      );
    } on http.ClientException {
      throw ApiException(
        'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.',
      );
    }
    noteServerDate(response.headers['date']);
    final renewed = response.headers['x-new-token'];
    if (renewed != null && renewed.isNotEmpty) {
      token = renewed;
      onNewToken?.call(renewed);
    }
    final text = utf8.decode(response.bodyBytes);
    dynamic data;
    if (text.isNotEmpty) {
      try {
        data = jsonDecode(text);
      } on FormatException {
        data = null;
      }
    }
    if (response.statusCode >= 200 && response.statusCode < 300) {
      if (response.request != null &&
          response.request!.method != 'GET' &&
          !response.request!.url.path.endsWith('/read'))
        announceChange(response.request!.url.path);
      return data;
    }
    final status = response.statusCode;
    if (status == 401 && sentWith != null && sentWith == token)
      onUnauthorized?.call();
    final serverMessage = data is Map
        ? (data['message'] ?? data['error'])?.toString()
        : null;
    final code = data is Map ? data['code']?.toString() : null;
    throw ApiException(
      _message(status, serverMessage),
      status: status,
      code: code,
    );
  }

  static String _message(int status, String? server) {
    if (server != null && server.trim().isNotEmpty && status < 500)
      return server.trim();
    return switch (status) {
      401 => 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.',
      403 => 'Tài khoản không có quyền thực hiện thao tác này.',
      404 => 'Không tìm thấy dữ liệu.',
      429 => 'Bạn thao tác quá nhanh. Hãy thử lại sau giây lát.',
      _ when status >= 500 => 'Máy chủ đang gặp sự cố. Hãy thử lại sau.',
      _ => 'Yêu cầu không thành công ($status).',
    };
  }
}
