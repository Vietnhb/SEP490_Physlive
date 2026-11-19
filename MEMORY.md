# SYSTEM & PROJECT MEMORY (MEMORY.MD)
> **Tài liệu bộ nhớ dài hạn – Phiên bản sau Review 2 (Đặt tại Workspace Duy Nhất `F:\Fcak\Code_final\SEP490_Physlive`)**  
> *Cập nhật lần cuối:* 2026-11-19 | *Mục tiêu tiếp theo:* Hoàn thiện App Mobile, chỉnh sửa theo Feedback Review 2, Deploy & Report 6 cho **Hội đồng v1.1 (30/11 – 12/12/2026)**

---

## 1. WORKSPACE DUY NHẤT, REPOSITORY & TECH STACK HIỆN TẠI

- **Quy tắc Workspace Tuyệt đối:** Toàn bộ công việc code, test, sửa file, tài liệu báo cáo và ghi nhớ từ giờ thực hiện **DUY NHẤT** tại `F:\Fcak\Code_final\SEP490_Physlive`. **Ngừng sử dụng `f:\Fcak\Mẫu\preview`.**
- **Dự án:** `PhysLive` – Nền tảng Hỗ trợ Giáo viên Vật lý THPT với Kiểm định Định luật Tự động & Hỗ trợ từ AI (Capstone `FA26SE309` | Lớp `GFA26SE173` | GVHD: ThS. Nguyễn Tấn Phúc).
- **Repository & Nhánh làm việc:**
  - Remote: `https://github.com/Vietnhb/SEP490_Physlive.git`
  - Nhánh làm việc của HungNT: `hungnt/review2-prep` (đã merge đầy đủ code mới nhất từ `origin/main` đến commit `691fd2d` ngày 19/11/2026). **Quy tắc Git:** Tuyệt đối không push thẳng vào `main`.
- **Tech Stack đã xác minh trong mã nguồn:**
  - **Backend (`backend/`):** Java 21, Spring Boot 3.3.4 runtime, Spring Security Stateless JWT & RBAC, Hibernate/JPA, PostgreSQL Driver, Flyway Migrations (**V1 – V58**), Adaptive RK4 Numerical Solver + Law-Catalogue Verification, VNPAY IPN (`HmacSHA512`), `Testcontainers 1.21.4`, `JaCoCo 0.8.13`. Port: `8080`.
  - **Web Frontend (`react-client/`):** React 19.2, TypeScript 5.9, Vite 7.2, TailwindCSS v4, Radix UI Themes, `@tanstack/react-query`, Zustand, Pixi.js v8, KaTeX, Playwright 1.64.1. Port: `5173`.
  - **Mobile App (`mobile-app/`):** Flutter `3.41.9` / Dart `>=3.11.0`, Android SDK 36+, `physlive_mobile v2.0.0+2`. Các điều khiển & form dùng Flutter native; sân khấu mô phỏng chạy offline `assets/player/player.html` (build từ `react-client/scripts/build-mobile-player.mjs`) trong WebView sandbox, backend tính trước timeline vật lý.
  - **Database & Infra:** Supabase PostgreSQL (Transaction Pooler), Row-Level Security (RLS), Docker (`backend/Dockerfile`, `react-client/Dockerfile` chạy user `non-root`), GitHub Actions CI (`.github/workflows/ci.yml`).

---

## 2. MA TRẬN ACTORS, TÀI KHOẢN TEST & PHẠM VI WEB / MOBILE

| Actor / Role | Phạm vi | Test Email | Password | Permissions / Phân quyền | Nền tảng sử dụng |
| :--- | :---: | :--- | :---: | :--- | :--- |
| **`GUEST`** | Public | - | - | Xem trang giới thiệu, `/community`, đăng ký trường | Web (`/`, `/community`) |
| **`ADMIN`** | System | `admin@gmail.com` | `12345678` | Quản lý (tạo/sửa/khóa/reset) tài khoản `MANAGER`, xem directory toàn sàn (View-only user khác), giải quyết kháng cáo của `MANAGER` | Web (`/admin`, `/admin/users`); Mobile hiển thị `WebOnlyScreen` |
| **`MANAGER`** | System | `manager@gmail.com` | `123456789` | Vận hành B2B (trường, gói cước, thanh toán VNPAY, chương trình học, kiểm định, hỗ trợ `FEEDBACK`/`MESSAGE`, kháng cáo `SYSTEM` scope) | Web (`/manager/**`) + Mobile (`ManagerOverviewScreen`, `ManagerSupportScreen`, `AccountScreen`) |
| **`REVIEWER`** | System | `review@gmail.com` | `12345678` | `CONTENT_EDIT`, `CONTENT_REVIEW`: duyệt mô phỏng cộng đồng, xử lý trực tiếp báo lỗi mô phỏng (`COMPLAINT`), quản lý law catalogue/gaps/benchmarks | Web (`/reviewer/**`); Mobile hiển thị `WebOnlyScreen` |
| **`SCHOOL`** | School | `school@gmail.com` | `12345678` | Quản trị trường (GV/HS, import CSV, lớp học, báo cáo, billing VNPAY, kháng cáo `SCHOOL` scope) | Web (`/school/**`) + Mobile (`SchoolOverviewScreen`, `AccountScreen`) |
| **`STAFF`** | School | `teacher@gmail.com` | `12345678` | `TEACH` (giáo viên dạy: soạn mô phỏng, thư viện, giao bài, chấm/reopen bài) &/hoặc `DEPARTMENT_HEAD_PHYSICS` (tổ trưởng tổ Lý: duyệt bài nội bộ, theo dõi lớp) | Web (`/lab`, `/workspace`, `/assignments`) + Mobile (`TeacherAssignmentsScreen`, `LibraryScreen`) |
| **`STUDENT`** | School | `student@gmail.com` | `12345678` | Làm bài tập (Predict-Observe-Explain, đo đạc, khảo sát tham số), xem thư viện trường/cộng đồng, nộp kháng cáo khi bị khóa | Web (`/student/**`) + Mobile (`StudentAssignmentsScreen`, `LibraryScreen`) |

---

## 3. KIẾN TRÚC & QUYẾT ĐỊNH NGHIỆP VỤ ĐÃ CHỐT TRONG CODE (ĐẾN 19/11/2026)

### 3.1. Phân hệ Admin & Manager (HungNT phụ trách chính)
- **Tách route & phân quyền chặt chẽ:**
  - `ADMIN` dùng `/admin` (`AdminArea.tsx`, `AdminDirectory.tsx`), Backend qua `AdminController` (`/api/admin/users/**`) và `AdminOperationsController` (`/api/admin/overview-counts`, `/api/admin/analytics`). `ADMIN` chỉ có quyền tạo/sửa/tạm khóa/mở khóa/đặt lại mật khẩu cho role `MANAGER`; không can thiệp dữ liệu trường hay người dùng khác.
  - `MANAGER` dùng `/manager/**` (`AdminLayout.tsx`, `OverviewView.tsx`, `UsersView.tsx`, `SchoolsView.tsx`, `PlansView.tsx`, `AdminPayments.tsx`, `SupportInbox.tsx`, `CurriculumView.tsx`, `ValidationView.tsx`). Nếu `MANAGER` truy cập `/admin`, router tự chuyển hướng sang `/manager`.
- **Phân quyền Tạm khóa & Kháng cáo (`V56`, `V58` – `AdminService`, `AccountAppealService`, `AppealEvidenceController`):**
  - Tài khoản bị khóa ở chế độ `SUSPENDED_READ_ONLY` vẫn đăng nhập/xem dữ liệu và gửi kháng cáo kèm minh chứng ảnh riêng tư (`/api/appeals`, `AccountAppealEvidence`), mọi thao tác ghi bị chặn bởi `AccountCapabilityInterceptor` / `SuspendedPortalFilter`.
  - Tách biệt thẩm quyền khóa (`suspensionScope`): `SCHOOL` không thể mở khóa tài khoản bị khóa ở cấp `SYSTEM`; ngược lại `MANAGER` không thể mở khóa tài khoản do `SCHOOL` khóa. Kháng cáo của `MANAGER` do `ADMIN` xử lý.
- **Luồng Hỗ trợ & Báo lỗi Mô phỏng (`SupportController`, `SupportService` – cập nhật 19/11):**
  - Giáo viên (`TEACH`) gửi báo lỗi mô phỏng (`SupportKind.COMPLAINT`) $\rightarrow$ chuyển **trực tiếp** tới `REVIEWER` (`/api/support/complaints/review`, `ReviewerComplaintsPage`).
  - `MANAGER` xử lý các yêu cầu hỗ trợ chung (`FEEDBACK`, `MESSAGE`) qua `/api/support/admin`; đối với `COMPLAINT`, `MANAGER` **chỉ theo dõi (read-only)** cả trên Web lẫn Mobile (`ManagerSupportScreen` tách tab `Báo lỗi` chỉ xem; endpoint `refer-reviewer` trả `403`).
- **Thuê bao B2B, VNPAY & Hạn mức AI (`SchoolPaymentService`, `AiQuotaService`, `LicenseCheckService`):**
  - VNPAY Sandbox thanh toán & IPN Webhook kiểm tra chữ ký `HmacSHA512`; đơn hàng bất thường/xung đột sĩ số chuyển trạng thái `REQUIRES_REVIEW` hiển thị badge cảnh báo cho Manager đối soát.
  - `AiQuotaService`: kiểm tra hạn mức tháng (`monthlyTokenQuota`) và ghi nhận tiêu thụ trong transaction độc lập `REQUIRES_NEW` với khóa ghi mức dòng `SELECT ... FOR UPDATE` (`findByIdForUpdate`).
  - `LicenseCheckService`: cảnh báo gia hạn trước hạn `warningDays`, chuyển chế độ Grace Mode (`isInGraceMode`) chặn quyền ghi nhưng giữ quyền đọc khi hết hạn `licenseEnd`.
- **Quản trị trên Mobile (`mobile-app`):**
  - `ManagerOverviewScreen` gọi `/admin/overview-counts`, `/support/inbox/pending-count`, `/admin/analytics`.
  - `ManagerSupportScreen` gọi `/support/admin`, trả lời/hoàn tất `FEEDBACK`/`MESSAGE`, xem read-only `COMPLAINT`.
  - `SchoolOverviewScreen` gọi `/schools/$schoolId/reports/summary`, `/auth/plans`, `/support/inbox/pending-count`.

### 3.2. Phân hệ Mô phỏng, Kiểm định Vật lý & Lớp học
- **Kiểm định Định luật (`PhysicsLawValidator` / `LawChecks.java`, `SchemaEquationRuntime.java`, `FreeModel.java`):** Dùng Adaptive RK4 + kiểm tra định luật bảo toàn/thứ nguyên SI (không dùng ngưỡng cứng `2%`, không dùng thuật ngữ `LLM` khi trình bày mà gọi là `AI / AI Support`).
- **Giao bài, Chống gian lận & Lịch sử điểm (`AssignmentService.java`, `V57`):**
  - Cá nhân hóa đề bằng PRNG seed (`assigned_parameters`).
  - Giáo viên có nút **Trả bài làm lại** (`POST /api/v1/assignments/{id}/submissions/{subId}/reopen` $\rightarrow$ `retryAllowed = true`, `GradingStatus.RETURNED`).
  - Lưu lịch sử thay đổi/bàn giao điểm trong `assignment_grade_changes` (`V57`).
- **Mobile Player & Bài tập (`mobile-app`):** Student & Teacher chạy đầy đủ luồng bài tập, chấm bài, reopen và xem/đổi tham số thư viện mô phỏng offline PixiJS.

---

## 4. FEEDBACK REVIEW 2 & KẾ HOẠCH HỘI ĐỒNG v1.1 (30/11 – 12/12/2026)

### 4.1. Toàn văn Ghi chú Feedback Review 2 (Cần xử lý trước Hội đồng v1.1)
*(Phân biệt: Ghi chú thường là của 2 giảng viên chấm Review 2; phần `[Thầy Phúc]` là góp ý highlight vàng của GVHD ThS. Nguyễn Tấn Phúc)*

1. **Danh sách Actor chuẩn hóa:**
   - Hệ thống: `admin`, `manager`, `reviewer`.
   - Phía trường: `staff/teacher` (giáo viên dạy, giáo viên role tổ trưởng tổ Lý), `student`.
   - Ngoài ra: `guest`. *(Lưu ý: làm rõ actor `school` nếu tách/gộp theo đúng giải thích với thầy Phúc).*
2. **Thứ tự điều chỉnh 4 Core Flows khi demo (F1 $\rightarrow$ F2 $\rightarrow$ F3 $\rightarrow$ F4):**
   - **F1:** Trường mua các gói (Subscription & VNPAY).
   - **F2:** Tạo mô phỏng bài học (Simulation Ingestion & RK4 Verification).
   - **F3:** Quản lý lớp học và theo dõi dạy/học (`manage class and tracking teaching/study`).
   - **F4:** Review community publishing (Duyệt xuất bản cộng đồng).
3. **Các điểm phải chỉnh sửa trong State Machine Diagrams & Logic:**
   - **F2 (Simulation Ingestion & RK4 Verification):** Chỗ chuyển state có vòng lặp tự sửa $\rightarrow$ **cần quản lý/giới hạn rõ số lần lặp** (tránh vòng lặp vô hạn).
   - **F1 (Subscription & AI State Machine):** Xem lại tình huống chuyển từ `ACTIVE` $\rightarrow$ `NEAR_EXPIRY` khi **AI token vẫn chưa sử dụng hết**, rà soát tính hợp lý khi chuyển trạng thái.
     - `[Thầy Phúc]` Phải có **thông báo & cảnh báo trước** cho trường chuẩn bị, kèm **Policy (chính sách) rõ ràng** để người dùng xem: **AI token dù xài không hết nhưng hết hạn gói tháng thì cũng reset về 0 bắt trả phí, không lưu trữ/cộng dồn token dư sang kỳ sau!**
   - **F3 (Manage class and tracking teaching/study – trước đây là F4):** Sơ đồ cũ chưa đáp ứng mục tiêu quản lý lớp và tracking việc dạy/học.
     - `[Thầy Phúc]` Tập trung **giao bài nhanh theo lớp/nhóm thay vì chọn từng cá nhân**; chỉ ghi chú kết quả dạng note chứ **hệ thống không thay thế LMS để quản lý điểm tổng kết cuối cùng trong trường**; không bắt buộc làm như một luồng quản lý dạng app trường học hoàn chỉnh.
4. **Hạng mục Bắt buộc & Lộ trình Hội đồng v1.1 (`[Thầy Phúc]`):**
   - Hoàn thiện **App Mobile** *(đang triển khai mạnh tại `mobile-app/`)* và viết **Report 6**.
   - **Tuần 11 phải xong** để Thầy Phúc review trước.
   - **Deploy** hệ thống thực tế.
   - **Chuẩn bị sẵn bộ các bài mô phỏng** mẫu chuẩn để demo mượt mà.
   - **Lịch Bảo vệ Hội đồng v1.1:** Dự kiến **30/11 đến 12/12/2026** (chờ chốt lịch chính thức với Thầy Phúc).

### 4.2. Tài liệu tham chiếu giữ lại trong `F:\Fcak\Code_final\SEP490_Physlive`
- `Report/`: Bộ `Report1` – `Report5` làm nền để cập nhật và viết **Report 6**.
- `docs/`: Chỉ giữ phần tài liệu gốc của nhóm (`README.md`, `adr/`, `curriculum/`, `physics/`, `implementation/`).
- `ROLES_FINAL.md`: Tài liệu quy chuẩn 6 role DB của nhóm.
- **Đã dọn sạch toàn bộ tệp phụ trợ cũ do HungNT tạo trước đây:** Các tệp Review 2 (`Review2/`, `Diagram/`, `Report_pre_feedback_backup/`, `Feedback/`, `SLIDE_REVIEW2_OFFICIAL.md`, `PLAN.md`, `PlanHung.md`, `B2B&token.md`, `RULES.md`, `HUONG_DAN_LUONG_KHIEU_NAI_SUPPORT.md`), cùng các file sơ đồ/viewer/ảnh cũ đã nhúng vào Report 3–4 (`DATABASE_SCHEMA_VIEWER_VI.html`, `database_data_vi.js`, `benchmark_pipeline.mmd`, `class_diagram.mmd`, `class_diagram_standard_uml.xml`, `core_erd.mmd`, `sd_02_sequence.mmd`, `docs/srs_screenshots/`). Toàn bộ mã nguồn và tài liệu của team không bị đụng chạm.
