import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';
import 'package:physlive_mobile/features/simulation/scene.dart';

/// Computes a new run of the scene's plan for other parameter values.
typedef Recompute = Future<Json> Function(SimulationScene scene, Map<String, double> parameters);

/// A simulation: the authored scene drawn by the bundled PixiJS stage (offline,
/// sandboxed, no network), with native playback controls, the watched values
/// and, when [recompute] is given, the plan's parameters as sliders.
class SimulationPlayer extends StatefulWidget {
  const SimulationPlayer({required this.scene, super.key, this.recompute, this.autoplay = true, this.locked = const {}, this.onRun, this.underParameters});
  final SimulationScene scene;
  final Recompute? recompute;

  /// What belongs beside the sliders, such as the notebook their runs are recorded in.
  final Widget? underParameters;

  /// Called after the sliders gave a new run, which [scene] now holds.
  final VoidCallback? onRun;
  final bool autoplay;

  /// Parameters fixed for this student (their own version): shown as values, never as sliders.
  final Set<String> locked;

  @override
  State<SimulationPlayer> createState() => _SimulationPlayerState();
}

class _SimulationPlayerState extends State<SimulationPlayer> with WidgetsBindingObserver {
  static const _speeds = [0.25, 0.5, 1.0, 2.0];

  late final WebViewController _web;
  final ValueNotifier<({double time, Map<String, double>? exact})> _tick = ValueNotifier((time: 0, exact: null));
  int _lastTickMs = 0;
  bool _hostReady = false;
  bool _ready = false;
  bool _playing = true;
  bool _loop = false;
  bool _dragging = false;
  bool _computing = false;
  double _speed = 1;
  String? _error;
  String? _computeError;
  late Map<String, double> _draft;
  Timer? _debounce;
  int _run = 0;

  SimulationScene get _scene => widget.scene;
  String get _theme => Theme.of(context).brightness == Brightness.dark ? 'DARK' : 'LIGHT';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _playing = widget.autoplay;
    _draft = Map.of(_scene.values);
    _web = WebViewController();
    unawaited(_web.setJavaScriptMode(JavaScriptMode.unrestricted));
    unawaited(_web.setBackgroundColor(Colors.transparent));
    unawaited(_web.addJavaScriptChannel('PhysLivePlayer', onMessageReceived: (message) => _receive(message.message)));
    // the stage never leaves its own page
    unawaited(_web.setNavigationDelegate(NavigationDelegate(
      onNavigationRequest: (request) =>
          request.url.startsWith('file:///android_asset/') || request.url.startsWith('about:')
              ? NavigationDecision.navigate
              : NavigationDecision.prevent,
    )));
    unawaited(_web.loadFlutterAsset('assets/player/player.html'));
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _debounce?.cancel();
    _tick.dispose();
    super.dispose();
  }

  @override
  void didChangePlatformBrightness() {
    if (_hostReady) _send({'type': 'theme', 'theme': _theme});
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // a hidden app does not keep drawing
    if (state != AppLifecycleState.resumed && _playing) _setPlaying(false);
  }

  void _receive(String raw) {
    final Json data;
    try {
      data = asJson(jsonDecode(raw));
    } on FormatException {
      return;
    }
    if (!mounted) return;
    switch (data['type']) {
      case 'host':
        _hostReady = true;
        _start();
      case 'ready':
        _readTick(data, force: true);
        setState(() => _ready = true);
      case 'tick':
        if (!_dragging) _readTick(data);
      case 'ended':
        _readTick(data, force: true);
        setState(() => _playing = false);
      case 'error':
        setState(() {
          _error = sentenceCase('${data['message'] ?? 'Không dựng được cảnh.'}');
          _ready = false;
        });
    }
  }

  void _readTick(Json data, {bool force = false}) {
    final now = DateTime.now().millisecondsSinceEpoch;
    if (!force && now - _lastTickMs < 66) return;
    _lastTickMs = now;
    final t = asDouble(data['t']);
    final nextTime = t != null ? t.clamp(0, _scene.duration).toDouble() : _tick.value.time;
    final sample = data['sample'];
    final nextExact = sample is Map ? {for (final e in sample.entries) '${e.key}': asDouble(e.value) ?? double.nan} : null;
    _tick.value = (time: nextTime, exact: nextExact);
  }

  void _start() {
    if (!_scene.playable) {
      setState(() => _error = 'Mô phỏng này chưa có hình minh hoạ để phát.');
      return;
    }
    _tick.value = (time: 0, exact: null);
    setState(() {
      _error = null;
      _ready = false;
    });
    final payload = jsonEncode(_scene.stagePayload(_theme));
    final controls = jsonEncode({'speed': _speed * _scene.playbackRate, 'loop': _loop, 'playing': _playing});
    unawaited(_web.runJavaScript('physlive.start($payload, $controls)'));
  }

  void _send(Json message) => _web.runJavaScript('physlive.send(${jsonEncode(message)})');

  void _setPlaying(bool value) {
    setState(() => _playing = value);
    _send({'type': 'play', 'playing': value});
  }

  void _togglePlay() {
    if (!_playing && _tick.value.time >= _scene.duration - 1e-9 && !_loop) _seek(0);
    _setPlaying(!_playing);
  }

  void _seek(double t) {
    _tick.value = (time: t, exact: _tick.value.exact);
    _send({'type': 'seek', 't': t});
  }

  void _restart() {
    _seek(0);
    _setPlaying(true);
  }

  void _changeParameter(SceneParameter parameter, double value) {
    setState(() => _draft[parameter.name] = value);
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), _recompute);
  }

  Future<void> _recompute() async {
    final recompute = widget.recompute;
    if (recompute == null) return;
    final run = ++_run;
    final values = Map.of(_draft);
    setState(() {
      _computing = true;
      _computeError = null;
    });
    try {
      final computed = await recompute(_scene, values);
      if (!mounted || run != _run) return;
      _scene.replaceRun(computed, values);
      _send({'type': 'replace', ..._scene.runPayload()});
      _tick.value = (time: 0, exact: null);
      setState(() {
        _playing = true;
      });
      _send({'type': 'play', 'playing': true});
      widget.onRun?.call();
    } catch (error) {
      if (mounted && run == _run) setState(() => _computeError = errorText(error));
    } finally {
      if (mounted && run == _run) setState(() => _computing = false);
    }
  }

  void _resetParameters() {
    // a value fixed for this student stays as the run had it; the rest go back to the plan's own values
    setState(() => _draft = {
          for (final p in _scene.parameters) p.name: widget.locked.contains(p.name) ? (_scene.values[p.name] ?? p.value) : p.value,
        });
    unawaited(_recompute());
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final (badge, tone) = _scene.verificationBadge;
    // the check is the teacher's business; a student is told only when the figures should not be relied on
    final showStatus = !(SessionScope.of(context).user?.isStudent ?? false) || tone == VerificationTone.warn;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      // the line keeps its place while a run can be computed, so the scene does not jump
      if (showStatus || widget.recompute != null) SizedBox(height: showStatus ? null : 16, child: Row(children: [
        Expanded(
          child: showStatus
              ? Align(
                  alignment: Alignment.centerLeft,
                  child: Pill(badge,
                      tone: switch (tone) {
                        VerificationTone.ok => Tone.success,
                        VerificationTone.info => Tone.accent,
                        VerificationTone.warn => Tone.warning,
                        VerificationTone.pending => Tone.neutral,
                      },
                      icon: tone == VerificationTone.ok ? Icons.verified_outlined : Icons.info_outline),
                )
              : const SizedBox.shrink(),
        ),
        if (_computing) ...[
          const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)),
          const SizedBox(width: 8),
          Text('Đang tính lại…', style: TextStyle(color: p.muted, fontSize: 12)),
        ],
      ])),
      if (showStatus || widget.recompute != null) const SizedBox(height: 10),
      _stage(p),
      const SizedBox(height: 8),
      _transport(p),
      if (_scene.duration > 0 && _scene.playbackRate != 1) _rateNote(p),
      if (_computeError != null)
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Text(_computeError!, style: TextStyle(color: p.danger, fontSize: 13)),
        ),
      // right under the scene, so it stays in view while a slider is moved
      if (widget.recompute != null && _scene.parameters.any((x) => x.adjustable)) ...[
        const SizedBox(height: 12),
        _parameters(p),
      ],
      if (widget.underParameters case final beside?) ...[const SizedBox(height: 12), beside],
      const SizedBox(height: 12),
      _readouts(p),
    ]);
  }

  /// The whole scene fits in the window: on a phone held sideways its height sets the size, not the width.
  Widget _stage(Palette p) => Center(
    child: ConstrainedBox(
      constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).height * .72 * 4 / 3),
      child: AspectRatio(
        aspectRatio: 4 / 3,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(14),
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: p.surface,
              border: Border.all(color: p.line),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Stack(fit: StackFit.expand, children: [
              if (_error == null) RepaintBoundary(child: WebViewWidget(controller: _web)),
              if (_error == null && !_ready)
                ColoredBox(
                  color: p.surface,
                  child: Center(
                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                      const CircularProgressIndicator(),
                      const SizedBox(height: 12),
                      Text('Đang dựng cảnh…', style: TextStyle(color: p.muted)),
                    ]),
                  ),
                ),
              if (_error != null)
                Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Icon(Icons.broken_image_outlined, color: p.danger, size: 32),
                    const SizedBox(height: 8),
                    Text('Không dựng được cảnh', style: Theme.of(context).textTheme.titleSmall),
                    const SizedBox(height: 4),
                    Text(_error!,
                        textAlign: TextAlign.center, maxLines: 4, overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: p.muted, fontSize: 12)),
                    const SizedBox(height: 10),
                    if (_scene.playable) OutlinedButton(onPressed: _start, child: const Text('Thử lại')),
                  ]),
                ),
            ]),
          ),
        ),
      ),
    ),
  );

  Widget _transport(Palette p) {
    final duration = _scene.duration;
    final disabled = !_ready || duration <= 0;
    return Row(children: [
      IconButton.filled(
        onPressed: disabled ? null : _togglePlay,
        tooltip: _playing ? 'Tạm dừng' : 'Phát',
        icon: Icon(_playing ? Icons.pause_rounded : Icons.play_arrow_rounded),
      ),
      IconButton(
        onPressed: disabled ? null : _restart,
        tooltip: 'Phát lại từ đầu',
        icon: const Icon(Icons.replay_rounded),
      ),
      Expanded(
        child: ValueListenableBuilder<({double time, Map<String, double>? exact})>(
          valueListenable: _tick,
          builder: (context, tick, _) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
            SliderTheme(
              data: SliderTheme.of(context).copyWith(
                trackHeight: 3,
                overlayShape: const RoundSliderOverlayShape(overlayRadius: 14),
                thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 7),
              ),
              child: Slider(
                value: duration > 0 ? tick.time.clamp(0, duration).toDouble() : 0,
                max: duration > 0 ? duration : 1,
                onChangeStart: disabled ? null : (_) => _dragging = true,
                onChanged: disabled ? null : _seek,
                onChangeEnd: disabled ? null : (_) => _dragging = false,
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14),
              child: Row(children: [
                Text(formatTime(tick.time, duration),
                    style: TextStyle(fontSize: 12, color: p.ink, fontFeatures: const [FontFeature.tabularFigures()])),
                Text(' / ${formatTime(duration, duration)}', style: TextStyle(fontSize: 12, color: p.muted)),
              ]),
            ),
          ]),
        ),
      ),
      PopupMenuButton<Object>(
        tooltip: 'Tốc độ và lặp lại',
        icon: Row(mainAxisSize: MainAxisSize.min, children: [
          Text('${formatNumber(_speed)}×', style: TextStyle(fontWeight: FontWeight.w600, color: p.ink)),
          if (_loop) ...[const SizedBox(width: 2), Icon(Icons.repeat_rounded, size: 16, color: p.accent)],
        ]),
        onSelected: (value) {
          if (value is double) {
            setState(() => _speed = value);
            _send({'type': 'speed', 'speed': value * _scene.playbackRate});
          } else {
            setState(() => _loop = !_loop);
            _send({'type': 'loop', 'loop': _loop});
          }
        },
        itemBuilder: (context) => [
          for (final speed in _speeds)
            CheckedPopupMenuItem<Object>(value: speed, checked: speed == _speed, child: Text('Phát ${formatNumber(speed)}×')),
          const PopupMenuDivider(),
          CheckedPopupMenuItem<Object>(value: 'loop', checked: _loop, child: const Text('Lặp lại')),
        ],
      ),
    ]);
  }

  Widget _rateNote(Palette p) {
    final rate = _scene.playbackRate * _speed;
    final text = rate > 1.5
        ? 'Nhanh hơn thời gian thực ${formatNumber(rate, significant: 3)} lần'
        : rate < 1 / 1.5
            ? 'Chậm hơn thời gian thực ${formatNumber(1 / rate, significant: 3)} lần'
            : null;
    if (text == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(left: 12),
      child: Text(text, style: TextStyle(color: p.muted, fontSize: 12)),
    );
  }

  Widget _readouts(Palette p) {
    final keys = _scene.watched.isNotEmpty ? _scene.watched : _scene.fields.keys.take(4).toList();
    if (keys.isEmpty) return const SizedBox.shrink();
    final others = _scene.fields.keys.where((k) => !keys.contains(k)).toList();
    return ValueListenableBuilder<({double time, Map<String, double>? exact})>(
      valueListenable: _tick,
      builder: (context, tick, _) {
        final exact = tick.exact != null && _scene.presentation != null;
        final values = exact ? tick.exact! : _scene.sample(tick.time);
        final first = _scene.moved == null ? null : _scene.sampleFirst(tick.time);
        final over = first != null && _scene.pastAnEnd(tick.time);
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      // two cards a row, equally tall: a long name wraps above while the numbers stay on one line across the row
      for (var i = 0; i < keys.length; i += 2)
        Padding(
          padding: EdgeInsets.only(top: i == 0 ? 0 : 8),
          child: IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Expanded(child: _readoutCard(p, keys[i], values[keys[i]], first?[keys[i]], over)),
              const SizedBox(width: 8),
              Expanded(child: i + 1 < keys.length ? _readoutCard(p, keys[i + 1], values[keys[i + 1]], first?[keys[i + 1]], over) : const SizedBox.shrink()),
            ]),
          ),
        ),
      if (others.isNotEmpty)
        Theme(
          data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
          child: ExpansionTile(
            tilePadding: const EdgeInsets.symmetric(horizontal: 4),
            title: Text('Tất cả đại lượng (${_scene.fields.length})', style: const TextStyle(fontSize: 14)),
            children: [
              for (final key in [...keys, ...others])
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 5),
                  child: Row(children: [
                    Expanded(
                      child: Text(_scene.labelOf(key), style: TextStyle(color: p.muted, fontSize: 13)),
                    ),
                    const SizedBox(width: 12),
                    Text(_scene.fields[key]!.read(values[key], significant: exact ? 6 : 4),
                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600,
                            fontFeatures: [FontFeature.tabularFigures()])),
                  ]),
                ),
            ],
          ),
        ),
    ]);
      },
    );
  }

  /// [over]: one of the two runs has ended, so the readings themselves tell: the same motion that lasts longer
  /// ends elsewhere.
  String _comparison(Set<String> moved, String key, double? value, double? first, bool over) {
    if (!moved.contains(key) && !over) return 'không đổi';
    final field = _scene.fields[key]!;
    if (field.read(value) != field.read(first)) return 'ban đầu ${field.read(first)}';
    return moved.contains(key) ? 'bằng ban đầu' : 'không đổi';
  }

  Widget _readoutCard(Palette p, String key, double? value, double? first, bool over) => Container(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
        decoration: BoxDecoration(
          color: p.surface,
          border: Border.all(color: p.line),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Text(_scene.labelOf(key),
              maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: p.muted, fontSize: 12)),
          const SizedBox(height: 4),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(_scene.fields[key]!.read(value),
                maxLines: 1,
                style: TextStyle(
                    fontSize: 17, fontWeight: FontWeight.w700, color: p.ink,
                    fontFeatures: const [FontFeature.tabularFigures()])),
          ),
          if (_scene.moved case final moved?)
            if (_comparison(moved, key, value, first, over) case final note)
              Text(note,
                  maxLines: 1, overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: note == 'không đổi' ? p.muted : p.accent, fontSize: 12)),
        ]),
      );

  Widget _parameters(Palette p) => Section(
      title: 'Thông số',
      icon: Icons.tune_rounded,
      trailing: TextButton(onPressed: _computing ? null : _resetParameters, child: const Text('Đặt lại')),
      child: Column(children: [
        for (final parameter in _scene.parameters.where((x) => x.adjustable && widget.locked.contains(x.name)))
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Row(children: [
              Icon(Icons.lock_outline_rounded, size: 16, color: p.muted),
              const SizedBox(width: 6),
              Expanded(child: Text(parameter.label, style: const TextStyle(fontSize: 14))),
              Text('${formatNumber(_draft[parameter.name])}${parameter.unit.isEmpty ? '' : ' ${parameter.unit}'}',
                  style: const TextStyle(fontWeight: FontWeight.w700)),
            ]),
          ),
        for (final parameter in _scene.parameters.where((x) => x.adjustable && !widget.locked.contains(x.name)))
          Padding(
            padding: const EdgeInsets.only(bottom: 4),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Expanded(child: Text(parameter.label, style: const TextStyle(fontSize: 14))),
                Text(
                  '${formatNumber(_draft[parameter.name])}${parameter.unit.isEmpty ? '' : ' ${parameter.unit}'}',
                  style: TextStyle(fontWeight: FontWeight.w700, color: p.accent),
                ),
              ]),
              Slider(
                value: (_draft[parameter.name] ?? parameter.value).clamp(parameter.min!, parameter.max!).toDouble(),
                min: parameter.min!,
                max: parameter.max!,
                divisions: _divisions(parameter),
                onChanged: (value) => _changeParameter(parameter, value),
              ),
            ]),
          ),
      ]),
    );

  int? _divisions(SceneParameter parameter) {
    final step = parameter.step;
    if (step == null || step <= 0) return 100;
    final count = ((parameter.max! - parameter.min!) / step).round();
    return count > 0 && count <= 1000 ? count : 100;
  }
}
