import 'dart:async';
import 'package:flutter/foundation.dart';

/// One shared invalidation signal, consumed by loaded screens after an SSE change.
final dataRevision = ValueNotifier<int>(0);
Timer? _debounce;
void invalidateData() {
  _debounce?.cancel();
  _debounce = Timer(
    const Duration(milliseconds: 350),
    () => dataRevision.value++,
  );
}

/// A student opened work or recorded a run: the class timeline is the only screen that shows it, so nothing else
/// reloads for it. A whole class at work sends these by the dozen; one reload every few seconds keeps up with them.
final activityRevision = ValueNotifier<int>(0);
Timer? _activity;

/// Sent as POST, but they only solve, check or sign in, as on the web: nothing on any screen is older for it.
final _changesNothing = RegExp(
  r'/simulation/(compute|adjust|render-diagnostics)$|^/api/jobs/|/compute$'
  r'|/(personal-preview|imports/preview|dry-run|auth/login|auth/google|billing/quote|school-checkout/check)$',
);

/// Something changed at this address of the server, by this phone or by anyone else.
void announceChange(String path) {
  if (_changesNothing.hasMatch(path)) return;
  if (!path.startsWith('/api/student/action-logs')) {
    invalidateData();
    return;
  }
  _activity ??= Timer(const Duration(seconds: 3), () {
    _activity = null;
    activityRevision.value++;
  });
}
