import 'package:flutter/material.dart';

import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/features/simulation/scene.dart';
import 'package:physlive_mobile/ui/theme.dart';

/// The physics behind a saved simulation, as its author confirmed it: the
/// explanation, the checked formulas of each object and the values fed into
/// them (a slider, a constant or another object's output). Folded by default.
class SimulationFormulas extends StatelessWidget {
  const SimulationFormulas({required this.scene, super.key});
  final SimulationScene scene;

  /// Whether the saved simulation carries anything to show here.
  static bool hasContent(SimulationScene scene) =>
      (asString(scene.result['explanation'])?.trim().isNotEmpty ?? false) ||
      asJsonList(scene.result['formulas']).isNotEmpty;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final explanation = asString(scene.result['explanation'])?.trim() ?? '';
    final formulas = asJsonList(scene.result['formulas']);
    return Card(
      clipBehavior: Clip.antiAlias,
      child: ExpansionTile(
        leading: Icon(Icons.functions_rounded, color: p.accent),
        title: const Text('Công thức & giải thích', style: TextStyle(fontWeight: FontWeight.w700)),
        childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (explanation.isNotEmpty) ...[
            Text(explanation, style: const TextStyle(height: 1.45)),
            const SizedBox(height: 12),
          ],
          if (formulas.isEmpty)
            Text('Chưa có công thức đã kiểm định cho tình huống này; hình chỉ mang tính minh hoạ.',
                style: TextStyle(color: p.muted))
          else
            for (final formula in formulas) _formula(p, formula),
        ],
      ),
    );
  }

  Widget _formula(Palette p, Json formula) {
    final canonical = [for (final line in (formula['canonical'] as List? ?? const [])) '$line'];
    final bindings = asJsonList(formula['bindings']);
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(asString(formula['label']) ?? 'Đối tượng', style: const TextStyle(fontWeight: FontWeight.w700)),
        const SizedBox(height: 6),
        Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(color: p.surface2, borderRadius: BorderRadius.circular(10)),
          child: SelectableText(
            canonical.join('\n'),
            style: const TextStyle(fontFamily: 'monospace', fontSize: 13, height: 1.5),
          ),
        ),
        if (bindings.isNotEmpty) ...[
          const SizedBox(height: 8),
          Text('Giá trị đưa vào công thức', style: TextStyle(color: p.muted, fontSize: 12)),
          const SizedBox(height: 4),
          for (final binding in bindings)
            Padding(
              padding: const EdgeInsets.only(bottom: 2),
              child: Text(
                '${asString(binding['label']) ?? binding['quantity']}: '
                '${binding['value'] is num ? formatNumber(asDouble(binding['value'])) : '—'}'
                '${(asString(binding['unit']) ?? '').isEmpty ? '' : ' ${prettyUnit(asString(binding['unit'])!)}'}'
                '${_source(binding)}',
                style: const TextStyle(fontSize: 13, height: 1.4),
              ),
            ),
        ],
      ]),
    );
  }

  /// Where a value comes from, as the web review says it.
  static String _source(Json binding) => switch (asString(binding['source'])) {
        'PARAMETER' => ' · thanh trượt',
        'OUTPUT' => ' · từ ${asString(binding['outputLabel']) ?? asString(binding['output']) ?? 'đối tượng khác'}',
        'CONSTANT' => ' · hằng số',
        _ => '',
      };
}
