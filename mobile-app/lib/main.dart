import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'package:physlive_mobile/core/config.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/features/account/account_screens.dart';
import 'package:physlive_mobile/features/home/home_shell.dart';
import 'package:physlive_mobile/features/public/public_screens.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  unawaited(SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge));
  await appTheme.load();
  runApp(PhysLiveApp(config: AppConfig.load()));
}

class PhysLiveApp extends StatefulWidget {
  const PhysLiveApp({required this.config, super.key});
  final AppConfig? config;

  @override
  State<PhysLiveApp> createState() => _PhysLiveAppState();
}

class _PhysLiveAppState extends State<PhysLiveApp> {
  Session? _session;
  int _generation = 0;
  final _navigator = GlobalKey<NavigatorState>();
  bool _signedIn = false;

  @override
  void initState() {
    super.initState();
    if (widget.config != null) _open(widget.config!);
  }

  void _open(AppConfig config) {
    _session?.removeListener(_sessionChanged);
    setState(() {
      _session = Session(config)..addListener(_sessionChanged);
      unawaited(_session!.restore());
      _signedIn = false;
      _generation++;
    });
  }

  /// When the account goes away (sign-out, or the server rejects an expired token while a detail
  /// screen is open), every screen pushed for it is closed, so the sign-in screen is what is left.
  void _sessionChanged() {
    final signedIn = _session?.user != null;
    if (_signedIn && !signedIn) _navigator.currentState?.popUntil((route) => route.isFirst);
    _signedIn = signedIn;
  }

  @override
  void dispose() {
    _session?.removeListener(_sessionChanged);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final session = _session;
    final app = ValueListenableBuilder<ThemeMode>(
      valueListenable: appTheme,
      builder: (context, mode, _) => MaterialApp(
        key: ValueKey(_generation),
        navigatorKey: _navigator,
        title: 'PhysLive',
        debugShowCheckedModeBanner: false,
        theme: buildTheme(Brightness.light),
        darkTheme: buildTheme(Brightness.dark),
        themeMode: mode,
        locale: const Locale('vi'),
        // the date and time pickers and the system's own menus speak Vietnamese as well
        supportedLocales: const [Locale('vi')],
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        home: session == null
            ? const _MissingServer()
            : const _Gate(),
      ),
    );
    // above the navigator, so every screen pushed later reaches the session too
    return session == null ? app : SessionScope(session: session, child: app);
  }
}

/// Shown only by a release build made without PHYSLIVE_API_URL: the address is set in code, not in the app.
class _MissingServer extends StatelessWidget {
  const _MissingServer();

  @override
  Widget build(BuildContext context) => const Scaffold(
        body: Center(
          child: Padding(
            padding: EdgeInsets.all(24),
            child: Text(
              'Bản cài đặt này chưa được cấu hình máy chủ. Vui lòng cài bản PhysLive chính thức.',
              textAlign: TextAlign.center,
            ),
          ),
        ),
      );
}

/// Picks the screen for the session's state: restoring, signed out, a forced
/// password change, an account the app is not made for, or the app itself.
class _Gate extends StatelessWidget {
  const _Gate();

  @override
  Widget build(BuildContext context) {
    final session = SessionScope.of(context);
    final user = session.user;
    final Widget screen;
    final String showing;
    if (session.restoring) {
      showing = 'splash';
      screen = const Scaffold(body: Center(child: CircularProgressIndicator()));
    } else if (user == null) {
      showing = 'public';
      screen = const PublicShell();
    } else if (user.suspended) {
      showing = 'suspended-support';
      screen = const MySupportScreen();
    } else if (user.mustChangePassword) {
      showing = 'password';
      screen = const ChangePasswordScreen(forced: true);
    } else if (!user.usesApp) {
      showing = 'web-only';
      screen = const WebOnlyScreen();
    } else {
      showing = 'home-${user.id}';
      screen = const HomeShell();
    }
    return FadeBetween(showing: showing, child: screen);
  }
}
