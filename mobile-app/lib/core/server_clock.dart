import 'dart:io';

/// How far this phone's clock is from the server's, read from the answers it gets anyway.
Duration _ahead = Duration.zero;

/// [date] is an answer's "Date" header; it counts whole seconds, so a gap of a few seconds is only delay.
void noteServerDate(String? date) {
  if (date == null) return;
  try {
    final gap = DateTime.now().difference(HttpDate.parse(date).add(const Duration(milliseconds: 500)));
    _ahead = gap.abs() < const Duration(seconds: 5) ? Duration.zero : gap;
  } on HttpException {
    // an unreadable date changes nothing
  }
}

/// Now by the server's clock: the one that decides whether a deadline has passed.
DateTime serverNow() => DateTime.now().subtract(_ahead);
