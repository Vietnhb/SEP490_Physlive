# BÀN GIAO CÔNG VIỆC LÀM TIẾP TRÊN LAPTOP (02/12 – 07/12/2026)

- **Dự án**: PhysLive (`FA26SE309` – Group `GFA26SE173` – GVHD: ThS. Nguyễn Tấn Phúc)
- **Repository**: `https://github.com/Vietnhb/SEP490_Physlive.git`
- **Nhánh riêng của Hùng**: `hungnt/defense-prep-2026-12` (tách từ `hungnt/review2-prep` tại merge commit `79f902a`, chứa baseline `origin/main` `1ad1c06`)
- **Mốc thời gian**: Làm việc từ xa trên laptop `02/12 – tối 05/12/2026`, chuẩn bị bảo vệ Hội đồng Đợt 1 ngày **`07/12/2026`**.

---

## 1. Những gì ĐÃ HOÀN TẤT trên PC (commit & push lên nhánh này)

### A. Kiểm thử Baseline tại `origin/main` (`1ad1c06` – không sửa mã nguồn)
- **Backend (`backend/`)**: `.\mvnw.cmd test` — `49` Surefire suites, `264` run, **`255` PASS, `0` FAIL, `0` ERRORS** (`9` Docker IT skip; JaCoCo `0.8.13` phân tích `458` classes; đã fix 3 lỗi `OBS-01` trước đó).
- **Web (`react-client/`)**: `npm run test` (`6/6 PASS`), `tsc --noEmit` (`0 errors`), `npm run lint` (`0 errors, 0 warnings`), `npm run check:architecture` (`PASSED`), `npm run build` (`1140 modules`, `9.11s`).
- **Android (`mobile-app/`)**: `flutter analyze` — `No issues found (44.4s)`, đầy đủ `23` màn hình (`v2.0.0+2`, toàn bộ 6 roles + `PublicShell`).
- Log kiểm thử lưu tại: `Fix Report & Diagram/step1_test_results.txt`.

### B. Hệ thống Diagram UML (`Fix Report & Diagram/Drawio/`)
- Đã chuẩn hóa `.drawio` và xuất ảnh `.drawio.png` khớp `Cẩm nang chấm hội đồng/Cam-nang-tranh-loi-Capstone-SE.docx`:
  - `Tree Diagram.drawio.png`, `Use case.drawio.png` (`Dept. Head (HOD)`, `12` quan hệ `«include»`/`«extend»`), `Diagram-System Architecture.drawio.png`.
  - `CD1`–`CD4` (khớp tên class `.java`), `SD01`–`SD08` (đủ `:`, activation bars, tên route thực tế, luồng `UI ↔ Controller ↔ Service ↔ PostgreSQL V1–V67`).
  - `4` State Machine Diagrams Review 2 (`B2B School Subscription...`, `Simulation Ingestion & RK4...`, `Classroom Assignment & Student POE...`, `Review of Community Publishing...`).
  - Giữ nguyên `dbdiagram.io.png` + link theo chỉ đạo của Thầy Phúc (nếu hội đồng yêu cầu xem trực tiếp Supabase schema thì mở dashboard Supabase khi bảo vệ).

### C. Bộ Báo cáo `Report/Report1..Report7` (`Word COM_RC=0`, `0` lỗi)
- `Report1_Project Introduction.docx`: `13` trang
- `Report2_Project Management Plan.docx`: giữ nguyên
- `Report3_Software Requirement Specification.docx`: `81` trang (mở rộng `28` Business Rules `BR-01..BR-28`)
- `Report4_Software Design Document.docx`: `55` trang (`47` bảng Data Dictionary, đủ `CD/SD/SMD`)
- `Report5_Test Documentation.docx`: `19` trang (số liệu test `1ad1c06`)
- `Report6_Software User Guides.docx`: `42` trang
- `Report7_Final Project Report.docx`: `205` trang (bổ sung `LMS (out of scope)`, `Definition and Acronyms` vừa khít trang 14, đủ 19 sơ đồ mới)
- Đã cập nhật bộ nhớ dự án tại `MEMORY.md` (Mục `6.9`).

### D. Slide bảo vệ Hội đồng (`Slide/`)
- File chính: **`Slide/PhysLive_Capstone_Defense_FA26SE309.pptx`** (`13` slides tiếng Anh, đã lọc gọn còn **`995` từ**, `100%` font **Arial**, `11` ảnh hệ thống & sơ đồ thật, `0` từ cấm AI, `0` placeholder).
- Script tái tạo di động (chạy được trên mọi máy): `Slide/scripts/build_defense_pptx.py` + `Slide/scripts/fpt_logo.png`.
- Bố cục 13 slides theo đúng yêu cầu Thầy Phúc: Cover & Team -> Context -> Solution (Model–View + Non-LMS) -> System Architecture -> Platforms & Stack -> Actors & Roles -> Functional Modules (`FE-01..10`) -> Main Demo Flow (`F1 → F4`) -> Walkthrough F1/F2, F3 (Web + Android), F4 (HOD vs Reviewer + 5 Exports) -> Live Product Demo -> Thank You & Q&A.
- Lưu ý Canva: Phiên chỉnh sửa AI nháp trước đó trên Canva đã `cancel` sạch để tránh treo draft.

---

## 2. Việc CÒN LẠI cần làm tiếp trên Laptop (`02/12 – 07/12/2026`)

1. **Canva Slide Polish (Ưu tiên 1)**:
   - Import `Slide/PhysLive_Capstone_Defense_FA26SE309.pptx` lên Canva (`Create a design -> Import file`).
   - Kiểm tra hiển thị font/ảnh trên Canva; nếu cần chỉnh chữ/bố cục có thể sửa trực tiếp trên Canva hoặc sửa `Slide/scripts/build_defense_pptx.py` rồi chạy lại `python Slide/scripts/build_defense_pptx.py`.
2. **Đồng bộ nếu team dev push fix mới lên `origin/main` (Ưu tiên 2)**:
   - Trước buổi bảo vệ, kiểm tra `git fetch origin` xem `origin/main` có commit mới sau `1ad1c06` từ team BE/FE/UX không.
   - Nếu có thay đổi làm thay đổi test count, số trang hoặc màn hình: **chỉ cập nhật Report/Slide khi Hùng xác nhận**.
3. **Chuẩn bị nộp PDF & Demo trực tiếp cho ngày `07/12` (Ưu tiên 3)**:
   - Mở `Report1..Report7` kiểm tra nhanh lần cuối và export sang `.pdf` nếu cổng nộp yêu cầu bản PDF.
   - Chuẩn bị sẵn tab trình duyệt **Supabase Dashboard** (đề phòng hội đồng hỏi xem Database trực tiếp như Thầy Phúc dặn).
   - Tập dượt kịch bản thuyết trình + bấm giờ luồng demo sống `F1 -> F2 -> F3 (Web + Android) -> F4` (HOD `/department` vs Reviewer `/reviewer/moderation` + Export PDF/HTML).

---

## 3. Lệnh Git lấy code & làm việc trên Laptop

### Trường hợp A: Laptop ĐÃ clone repo trước đó
```powershell
cd <duong-dan-thu-muc-SEP490_Physlive-tren-laptop>
git fetch origin
git checkout -b hungnt/defense-prep-2026-12 origin/hungnt/defense-prep-2026-12
git status
```
*(Nếu nhánh `hungnt/defense-prep-2026-12` đã tồn tại local trên laptop thì dùng `git checkout hungnt/defense-prep-2026-12 && git pull origin hungnt/defense-prep-2026-12`.)*

### Trường hợp B: Laptop CHƯA clone repo (clone mới hoàn toàn)
```powershell
git clone -b hungnt/defense-prep-2026-12 https://github.com/Vietnhb/SEP490_Physlive.git
cd SEP490_Physlive
git status
```

### Lưu thay đổi từ Laptop đẩy ngược lên GitHub
```powershell
git add HANDOFF_LAPTOP_2026-12-02.md Slide/ Report/ MEMORY.md
git commit -m "docs(defense): update slides/reports from laptop"
git push origin hungnt/defense-prep-2026-12
```

---

## 4. Ràng buộc quan trọng cho Trợ lý AI khi tiếp tục ở phiên chat mới

- **Không tự ý sửa code** (`backend/`, `react-client/`, `mobile-app/`, `supabase/`) trừ khi Hùng yêu cầu rõ ràng.
- **Tuyệt đối không dùng từ cấm AI** trong Report & Slide: `Large Language Model`, `LLM-as-a-Judge`, `LLM`, `Natural Language Processing`, `NLP`, `Prompting`, `Prompt`, `Vector Search`, `Embedding`, `Model Weights`, `Hallucination`, `Vision-Language Model`, `Language Model`, `RAG`, `Matter.js`.
- **Chuẩn nghiệp vụ bất biến**:
  - PhysLive là **Physics Teaching Support Platform (Non-LMS)** — không gọi là LMS, không nhận có gradebook tổng quát hay marketplace.
  - Phân biệt rõ **Dept. Head (`STAFF / DEPARTMENT_HEAD_PHYSICS`)** duyệt chuyên môn Vật lý nội bộ trường tại `/department` vs **Reviewer** kiểm duyệt chuẩn cộng đồng `PUBLIC` tại `/reviewer/moderation`.
  - DB schema thực tế có `47` bảng (Flyway `V1–V67`).

---

## 5. Prompt mẫu để copy dán vào Chat mới trên Laptop

> **Copy toàn bộ đoạn bên dưới dán vào khung chat Antigravity khi mở repo trên laptop:**

```text
Em đọc giúp anh 2 file sau trước khi bắt đầu làm tiếp trên laptop:
1. HANDOFF_LAPTOP_2026-12-02.md
2. MEMORY.md (đặc biệt Mục 6.9)

Hiện anh đã pull nhánh `hungnt/defense-prep-2026-12` về laptop để làm việc giai đoạn 2/12–5/12 chuẩn bị bảo vệ hội đồng đợt 1 ngày 7/12/2026.
Lưu ý không tự ý sửa code nguồn (`backend/`, `react-client/`, `mobile-app/`), giữ đúng quy tắc xưng "em" gọi "Master" và tóm tắt ngắn tình trạng hiện tại xong chờ anh giao việc tiếp theo nhé!
```
