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
| **`REVIEWER`** | System | `review@gmail.com` | `12345678` | `CONTENT_EDIT`, `CONTENT_REVIEW`: kiểm duyệt nội dung cộng đồng (`PUBLIC`) về thuần phong mỹ tục, chuẩn mực ngôn từ/hình ảnh trước khi công khai lên `/community` (**không** phải chuyên gia học thuật Vật lý), kèm rà soát schema kỹ thuật, law gaps & xử lý ticket `COMPLAINT` | Web (`/reviewer/**`); Mobile hiển thị `WebOnlyScreen` |
| **`SCHOOL`** | School | `school@gmail.com` | `12345678` | Quản trị trường (GV/HS, import CSV, lớp học, báo cáo, billing VNPAY, kháng cáo `SCHOOL` scope) | Web (`/school/**`) + Mobile (`SchoolOverviewScreen`, `AccountScreen`) |
| **`STAFF`** | School | `teacher@gmail.com` | `12345678` | `TEACH` (giáo viên dạy: soạn mô phỏng, thư viện, giao bài, ghi chú/reopen bài) &/hoặc `DEPARTMENT_HEAD_PHYSICS` (**Tổ trưởng / Trưởng môn Vật lý trong trường**: phân công lớp & **duyệt chuyên môn học thuật Vật lý** cho mô phỏng nội bộ mức `SCHOOL`) | Web (`/lab`, `/workspace`, `/assignments`, `/department`) + Mobile (`TeacherAssignmentsScreen`, `LibraryScreen`) |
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
- `Phiếu đăng ký/FA26SE309_v1.2.docx`: Phiếu đăng ký Capstone gốc (lịch sử tới v2.0 ngày 18/10/2026) — thông tin GVHD (ThS. Nguyễn Tấn Phúc, `PhucNT@fe.edu.vn`) và 4 thành viên:
  1. Nguyễn Hoàng Bảo Việt (`SE183457` – Leader, `Vietnhbse183457@fpt.edu.vn`)
  2. Trần Bảo Minh (`SE184103` – Member, `MinhTBSE184103@fpt.edu.vn`)
  3. Nguyễn Thế Hùng (`SE183807` – Member, `HungNTSE183807@fpt.edu.vn`)
  4. Võ Trần Tuấn Kiệt (`SE182808` – Member, `KietVTTSE182808@fpt.edu.vn`)
  - Định nghĩa 4 phần lõi (Problem Understanding Engine, Simulation & Verification Core với 4 nhãn `Verified` / `Partly verified` / `Illustrative` / `Flagged`, Interactive Classroom Player tách Model–View theo PhET, Clarification & Reviewer Queue) và 3 câu hỏi nghiên cứu (RQ1: phát hiện lỗi bằng mutation analysis so với 3 baseline; RQ2: tỷ lệ bao phủ kiểm định & role disambiguation; RQ3: so sánh độ trễ/độ chính xác giữa các model).
- `Report/`: Bộ `Report1` – `Report7` (`.docx` + `Report3_Project Tracking.xlsx`, `Report5_Test Report.xlsx`, `Report5_Unit Test.xls`).
- `docs/`: Chỉ giữ phần tài liệu gốc của nhóm (`README.md`, `adr/`, `curriculum/`, `physics/`, `implementation/`).
- `ROLES_FINAL.md`: Tài liệu quy chuẩn 6 role DB (`ADMIN`, `MANAGER`, `REVIEWER`, `SCHOOL`, `STAFF`, `STUDENT`) + bảng `permissions`/`user_permissions` (`TEACH`, `DEPARTMENT_HEAD_PHYSICS`, `CONTENT_EDIT`, `CONTENT_REVIEW`).
- **Đã dọn sạch toàn bộ tệp phụ trợ cũ do HungNT tạo trước đây:** Các tệp Review 2 (`Review2/`, `Diagram/`, `Report_pre_feedback_backup/`, `Feedback/`, `SLIDE_REVIEW2_OFFICIAL.md`, `PLAN.md`, `PlanHung.md`, `B2B&token.md`, `RULES.md`, `HUONG_DAN_LUONG_KHIEU_NAI_SUPPORT.md`), cùng các file sơ đồ/viewer/ảnh cũ đã nhúng vào Report 3–4 (`DATABASE_SCHEMA_VIEWER_VI.html`, `database_data_vi.js`, `benchmark_pipeline.mmd`, `class_diagram.mmd`, `class_diagram_standard_uml.xml`, `core_erd.mmd`, `sd_02_sequence.mmd`, `docs/srs_screenshots/`). Toàn bộ mã nguồn và tài liệu của team không bị đụng chạm.

---

## 5. KẾT QUẢ RÀ SOÁT REPORTS 1–5 VS MÃ NGUỒN & TRẠNG THÁI REPORT 6 (19/11/2026)

### 5.1. Các điểm lệch cần lưu ý giữa `Report 1–5` / `Phiếu đăng ký` và Mã nguồn thực tế
| Hạng mục | Ghi nhận trong Report 1–5 / Phiếu ĐK | Thực tế đã xác minh trong Mã nguồn (19/11/2026) |
| :--- | :--- | :--- |
| **Role DB & Persona** | Report 3/4 ghi bảng `roles` gồm 7 role (gộp cả `GUEST`); Report 5 mục 5.3 ghi nhầm persona có `Parent`. | DB có đúng **6 role cố định** (`ROLES_FINAL.md`: `ADMIN`, `MANAGER`, `REVIEWER`, `SCHOOL`, `STAFF`, `STUDENT`); `GUEST` là khách chưa đăng nhập; không có `Parent`. `STAFF`/`REVIEWER` dùng bảng `user_permissions`. |
| **Mobile App** | Phiếu ĐK (mục 4), Report 1 (`LI-05`), Report 5 (`1.2`) ghi Mobile App là *Out of Scope*. | Đã triển khai **Flutter v2.0.0+2** (`mobile-app/`, Flutter `3.41.9`, Android SDK 36+, CI build APK) cho `STUDENT`, `STAFF (TEACH)`, `SCHOOL`, `MANAGER`; `ADMIN`/`REVIEWER` hiện `WebOnlyScreen`. *(Ghi chú nhỏ: `mobile-app/README.md` dòng 3 vẫn ghi câu cũ chưa cập nhật `SCHOOL`/`MANAGER`).* |
| **Cổng thanh toán** | Report 1 (`ER-02`) & Report 5 (`FE-10`, `BUG-04`) ghi **VietQR / PayOS** (`HMAC-SHA256`); Report 3/4 ghi 3 trạng thái (`PENDING`/`PAID`/`FAILED`). | Code & Phiếu ĐK dùng **VNPAY Sandbox** (`HmacSHA512`), 5 trạng thái (`PENDING`, `PAID`, `FAILED`, `EXPIRED`, `REQUIRES_REVIEW`). |
| **Chính sách AI Token** | Report 3 mục 5.1 `BR-03` ghi *reset hàng năm*, mục 3.2 ghi trừ cứng 5 token/lần. | `AiQuotaService.java`: hạn mức theo **tháng** (`monthlyTokenQuota`), trừ token thực tế provider qua `REQUIRES_NEW` + `SELECT ... FOR UPDATE`, **reset về 0 đầu mỗi tháng (`Asia/Ho_Chi_Minh`) và không cộng dồn**. `LicenseCheckService.java`: cảnh báo trước `LICENSE_WARNING_DAYS=30` ngày, hết hạn vào Grace Mode (chỉ đọc). |
| **Giới hạn vòng lặp tự sửa (F2)** | Report 3/4 chưa nêu rõ giới hạn số lần lặp (bị góp ý ở Review 2). | `AIService.java:82` đã khóa cứng `MAX_MODEL_REPAIRS = 2` tránh vòng lặp vô hạn. |
| **Flyway, Controllers & Tests** | Report 3/4 ghi Flyway V1–V50, Report 5 ghi V51; Report 1 ghi 31 controllers / 41 unit tests; Report 5 ghi 69 unit tests & 4 file Playwright. | Thực tế (cập nhật tới `origin/main` `3e8bdec` ngày 26/11/2026): **Flyway V1–V66** (`V59` nộp muộn; `V60` 1 schema `APPROVED`/family; `V61` Reviewer claim/snapshot & audit; `V62` `account_administration_audits`; `V63–V66` `school_customer_contacts`, Resend email threads/read receipts & automatic reminders), **37 REST Controllers**, **48 file `*Test.java`** (`214` `@Test`/`@ParameterizedTest`), Supabase Edge Function `supabase/functions/customer-mail/`, `react-client/tests/server-state.test.mjs`. |
| **Routes Web & Kiến trúc Player** | Report 3 ghi route cũ (`/teacher/assignments`, `/school/dashboard`, `/manager/overview`), ghi nhầm `Matter.js`/`Pixi.js rigid-body` và copy-paste nhầm mục `3.6.1` từ `3.5.1`; Report 4 còn date bìa `Hanoi, August 2019`. | Route thực tế trong `AppRoutes.tsx`: `/workspace`, `/lab/**` (`TeacherDashboard`, `/lab/classes`, `/lab/reports`), `/assignments/workspace`, `/department`, `/student/**`, `/school/**` (kèm AI quota warning banners), `/manager/**` (`/manager/customer-usage`, `/manager/emails`, `/manager/curriculum` chỉ đọc/tìm/toggle chặn `POST`), `/reviewer/**`, `/admin/**` (`AdminOverview` M3 lọc theo kỳ), `/community`, `/signup`, `/support`, `/profile`. Kiến trúc Player: Backend giải số RK4 và cấp timeline; Client PixiJS v8 chỉ render trong Web Worker (tách Model–View). |
| **Export & Activity Types** | Report 3/4 nêu chủ yếu HTML/PDF/JSON và hoạt động POE. | `ExportController.java` hỗ trợ 5 định dạng (`json`, `csv`, `pdf`, `html` offline replay, `slides` HTML). Bài tập hỗ trợ 4 dạng hoạt động (`PREDICT_OBSERVE_EXPLAIN`, `MEASUREMENT`, `PARAMETER_INVESTIGATION`, `FREE_EXPLORATION`) + nút **Trả bài làm lại** (`reopen`), xuất CSV điểm GV & Teacher Class Report + Student Profile (`V57`). |

### 5.2. Trạng thái `Report/Report6_Software User Guides.docx` & `Report/Report7_Final Project Report.docx` (26/11/2026)
- **`Report6_Software User Guides.docx`:** Chuẩn hóa font **Arial, cỡ chữ body 11pt** (đã rà soát toàn bộ OOXML `docDefaults` & `Normal`, **0** run ngoài Arial, **20 trang**, **5,486 từ**, `149 paragraphs`, `15 tables`, `7 inline shapes`, **0 placeholder còn sót**). Đã đồng bộ hoàn toàn với `origin/main` `3e8bdec` (`V1–V66`, 37 Controllers, 48 test classes, Teacher Class Reports & Student Profile, School AI quota banners, Manager Customer Usage & Resend Email Inbox/Reminders, Admin `V62` audit & period analytics).
- **`Report7_Final Project Report.docx`:** Đã tổng hợp 6 report và chuẩn hóa toàn bộ sang font **Arial, cỡ chữ body 11pt** (**89 trang**, **17,789 từ**, `505 paragraphs`, `59 tables`, `40 inline figures`, tự động cập nhật `Table of Contents` qua Word COM, **0** run ngoài Arial, **0** bảng `< 9.5pt`). Đồng bộ 100% với `origin/main` `3e8bdec` (`37` REST Controllers, `27` nhóm bảng CSDL `V1–V66`, `48` class `*Test.java` / `214` `@Test`, `supabase/functions/customer-mail/`, Flutter `mobile-app/` v2.0.0) và `Phiếu đăng ký/FA26SE309_v1.2.docx`.

---

## 6. TIÊU CHÍ CHẤM HỘI ĐỒNG & ĐỐI CHIẾU `Mẫu hoàn chỉnh report 7` (26/11/2026)

### 6.1. Nguyên tắc bắt buộc đối với Report 7 & toàn bộ tài liệu (bổ sung chỉ đạo Master & GVHD)
- **Đủ và đúng 100% với app thực tế đang chạy (Web + Mobile Android, commit `3e8bdec`):** Mọi màn hình thực tế, luồng chức năng, bảng CSDL (`Flyway V1–V66`), REST Controller (`37`), phân quyền (6 role DB + `permissions`), kết quả kiểm thử và hướng dẫn sử dụng phải có mặt đầy đủ, không thiếu màn hình lõi, không giữ số liệu/tên gọi cũ sai lệch với mã nguồn để đạt tiêu chí chấm Hội đồng.
- **Định vị hệ thống — App HỖ TRỢ giảng dạy Vật lý THPT (KHÔNG phải app quản lý giảng dạy / LMS):** PhysLive là nền tảng hỗ trợ giáo viên giảng dạy và sinh mô phỏng vật lý tương tác (kèm kiểm định định luật theo GDPT 2018) cho trường THPT, tuyệt đối **không** định vị hay mô tả là hệ thống quản lý giảng dạy/đào tạo hay thay thế LMS.
- **Ngôn ngữ đúng chuyên ngành Software Engineering — dùng `AI Support`, tránh thuật ngữ AI chuyên ngành sâu:** Vì nhóm là Software Engineer (không chuyên nghiên cứu AI), tuyệt đối **không** dùng các từ chuyên ngành AI như `LLM`, `Large Language Model`, `LLM-as-a-Judge`, `NLP`, `Prompt Engineering`, `Embedding` (trừ tên bảng DB vật lý trong Data Dictionary kèm mô tả góc nhìn kỹ sư phần mềm), `Vector Search`, `Model Weights`, `Hallucination`, `Vision-Language Model`. Thay thế thống nhất bằng **`AI Support`**, `AI Service`, `AI API`, `Text & Image Extraction`, `Automated Parameter Parsing`.
- **Phân tách rõ vai trò duyệt nội dung (`REVIEWER` vs `DEPARTMENT_HEAD_PHYSICS`), khóa cứng BE/DB & quy tắc Mermaid (cập nhật họp Thầy Phúc 26/11/2026):**
  - **`REVIEWER` (Kiểm duyệt cộng đồng):** Không phải chuyên gia Vật lý/học thuật; chỉ kiểm duyệt nội dung trước khi `PUBLIC` lên `/community` về **thuần phong mỹ tục, chuẩn mực ngôn từ/hình ảnh và tính phù hợp cộng đồng** (cùng quản trị danh mục schema/law gap kỹ thuật & ticket `COMPLAINT`).
  - **`STAFF (DEPARTMENT_HEAD_PHYSICS)` (Tổ trưởng / Trưởng môn Vật lý trong trường):** Là người chịu trách nhiệm **duyệt chuyên môn học thuật Vật lý** của mô phỏng ở phạm vi nội bộ trường (`/department`, mức `SCHOOL`).
  - **Khóa cứng Backend & Database (`3e8bdec`):** Chỉ chờ chốt và hoàn thiện Frontend; mọi sơ đồ vẽ thêm hoặc chỉnh sửa **bắt buộc phải có mã Mermaid tương ứng** trong `Fix Report & Diagram/diagrams_23_mermaid_drawio.md` để Thầy và nhóm đối chiếu 1:1.

### 6.2. Các mục còn thiếu hoặc còn ngắn/lệch khi đối chiếu `Mẫu hoàn chỉnh report 7/Report7_Final_Project_Report.pdf` (`268` trang, `155` hình, `109` bảng, `157` ảnh nhúng)
1. **Front Matter (Report 7):** Thiếu 2 field Word tách riêng cho `List of Figures` (`TOF \c "Figure"`) và `List of Tables` (`TOF \c "Table"`) với đánh số trang từng hình/bảng như mẫu; hiện mới có tiêu đề `List of Figures & Tables` kèm đoạn tóm tắt.
2. **Report 1 (`II. Project Introduction`, `101` paras, `2` tables, `2` ảnh):** Thiếu phần phân tích từng hệ thống tham chiếu (PhET, Algodoo, GeoGebra theo cấu trúc *Actors / Main features / Pros / Cons / Relevance*) như mẫu mục `3.1–3.2`; còn giữ `ER-02 VietQR / PayOS`, `LI-05` ghi Mobile *Out of Scope*, và số liệu cũ (`31 controllers`, `41 unit tests`).
3. **Report 2 (`II. Project Management Plan`, `79` paras, `9` tables, `2` ảnh):** Chưa bổ sung các hạng mục phát sinh đến `3e8bdec` (Mobile Flutter `v2.0.0`, Resend Email Automation + Supabase `customer-mail`) vào WBS/Schedule/Tools gốc.
4. **Report 3 (`III. Software Requirement Specification`, `382` paras, `9` tables, `21` ảnh):**
   - **Thiếu ảnh chụp (mockup/live screenshot) toàn bộ màn hình thực tế:** Live app có **42 page component Web** (67 routes trong `AppRoutes.tsx`) + **15 màn hình Mobile Dart** (`mobile-app/lib/features/**`), trong khi Report 3 gốc chỉ có **14 ảnh màn hình** (`FE-01..04, 08, 10` có 2 ảnh, `FE-05, 06, 07, 09` chỉ 1 ảnh), và Report 7 mới nhúng 14 ảnh từ Report 3 — thiếu toàn bộ màn hình Login/Signup/ForcedPasswordChange/Profile, Teacher Dashboard/Classes/Reports/Complaints/AssignmentWorkspace, HOD `/department`, Student Tasks/Assignments/Community, School Dashboard/Users/Classes/Import/Reports/Billing, Manager Overview/Schools/Plans/Payments/CustomerUsage/Emails/Validation/Curriculum/Support, Reviewer Console/Topics/Gaps/Complaints, Admin Overview/Directory, và **0 ảnh chụp app Android Mobile**.
   - **Thiếu Screen Flow Diagram tổng thể** (`Figure 5: Screen Flow Diagram` ở mẫu) và mục **`5.4 Other Requirements`** tách riêng.
   - **Lệch trong file nguồn `Report3` gốc:** Còn lỗi copy-paste mục `3.6.1`, `Matter.js`, route cũ, `7 roles`, `annual token reset`, `PayOS/VietQR`.
5. **Report 4 (`IV. Software Design Description`, `117` paras, `6` tables, `13` ảnh):**
   - **Thiếu Data Dictionary chi tiết từng bảng** (mẫu có **65 bảng Data Dictionary** chi tiết từng cột `Field | Data Type | Length | Constraints | FK | Description` chiếm ~45 trang; Report 4 gốc chỉ có 1 bảng tóm tắt 20 dòng và Report 7 mới có bảng 27 nhóm dòng cho **52 bảng CSDL thực tế** từ `V1–V66`).
   - **Thiếu Class Diagram & Sequence Diagram cho các luồng mới/bổ sung:** Resend Customer Email & Reminders (`V63–V66`), Manager Customer Usage, Teacher Class Report & Student Profile, và Mobile Offline WebView Stage.
   - **File nguồn `Report4` gốc bị lệch:** Ghi nhầm `MatterEngine`, `SchoolController`, `ReviewerController`, `ProblemController`, `7 roles` và bìa `August 2019`.
6. **Report 5 (`V. Testing Documentation`, `118` paras, `9` tables, `1` ảnh):**
   - **Mục 4 & 5 trong `Report5_Test Documentation.docx` gốc chưa viết** (file gốc chỉ dừng ở `3.3 Test Milestones`, test case nằm rời ở `Report5_Test Report.xlsx` / `Report5_Unit Test.xls`).
   - Trong `Report 7`, mục **4. Test Cases** mới là bảng RTM + danh mục **48 `*Test.java`**, chưa bung bảng chi tiết từng test case (`TC-*` từ `Report5_Test Report.xlsx`) và **cần chạy lại `./mvnw test`, `npm run check`, Playwright E2E, `flutter analyze/test` trên mốc `3e8bdec`** (lần chạy pass `202` BE + `33` E2E trước đó là ở mốc `bddc177`).
7. **Report 6 (`VI. Release Package & User Guides`, `149` paras, `15` tables, `7` ảnh):** Đủ nội dung hướng dẫn quy trình (`F1–F4`, Mobile, Troubleshooting, đồng bộ `3e8bdec`), nhưng mới nhúng **6 sơ đồ quy trình vẽ lại**, **chưa có ảnh chụp màn hình thực tế từng bước (Step 1..N screenshots)** cho cả Web lẫn Android Mobile như mẫu (mẫu có `48` ảnh screenshot minh họa ở Part VI).

### 6.3. Kho tài nguyên sửa Report & kết quả Bước 1 (26/11/2026)
- **Thư mục tài nguyên lưu ngay trong workspace dự án:** `F:\Fcak\Code_final\SEP490_Physlive\Fix Report & Diagram\`
  - `README_GALLERY.md`: Bảng chỉ mục toàn bộ ảnh Web, Mobile và 23 sơ đồ để tra cứu nhanh khi nhúng vào Report 1–7.
  - `web_screenshots/`: **42 ảnh PNG** chụp live trên Web app (`01_landing.png` .. `42_admin_directory.png`) + `_capture_manifest.json` (đủ 42 page components across 67 routes).
  - `mobile_screenshots/`: **14 ảnh PNG** chụp live trên Android Emulator `emulator-5554` (`M01_student_assignments.png` .. `M14_web_only_screen.png` qua `F:\Android_SDK\platform-tools\adb.exe`).
  - `diagrams_v2/`: **23 sơ đồ PNG độ phân giải cao** (`D01_R1_function_tree.png` .. `D23_R4_sd08_customer_email.png`), đã lọc sạch thuật ngữ AI chuyên ngành sâu, `Matter.js`, `PayOS/VietQR`, `7 roles` và chuẩn hóa về `6 roles DB`, `52 bảng Flyway V1–V66`, `AI Support`.
  - `diagrams_23_mermaid_drawio.md`: Đầy đủ **23 block mã Mermaid** chuẩn để import vào Draw.io (`Arrange -> Insert -> Advanced -> Mermaid...`).
  - `step1_test_results.txt`: Nhật ký chạy kiểm thử trên commit đóng băng `3e8bdec` (chỉ để tham chiếu số liệu vào Report 5/7, **không** đụng vào code theo chỉ đạo của Leader):
    - **Backend (`./mvnw.cmd test`):** `Tests run: 258, Failures: 1, Errors: 0, Skipped: 9` (`248` pass; `9` skip cần Docker; `1` fail không chặn demo tại `AccountCapabilityInterceptorTest.editorAndModeratorRoutesUseIndependentDatabaseCapabilities:61`).
    - **Web (`react-client`):** `npm run test` (`tests/*.test.mjs`) đạt `6/6` pass; `npm run check` dừng tại `npm run check:architecture` (`features/management/components/useCustomerEmailAlerts.tsx` import `features/management/pages/CustomerEmailInbox`, giữ nguyên theo chỉ đạo Leader).
    - **Mobile (`mobile-app`):** `flutter analyze` đạt `No issues found! (ran in 23.1 s)`.
- **Quy ước khi tiếp tục Bước 2–8 (sửa tuần tự Report 1 → Report 7):**
  - Toàn bộ tài liệu `.docx` dùng font **Arial**, cỡ chữ nội dung **11pt**.
  - Mọi câu chữ tuân thủ định vị **App hỗ trợ giảng dạy Vật lý THPT (không phải LMS)** và thuật ngữ **`AI Support`** (Software Engineering).
  - Tuyệt đối không tự ý sửa source code Backend/Web/Mobile; mọi file screenshot, diagram PNG và Mermaid giữ đồng bộ trong `Fix Report & Diagram\`.

### 6.4. Kế hoạch tách luồng song song khi Team đại trùng tu UI (`PhysLive-Canvas-Code` – 26/11/2026)
- **Tiến độ hoàn thiện bộ Report tính tới 26/11/2026:**
  - `Report1_Project Introduction.docx`: **Hoàn tất** (`12` trang, Arial 11pt, `0` lỗi thuật ngữ/thông số cũ).
  - `Report2_Project Management Plan.docx`: **Hoàn tất** (`11` trang, WBS `260` man-days đồng bộ Mobile & Resend V63–V66, Arial 11pt, `0` lỗi).
  - `Report3_Software Requirement Specification.docx`: **Hoàn tất bản 1** (`72` trang, `64` ảnh nhúng gồm `7` sơ đồ v2 + `42` Web + `14` Mobile, build tự động từ `build_report3.py`).
- **Thay đổi giao diện từ Team Dev (`PhysLive-Canvas-Code/`):**
  - Thư mục mẫu thiết kế mới gồm `70` artboards (`4` bộ Design/Brand/Motion/Sitemap Kit + `52` Web + `14` Android Mobile). Team dev xác nhận **chỉ thay đổi giao diện (styling/UI)**, giữ nguyên Backend/DB/Routes đã đóng băng (`3e8bdec`) và sẽ bổ sung đầy đủ style cho cả `/manager/customer-usage` và `/manager/emails`.
- **Chiến lược tách luồng song song để giữ tiến độ Hội đồng v1.1 (`30/11 – 12/12/2026`):**
  1. **Làm ngay không cần chờ UI:** Hoàn thiện **Report 4 (SDD)** (kiến trúc, package FE/BE/Mobile, ERD, 3 Class Diagrams, 8 Sequence Diagrams, **Data Dictionary 46 bảng đang hoạt động từ Flyway V1–V66**) và **Report 5 (Test Documentation)** (RTM, chi tiết test case từ Excel, kết quả chạy `3e8bdec`).
  2. **Đồng bộ sau khi Team Dev merge UI mới:** Chạy lại script chụp 42+ Web & 14 Mobile screenshots đè vào `Fix Report & Diagram/`, re-run `build_report3.py` để cập nhật toàn bộ ảnh mới cho **Report 3**, sau đó hoàn tất **Report 6 (User Guide)** và **Report 7 (Final Report)**.

### 6.5. Cập nhật tiến độ sau Bước 6 & Luồng vẽ lại Diagram bằng Draw.io (27/11/2026)
- **Mốc tiến độ đã hoàn thành (Bước 1 → Bước 6):**
  - **Report 1 (`Report1_Project Introduction.docx`) & Report 2 (`Report2_Project Management Plan.docx`):** **ĐÃ CHỐT** (khóa hoàn toàn, không sửa ảnh/nội dung thêm; đã cập nhật phân vai `REVIEWER` kiểm duyệt cộng đồng vs `HOD` duyệt học thuật nội bộ).
  - **Report 4 (`Report4_Software Design Document.docx`):** Hoàn thành toàn bộ nội dung văn bản & **46 bảng Data Dictionary** (Flyway `V1–V66`, `35` trang, Arial 11pt, `0` lỗi thuật ngữ); đã xóa sạch 16 ảnh diagram cũ để chèn placeholder `[Pending reviewed Draw.io diagram — ...]` chờ vẽ lại bằng Draw.io.
  - **Report 5 (`Report5_Test Documentation.docx`) — Hoàn thành Bước 6:** Đã tổng hợp 50 TC Excel (`Report5_Test Report.xlsx`), 6 hàm Unit Test / 69 cases (`Report5_Unit Test.xls`), và 48 class JUnit 5 Surefire tại `3e8bdec` (`258 run, 248 pass, 1 fail, 9 skip`, `19` trang, `0` ảnh diagram cũ, Arial 11pt, `0` lỗi thuật ngữ).
  - **Report 6 (`Report6_Software User Guides.docx`):** Đã xóa sạch 6 ảnh workflow diagram cũ (`18` trang, `blips=1` logo bìa), **tạm dừng chờ Team Dev merge Frontend mới** (`PhysLive-Canvas-Code/`) rồi chụp lại toàn bộ screenshot Web/Mobile để hoàn tất cùng **Report 7**.
- **Luồng công việc hiện tại (song song trong lúc chờ Frontend): Rà soát & sửa từng Diagram ở Report 3 bằng Draw.io (`Fix Report & Diagram/Drawio/`):**
  - Mọi sơ đồ mới vẽ trên **Draw.io** (xuất PNG 200%, nền trắng, không lưới) phải được review kỹ chiều mũi tên, 6 role DB, quy tắc `REVIEWER` vs `HOD`, thuật ngữ `AI Support`, và đồng bộ 1:1 vào `Fix Report & Diagram/diagrams_23_mermaid_drawio.md`.
  - **Report 3 (`Report3_Software Requirement Specification.docx`, hiện `75` trang, `61` blips = 1 logo + 4 Draw.io diagrams + 56 UI screenshots — ĐÃ ĐỦ 4/4 DIAGRAM):**
    - **`D03` System Context Diagram:** **ĐÃ XONG** — đã chèn `Fix Report & Diagram/Drawio/Diagram-Context diagram 1.1.drawio.png` làm `Figure 1` (Mục `1.1`) và đồng bộ 1:1 khối Mermaid `## D03.`.
    - **`D04` Use Case Diagram:** **ĐÃ XONG** — đã chèn `Fix Report & Diagram/Drawio/Use case.drawio.png` làm `Figure 2` (Mục `2.2.1`) và đồng bộ 1:1 khối Mermaid `## D04.`.
    - **`D05` Screen Flow Diagram:** **ĐÃ XONG** — đã chèn `Fix Report & Diagram/Drawio/Diagram-Screenflow.drawio.png` làm `Figure 3` (Mục `3.1.1`) và đồng bộ 1:1 khối Mermaid `## D05.`.
    - **`D12` Core ERD:** **ĐÃ XONG** — đã chèn `Fix Report & Diagram/Drawio/Diagram-ERD.drawio.png` làm `Figure 4` (Mục `3.1.5`) và đồng bộ 1:1 khối Mermaid `## D12.`.
    - **Việc còn lại của Report 3:** Chờ Team Dev merge Frontend mới (`PhysLive-Canvas-Code/`) để chụp lại 56 ảnh UI Web/Mobile thay vào chỗ cũ.
    - **Report 4 (`Report4_Software Design Document.docx`, ĐÃ HOÀN TẤT 100% — `50` trang, `blips=17` = 1 logo + `16/16` diagrams, `0` placeholder, Arial 11pt, `0` lỗi thuật ngữ, mục `3.1`–`3.4` khớp 4 luồng `F1`–`F4`):**
      - **`D09` System Architecture Diagram:** **ĐÃ XONG** — `Fix Report & Diagram/Drawio/Diagram-System Architecture Diagram.drawio.png` (`Figure 1`, Mục `1.1.2`), đồng bộ Mermaid `## D09.`.
      - **`D10` & `D11` Package Diagrams:** **ĐÃ XONG** — `.drawio` native + `Diagram-D10_package_frontend_mobile.drawio.png` (`Figure 2`, Mục `1.2.1`) và `Diagram-D11_package_backend_edge.drawio.png` (`Figure 3`, Mục `1.2.2`), đồng bộ Mermaid `## D10.` & `## D11.`.
      - **`D12b/c` Complete Physical ERD:** **ĐÃ XONG** — `Fix Report & Diagram/Drawio/dbdiagram.png` (`Figure 4`, Mục `2.2`) kèm link tương tác clickable `https://dbdiagram.io/d/6b09e1184af980b2fbaed270` + `46` bảng Data Dictionary.
      - **`CD-01`–`CD-04` Class Diagrams (`F1`–`F4`):** **ĐÃ XONG** — `Diagram-CD1_F1_...` .. `Diagram-CD4_F4_...` (`Figure 5, 8, 11, 14`), đồng bộ Mermaid `## D13.`, `## D14.`, `## D15a.`, `## D15b.`.
      - **`SD-01`–`SD-08` Sequence Diagrams (`F1`–`F4`):** **ĐÃ XONG** — `Diagram-SD01_F1_...` .. `Diagram-SD08_F4_...` (`Figure 6–7, 9–10, 12–13, 15–16`), đồng bộ 1:1 Mermaid `## D16.`–`## D23.`.
    - **Còn lại duy nhất chờ Frontend (`PhysLive-Canvas-Code/`) merge xong:** Chụp lại 56 ảnh UI Web/Mobile cho **Report 3**, vẽ/chèn **6 sơ đồ luồng** + ảnh UI mới cho **Report 6**, và tổng hợp **Report 7** (bộ **Report 1, 2, 4, 5** đã hoàn thiện 100%).




### 6.6. Đồng bộ mốc `origin/main` `44fe063` (28/11/2026) — giữ nguyên UI screenshots (hoãn Report 3 UI / 6 / 7)
- **Git sync**: Đã merge sạch `origin/main` (`3e8bdec..44fe063`, 18 commits) vào nhánh `hungnt/review2-prep` tại commit `322efd9`; **0 xung đột**, giữ nguyên toàn bộ mã nguồn (`backend/`, `react-client/`, `mobile-app/`, `supabase/`), Report 1, Report 2, toàn bộ Draw.io diagrams và 56 ảnh UI cũ của Report 3.
- **Chênh lệch Backend / Database / Edge Function đã đồng bộ vào Report 3, 4, 5**:
  - **Flyway `V1–V67` (`47` active tables = `38` JPA + `9` join/JDBC)**: thêm `V67__law_gap_claim_and_audit.sql` (cột `assigned_to_id`, `assigned_at` trên `law_gaps` + bảng mới `law_gap_audits` thứ 47) và lọc audit trên `SchemaVersionAuditRepository` / `ReviewerVersionsController`. *(Đã đồng bộ 100%: `dbdiagram.io.png` + `Figure 4` Report 4 + `## D12c.` Mermaid đủ `47` bảng `V1–V67`; link `https://dbdiagram.io/d/6b09e1184af980b2fbaed270`.)*
  - **Edge Function `customer-mail` (`2a844c1`)**: Gửi email đi ưu tiên qua **Brevo** (`BREVO_API_KEY`) khi cấu hình, trong khi **Resend** (`RESEND_API_KEY`, `CUSTOMER_EMAIL_REPLY_DOMAIN`) xử lý reply đến (inbound webhook) và gửi dự phòng.
  - **Nghiệp vụ chấm điểm & mô phỏng (`64d1442`, `e624acf`, `1632ed8`, `b7dc574`, `44fe063`)**: Gỡ tự động chấm điểm bài nộp học sinh (Giáo viên chấm thủ công 100%); áp dụng chính sách *keep-with-warning* (mọi mô phỏng `Illustrative`/`Flagged` vẫn lưu kèm nhãn `"needs review"`, dùng được trong thư viện/chia sẻ/bài tập/xuất file) + kiểm tra định luật theo từng phần trong `LawChecks.java`; bổ sung export CSV/JSON/Offline HTML trên Mobile (`export.dart`); bổ sung khôi phục lớp (`SchoolClassRestoreTest`), thống kê khiếu nại trường (`SchoolAppealStatisticsTest`) và mở rộng Mobile theo vai trò (gồm `admin/*`, `reviewer/reviewer_screens.dart`, remember sign-in).
- **Live Maven Test trên `44fe063`** (`.\mvnw.cmd test` tại `backend/target/surefire-reports/*.xml`, lưu ở `Fix Report & Diagram/step1_test_results.txt`): **`49` classes, `266` run, `254` pass, `3` fail, `9` skip** (Docker Testcontainers IT bị skip ở máy không chạy Docker). Ba ca fail upstream được ghi nhận rõ trong `OBS-01` của Report 5:
  1. `AccountCapabilityInterceptorTest.editorAndModeratorRoutesUseIndependentDatabaseCapabilities:61`
  2. `SchemaPublicationTest.startupNeverReactivatesOrRewritesRetiredBundledVersion:61`
  3. `SupportPermissionsTest.reviewerCanEscalateComplaintToLawGapOnceAndRespectsClaimLock:106`
  *(Web CI & Flutter static checks giữ nguyên attribution từ mốc `3e8bdec`, chờ UI/Mobile polish xong mới chạy lại.)*
- **Trạng thái kiểm duyệt các Report sau khi rebuild & Word COM**:
  - `Report3_Software Requirement Specification.docx`: **`75` trang** (`blips=61`, `tables=18`, `TOF_Fig=60`, `TOF_Tbl=11`, `TOC=26`, `non_arial=0`, `forbidden=[]`, `placeholders=0`).
  - `Report4_Software Design Document.docx`: **`51` trang** (`blips=17`, `tables=58`, `DATA_DICT_TABLES=47`, `TOF_Fig=16`, `TOF_Tbl=56`, `TOC=17`, `non_arial=0`, `forbidden=[]`, `placeholders=0`).
  - `Report5_Test Documentation.docx`: **`20` trang** (`blips=1`, `tables=18`, `SUREFIRE_CLASSES=49 | RUN=266 PASS=254 FAIL=3 SKIP=9`, `EXCEL_TCS=50`, `TOF_Tbl=17`, `TOC=25`, `non_arial=0`, `forbidden=[]`, `placeholders=0`).
  - **Hold boundary**: Chưa chạy lại app chụp screenshot và chưa động Report 6, Report 7 theo đúng chỉ đạo chờ Team Dev chốt xong Mobile & UI polish.

### 6.7. Đồng bộ giao diện Web/Mobile mới (`329fc5e`) & hoàn thiện trọn bộ Report 1–7 (28/11/2026)
- **Git sync**: Merge sạch `origin/main` (`44fe063..329fc5e`, 9 commits UI Webapp + thiết kế lại Android Mobile đa vai trò + bộ lọc tháng/năm `SchoolReportController`, 40 files) vào nhánh `hungnt/review2-prep` tại commit `3da04d4`; **0 xung đột**, giữ nguyên toàn bộ mã nguồn (`backend/`, `react-client/`, `mobile-app/`, `supabase/`) và giữ nguyên `Report1_Project Introduction.docx`, `Report2_Project Management Plan.docx`.
- **Kiểm thử thực tế trên `329fc5e`** (lưu tại `Fix Report & Diagram/step1_test_results.txt`):
  - **Backend (`.\mvnw.cmd test`)**: `49` Surefire classes, `266` run, `254` passed, `3` failed (`AccountCapabilityInterceptorTest#editorAndModeratorRoutesUseIndependentDatabaseCapabilities[12]`, `SchemaPublicationTest#startupNeverReactivatesOrRewritesRetiredBundledVersion`, `SupportPermissionsTest#reviewerCanEscalateComplaintToLawGapOnceAndRespectsClaimLock`), `0` errors, `9` skipped (Docker ITs trên máy không có Docker).
  - **Web (`react-client/`)**: `npm run test` (`6` passed, `0` failed); `npm run lint` (`0` errors, `1` warning ở `SchoolReports.tsx:41:9` `react-hooks/exhaustive-deps`); `npx tsc --noEmit` (`RC=0`); `npm run build` (`1137 modules transformed`, `RC=0`); `npm run check` dừng ở `check:architecture` (`RC=1`) do 2 boundary warnings (`features/management/components/useCustomerEmailAlerts.tsx -> features/management/pages/CustomerEmailInbox` và `features/support/components/SchoolUnlockAnalytics.tsx -> features/support/pages/SchoolUnlockRequests.module.css`).
  - **Mobile (`mobile-app/`)**: `flutter pub get` (`RC=0`); `flutter analyze` (`No issues found!`, `RC=0`); `flutter build apk --debug` (`√ Built build\app\outputs\flutter-apk\app-debug.apk`, `RC=0`). *(Không có thư mục `mobile-app/test`.)*
- **Live Screenshots (`329fc5e`)**:
  - **Web**: Chụp đủ **42/42** màn hình (`Fix Report & Diagram/web_screenshots/`, `01_landing.png` .. `42_admin_directory.png`), trong đó đã chụp lại `06_teacher_dashboard.png` tại `/teacher` (`TeacherDashboard`) thay cho `/lab` bị redirect sang `/lab/classes`.
  - **Mobile**: Chụp đủ **24/24** màn hình đại diện trên `emulator-5554` (`M01`–`M24` trong `63` lớp Dart `Screen`/`Shell`): gồm `M14_reviewer_overview`, `M15_admin_overview`, `M16_student_overview`, cộng thêm `M17_public_landing`, `M18_public_community`, `M19_teacher_lab`, `M20_teacher_reports`, `M21_school_classes`, `M22_reviewer_moderation`, `M23_reviewer_complaints`, `M24_admin_users`. *(Ghi chú upstream Mobile: `mobile-app/lib/core/models.dart:34-40` và `teacher_overview_screen.dart:461-465` đang kiểm tra chuỗi quyền cũ `MANAGE_CLASS`/`MANAGE_DEPARTMENT` thay vì `DEPARTMENT_HEAD_PHYSICS`, nên `TeacherDepartmentScreen` chưa hiện trong app chưa sửa code -> chọn `TeacherReportsScreen` cho `M20`.)*
  - Đã tắt sạch `emulator-5554` cùng các daemon Spring Boot / Vite sau khi chụp.
- **Trạng thái kiểm duyệt Word COM & Audit trọn bộ Reports 3–7** (`COM_RC=0`, `non_arial=0`, `forbidden=[]`, `0` actual placeholders, `dup_docpr_ids=0`):
  - `Report1_Project Introduction.docx`: **Untouched** (`241,684 bytes`, `2026-11-26T23:35:57`).
  - `Report2_Project Management Plan.docx`: **Untouched** (`4,708,410 bytes`, `2026-11-26T15:10:15`).
  - `Report3_Software Requirement Specification.docx`: **`81` trang** (`blips=71`, `tables=24`, `words=13,540`, `TOC=26`, `TOF_Fig=70`, `TOF_Tbl=11`).
  - `Report4_Software Design Document.docx`: **Untouched after 21:02 build**, **`51` trang** (`69,011,830 bytes`, `blips=17`, `tables=58`, `DATA_DICT_TABLES=47`, `words=8,204`, `TOC=17`, `TOF_Fig=16`, `TOF_Tbl=56`, `ext_links=['https://dbdiagram.io/d/6b09e1184af980b2fbaed270']`).
  - `Report5_Test Documentation.docx`: **Untouched after 21:02 build**, **`20` trang** (`98,566 bytes`, `blips=1`, `tables=18`, `words=6,183`, `TOC=25`, `TOF_Fig=0`, `TOF_Tbl=17`).
  - `Report6_Software User Guides.docx`: **`42` trang** (`blips=54`, `tables=25`, `words=5,108`, `TOC=15`, `TOF_Fig=53`, `TOF_Tbl=5`).
  - `Report7_Final Project Report.docx`: **`204` trang** (hợp nhất nguyên văn đầy đủ **Report 1 đến Report 6** thành 6 phần `I`–`VI`; `blips=142`, `tables=138`, `words=37,484`, `TOC=114`, `TOF_Fig=141`, `TOF_Tbl=100`, `ext_links=['https://dbdiagram.io/d/6b09e1184af980b2fbaed270']`).

### 6.8. Đồng bộ `origin/main` `1ad1c06` & gỡ ảnh màn hình máy chủ Mobile `M07_server_config.png` (01/12/2026)
- **Git sync**: Merge sạch `origin/main` (`37c0dba..1ad1c06`, 16 commits) vào nhánh `hungnt/review2-prep` tại commit `79f902a` (**0 xung đột**, giữ nguyên toàn bộ mã nguồn `backend/`, `react-client/`, `mobile-app/`, `supabase/` và `Report1`, `Report2`, `Report4`, `Report5`).
- **Thay đổi trong `37c0dba..1ad1c06`**:
  - **Xóa UI chọn máy chủ trong Mobile (`a3a5021`)**: Xóa `mobile-app/lib/features/auth/server_screen.dart`; API base URL được cố định khi build qua `PHYSLIVE_API_URL` (release bắt buộc HTTPS, debug tự gắn emulator host).
  - **Tính năng UI bổ sung nhỏ (không redesign layout chính)**: Teacher sửa/nhân bản bài tập trên Web (`45d618c`) & Mobile (`b511fff`), chia sẻ mô phỏng `SCHOOL`/`PUBLIC` trên Mobile (`7688b9c`), Reviewer notice & lịch sử kiểm duyệt Mobile (`463d508`), dọn các page/CSS/file thừa (`d7ee6e2`: xóa `Library.tsx`, `AdminSupport.tsx`, `AccountAppeals.tsx`, `local/equations.ts`...).
  - **Fix logic, SonarQube & Backend**: Chuẩn hóa HTTP `4xx` cho malformed request (`5e5e04a`), chuyển hướng `/library` theo đúng role (`1ad1c06`), đồng bộ trạng thái quá hạn/nộp muộn + auto-refresh tab Mobile (`8e9c66e`), bỏ regex backtracking (`046131f`, `4ae3250`), dọn code thừa (`33feac5`, `4de60d5`).
- **Xử lý theo yêu cầu Leader & Kiểm duyệt Report 3, 6, 7**:
  - Đã xóa file `M07_server_config.png` khỏi `Fix Report & Diagram/mobile_screenshots/` (còn **23** ảnh Mobile `M01`–`M06`, `M08`–`M24` / `62` lớp Dart `Screen`/`Shell`) và loại bỏ hoàn toàn **0 hits** đối với `M07`, `ServerScreen`, `server_config`, `10.0.2.2` trên **toàn bộ 7 Report (`Report1`–`Report7`)**.
  - **Word COM (`COM_RC=0`) & Audit sau rebuild**:
    - `Report3_Software Requirement Specification.docx`: **`81` trang** (`blips=70`, `tables=24`, `words=13,546`, `TOC=26`, `TOF_Fig=69`, `TOF_Tbl=11`, `non_arial=0`, `forbidden=[]`, `placeholders=0`, `dup_docpr_ids=0`).
    - `Report6_Software User Guides.docx`: **`42` trang** (`blips=54`, `tables=25`, `words=5,146`, `TOC=15`, `TOF_Fig=53`, `TOF_Tbl=5`, `non_arial=0`, `forbidden=[]`, `placeholders=0`, `dup_docpr_ids=0`).
    - `Report7_Final Project Report.docx`: **`201` trang** (đã chỉnh trang bìa đặt logo FPT ở giữa & đẩy TOC xuống trang 2; `blips=141`, `tables=137`, `words=37,449`, `TOC=114`, `TOF_Fig=140`, `TOF_Tbl=100`, `non_arial=0`, `forbidden=[]`, `placeholders=0`, `dup_docpr_ids=0`, `ext=['https://dbdiagram.io/d/6b09e1184af980b2fbaed270']`).
  - Đã cập nhật [README_GALLERY.md](file:///F:/Fcak/Code_final/SEP490_Physlive/Fix%20Report%20&%20Diagram/README_GALLERY.md) về mốc `1ad1c06` (`23` ảnh Mobile).

### 6.9. Hoàn thiện rà soát Cẩm nang Hội đồng & Chèn 19 Sơ đồ UML mới (01/12/2026)
- **Kiểm thử thực tế trên `origin/main` `1ad1c06` (0 thay đổi mã nguồn)**:
  - **Backend (`backend/`)**: `.\mvnw.cmd test` — **49** Surefire test classes (`264` run, **`255` PASS**, **`0` FAIL**, **`0` ERRORS**, `9` Docker IT skip; JaCoCo 0.8.13 phân tích `458` classes; `BUILD SUCCESS`). Toàn bộ 3 lỗi upstream `OBS-01` trước đó đã được fix.
  - **Web (`react-client/`)**: `npm run test` (`6/6 PASS`), `tsc --noEmit` (`0 errors`), `npm run lint` (`0 errors, 0 warnings`), `npm run check:architecture` (`PASSED`, `OBS-02` đã được fix), `npm run build` (`1140 modules`, `9.11s`).
  - **Mobile (`mobile-app/`)**: `flutter analyze` — `No issues found! (44.4s)`.
- **19 Sơ đồ `.drawio` & `.drawio.png` đã chuẩn hóa UML và chèn đồng bộ**:
  - `Tree Diagram.drawio.png` (Report 1 & 7): cập nhật Full-Role Android Companion + Brevo/Resend + V67 Law Gaps.
  - `Use case.drawio.png` (Report 3 & 7): đổi `Staff` → `Dept. Head (HOD)`, chuẩn hóa `12` quan hệ `«include»`/`«extend»` nét đứt mũi tên mở đúng chiều UML.
  - `Diagram-System Architecture.drawio.png`, `CD1–CD4` (khớp tên class `.java` thực tế), `SD01–SD08` (bổ sung dấu `:`, UML activation bars, tên page cụ thể, đủ vòng `UI ↔ Controller ↔ Service ↔ PostgreSQL V1-V67`) và **4 State Machine Diagrams Review 2** đã chuẩn hóa tác nhân/trạng thái (`B2B School Subscription...`, `Simulation Ingestion & RK4...`, `Classroom Assignment & Student POE...`, `Review of Community Publishing...`) trong Report 4 & 7.
  - Giữ nguyên `dbdiagram.io.png` + link `https://dbdiagram.io/d/6b09e1184af980b2fbaed270` theo chỉ đạo của Thầy Nguyễn Tấn Phúc.
- **Nội dung & Trình bày bổ sung**: Report 3 mở rộng Appendix **28 Business Rules** (`BR-01..BR-28`) ánh xạ trực tiếp tới class/migration thực thi; Report 5 ghi nhận số liệu test sạch `1ad1c06`; Report 7 bảng `Definition and Acronyms` bổ sung ranh giới `LMS (out of scope)` và nén padding vừa khít trọn **trang 14** (`VNPAY` không tràn sang trang 15).
- **Word COM (`COM_RC=0`) & Cross-Report Audit (`0` lỗi trên R1–R7)**:
  - `Report1`: **`13` trang** (`blips=2`, `words=3,275`)
  - `Report3`: **`81` trang** (`blips=70`, `words=13,969`)
  - `Report4`: **`55` trang** (`blips=21`, `tables=58`, `words=8,475`, `DATA_DICT_TABLES=47`)
  - `Report5`: **`19` trang** (`blips=1`, `tables=18`, `words=6,262`)
  - `Report6`: **`42` trang** (`blips=54`, `tables=25`, `words=5,146`)
  - `Report7`: **`205` trang** (`blips=145`, `tables=137`, `words=38,074`, `TOC=114`, `TOF_Fig=144`, `TOF_Tbl=100`, `ext_links=['https://dbdiagram.io/d/6b09e1184af980b2fbaed270']`).

### 6.10. Đồng bộ `origin/main` (`c4adc63`), Xóa khung Callout & Định dạng Hội đồng chuẩn Calibri (05/12/2026)
- **Kiểm thử thực tế trên `origin/main` `c4adc63` (0 thay đổi mã nguồn)**:
  - **Backend (`backend/`)**: `.\mvnw.cmd test` — **49** Surefire test classes (`261` run, **`252` PASS**, **`0` FAIL**, **`0` ERRORS**, `9` Docker IT skip; JaCoCo 0.8.13 phân tích **`494` classes**; `BUILD SUCCESS`).
  - **Web (`react-client/`)**: `npm run test` (`6/6 PASS` trong `942.83ms`), `tsc --noEmit` (`0 errors`), `npm run lint` (`0 errors, 0 warnings`), `npm run check:architecture` (`PASSED`), `npm run build` (**`1152` modules**, `11.99s`).
  - **Mobile (`mobile-app/`)**: `flutter analyze` — `No issues found! (45.3s)`, `42` file Dart (realtime SSE `live_updates.dart`, `appeal_screens.dart`, `school_classes_view.dart`, `web_feature.dart`).
- **Đồng bộ Code (`c4adc63`) vs Reports 1–7**:
  - Cập nhật **Flyway `V1–V77`**, **`45` bảng active** (xóa `benchmark_problems`/`gold_annotations`/`evaluation_runs`/`benchmark_adjudications` V71, `school_customer_contacts` V72, `account_administration_audits` V73, rollback Web Push V75–V76; bổ sung `notification_reads` V68, `user_identities` V69, `library_items` origin attribution V70, `simulation_label_changes` V74, `quick_examples` V77) và **`40` REST Controllers** (`+NotificationController`, `+QuickExampleController`, `+ReviewerRecheckController`).
  - Cập nhật **Google OAuth2 Sign-In/Link** (`GoogleIdentityService`, `IdentityLinkService`, `/auth/google`), **AnthropicMessages SDK**, `DerivedQuantities`, `ReviewerWaivers`, **Admin Quick Examples** (`/admin/quick-examples`), và **Notification Bell** đồng bộ Web & Mobile.
  - Cập nhật 8 file `.drawio` liên quan (`SD01`, `SD02`, `SD03`, `SD05`, `SD07`, `Diagram-System Architecture`, `D11_package_backend_edge`, `Tree Diagram`) + xuất `Fix Report & Diagram/Drawio/dbdiagram_V77_45tables.dbml` (`45` bảng, `84` Ref).
- **Xóa khung Callout/Code & Định dạng Báo cáo (`apply_defense_format.py`)**:
  - Loại bỏ toàn bộ **1×1 callout/code tables (`1x1=0`)** về văn bản thường; rã bảng layout `1×2` ảnh mobile để chuẩn hóa `100` bảng dữ liệu thật (`bad_rows=0, bad_cells=0`).
  - Áp chuẩn toàn văn bản trừ trang bìa: **Calibri 11pt**, text `1.5` spacing / `before 6 / after 6` / **First line `0.5"`**; table `1.0` spacing / `before 6 / after 6` / **min height `0.8 cm`** / **Pin header row 1** / **Middle vertical align**; **Heading 1–6** (`14/13/12/11/11 center/11 center`); Table caption = `Heading 5`, Figure caption = `Heading 6`; **Footer tên đề tài + số trang** trên mọi section `I..VI` (Next Page Section Break riêng cho từng mục `I..VI` trong Report 7); **Word COM (`COM_RC=0`)** cập nhật R1 (`15p`), R2 (`14p`), R3 (`100p`), R4 (`80p`), R5 (`29p`), R6 (`51p`), R7 (`265p`, `H5=98`, `H6=144`, `TOC=250/29/77`, `non_calibri=0`, `forb=[]`, `stale=[]`, `ph=0`).
