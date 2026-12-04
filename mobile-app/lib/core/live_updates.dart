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
