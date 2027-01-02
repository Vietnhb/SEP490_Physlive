import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';

/// One adjustable value of the plan (a slider).
class SceneParameter {
  SceneParameter(Json json)
      : name = asString(json['name']) ?? '',
        label = sentenceCase((asString(json['label']) ?? '').trim().isEmpty ? '${json['name']}' : '${json['label']}'),
        unit = prettyUnit(asString(json['unit']) ?? ''),
        value = asDouble(json['value']) ?? 0,
        min = asDouble(json['min']),
        max = asDouble(json['max']),
        step = asDouble(json['step']);
  final String name;
  final String label;
  final String unit;
  final double value;
  final double? min;
  final double? max;
  final double? step;

  bool get adjustable => min != null && max != null && min! < max! && name.isNotEmpty;
}

/// A value the stage reports: its name, symbol, unit and range over the run.
class SceneField {
  SceneField(this.key, this.label, this.symbol, this.unit, this.scale);
  final String key;
  final String label;
  final String symbol;
  final String unit;
  final double scale;

  /// A reading on an instrument, number and unit never parted; the full precision stays in the exported data.
  String read(double? value, {int significant = 4}) {
    final number = formatReading(value, significant: significant, scale: scale);
    return unit.isEmpty ? number : '$number\u00a0$unit';
  }
}

/// A saved simulation as its author built it (the PixiJS scene program, the
/// solver timeline and its parameters), plus what the app needs to show its numbers.
class SimulationScene {
  SimulationScene(this.result) {
    _read();
    compareFromHere();
  }

  /// GeneratedSimulationResult, as the API returns it.
  final Json result;

  late Json spec;
  late Json timeline;
  late List<SceneParameter> parameters;
  late Map<String, double> values;
  late Map<String, SceneField> fields;
  late List<String> watched;
  late Map<String, String> captions;

  /// The described object each value belongs to ("Xe 1").
  late Map<String, String> objects;

  String get code => asString(asJson(spec['visualProgram'])['code']) ?? '';
  String get description => asString(result['description']) ?? '';
  /// The time a run may take on screen, as on the web: beyond it a slider has made the run far longer or shorter than the one drawn.
  static const _longestOnScreen = 21, _shortestOnScreen = 1.5;

  /// How many seconds of the run pass in one second on screen.
  double get playbackRate {
    final authored = asDouble(asJson(spec['visualProgram'])['playbackRate']);
    final rate = authored != null && authored > 0 ? authored : 1.0;
    if (duration / rate > _longestOnScreen) return duration / 12;
    if (duration > 0 && duration / rate < _shortestOnScreen) return duration / 5;
    return rate;
  }

  double get duration => asDouble(timeline['durationSeconds']) ?? 0;
  String get verification => asString(asJson(result['validation'])['status']) ?? 'UNKNOWN';
  Json? get presentation => result['presentation'] is Map ? asJson(result['presentation']) : null;
  bool get playable => code.isNotEmpty && asJsonList(timeline['frames']).isNotEmpty;

  static bool hasScene(Object? value) {
    final spec = asJson(asJson(value)['simulationSpec']);
    return spec['visualProgram'] is Map && spec['solverTimeline'] is Map;
  }

  void _read() {
    spec = asJson(result['simulationSpec']);
    timeline = asJson(spec['solverTimeline']);
    parameters = asJsonList(result['parameters']).map(SceneParameter.new).where((p) => p.name.isNotEmpty).toList();
    final saved = asJson(result['savedParameters']);
    values = {
      for (final p in parameters) p.name: asDouble(saved[p.name]) ?? p.value,
    };
    _describe();
  }

  /// Names, symbols and units come from the approved catalogue the backend sent with the run.
  void _describe() {
    final meta = asJson(spec['solverFieldMeta']);
    final ranges = <String, (double, double)>{};
    for (final frame in asJsonList(timeline['frames'])) {
      asJson(frame['values']).forEach((key, raw) {
        final value = asDouble(raw);
        if (key == 't' || value == null || !value.isFinite) return;
        final range = ranges[key];
        ranges[key] = range == null ? (value, value) : (range.$1 < value ? range.$1 : value, range.$2 > value ? range.$2 : value);
      });
    }
    fields = {};
    ranges.forEach((key, range) {
      final supplied = asJson(meta[key]);
      final quantity = key.contains('.') ? key.substring(key.indexOf('.') + 1) : key;
      final label = (asString(supplied['label']) ?? '').trim().isNotEmpty
          ? supplied['label'].toString().trim()
          : sentenceCase(quantity.replaceAll(RegExp('[_-]+'), ' ').trim());
      final symbol = (asString(supplied['symbol']) ?? '').trim().isNotEmpty ? supplied['symbol'].toString().trim() : label;
      final scale = range.$1.abs() > range.$2.abs() ? range.$1.abs() : range.$2.abs();
      fields[key] = SceneField(key, label, symbol, prettyUnit(asString(supplied['unit']) ?? ''), scale);
    });
    watched = [];
    captions = {};
    objects = {
      for (final key in fields.keys)
        if ((asString(asJson(meta[key])['participantLabel']) ?? '').trim().isNotEmpty) key: asJson(meta[key])['participantLabel'].toString().trim(),
    };
    for (final item in asJsonList(spec['observables'])) {
      final key = asString(item['field']);
      if (key == null || !fields.containsKey(key) || watched.contains(key)) continue;
      watched.add(key);
      final caption = (asString(item['label']) ?? '').trim();
      if (caption.isNotEmpty) captions[key] = sentenceCase(caption);
      final object = (asString(item['object']) ?? '').trim();
      if (object.isNotEmpty) objects[key] = object;
    }
  }

  /// The value's name with its object, unless the name already says whose it is ("Động lượng · Xe 1").
  String nameOf(String key) => quantityName(labelOf(key), objects[key] ?? '');

  /// The value's name as the plan words it, without a trailing "(m/s)" when the reading shows that unit anyway.
  String labelOf(String key) {
    final label = captions[key] ?? sentenceCase(fields[key]?.label ?? key);
    final unit = fields[key]?.unit ?? '';
    final suffix = RegExp(r'\s*\(([^()]*)\)\s*$').firstMatch(label);
    if (suffix != null && unit.isNotEmpty && prettyUnit(suffix.group(1)!.trim()) == unit) {
      return label.substring(0, suffix.start);
    }
    return label;
  }

  late Json _firstTimeline;
  late Map<String, double> _firstValues;
  Json? _firstRanges;

  /// The values that read something else than in the first run at the same instants; null while no parameter differs.
  Set<String>? moved;

  /// Takes the run on screen as the one later runs are compared with.
  void compareFromHere() {
    _firstTimeline = timeline;
    _firstValues = Map.of(values);
    _firstRanges = null;
    moved = null;
  }

  /// The first run at the same instant; its end once this run has ended, for an end is compared with an end.
  Map<String, double> sampleFirst(double t) => _sample(_firstTimeline, t >= duration - 1e-9 * duration ? double.infinity : t);

  /// One of the two compared runs has ended at this instant.
  bool pastAnEnd(double t) => t >= duration - 1e-9 * duration || t > _length(_firstTimeline);

  static double _length(Json timeline) => asDouble(timeline['durationSeconds']) ?? 0;

  void _compare() {
    if (values.keys.every((key) => values[key] == _firstValues[key])) {
      moved = null;
      return;
    }
    if (_firstRanges == null) {
      final ranges = <String, (double, double)>{};
      for (final frame in asJsonList(_firstTimeline['frames'])) {
        asJson(frame['values']).forEach((key, raw) {
          final value = asDouble(raw);
          if (value == null || !value.isFinite) return;
          final was = ranges[key] ?? (value, value);
          ranges[key] = (value < was.$1 ? value : was.$1, value > was.$2 ? value : was.$2);
        });
      }
      _firstRanges = {for (final entry in ranges.entries) entry.key: {'min': entry.value.$1, 'max': entry.value.$2}};
    }
    final end = duration < _length(_firstTimeline) ? duration : _length(_firstTimeline);
    final largest = <String, double>{};
    final apart = <String, List<double>>{};
    for (var i = 0; i <= 40; i++) {
      final before = _sample(_firstTimeline, end * i / 40), after = _sample(timeline, end * i / 40);
      after.forEach((key, value) {
        final was = before[key] ?? 0;
        final size = value.abs() > was.abs() ? value.abs() : was.abs();
        if (size > (largest[key] ?? 0)) largest[key] = size;
        (apart[key] ??= []).add((value - was).abs());
      });
    }
    // a tenth of the instants has to differ: a sign or a step caught just as it turns is not a change
    moved = {
      for (final entry in apart.entries)
        if (entry.value.where((distance) => distance > 2e-3 * (largest[entry.key] ?? 0)).length > 4) entry.key,
    };
  }

  /// A new run of the same plan, computed by the backend for other parameter values.
  void replaceRun(Json computed, Map<String, double> parameters) {
    result['simulationSpec'] = {...spec, 'solverTimeline': computed['solverTimeline']};
    if (computed['validation'] != null) result['validation'] = computed['validation'];
    if (computed['presentation'] != null) result['presentation'] = computed['presentation'];
    result['savedParameters'] = parameters;
    _read();
    _compare();
  }

  /// What the sandboxed stage needs to start drawing, in the web player's contract.
  Json stagePayload(String theme) => {
        'code': code,
        ...runPayload(),
        'theme': theme,
      };

  Json runPayload() => {
        'timeline': timeline,
        'parameters': values,
        'verificationStatus': verification,
        'fieldMeta': spec['solverFieldMeta'],
        'models': spec['physicsModels'],
        'observables': spec['observables'],
        'parameterInfo': result['parameters'],
        'presentation': ?presentation,
        // the drawing keeps the scale of the first run, so a larger value is seen larger
        'referenceRanges': moved == null ? null : _firstRanges,
      };

  /// Interpolated values at time t (the web's sampleTimeline).
  Map<String, double> sample(double t) => _sample(timeline, t);

  static Map<String, double> _sample(Json timeline, double t) {
    final duration = _length(timeline);
    final frames = asJsonList(timeline['frames']);
    if (frames.isEmpty) return const {};
    final time = t.clamp(0, duration).toDouble();
    var lo = 0;
    var hi = frames.length - 1;
    while (lo + 1 < hi) {
      final mid = (lo + hi) >> 1;
      if ((asDouble(frames[mid]['t']) ?? 0) <= time) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    final a = frames[lo];
    final b = frames[hi];
    final ta = asDouble(a['t']) ?? 0;
    final tb = asDouble(b['t']) ?? 0;
    final ratio = tb == ta ? 0.0 : ((time - ta) / (tb - ta)).clamp(0, 1).toDouble();
    final av = asJson(a['values']);
    final bv = asJson(b['values']);
    final out = <String, double>{};
    av.forEach((key, raw) {
      final x = asDouble(raw);
      final y = asDouble(bv[key]);
      if (key != 't' && x != null && y != null) out[key] = x + (y - x) * ratio;
    });
    // a count or a switch stays what it is until the next instant
    final held = timeline['held'];
    if (ratio < 1 && held is List) {
      for (final key in held) {
        final x = asDouble(av[key]);
        if (x != null) out['$key'] = x;
      }
    }
    return out;
  }

  /// The badge the web shows for the physics check (model/verification.ts).
  (String, VerificationTone) get verificationBadge => switch (verification) {
        'VERIFIED_BY_LAWS' => ('Đã đối chiếu định luật', VerificationTone.ok),
        'VERIFIED_PARTLY' => ('Đã đối chiếu một phần', VerificationTone.ok),
        'VERIFIED_ANALYTICAL' || 'VERIFIED_NUMERICAL' => ('Dữ liệu vật lý đã xác minh', VerificationTone.ok),
        'ILLUSTRATIVE' || 'VISUAL_ONLY_UNVERIFIED' => ('Minh hoạ', VerificationTone.info),
        'FLAGGED' => ('Cần kiểm tra lại', VerificationTone.warn),
        'UNSUPPORTED' => ('Chưa mô phỏng được', VerificationTone.warn),
        'UNVERIFIED' => ('Chưa xác minh vật lý', VerificationTone.warn),
        'PENDING' => ('Đang tính lại…', VerificationTone.pending),
        _ => ('Đang sẵn sàng', VerificationTone.pending),
      };
}

enum VerificationTone { ok, info, warn, pending }

/// The first of [keys] that is not back at zero when the motion ends, such as the height of a body that has landed:
/// that one would read the same in every run. The first key when all of them are.
String? endQuantity(SimulationScene scene, Iterable<String> keys) {
  final frames = [for (final frame in asJsonList(scene.timeline['frames'])) asJson(frame['values'])];
  double size(Json values, String key) => (asDouble(values[key]) ?? 0).abs();
  for (final key in keys) {
    if (frames.isEmpty) break;
    final largest = frames.map((values) => size(values, key)).reduce((a, b) => a > b ? a : b);
    if (size(frames.last, key) > 0.01 * largest) return key;
  }
  return keys.firstOrNull;
}
