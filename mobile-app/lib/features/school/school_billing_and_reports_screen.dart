import 'dart:async';
import 'package:flutter/material.dart';
import 'package:physlive_mobile/core/input_rules.dart';
import 'package:physlive_mobile/ui/web_feature.dart';
import 'package:physlive_mobile/features/account/appeal_screens.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:physlive_mobile/core/api.dart';
import 'package:physlive_mobile/core/format.dart';
import 'package:physlive_mobile/core/models.dart';
import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/ui/theme.dart';
import 'package:physlive_mobile/ui/widgets.dart';
import 'package:physlive_mobile/features/account/account_screens.dart';
import 'package:physlive_mobile/features/simulation/export.dart';
import 'package:physlive_mobile/features/school/school_overview_screen.dart';

/// MSchoolBilling & MSchoolTransaction — Mua & gia hạn gói, báo giá, lịch sử thanh toán.
class SchoolBillingScreen extends StatefulWidget {
  const SchoolBillingScreen({super.key});

  @override
  State<SchoolBillingScreen> createState() => _SchoolBillingScreenState();
}

class _BillingData {
  _BillingData(this.billing, this.plans);
  final Json billing;
  final List<Json> plans;
}

class _SchoolBillingScreenState extends State<SchoolBillingScreen>
    with WidgetsBindingObserver {
  String? _selectedPlan;
  int _billingReload = 0;
  bool _awaitingPayment = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  // Back from the payment page: show the new licence, and let the account in if the payment unlocked it.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _awaitingPayment) {
      _awaitingPayment = false;
      unawaited(_refreshAccount());
    }
  }

  Future<void> _refreshAccount() async {
    if (!mounted) return;
    setState(() => _billingReload++);
    try {
      await SessionScope.read(context).refreshUser();
    } on ApiException {
      // the billing page still shows what the server says
    }
  }

  Json? _quote;
  bool _quoting = false;
  bool _paying = false;
  String? _error;

  Future<_BillingData> _load() async {
    final api = SessionScope.api(context);
    final res = await Future.wait([
      api.get('/school/billing'),
      api.get('/auth/plans'),
    ]);
    final billing = asJson(res[0]);
    final plans = asJsonList(
      res[1],
    ).where((p) => p['active'] != false).toList();
    _selectedPlan ??=
        asString(billing['planCode']) ??
        (plans.isNotEmpty ? asString(plans.first['code']) : null);
    return _BillingData(billing, plans);
  }

  Future<void> _getQuote() async {
    final code = _selectedPlan;
    if (code == null) return;
    setState(() {
      _quoting = true;
      _error = null;
      _quote = null;
    });
    try {
      final q = asJson(
        await SessionScope.api(
          context,
        ).post('/school/billing/quote', {'planCode': code}),
      );
      if (mounted) setState(() => _quote = q);
    } catch (error) {
      if (mounted) setState(() => _error = errorText(error));
    } finally {
      if (mounted) setState(() => _quoting = false);
    }
  }

  Future<void> _checkout() async {
    final q = _quote;
    if (q == null) return;
    setState(() {
      _paying = true;
      _error = null;
    });
    try {
      final res = asJson(
        await SessionScope.api(context).post('/school/billing/checkout', {
          'planCode': asString(q['planCode']),
          'expectedAmountVnd': asInt(q['amountVnd']),
        }),
      );
      final url = asString(res['paymentUrl']);
      final uri = url == null ? null : Uri.tryParse(url);
      if (uri != null && url!.isNotEmpty) {
        _awaitingPayment = true;
        if (!await launchUrl(uri, mode: LaunchMode.externalApplication)) {
          _awaitingPayment = false;
          if (mounted)
            setState(
              () => _error = 'Không mở được trang thanh toán trên máy này.',
            );
        }
      } else if (mounted) {
        showMessage(context, 'Đã tạo yêu cầu thanh toán.');
      }
    } catch (error) {
      if (mounted) setState(() => _error = errorText(error));
    } finally {
      if (mounted) setState(() => _paying = false);
    }
  }

  void _showTransaction(Json tx) {
    final p = context.palette;
    final status = (asString(tx['status']) ?? '').toUpperCase();
    unawaited(
      showModalBottomSheet(
        context: context,
        showDragHandle: true,
        builder: (ctx) => SafeArea(
          child: SingleChildScrollView(child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Chi tiết giao dịch',
                        style: Theme.of(ctx).textTheme.titleLarge,
                      ),
                    ),
                    Pill(
                      status == 'PAID'
                          ? 'Đã trả'
                          : status == 'FAILED'
                          ? 'Thất bại'
                          : 'Chờ xử lý',
                      tone: status == 'PAID'
                          ? Tone.success
                          : status == 'FAILED'
                          ? Tone.danger
                          : Tone.warning,
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                _InfoRow('Mã giao dịch', asString(tx['id']) ?? '—'),
                _InfoRow('Gói dịch vụ', asString(tx['planCode']) ?? '—'),
                _InfoRow('Loại', _purposeLabel(asString(tx['purpose']))),
                _InfoRow('Số tiền', formatVnd(asInt(tx['amountVnd']) ?? 0)),
                _InfoRow('Ngày tạo', formatDateTime(asDate(tx['createdAt']))),
                if (asDate(tx['paidAt']) != null)
                  _InfoRow(
                    'Thanh toán lúc',
                    formatDateTime(asDate(tx['paidAt'])),
                  ),
                const SizedBox(height: 14),
                OutlinedButton(
                  onPressed: () => Navigator.of(ctx).pop(),
                  child: Text('Đóng', style: TextStyle(color: p.ink)),
                ),
              ],
            ),
          )),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Scaffold(
      appBar: const RoleTopBar(subtitle: 'Quản lý trường', showBack: true),
      body: Loader<_BillingData>(
        load: _load,
        reloadKey: _billingReload,
        skeleton: const SkeletonList(withStats: true),
        builder: (context, data, reload) {
          final b = data.billing;
          final planCode = asString(b['planCode']) ?? 'Chưa thiết lập';
          final licenseStart = asDate(b['licenseStart']);
          final upcoming = licenseStart?.isAfter(DateTime.now()) == true;
          final licenseEnd = asDate(b['licenseEnd']);
          final daysLeft = licenseEnd?.difference(DateTime.now()).inDays;
          final payments = asJsonList(b['payments']);

          return RefreshIndicator(
            onRefresh: () async {
              await reload();
              if (!context.mounted) return;
              try {
                await SessionScope.read(context).refreshUser();
              } on ApiException {
                // the billing page still shows what the server says
              }
            },
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Gói sử dụng',
                            style: Theme.of(context).textTheme.headlineSmall
                                ?.copyWith(
                                  fontSize: 22,
                                  fontWeight: FontWeight.w800,
                                  color: p.brand,
                                ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            upcoming ? 'Gói sẽ tự kích hoạt ngày ${_dmy(licenseStart)}. Không cần thanh toán thêm.' : 'Chọn gói phù hợp với quy mô trường.',
                            style: TextStyle(color: p.muted, fontSize: 13),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 10),
                    const SizedBox(
                      width: 68,
                      height: 54,
                      child: ArtImage(Art.billing),
                    ),
                  ],
                ),
                const SizedBox(height: 14),

                // Current plan card
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                'Gói hiện tại',
                                style: Theme.of(context).textTheme.titleMedium
                                    ?.copyWith(fontWeight: FontWeight.w700),
                              ),
                            ),
                            if (daysLeft != null)
                              Pill(
                                daysLeft < 0
                                    ? 'Đã hết hạn'
                                    : 'Còn $daysLeft ngày',
                                tone: daysLeft <= 14
                                    ? Tone.warning
                                    : Tone.success,
                              ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        _InfoRow('Gói', planCode),
                        _InfoRow(
                          'Thời hạn',
                          '${_dmy(licenseStart)} – ${_dmy(licenseEnd)}',
                        ),
                        _InfoRow(
                          'Học sinh',
                          '${groupDigits(asInt(b['studentsUsed']) ?? 0)} / ${b['studentQuota'] == null ? 'Không giới hạn' : groupDigits(asInt(b['studentQuota'])!)}',
                        ),
                        _InfoRow(
                          'AI tháng này',
                          '${groupDigits(asInt(b['tokensUsed']) ?? 0)} / ${b['monthlyTokenQuota'] == null ? 'Không giới hạn' : groupDigits(asInt(b['monthlyTokenQuota'])!)}',
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),

                // Plan upgrade/renewal card
                if (!upcoming) Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          'Nâng cấp hoặc gia hạn',
                          style: Theme.of(context).textTheme.titleMedium
                              ?.copyWith(fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(height: 10),
                        for (final plan in data.plans) ...[
                          () {
                            final code = asString(plan['code']) ?? '';
                            final selected = _selectedPlan == code;
                            return InkWell(
                              onTap: () => setState(() {
                                _selectedPlan = code;
                                _quote = null;
                              }),
                              borderRadius: BorderRadius.circular(12),
                              child: Container(
                                margin: const EdgeInsets.only(bottom: 8),
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: selected ? p.accentSoft : p.surface,
                                  borderRadius: BorderRadius.circular(12),
                                  border: Border.all(
                                    color: selected ? p.accent : p.line,
                                    width: selected ? 1.5 : 1,
                                  ),
                                ),
                                child: Row(
                                  children: [
                                    Icon(
                                      selected
                                          ? Icons.radio_button_checked_rounded
                                          : Icons.radio_button_off_rounded,
                                      color: selected ? p.accent : p.muted,
                                      size: 20,
                                    ),
                                    const SizedBox(width: 10),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            asString(plan['name']) ?? code,
                                            style: const TextStyle(
                                              fontWeight: FontWeight.w700,
                                              fontSize: 14,
                                            ),
                                          ),
                                          const SizedBox(height: 2),
                                          Text(
                                            '${plan['studentQuota'] == null ? 'Không giới hạn HS' : '${groupDigits(asInt(plan['studentQuota'])!)} HS'} · '
                                            '${plan['monthlyTokenQuota'] == null ? 'Không giới hạn token' : '${groupDigits(asInt(plan['monthlyTokenQuota'])!)} token/tháng'}',
                                            style: TextStyle(
                                              color: p.muted,
                                              fontSize: 12,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Text(
                                      formatVnd(
                                        asInt(plan['annualPriceVnd']) ?? 0,
                                      ),
                                      style: TextStyle(
                                        color: p.brand,
                                        fontWeight: FontWeight.w800,
                                        fontSize: 13,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          }(),
                        ],
                        if (_quote != null) ...[
                          const SizedBox(height: 6),
                          Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: p.green.bg,
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Báo giá (${_purposeLabel(asString(_quote!['purpose']))})',
                                  style: TextStyle(
                                    color: p.green.fg,
                                    fontWeight: FontWeight.w700,
                                    fontSize: 13,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  formatVnd(asInt(_quote!['amountVnd']) ?? 0),
                                  style: TextStyle(
                                    color: p.green.fg,
                                    fontWeight: FontWeight.w800,
                                    fontSize: 18,
                                  ),
                                ),
                                Text(
                                  'Hiệu lực: ${_dmy(asDate(_quote!['licenseStart']))} – ${_dmy(asDate(_quote!['licenseEnd']))}',
                                  style: TextStyle(
                                    color: p.green.fg,
                                    fontSize: 12,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                        if (_error != null) ...[
                          const SizedBox(height: 8),
                          Text(
                            _error!,
                            style: TextStyle(color: p.danger, fontSize: 13),
                          ),
                        ],
                        const SizedBox(height: 12),
                        if (_quote == null)
                          FilledButton.icon(
                            onPressed: _quoting ? null : _getQuote,
                            icon: _quoting
                                ? const SizedBox(
                                    width: 18,
                                    height: 18,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2.2,
                                    ),
                                  )
                                : const Icon(
                                    Icons.request_quote_outlined,
                                    size: 18,
                                  ),
                            label: const Text('Lấy báo giá'),
                          )
                        else
                          FilledButton.icon(
                            onPressed: _paying ? null : _checkout,
                            icon: _paying
                                ? const SizedBox(
                                    width: 18,
                                    height: 18,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2.2,
                                    ),
                                  )
                                : const Icon(Icons.payment_rounded, size: 18),
                            label: const Text('Thanh toán qua VNPay'),
                          ),
                      ],
                    ),
                  ),
                ),

                // Payment history
                const SizedBox(height: 14),
                Card(
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
                        child: Text(
                          'Lịch sử thanh toán',
                          style: Theme.of(context).textTheme.titleMedium
                              ?.copyWith(fontWeight: FontWeight.w700),
                        ),
                      ),
                      if (payments.isEmpty)
                        Padding(
                          padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
                          child: Text(
                            'Chưa có giao dịch nào.',
                            style: TextStyle(color: p.muted, fontSize: 13),
                          ),
                        )
                      else
                        for (var i = 0; i < payments.length; i++) ...[
                          if (i > 0)
                            Divider(
                              height: 1,
                              indent: 16,
                              endIndent: 16,
                              color: p.line,
                            ),
                          () {
                            final tx = payments[i];
                            final status = (asString(tx['status']) ?? '')
                                .toUpperCase();
                            return ListTile(
                              onTap: () => _showTransaction(tx),
                              title: Text(
                                '${asString(tx['planCode']) ?? ''} · ${_purposeLabel(asString(tx['purpose']))}',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                              subtitle: Text(
                                '${_dmy(asDate(tx['paidAt']) ?? asDate(tx['createdAt']))} · ${formatVnd(asInt(tx['amountVnd']) ?? 0)}',
                                style: TextStyle(color: p.muted, fontSize: 12),
                              ),
                              trailing: Pill(
                                status == 'PAID'
                                    ? 'Đã trả'
                                    : status == 'FAILED'
                                    ? 'Thất bại'
                                    : 'Chờ xử lý',
                                tone: status == 'PAID'
                                    ? Tone.success
                                    : status == 'FAILED'
                                    ? Tone.danger
                                    : Tone.warning,
                              ),
                            );
                          }(),
                        ],
                    ],
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

/// MSchoolReports — Báo cáo trường (KPI, Token theo tháng, thống kê lớp, xuất CSV).
class SchoolReportsScreen extends StatefulWidget {
  const SchoolReportsScreen({super.key});

  @override
  State<SchoolReportsScreen> createState() => _SchoolReportsScreenState();
}

class _SchoolReportsScreenState extends State<SchoolReportsScreen> {
  bool _showAllClasses = false;
  String _periodMode = 'MONTH'; // MONTH | YEAR
  int _year = DateTime.now().year;
  int _month = DateTime.now().month;
  int _reload = 0;

  String get _monthIso => '$_year-${_month.toString().padLeft(2, '0')}';
  String get _periodLabel =>
      _periodMode == 'YEAR' ? 'Năm $_year' : 'Tháng $_month/$_year';

  Future<(Json, List<Json>, List<Json>)> _load() async {
    final schoolId = SessionScope.read(context).user?.schoolId;
    if (schoolId == null)
      throw ApiException('Tài khoản chưa gắn với trường nào.');
    final api = SessionScope.api(context);
    final periodQuery = _periodMode == 'YEAR'
        ? {'year': '$_year'}
        : {'month': _monthIso};
    final res = await Future.wait([
      api.get('/schools/$schoolId/reports/summary', query: periodQuery),
      api
          .get('/schools/$schoolId/reports/classes'),
      api
          .get('/schools/$schoolId/reports/tokens/monthly', query: periodQuery),
    ]);
    return (asJson(res[0]), asJsonList(res[1]), asJsonList(res[2]));
  }

  Future<void> _export(String schoolName) => SimulationExport.shareServerTable(
    context,
    '/schools/${SessionScope.read(context).user!.schoolId}/reports/classes.csv',
    'danh-sach-lop',
    subject: 'Danh sách lớp $schoolName',
  );

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Scaffold(
      appBar: const RoleTopBar(subtitle: 'Quản lý trường', showBack: true),
      body: Loader<(Json, List<Json>, List<Json>)>(
        load: _load,
        reloadKey: _reload,
        skeleton: const SkeletonList(withStats: true),
        builder: (context, data, reload) {
          final (s, classes, monthly) = data;
          final schoolName = asString(s['schoolName']) ?? 'Nhà trường';
          final visible = _showAllClasses ? classes : classes.take(5).toList();
          final nowYear = DateTime.now().year;
          final years = [nowYear + 1, nowYear, nowYear - 1, nowYear - 2];

          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
              children: [
                Text(
                  'Báo cáo trường',
                  style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    color: p.brand,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '$schoolName · $_periodLabel',
                  style: TextStyle(color: p.muted, fontSize: 13),
                ),
                const SizedBox(height: 12),

                // Period filter card (Theo tháng / Theo năm)
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        ChoiceRow<String>(
                          selected: _periodMode,
                          onSelected: (v) => setState(() {
                            _periodMode = v;
                            _reload++;
                          }),
                          options: const [
                            ('MONTH', 'Theo tháng', null),
                            ('YEAR', 'Theo năm', null),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            if (_periodMode == 'MONTH') ...[
                              Expanded(
                                child: DropdownButtonFormField<int>(
                                  isExpanded: true,
                                  initialValue: _month,
                                  borderRadius: BorderRadius.circular(14),
                                  dropdownColor: p.surface,
                                  elevation: 4,
                                  menuMaxHeight: 300,
                                  decoration: const InputDecoration(
                                    labelText: 'Tháng',
                                  ),
                                  items: [
                                    for (var m = 1; m <= 12; m++)
                                      DropdownMenuItem(
                                        value: m,
                                        child: Text('Tháng $m'),
                                      ),
                                  ],
                                  onChanged: (v) {
                                    if (v == null) return;
                                    setState(() {
                                      _month = v;
                                      _reload++;
                                    });
                                  },
                                ),
                              ),
                              const SizedBox(width: 10),
                            ],
                            Expanded(
                              child: DropdownButtonFormField<int>(
                                isExpanded: true,
                                initialValue: _year,
                                borderRadius: BorderRadius.circular(14),
                                dropdownColor: p.surface,
                                elevation: 4,
                                decoration: const InputDecoration(
                                  labelText: 'Năm',
                                ),
                                items: [
                                  for (final y in years)
                                    DropdownMenuItem(
                                      value: y,
                                      child: Text('Năm $y'),
                                    ),
                                ],
                                onChanged: (v) {
                                  if (v == null) return;
                                  setState(() {
                                    _year = v;
                                    _reload++;
                                  });
                                },
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Pair(
                  StatTile(
                    label: 'Học sinh',
                    value: groupDigits(asInt(s['students']) ?? 0),
                    detail: '${asInt(s['enrolledStudents']) ?? 0} đã xếp lớp',
                    icon: Icons.school_rounded,
                    tint: p.blue,
                  ),
                  StatTile(
                    label: 'Giáo viên',
                    value: groupDigits(asInt(s['teachers']) ?? 0),
                    detail:
                        '${asInt(s['activeClasses']) ?? classes.length} lớp hoạt động',
                    icon: Icons.co_present_rounded,
                    tint: p.teal,
                  ),
                ),
                const SizedBox(height: 10),
                StatTile(
                  label: _periodMode == 'YEAR'
                      ? 'Tổng Token AI năm $_year'
                      : 'Token AI tháng $_month/$_year',
                  value: groupDigits(asInt(s['usedTokens']) ?? 0),
                  detail: s['tokenQuota'] == null
                      ? 'Không giới hạn hạn mức'
                      : 'Hạn mức ${groupDigits(asInt(s['tokenQuota'])!)} token/tháng',
                  icon: Icons.auto_awesome_rounded,
                  tint: p.violet,
                ),
                if (monthly.isNotEmpty) ...[
                  const SizedBox(height: 14),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _periodMode == 'YEAR'
                                ? 'Token AI 12 tháng năm $_year'
                                : 'Token AI 6 tháng đến $_month/$_year',
                            style: Theme.of(context).textTheme.titleMedium
                                ?.copyWith(fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 14),
                          SchoolTokenBars(
                            rows: monthly,
                            showAll: _periodMode == 'YEAR',
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 14),
                Card(
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 12, 10, 4),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text(
                                'Danh sách lớp (${classes.length})',
                                style: Theme.of(context).textTheme.titleMedium
                                    ?.copyWith(fontWeight: FontWeight.w700),
                              ),
                            ),
                            if (classes.length > 5)
                              TextButton(
                                onPressed: () => setState(
                                  () => _showAllClasses = !_showAllClasses,
                                ),
                                child: Text(
                                  _showAllClasses ? 'Thu gọn' : 'Hiện tất cả',
                                ),
                              ),
                          ],
                        ),
                      ),
                      if (classes.isEmpty)
                        Padding(
                          padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
                          child: Text(
                            'Chưa có lớp học nào.',
                            style: TextStyle(color: p.muted, fontSize: 13),
                          ),
                        )
                      else
                        for (var i = 0; i < visible.length; i++) ...[
                          if (i > 0)
                            Divider(
                              height: 1,
                              indent: 16,
                              endIndent: 16,
                              color: p.line,
                            ),
                          ListTile(
                            title: Text(
                              'Lớp ${asString(visible[i]['name']) ?? ''}',
                              style: const TextStyle(
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            subtitle: Text(
                              'Khối ${visible[i]['gradeLevel'] ?? '—'} · ${asString(visible[i]['schoolYear']) ?? ''}',
                              style: TextStyle(color: p.muted, fontSize: 12),
                            ),
                            trailing: Text(
                              '${visible[i]['students'] ?? 0} HS · ${visible[i]['teachers'] ?? 0} GV',
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                                fontSize: 12.5,
                              ),
                            ),
                          ),
                        ],
                      Padding(
                        padding: const EdgeInsets.all(14),
                        child: OutlinedButton.icon(
                          onPressed: classes.isEmpty
                              ? null
                              : () => _export(schoolName),
                          icon: const Icon(Icons.download_rounded, size: 18),
                          label: const Text('Xuất danh sách lớp'),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                _SchoolTokenAuditCard(
                  periodMode: _periodMode,
                  monthIso: _monthIso,
                  year: _year,
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _SchoolTokenAuditCard extends StatefulWidget {
  const _SchoolTokenAuditCard({
    required this.periodMode,
    required this.monthIso,
    required this.year,
  });
  final String periodMode;
  final String monthIso;
  final int year;

  @override
  State<_SchoolTokenAuditCard> createState() => _SchoolTokenAuditCardState();
}

class _SchoolTokenAuditCardState extends State<_SchoolTokenAuditCard> {
  String _teacherName = '';
  String _query = '';
  int _page = 0;
  int _reload = 0;

  @override
  void didUpdateWidget(covariant _SchoolTokenAuditCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.periodMode != widget.periodMode ||
        oldWidget.monthIso != widget.monthIso ||
        oldWidget.year != widget.year) {
      _page = 0;
      _reload++;
    }
  }

  Future<Json> _load() async {
    final schoolId = SessionScope.read(context).user!.schoolId!;
    final query = <String, String>{
      'page': '$_page',
      'size': '10',
      if (_teacherName.trim().isNotEmpty) 'teacherName': _teacherName.trim(),
      if (_query.trim().isNotEmpty) 'query': _query.trim(),
      if (widget.periodMode == 'MONTH')
        'month': widget.monthIso
      else
        'year': '${widget.year}',
    };
    return asJson(
      await SessionScope.api(
        context,
      ).get('/schools/$schoolId/reports/token-audit/page', query: query),
    );
  }

  static String _opLabel(String? op) => switch (op) {
    'AI_GENERATION' => 'Tạo mô phỏng AI',
    'ROUTE' => 'Phân loại chủ đề',
    'MODEL' => 'Phân tích bài toán',
    'OCR' => 'Đọc đề từ ảnh',
    'SCENE' => 'Tạo cảnh mô phỏng',
    _ => op ?? 'AI',
  };

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Lịch sử sử dụng AI',
              style: Theme.of(
                context,
              ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 4),
            Text(
              'Tra cứu theo tên giáo viên và email tài khoản trong kỳ đang chọn.',
              style: TextStyle(color: p.muted, fontSize: 12),
            ),
            const SizedBox(height: 10),
            SearchBox(
              hint: 'Tìm theo tên giáo viên...',
              onChanged: (v) => setState(() {
                _teacherName = v;
                _page = 0;
                _reload++;
              }),
            ),
            const SizedBox(height: 10),
            SearchBox(
              hint: 'Tìm theo email tài khoản...',
              onChanged: (v) => setState(() {
                _query = v;
                _page = 0;
                _reload++;
              }),
            ),
            const SizedBox(height: 10),
            Loader<Json>(
              load: _load,
              reloadKey: _reload,
              skeleton: const Padding(
                padding: EdgeInsets.all(16),
                child: Center(child: CircularProgressIndicator()),
              ),
              builder: (context, data, _) {
                final items = asJsonList(data['items']);
                final total = asInt(data['totalElements']) ?? items.length;
                final totalPages = asInt(data['totalPages']) ?? 1;
                final page = asInt(data['page']) ?? _page;
                if (items.isEmpty) {
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    child: Text(
                      'Không có lượt sử dụng AI nào trong kỳ này.',
                      style: TextStyle(color: p.muted, fontSize: 13),
                    ),
                  );
                }
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      '$total lượt sử dụng',
                      style: TextStyle(
                        color: p.muted,
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 6),
                    for (var i = 0; i < items.length; i++) ...[
                      if (i > 0) Divider(height: 1, color: p.line),
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    asString(items[i]['teacherName']) ?? '—',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w600,
                                      fontSize: 13,
                                    ),
                                  ),
                                  Text(
                                    asString(items[i]['userEmail']) ?? '',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(color: p.muted, fontSize: 12),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    '${_opLabel(asString(items[i]['operation']))} · ${formatDateTime(asDate(items[i]['recordedAt']))}',
                                    style: TextStyle(
                                      color: p.muted,
                                      fontSize: 11.5,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 8),
                            Pill(
                              '${groupDigits(asInt(items[i]['tokens']) ?? 0)} tok',
                              tone: Tone.info,
                            ),
                          ],
                        ),
                      ),
                    ],
                    if (totalPages > 1) ...[
                      const SizedBox(height: 8),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.end,
                        children: [
                          TextButton(
                            onPressed: page <= 0
                                ? null
                                : () => setState(() {
                                    _page = page - 1;
                                    _reload++;
                                  }),
                            child: const Text('Trước'),
                          ),
                          Text(
                            '${page + 1}/$totalPages',
                            style: TextStyle(color: p.muted, fontSize: 12),
                          ),
                          TextButton(
                            onPressed: page + 1 >= totalPages
                                ? null
                                : () => setState(() {
                                    _page = page + 1;
                                    _reload++;
                                  }),
                            child: const Text('Sau'),
                          ),
                        ],
                      ),
                    ],
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}

/// MSchoolAppeals & MSchoolAppeal — Yêu cầu mở khóa tài khoản.
class SchoolAppealsScreen extends StatelessWidget {
  const SchoolAppealsScreen({super.key});
  @override
  Widget build(BuildContext context) => const AppealInboxScreen(school: true);
}

class SchoolCreateUserScreen extends StatefulWidget {
  const SchoolCreateUserScreen({super.key});

  @override
  State<SchoolCreateUserScreen> createState() => _SchoolCreateUserScreenState();
}

class _SchoolCreateUserScreenState extends State<SchoolCreateUserScreen> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  String _role = 'STUDENT';
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    final schoolId = SessionScope.read(context).user?.schoolId;
    if (schoolId == null) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await SessionScope.api(context).post('/schools/$schoolId/users', {
        'fullName': _name.text.trim(),
        'email': _email.text.trim(),
        'password': _password.text,
        'role': _role,
        if (_role == 'STAFF') 'permissions': ['TEACH'],
      });
      if (!mounted) return;
      showMessage(context, 'Đã tạo tài khoản mới.');
      Navigator.of(context).pop(true);
    } catch (error) {
      if (mounted) setState(() => _error = errorText(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Scaffold(
      appBar: const RoleTopBar(subtitle: 'Quản lý trường', showBack: true),
      body: Form(
        key: _form,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 18, 16, 32),
          children: [
            Text(
              'Tạo tài khoản trường',
              style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                fontSize: 22,
                fontWeight: FontWeight.w800,
                color: p.brand,
              ),
            ),
            const SizedBox(height: 16),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    DropdownButtonFormField<String>(
                      isExpanded: true,
                      initialValue: _role,
                      borderRadius: BorderRadius.circular(14),
                      dropdownColor: p.surface,
                      elevation: 4,
                      decoration: const InputDecoration(labelText: 'Vai trò'),
                      items: const [
                        DropdownMenuItem(
                          value: 'STUDENT',
                          child: Text('Học sinh'),
                        ),
                        DropdownMenuItem(
                          value: 'STAFF',
                          child: Text('Giáo viên'),
                        ),
                      ],
                      onChanged: _busy
                          ? null
                          : (v) => setState(() => _role = v ?? 'STUDENT'),
                    ),
                    const SizedBox(height: 14),
                    TextFormField(
                      controller: _name,
                      enabled: !_busy,
                      decoration: const InputDecoration(labelText: 'Họ và tên'),
                      validator: (v) => v == null || v.trim().isEmpty
                          ? 'Nhập họ và tên.'
                          : null,
                    ),
                    const SizedBox(height: 14),
                    TextFormField(
                      controller: _email,
                      enabled: !_busy,
                      keyboardType: TextInputType.emailAddress,
                      decoration: const InputDecoration(labelText: 'Email'),
                      validator: emailError,
                    ),
                    const SizedBox(height: 14),
                    TextFormField(
                      controller: _password,
                      enabled: !_busy,
                      obscureText: true,
                      decoration: const InputDecoration(
                        labelText: 'Mật khẩu tạm (tối thiểu 8 ký tự)',
                      ),
                      validator: (v) => v == null || v.length < 8
                          ? 'Mật khẩu tối thiểu 8 ký tự.'
                          : null,
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 12),
                      Text(
                        _error!,
                        style: TextStyle(color: p.danger, fontSize: 13),
                      ),
                    ],
                    const SizedBox(height: 18),
                    FilledButton(
                      onPressed: _busy ? null : _save,
                      child: _busy
                          ? const SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(
                                strokeWidth: 2.4,
                              ),
                            )
                          : const Text('Tạo tài khoản'),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// MSchoolImport & MSchoolImportPreview — Nhập dữ liệu CSV (tải mẫu, dán CSV, xem trước, xác nhận nhập).
class SchoolImportScreen extends StatelessWidget {
  const SchoolImportScreen({super.key});
  @override
  Widget build(BuildContext context) => const WebFeatureScreen(
    title: 'Nhập dữ liệu từ tệp',
    route: '/school/import',
  );
}

class _InfoRow extends StatelessWidget {
  const _InfoRow(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 4),
    child: Row(
      children: [
        Expanded(
          child: Text(
            label,
            style: TextStyle(color: context.palette.muted, fontSize: 13),
          ),
        ),
        Flexible(
          child: Text(
            value,
            textAlign: TextAlign.end,
            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
          ),
        ),
      ],
    ),
  );
}

String _dmy(DateTime? d) {
  if (d == null) return '—';
  final day = d.day.toString().padLeft(2, '0');
  final mon = d.month.toString().padLeft(2, '0');
  return '$day/$mon/${d.year}';
}

String _purposeLabel(String? p) => switch ((p ?? '').toUpperCase()) {
  'RENEW' => 'Gia hạn',
  'UPGRADE' => 'Nâng cấp',
  'NEW' => 'Đăng ký mới',
  _ => p ?? 'Thanh toán',
};
