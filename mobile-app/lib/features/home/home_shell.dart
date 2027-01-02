import 'dart:async';
import 'package:physlive_mobile/core/live_updates.dart';
import 'package:flutter/material.dart';
import 'package:physlive_mobile/core/format.dart';

import 'package:physlive_mobile/core/session.dart';
import 'package:physlive_mobile/features/account/account_screens.dart';
import 'package:physlive_mobile/features/admin/admin_overview_screen.dart';
import 'package:physlive_mobile/features/admin/ops_overview_screen.dart';
import 'package:physlive_mobile/features/admin/schools_screen.dart';
import 'package:physlive_mobile/features/admin/users_screen.dart';
import 'package:physlive_mobile/features/library/library_screen.dart';
import 'package:physlive_mobile/features/manager/manager_modules_screen.dart';
import 'package:physlive_mobile/features/manager/manager_support_screen.dart';
import 'package:physlive_mobile/features/reviewer/reviewer_screens.dart';
import 'package:physlive_mobile/features/reviewer/reviewer_topics_and_gaps_screen.dart';
import 'package:physlive_mobile/features/school/school_billing_and_reports_screen.dart';
import 'package:physlive_mobile/features/school/school_classes_screen.dart';
import 'package:physlive_mobile/features/school/school_overview_screen.dart';
import 'package:physlive_mobile/features/student/student_assignments_screen.dart';
import 'package:physlive_mobile/features/student/student_overview_screen.dart';
import 'package:physlive_mobile/features/teacher/teacher_classes_screen.dart';
import 'package:physlive_mobile/features/teacher/teacher_composer_and_lab_screen.dart';
import 'package:physlive_mobile/features/teacher/teacher_overview_screen.dart';
import 'package:physlive_mobile/ui/theme.dart';

typedef _Tab = ({String label, IconData icon, IconData selected, Widget page});

/// The signed-in app: the tabs each kind of account works in.
class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> with WidgetsBindingObserver {
  StreamSubscription<void>? _events;
  Timer? _reconnect;
  bool _syncing = false;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _events?.cancel();
    _reconnect?.cancel();
    super.dispose();
  }

  Future<void> _sync() async {
    if (!mounted || _syncing) return;
    _syncing = true;
    try {
      await syncNotifications(SessionScope.read(context));
    } catch (_) {
      /* retain existing badge on network failure */
    } finally {
      _syncing = false;
    }
  }

  void _connect() {
    if (!mounted) return;
    _events?.cancel();
    _events = SessionScope.api(context).changes().listen(
      (path) {
        announceChange(path);
        // nobody is sent a notice because a student opened work or recorded a run
        if (!path.startsWith('/api/student/action-logs')) unawaited(_sync());
      },
      onError: (_) => _retry(),
      onDone: _retry,
    );
  }

  void _retry() {
    _reconnect?.cancel();
    _reconnect = Timer(const Duration(seconds: 5), () {
      if (mounted) {
        invalidateData();
        unawaited(_sync());
        _connect();
      }
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      invalidateData();
      unawaited(_sync());
      _connect();
    } else if (state == AppLifecycleState.paused) {
      _events?.cancel();
      _reconnect?.cancel();
    }
  }

  int _tab = 0;
  int? _syncedUserId;
  final Set<int> _visited = {0};

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final session = SessionScope.read(context);
    final uid = session.user?.id;
    if (uid != null && _syncedUserId != uid) {
      _syncedUserId = uid;
      unawaited(_sync());
      _connect();
    }
  }

  void _go(int index) {
    setState(() {
      if (_tab != index) {
        _visited.add(index);
      }
      _tab = index;
    });
  }

  List<_Tab> _tabs() {
    final user = SessionScope.of(context).user;
    // signing out rebuilds this once more before the gate swaps it for the sign-in screen
    if (user == null) return const [];
    if (user.isAdmin) {
      return [
        (
          label: 'Tổng quan',
          icon: Icons.grid_view_outlined,
          selected: Icons.grid_view_rounded,
          page: AdminOverviewScreen(onOpenUsers: () => _go(1)),
        ),
        (
          label: 'Tài khoản',
          icon: Icons.people_alt_outlined,
          selected: Icons.people_alt_rounded,
          page: const UsersScreen(),
        ),
        (
          label: 'Cá nhân',
          icon: Icons.person_outline_rounded,
          selected: Icons.person_rounded,
          page: const AccountScreen(),
        ),
      ];
    }
    if (user.isReviewer) {
      if (!user.canReviewContent && !user.canEditContent) {
        return [
          (
            label: 'Tổng quan',
            icon: Icons.grid_view_outlined,
            selected: Icons.grid_view_rounded,
            page: const ReviewerHomeScreen(),
          ),
          (
            label: 'Cá nhân',
            icon: Icons.person_outline_rounded,
            selected: Icons.person_rounded,
            page: const AccountScreen(),
          ),
        ];
      }
      final moderationIdx = user.canReviewContent ? 1 : null;
      final complaintsIdx = user.canHandleComplaints
          ? (moderationIdx != null ? 2 : 1)
          : null;
      final gapsIdx = (!user.canReviewContent && user.canEditContent)
          ? (complaintsIdx != null ? complaintsIdx + 1 : 1)
          : null;
      return [
        (
          label: 'Tổng quan',
          icon: Icons.grid_view_outlined,
          selected: Icons.grid_view_rounded,
          page: ReviewerHomeScreen(
            onOpenModeration: moderationIdx != null
                ? () => _go(moderationIdx)
                : null,
            onOpenComplaints: complaintsIdx != null
                ? () => _go(complaintsIdx)
                : null,
            onOpenGaps: gapsIdx != null ? () => _go(gapsIdx) : null,
          ),
        ),
        if (user.canReviewContent)
          (
            label: 'Chờ duyệt',
            icon: Icons.fact_check_outlined,
            selected: Icons.fact_check_rounded,
            page: const ModerationScreen(),
          ),
        if (user.canHandleComplaints)
          (
            label: 'Khiếu nại',
            icon: Icons.report_outlined,
            selected: Icons.report_rounded,
            page: const ComplaintsScreen(),
          ),
        if (!user.canReviewContent && user.canEditContent)
          (
            label: 'Định luật',
            icon: Icons.functions_rounded,
            selected: Icons.functions_rounded,
            page: const ReviewerLawGapsScreen(embedded: true),
          ),
        (
          label: 'Thêm',
          icon: Icons.more_horiz_rounded,
          selected: Icons.more_horiz_rounded,
          page: const ReviewerMoreScreen(),
        ),
      ];
    }
    if (user.isManager) {
      return [
        (
          label: 'Tổng quan',
          icon: Icons.grid_view_outlined,
          selected: Icons.grid_view_rounded,
          page: OpsOverviewScreen(
            onOpenSupport: () => _go(2),
            onOpenSchools: () => _go(1),
          ),
        ),
        (
          label: 'Trường',
          icon: Icons.apartment_outlined,
          selected: Icons.apartment_rounded,
          page: const SchoolsScreen(),
        ),
        (
          label: 'Hỗ trợ',
          icon: Icons.support_agent_outlined,
          selected: Icons.support_agent_rounded,
          page: const ManagerSupportScreen(),
        ),
        (
          label: 'Thêm',
          icon: Icons.more_horiz_rounded,
          selected: Icons.more_horiz_rounded,
          page: const ManagerMoreScreen(),
        ),
      ];
    }
    if (user.isSchool) {
      return [
        (
          label: 'Tổng quan',
          icon: Icons.grid_view_outlined,
          selected: Icons.grid_view_rounded,
          page: SchoolOverviewScreen(onOpenClasses: () => _go(1)),
        ),
        (
          label: 'Lớp học',
          icon: Icons.class_outlined,
          selected: Icons.class_rounded,
          page: const SchoolClassesScreen(),
        ),
        (
          label: 'Tài khoản',
          icon: Icons.people_alt_outlined,
          selected: Icons.people_alt_rounded,
          page: UsersScreen(schoolId: user.schoolId),
        ),
        (
          label: 'Thêm',
          icon: Icons.more_horiz_rounded,
          selected: Icons.more_horiz_rounded,
          page: const SchoolMoreScreen(),
        ),
      ];
    }
    if (user.isDepartmentHeadOnly) {
      return [
        (
          label: 'Tổ bộ môn',
          icon: Icons.groups_2_outlined,
          selected: Icons.groups_2_rounded,
          page: const TeacherDepartmentScreen(embedded: true),
        ),
        (
          label: 'Thư viện',
          icon: Icons.science_outlined,
          selected: Icons.science_rounded,
          page: const LibraryScreen(),
        ),
        (
          label: 'Cá nhân',
          icon: Icons.person_outline_rounded,
          selected: Icons.person_rounded,
          page: const AccountScreen(),
        ),
      ];
    }
    if (user.isTeacher) {
      return [
        (
          label: 'Tổng quan',
          icon: Icons.grid_view_outlined,
          selected: Icons.grid_view_rounded,
          page: TeacherOverviewScreen(
            onOpenClasses: () => _go(1),
            onOpenLab: () => _go(2),
          ),
        ),
        (
          label: 'Lớp học',
          icon: Icons.groups_outlined,
          selected: Icons.groups_rounded,
          page: const TeacherClassesScreen(),
        ),
        (
          label: 'Mô phỏng',
          icon: Icons.science_outlined,
          selected: Icons.science_rounded,
          page: const TeacherLabScreen(),
        ),
        (
          label: 'Thêm',
          icon: Icons.more_horiz_rounded,
          selected: Icons.more_horiz_rounded,
          page: TeacherMoreScreen(onOpenClasses: () => _go(1)),
        ),
      ];
    }
    return [
      (
        label: 'Tổng quan',
        icon: Icons.grid_view_outlined,
        selected: Icons.grid_view_rounded,
        page: StudentOverviewScreen(onOpenAssignments: () => _go(1)),
      ),
      (
        label: 'Bài tập',
        icon: Icons.assignment_outlined,
        selected: Icons.assignment_rounded,
        page: const StudentAssignmentsScreen(),
      ),
      (
        label: 'Cộng đồng',
        icon: Icons.science_outlined,
        selected: Icons.science_rounded,
        page: const LibraryScreen(),
      ),
      (
        label: 'Cá nhân',
        icon: Icons.person_outline_rounded,
        selected: Icons.person_rounded,
        page: const AccountScreen(),
      ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final tabs = _tabs();
    if (tabs.length < 2) return const Scaffold();
    final index = _tab.clamp(0, tabs.length - 1);
    final user = SessionScope.of(context).user;
    final startsOn = user?.planStartsOn;
    final planEnded = user != null && (startsOn != null || (user.isSchool && user.billingRequired));
    return Scaffold(
      body: Column(
        children: [
          if (planEnded) _PlanEnded(startsOn: startsOn),
          Expanded(
            // the context inside the scaffold: the outer one would count the keyboard a second time
            child: Builder(
              builder: (context) => MediaQuery.removePadding(
                context: context,
                removeTop: planEnded,
                child: IndexedStack(
                  index: index,
                  children: [
                    for (var i = 0; i < tabs.length; i++)
                      _visited.contains(i)
                          ? KeyedSubtree(key: ValueKey('tab-$i'), child: tabs[i].page)
                          : const SizedBox.shrink(),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: index,
        onDestinationSelected: _go,
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        destinations: [
          for (final t in tabs)
            NavigationDestination(
              icon: Icon(t.icon),
              selectedIcon: Icon(t.selected),
              label: t.label,
            ),
        ],
      ),
    );
  }
}

/// Above every tab of the school's account for as long as it has no plan in force.
class _PlanEnded extends StatelessWidget {
  const _PlanEnded({this.startsOn});

  /// Set while the plan is still to begin; without it the plan has ended.
  final DateTime? startsOn;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Material(
      color: p.warningSoft,
      child: SafeArea(
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 6, 8, 6),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  startsOn == null
                      ? 'Gói của trường đã hết hiệu lực nên hiện chỉ xem được.'
                      : 'Gói của trường bắt đầu từ ngày ${formatDate(startsOn)}. Trước ngày đó chỉ xem được.',
                  style: TextStyle(color: p.ink, fontSize: 13, height: 1.4),
                ),
              ),
              if (startsOn == null)
                TextButton(
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(builder: (_) => const SchoolBillingScreen()),
                  ),
                  child: const Text('Gia hạn'),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
