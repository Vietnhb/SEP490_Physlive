# PhysLive — Kho Tài Nguyên Sửa Report 1–7 & Diagram (`1ad1c06`)

> Nguồn đồng bộ từ `origin/main` (`1ad1c06`, 01/12/2026) — lưu trực tiếp trong workspace dự án để thuận tiện tra cứu và nhúng vào Report 1–7.

## Cấu trúc thư mục
- [`web_screenshots/`](./web_screenshots/): **42** ảnh chụp màn hình Web live (`01_landing.png` .. `42_admin_directory.png`) + [`_capture_manifest.json`](./web_screenshots/_capture_manifest.json)
- [`mobile_screenshots/`](./mobile_screenshots/): **23** ảnh chụp ứng dụng Android Mobile live trên `emulator-5554` (`M01`..`M06`, `M08`..`M24` trong `62` lớp Dart screen/shell; đã gỡ màn hình cấu hình máy chủ nội bộ theo `a3a5021`)
- [`Drawio/`](./Drawio/): Bộ sơ đồ nguồn `.drawio`, các ảnh xuất `Diagram-*.drawio.png`, `Use case.drawio.png`, `Tree Diagram.jpg` và [`dbdiagram.io.png`](./Drawio/dbdiagram.io.png) (`47` bảng Flyway `V1–V67`)
- [`diagrams_v2/`](./diagrams_v2/): **23** sơ đồ chuẩn hóa PNG độ phân giải cao (`D01` .. `D23`)
- [`diagrams_23_mermaid_drawio.md`](./diagrams_23_mermaid_drawio.md): Mã Mermaid đầy đủ của cả 23 sơ đồ để nhập vào Draw.io (`Arrange -> Insert -> Advanced -> Mermaid...`)
- [`step1_test_results.txt`](./step1_test_results.txt): Nhật ký chạy kiểm thử thực tế Backend / Web / Mobile qua các mốc (`3e8bdec`, `44fe063`, `329fc5e`)

## 1. Ảnh chụp Web App (42 màn hình)

| # | Role | Route | Heading | File |
|---|---|---|---|---|
| 01 | `guest` | `/` | Vật lý,Vật lý,nhìn thấy được.nhìn thấy được. | [01_landing.png](./web_screenshots/01_landing.png) |
| 02 | `guest` | `/community` | Kho cộng đồngKho cộng đồng | [02_community_public.png](./web_screenshots/02_community_public.png) |
| 03 | `guest` | `/login` | Thay một thông số,Thay một thông số, thấy ngay kết quả.thấy ngay kết quả. | [03_login.png](./web_screenshots/03_login.png) |
| 04 | `guest` | `/signup` | Bắt đầu cùng PhysLive | [04_signup.png](./web_screenshots/04_signup.png) |
| 05 | `guest` | `/about` | Phòng thí nghiệmPhòng thí nghiệm Vật lý trên trình duyệt.Vật lý trên trình duyệt. | [05_about.png](./web_screenshots/05_about.png) |
| 06 | `teacher` | `/teacher` | Chào buổi tối, Teacher | [06_teacher_dashboard.png](./web_screenshots/06_teacher_dashboard.png) |
| 07 | `teacher` | `/workspace` | Mô phỏng | [07_problem_studio.png](./web_screenshots/07_problem_studio.png) |
| 08 | `teacher` | `/lab/classes` | Lớp phụ trách | [08_teacher_classes.png](./web_screenshots/08_teacher_classes.png) |
| 09 | `teacher` | `/lab/reports` | Báo cáo kết quả | [09_teacher_class_report.png](./web_screenshots/09_teacher_class_report.png) |
| 10 | `teacher` | `/assignments/workspace` | Giao bài | [10_assignment_workspace.png](./web_screenshots/10_assignment_workspace.png) |
| 11 | `teacher` | `/lab/library` | Mô phỏng của tôi | [11_teacher_library.png](./web_screenshots/11_teacher_library.png) |
| 12 | `teacher` | `/lab/complaints` | Khiếu nại đã gửi | [12_teacher_complaints.png](./web_screenshots/12_teacher_complaints.png) |
| 13 | `teacher` | `/profile` | Teacher | [13_profile.png](./web_screenshots/13_profile.png) |
| 14 | `teacher` | `/support` | Hỗ trợ & khiếu nại của tôi | [14_user_support.png](./web_screenshots/14_user_support.png) |
| 15 | `teacher` | `/department` | Quản lý chuyên môn | [15_department_hod.png](./web_screenshots/15_department_hod.png) |
| 16 | `student` | `/student` | Tổng quan | [16_student_home.png](./web_screenshots/16_student_home.png) |
| 17 | `student` | `/student/assignments` | Bài tập được giao | [17_student_assignments.png](./web_screenshots/17_student_assignments.png) |
| 18 | `student` | `/student/community` | Kho cộng đồng | [18_student_community.png](./web_screenshots/18_student_community.png) |
| 19 | `school` | `/school` | Tổng quan | [19_school_dashboard.png](./web_screenshots/19_school_dashboard.png) |
| 20 | `school` | `/school/users` | Tài khoản | [20_school_users.png](./web_screenshots/20_school_users.png) |
| 21 | `school` | `/school/classes` | Lớp học | [21_school_classes.png](./web_screenshots/21_school_classes.png) |
| 22 | `school` | `/school/import` | Nhập dữ liệu | [22_school_import.png](./web_screenshots/22_school_import.png) |
| 23 | `school` | `/school/reports` | Báo cáo | [23_school_reports.png](./web_screenshots/23_school_reports.png) |
| 24 | `school` | `/school/billing` | Mua & gia hạn gói | [24_school_billing.png](./web_screenshots/24_school_billing.png) |
| 25 | `school` | `/school/appeals` | Yêu cầu mở khóa | [25_school_appeals.png](./web_screenshots/25_school_appeals.png) |
| 26 | `reviewer` | `/reviewer` | Việc cần làm | [26_reviewer_overview.png](./web_screenshots/26_reviewer_overview.png) |
| 27 | `reviewer` | `/reviewer/moderation` | Kiểm duyệt mô phỏng | [27_reviewer_moderation.png](./web_screenshots/27_reviewer_moderation.png) |
| 28 | `reviewer` | `/reviewer/topics` | Chủ đề vật lý | [28_reviewer_topics.png](./web_screenshots/28_reviewer_topics.png) |
| 29 | `reviewer` | `/reviewer/gaps` | Định luật cần rà soát | [29_reviewer_gaps.png](./web_screenshots/29_reviewer_gaps.png) |
| 30 | `reviewer` | `/reviewer/complaints` | Khiếu nại mô phỏng | [30_reviewer_complaints.png](./web_screenshots/30_reviewer_complaints.png) |
| 31 | `manager` | `/manager` | Tổng quan | [31_manager_overview.png](./web_screenshots/31_manager_overview.png) |
| 32 | `manager` | `/manager/schools` | Trường học | [32_manager_schools.png](./web_screenshots/32_manager_schools.png) |
| 33 | `manager` | `/manager/plans` | Gói dịch vụ | [33_manager_plans.png](./web_screenshots/33_manager_plans.png) |
| 34 | `manager` | `/manager/payments` | Thanh toán | [34_manager_payments.png](./web_screenshots/34_manager_payments.png) |
| 35 | `manager` | `/manager/customer-usage` | Sử dụng khách hàng | [35_manager_customer_usage.png](./web_screenshots/35_manager_customer_usage.png) |
| 36 | `manager` | `/manager/emails` | Nhật ký email tự động | [36_manager_email_inbox.png](./web_screenshots/36_manager_email_inbox.png) |
| 37 | `manager` | `/manager/users` | Quản lý người dùng | [37_manager_users.png](./web_screenshots/37_manager_users.png) |
| 38 | `manager` | `/manager/curriculum` | Chương trình học | [38_manager_curriculum.png](./web_screenshots/38_manager_curriculum.png) |
| 39 | `manager` | `/manager/validation` | Kiểm định mô phỏng | [39_manager_validation.png](./web_screenshots/39_manager_validation.png) |
| 40 | `manager` | `/manager/support` | Yêu cầu hỗ trợ | [40_manager_support.png](./web_screenshots/40_manager_support.png) |
| 41 | `admin` | `/admin` | Tổng quan | [41_admin_overview.png](./web_screenshots/41_admin_overview.png) |
| 42 | `admin` | `/admin/users` | Tài khoản người dùng | [42_admin_directory.png](./web_screenshots/42_admin_directory.png) |

## 2. Ảnh chụp Mobile App Android (23 màn hình — `1ad1c06`, đã gỡ `M07_server_config.png`)

| # | File | Preview |
|---|---|---|
| 01 | `M01_student_assignments.png` | [M01_student_assignments.png](./mobile_screenshots/M01_student_assignments.png) |
| 02 | `M02_student_assignment_detail.png` | [M02_student_assignment_detail.png](./mobile_screenshots/M02_student_assignment_detail.png) |
| 03 | `M03_student_library.png` | [M03_student_library.png](./mobile_screenshots/M03_student_library.png) |
| 04 | `M04_student_simulation_player.png` | [M04_student_simulation_player.png](./mobile_screenshots/M04_student_simulation_player.png) |
| 05 | `M05_student_account.png` | [M05_student_account.png](./mobile_screenshots/M05_student_account.png) |
| 06 | `M06_login.png` | [M06_login.png](./mobile_screenshots/M06_login.png) |
| 08 | `M08_teacher_assignments.png` | [M08_teacher_assignments.png](./mobile_screenshots/M08_teacher_assignments.png) |
| 09 | `M09_teacher_assignment_detail.png` | [M09_teacher_assignment_detail.png](./mobile_screenshots/M09_teacher_assignment_detail.png) |
| 10 | `M10_teacher_library.png` | [M10_teacher_library.png](./mobile_screenshots/M10_teacher_library.png) |
| 11 | `M11_school_overview.png` | [M11_school_overview.png](./mobile_screenshots/M11_school_overview.png) |
| 12 | `M12_manager_overview.png` | [M12_manager_overview.png](./mobile_screenshots/M12_manager_overview.png) |
| 13 | `M13_manager_support.png` | [M13_manager_support.png](./mobile_screenshots/M13_manager_support.png) |
| 14 | `M14_reviewer_overview.png` | [M14_reviewer_overview.png](./mobile_screenshots/M14_reviewer_overview.png) |
| 15 | `M15_admin_overview.png` | [M15_admin_overview.png](./mobile_screenshots/M15_admin_overview.png) |
| 16 | `M16_student_overview.png` | [M16_student_overview.png](./mobile_screenshots/M16_student_overview.png) |
| 17 | `M17_public_landing.png` | [M17_public_landing.png](./mobile_screenshots/M17_public_landing.png) |
| 18 | `M18_public_community.png` | [M18_public_community.png](./mobile_screenshots/M18_public_community.png) |
| 19 | `M19_teacher_lab.png` | [M19_teacher_lab.png](./mobile_screenshots/M19_teacher_lab.png) |
| 20 | `M20_teacher_reports.png` | [M20_teacher_reports.png](./mobile_screenshots/M20_teacher_reports.png) |
| 21 | `M21_school_classes.png` | [M21_school_classes.png](./mobile_screenshots/M21_school_classes.png) |
| 22 | `M22_reviewer_moderation.png` | [M22_reviewer_moderation.png](./mobile_screenshots/M22_reviewer_moderation.png) |
| 23 | `M23_reviewer_complaints.png` | [M23_reviewer_complaints.png](./mobile_screenshots/M23_reviewer_complaints.png) |
| 24 | `M24_admin_users.png` | [M24_admin_users.png](./mobile_screenshots/M24_admin_users.png) |

## 3. Sơ đồ kiến trúc & thiết kế (23 diagrams v2)

| # | File | Preview |
|---|---|---|
| 01 | `D01_R1_function_tree.png` | [D01_R1_function_tree.png](./diagrams_v2/D01_R1_function_tree.png) |
| 02 | `D02_R2_agile_process.png` | [D02_R2_agile_process.png](./diagrams_v2/D02_R2_agile_process.png) |
| 03 | `D03_R3_context_diagram.png` | [D03_R3_context_diagram.png](./diagrams_v2/D03_R3_context_diagram.png) |
| 04 | `D04_R3_usecase_diagram.png` | [D04_R3_usecase_diagram.png](./diagrams_v2/D04_R3_usecase_diagram.png) |
| 05 | `D05_R3_screen_flow.png` | [D05_R3_screen_flow.png](./diagrams_v2/D05_R3_screen_flow.png) |
| 06 | `D06_R3_flow_f1_billing.png` | [D06_R3_flow_f1_billing.png](./diagrams_v2/D06_R3_flow_f1_billing.png) |
| 07 | `D07_R3_flow_f2_simulation.png` | [D07_R3_flow_f2_simulation.png](./diagrams_v2/D07_R3_flow_f2_simulation.png) |
| 08 | `D08_R3_flow_f3_classroom.png` | [D08_R3_flow_f3_classroom.png](./diagrams_v2/D08_R3_flow_f3_classroom.png) |
| 09 | `D09_R4_system_architecture.png` | [D09_R4_system_architecture.png](./diagrams_v2/D09_R4_system_architecture.png) |
| 10 | `D10_R4_pkg_frontend_mobile.png` | [D10_R4_pkg_frontend_mobile.png](./diagrams_v2/D10_R4_pkg_frontend_mobile.png) |
| 11 | `D11_R4_pkg_backend_edge.png` | [D11_R4_pkg_backend_edge.png](./diagrams_v2/D11_R4_pkg_backend_edge.png) |
| 12 | `D12_R34_erd_core.png` | [D12_R34_erd_core.png](./diagrams_v2/D12_R34_erd_core.png) |
| 13 | `D13_R4_cd1_simulation.png` | [D13_R4_cd1_simulation.png](./diagrams_v2/D13_R4_cd1_simulation.png) |
| 14 | `D14_R4_cd2_classroom.png` | [D14_R4_cd2_classroom.png](./diagrams_v2/D14_R4_cd2_classroom.png) |
| 15 | `D15_R4_cd3_governance.png` | [D15_R4_cd3_governance.png](./diagrams_v2/D15_R4_cd3_governance.png) |
| 16 | `D16_R4_sd01_ingestion.png` | [D16_R4_sd01_ingestion.png](./diagrams_v2/D16_R4_sd01_ingestion.png) |
| 17 | `D17_R4_sd02_rk4_repair.png` | [D17_R4_sd02_rk4_repair.png](./diagrams_v2/D17_R4_sd02_rk4_repair.png) |
| 18 | `D18_R4_sd03_assignment.png` | [D18_R4_sd03_assignment.png](./diagrams_v2/D18_R4_sd03_assignment.png) |
| 19 | `D19_R4_sd04_poe_grading.png` | [D19_R4_sd04_poe_grading.png](./diagrams_v2/D19_R4_sd04_poe_grading.png) |
| 20 | `D20_R4_sd05_moderation.png` | [D20_R4_sd05_moderation.png](./diagrams_v2/D20_R4_sd05_moderation.png) |
| 21 | `D21_R4_sd06_export_appeal.png` | [D21_R4_sd06_export_appeal.png](./diagrams_v2/D21_R4_sd06_export_appeal.png) |
| 22 | `D22_R4_sd07_vnpay_quota.png` | [D22_R4_sd07_vnpay_quota.png](./diagrams_v2/D22_R4_sd07_vnpay_quota.png) |
| 23 | `D23_R4_sd08_customer_email.png` | [D23_R4_sd08_customer_email.png](./diagrams_v2/D23_R4_sd08_customer_email.png) |
