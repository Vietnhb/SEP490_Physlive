# Bộ 23 Mã Mermaid Chuẩn Draw.io (`D01` – `D23`)

> **Cách nhập nhanh vào Draw.io (`diagrams.net` / Draw.io Desktop):**  
> Mở Draw.io $\rightarrow$ **Arrange $\rightarrow$ Insert $\rightarrow$ Advanced $\rightarrow$ Mermaid...** $\rightarrow$ Dán từng khối code bên dưới vào và nhấn **Insert**.  
> **Lưu ý chuẩn hóa đã khóa:** Mọi sơ đồ đồng bộ với commit `3e8bdec`, định vị **hệ thống hỗ trợ giảng dạy Vật lý THPT (không phải LMS)** và chỉ dùng thuật ngữ **AI Support / AI Service / AI API / Text & Image Extraction**.

---

## D01. Function Tree (`Report 1`)

```mermaid
flowchart LR
  ROOT["PhysLive - GDPT 2018 Physics Teaching Support Platform (Web + Android)"]

  G1["1. Problem Understanding (AI Support)"]
  G2["2. Simulation & Verification Core"]
  G3["3. Classroom Practice & Exports"]
  G4["4. Content Quality & Community"]
  G5["5. Multi-Tenant & Commercial Governance"]
  G6["6. Android Companion (Flutter v2.0.0)"]

  ROOT --> G1
  ROOT --> G2
  ROOT --> G3
  ROOT --> G4
  ROOT --> G5
  ROOT --> G6

  G1 --> F11["FE-01: Multimodal Text & Image Ingestion (<= 10 MB OCR Extraction)"]
  G1 --> F12["FE-02: Automated Parameter & SI Unit Parsing"]
  G1 --> F13["FE-04: Human-in-the-Loop Clarification Chips"]

  G2 --> F21["FE-03: Adaptive RK4 + GDPT 2018 Law Gate (MAX_MODEL_REPAIRS = 2)"]
  G2 --> F22["4 Badges: Verified, Partly verified, Illustrative, Flagged"]
  G2 --> F23["FE-05: PixiJS v8 Web Worker & Offline WebView Player (~60 FPS) + SHA-256 Cache"]

  G3 --> F31["FE-06: 5-Format Export (JSON, CSV, Offline HTML, PDF Worksheet, Slides HTML)"]
  G3 --> F32["FE-07: Class Activity Distribution (4 Modes, PRNG, Late Policy V59, Class Reports CSV)"]
  G3 --> F33["FE-08: Student POE Prediction Lock, Notes & Reopen Retry (V57)"]

  G4 --> F41["FE-09: Reviewer Claim & Moderation (V61), 1 APPROVED Schema/Family (V60)"]
  G4 --> F42["Law Gaps & Direct Teacher COMPLAINTs with Frozen Snapshot (V61)"]

  G5 --> F51["FE-10: 6 DB Roles + Permissions + PostgreSQL RLS"]
  G5 --> F52["VNPAY Sandbox (HmacSHA512), 30d Warning, Grace Mode & Monthly 0-Rollover Reset"]
  G5 --> F53["Scoped Appeals + Evidence (V58), Customer Usage & Resend Email Inbox (V63-V66)"]

  G6 --> F61["Student & Teacher: POE Tasks, Offline PixiJS Sliders, Grade & Reopen"]
  G6 --> F62["School & Manager: KPI Overview & Support Inbox (ADMIN/REVIEWER use Web)"]
```

---

## D02. 15-Week Agile/Scrum Process (`Report 2`)

```mermaid
flowchart LR
  P1["Phase 1 (W1-W3): Kick-off, GDPT 2018 Mapping & Reports 1-3 -> Review 1"]
  P2["Phase 2 (W4-W5): Review 1 Defense & Baseline Scope Freeze (FA26SE309)"]
  P3["Phase 3 (W6-W7): Report 4 (SDD), WP1 Ingestion & WP2 RK4 Core -> Review 2"]
  P4["Phase 4 (W8-W11): Review 2 Fixes, WP3-WP5, Mobile v2.0.0 & Resend Email (V62-V66)"]
  P5["Phase 5 (W12-W13): JUnit 5 (48 Classes), E2E, RQ1-RQ3, Report 5 & 6 -> Council 1.1"]
  P6["Phase 6 (W14-W15): Council 1.1 Verification & Final Report 7 -> Council 1.2 Defense"]

  P1 --> P2 --> P3 --> P4 --> P5 --> P6
```

---

## D03. System Context Diagram (`Report 3` — synced 1:1 with Draw.io `Diagram-Context diagram 1.1.drawio.png`)

```mermaid
flowchart LR
  classDef actor fill:#FFFFFF,stroke:#0F172A,stroke-width:1.4px,color:#0F172A
  classDef core fill:#E2E8F0,stroke:#0F172A,stroke-width:1.8px,color:#0F172A,font-weight:bold

  STUDENT["Student"]:::actor
  TEACHER["Teacher (STAFF - TEACH)"]:::actor
  HOD["Dept. Head / HOD (STAFF)"]:::actor
  SCHOOL["School"]:::actor

  SYS(("PhysLive<br/>System")):::core

  REVIEWER["Reviewer"]:::actor
  MANAGER["Manager"]:::actor
  ADMIN["Admin"]:::actor
  VNPAY["VNPAY Gateway"]:::actor
  AI_API["AI Support API"]:::actor

  SYS -->|"Activity Results & Feedback"| STUDENT
  SYS -->|"Interactive Lab & Verification Status"| STUDENT
  STUDENT -->|"Canvas Actions"| SYS
  STUDENT -->|"Lab Predictions"| SYS

  TEACHER -->|"Problem Statements"| SYS
  TEACHER -->|"Assignment Configs"| SYS
  SYS -->|"Interactive Simulations"| TEACHER
  SYS -->|"Ambiguity Alerts"| TEACHER

  HOD -->|"School Academic Review Decisions"| SYS
  HOD -->|"Teacher/Student Assignments"| SYS
  SYS -->|"Pending School Simulations"| HOD

  SCHOOL -->|"CSV Account Data"| SYS
  SCHOOL -->|"License Payment Requests"| SYS
  SYS -->|"AI Quota Reports"| SCHOOL
  SYS -->|"Account Status"| SCHOOL

  REVIEWER -->|"Community Standards Decisions"| SYS
  REVIEWER -->|"Schema & Law-Gap Updates"| SYS
  SYS -->|"Pending Public Simulations"| REVIEWER

  MANAGER -->|"School, Account & Curriculum Ops"| SYS
  MANAGER -->|"Support & Appeal Resolutions"| SYS
  SYS -->|"Payment & Quota Reports"| MANAGER
  SYS -->|"Support Tickets & Appeals"| MANAGER

  ADMIN -->|"Manager Accounts CRUD"| SYS
  ADMIN -->|"Appeal & Scope Oversight"| SYS
  SYS -->|"System Analytics Overview"| ADMIN

  SYS -->|"Payment Request Payloads"| VNPAY
  VNPAY -->|"Payment Confirmations (IPN)"| SYS

  SYS -->|"Problem Text / OCR Images"| AI_API
  AI_API -->|"JSON Physics Specifications"| SYS
```

---

## D04. Use Case Diagram (`Report 3` — synced 1:1 with Draw.io `Use case.drawio.png`)

```mermaid
flowchart LR
  classDef actor fill:#FFFFFF,stroke:#0F172A,stroke-width:1.4px,color:#0F172A,font-weight:bold
  classDef uc fill:#FFFFFF,stroke:#334155,stroke-width:1.3px,color:#0F172A

  STUDENT["Student"]:::actor
  TEACHER["Teacher"]:::actor
  STAFF["Staff"]:::actor
  SCHOOL["School"]:::actor
  USER["User"]:::actor

  GUEST["Guest"]:::actor
  ADMIN["Admin"]:::actor
  MANAGER["Manager"]:::actor
  REVIEWER["Reviewer"]:::actor

  STUDENT -->|"inherits"| USER
  TEACHER -->|"inherits"| USER
  STAFF -->|"inherits"| USER
  SCHOOL -->|"inherits"| USER
  ADMIN -->|"inherits"| USER
  MANAGER -->|"inherits"| USER
  REVIEWER -->|"inherits"| USER

  subgraph SYS ["PhysLive B2B System"]
    direction TB

    UC_DO_LAB(["Do Lab Activity"]):::uc
    UC_RUN_SIM(["Run Simulation"]):::uc
    UC_SUB_PRED(["Submit Prediction"]):::uc
    UC_SUB_RES(["Submit Lab Result"]):::uc
    UC_VIEW_COMM(["View Community Library"]):::uc

    UC_CREATE_PROB(["Create Physics Problem"]):::uc
    UC_UP_IMG(["Upload Problem Image"]):::uc
    UC_CLARIFY(["Clarify Problem Details"]):::uc
    UC_MNG_SIM(["Manage Simulation"]):::uc
    UC_TEST_SIM(["Test Simulation"]):::uc
    UC_CLONE_SIM(["Clone Simulation"]):::uc
    UC_EXP_SIM(["Export Simulation"]):::uc
    UC_MNG_ACT(["Manage Lab Activities"]):::uc
    UC_ASSIGN(["Assign to Class"]):::uc
    UC_REV_WORK(["Review Student Work"]):::uc

    UC_REV_SCH(["Review School Simulations"]):::uc
    UC_ASSIGN_T(["Assign Class Teachers"]):::uc

    UC_MNG_CLS(["Manage Class"]):::uc
    UC_MNG_ACC(["Manage School Accounts"]):::uc
    UC_IMP_CSV(["Import Accounts via CSV"]):::uc
    UC_MNG_LIC(["Manage License & Quota"]):::uc
    UC_SCH_APP(["Handle School Appeals"]):::uc

    UC_LOGIN(["Login"]):::uc
    UC_EDIT_PROF(["Edit Profile"]):::uc
    UC_SUP_APP(["Submit Support & Appeal"]):::uc
    UC_CHG_PWD(["Change Password"]):::uc

    UC_REG_SCH(["Register School Account"]):::uc
    UC_SEL_PLAN(["Select License Plan"]):::uc
    UC_VIEW_PUB(["View Public Library"]):::uc

    UC_MNG_MGR(["Manage Platform Managers"]):::uc
    UC_VIEW_ANA(["View System Analytics"]):::uc
    UC_SYS_APP(["Handle System Appeals"]):::uc

    UC_MNG_GLOB(["Manage Global Accounts"]):::uc
    UC_SUSP(["Suspend / Restore Account"]):::uc
    UC_MNG_B2B(["Manage B2B Subscriptions"]):::uc
    UC_VER_PAY(["Verify VNPAY Payments"]):::uc
    UC_USE_MAIL(["View Usage & Emails"]):::uc
    UC_SUP_TKT(["Handle Support Tickets"]):::uc
    UC_VAL_LOG(["View Validation Logs"]):::uc
    UC_MNG_CUR(["Manage Curriculum"]):::uc

    UC_MOD_PUB(["Moderate Public Library"]):::uc
    UC_REJ_FB(["Reject with Feedback"]):::uc
    UC_MNG_SCHEMA(["Manage Physics Schemas"]):::uc
    UC_CNT_CMP(["Handle Content Complaints"]):::uc
  end

  STUDENT --- UC_DO_LAB
  UC_DO_LAB -. "«include»" .-> UC_RUN_SIM
  UC_DO_LAB -. "«include»" .-> UC_SUB_PRED
  UC_DO_LAB -. "«include»" .-> UC_SUB_RES
  STUDENT --- UC_VIEW_COMM

  TEACHER --- UC_VIEW_COMM
  TEACHER --- UC_CREATE_PROB
  UC_CREATE_PROB --- UC_UP_IMG
  UC_CREATE_PROB --- UC_CLARIFY
  TEACHER --- UC_MNG_SIM
  UC_MNG_SIM --- UC_TEST_SIM
  UC_MNG_SIM --- UC_CLONE_SIM
  UC_MNG_SIM --- UC_EXP_SIM
  TEACHER --- UC_MNG_ACT
  UC_MNG_ACT --- UC_ASSIGN
  UC_MNG_ACT --- UC_REV_WORK

  STAFF --- UC_REV_SCH
  STAFF --- UC_ASSIGN_T

  SCHOOL --- UC_MNG_CLS
  SCHOOL --- UC_MNG_ACC
  UC_MNG_ACC --- UC_IMP_CSV
  SCHOOL --- UC_MNG_LIC
  SCHOOL --- UC_SCH_APP

  USER --- UC_LOGIN
  USER --- UC_EDIT_PROF
  USER --- UC_SUP_APP
  USER --- UC_CHG_PWD

  UC_REG_SCH --- GUEST
  UC_REG_SCH -. "«include»" .-> UC_SEL_PLAN
  UC_VIEW_PUB --- GUEST

  UC_MNG_MGR --- ADMIN
  UC_VIEW_ANA --- ADMIN
  UC_SYS_APP --- ADMIN

  UC_SYS_APP --- MANAGER
  UC_MNG_GLOB --- MANAGER
  UC_SUSP --- UC_MNG_GLOB
  UC_MNG_B2B --- MANAGER
  UC_VER_PAY --- UC_MNG_B2B
  UC_USE_MAIL --- UC_MNG_B2B
  UC_SUP_TKT --- MANAGER
  UC_VAL_LOG --- MANAGER
  UC_MNG_CUR --- MANAGER

  UC_MOD_PUB --- REVIEWER
  UC_REJ_FB --- UC_MOD_PUB
  UC_MNG_SCHEMA --- REVIEWER
  UC_CNT_CMP --- REVIEWER
```

---

## D05. Screen Flow Diagram (`Report 3` — synced 1:1 with Draw.io `Diagram-Screenflow.drawio.png`)

```mermaid
flowchart LR
  classDef pub fill:#DBEAFE,stroke:#1D4ED8,stroke-width:1.4px,color:#0F172A
  classDef stu fill:#DCFCE7,stroke:#15803D,stroke-width:1.4px,color:#0F172A
  classDef teach fill:#F3E8FF,stroke:#7E22CE,stroke-width:1.4px,color:#0F172A
  classDef hod fill:#FCE7F3,stroke:#BE185D,stroke-width:1.4px,color:#0F172A
  classDef sch fill:#FEF3C7,stroke:#B45309,stroke-width:1.4px,color:#0F172A
  classDef rev fill:#FFEDD5,stroke:#C2410C,stroke-width:1.4px,color:#0F172A
  classDef mgr fill:#E0F2FE,stroke:#0369A1,stroke-width:1.4px,color:#0F172A
  classDef adm fill:#F1F5F9,stroke:#334155,stroke-width:1.4px,color:#0F172A
  classDef mob fill:#CCFBF1,stroke:#0F766E,stroke-width:1.4px,color:#0F172A

  %% Public & Auth
  HOME["Landing Page"]:::pub
  ABOUT["About Page"]:::pub
  COMM["Community Library"]:::pub
  SIGNUP("School Signup"):::pub
  PAY_RES("VNPAY Result"):::pub
  LOGIN("User Login"):::pub
  CHGPWD("Change Password"):::pub
  PROFILE("User Profile"):::pub
  SUPPORT("Support & Appeal"):::pub

  HOME --> ABOUT
  HOME --> COMM
  HOME --> SIGNUP --> PAY_RES
  HOME --> LOGIN
  LOGIN --> CHGPWD
  LOGIN --> PROFILE
  LOGIN --> SUPPORT

  %% Student
  STU_HOME["Student Home"]:::stu
  STU_ACT["Lab Activities"]:::stu
  STU_POE("POE Prediction"):::stu
  STU_PLAY["2D Lab Player"]:::stu
  STU_SUB("Submit Result"):::stu
  STU_LIB["Student Community"]:::stu

  LOGIN --> STU_HOME
  STU_HOME --> STU_ACT --> STU_POE --> STU_PLAY --> STU_SUB
  STU_HOME --> STU_LIB

  %% Teacher (STAFF - TEACH)
  T_DASH["Teacher Dashboard"]:::teach
  T_WORK["Problem Studio"]:::teach
  T_CLAR("Clarify Details"):::teach
  T_SIM["2D Simulation Stage"]:::teach
  T_EXP("Export Artifacts"):::teach
  T_LIB["Teacher Library"]:::teach
  T_CMP["Simulation Complaints"]:::teach
  T_BLD["Activity Builder"]:::teach
  T_CLS["Teacher Classes"]:::teach
  T_REP["Class Reports"]:::teach

  LOGIN --> T_DASH
  T_DASH --> T_WORK --> T_CLAR --> T_SIM --> T_EXP
  T_DASH --> T_LIB --> T_CMP
  T_DASH --> T_BLD
  T_DASH --> T_CLS --> T_REP

  %% Staff (HOD)
  H_DEPT["Department Console"]:::hod
  H_REV["School Academic Review"]:::hod
  H_MAP["Assign Class Teachers"]:::hod

  LOGIN --> H_DEPT
  H_DEPT --> H_REV
  H_DEPT --> H_MAP

  %% School
  S_DASH["School Dashboard"]:::sch
  S_USR["School Accounts"]:::sch
  S_CSV("CSV Bulk Import"):::sch
  S_CLS["School Classes"]:::sch
  S_BIL["School Billing"]:::sch
  S_REN("VNPAY Renewal"):::sch
  S_REP["School Reports"]:::sch
  S_APP["School Appeals"]:::sch

  LOGIN --> S_DASH
  S_DASH --> S_USR --> S_CSV
  S_DASH --> S_CLS
  S_DASH --> S_BIL --> S_REN
  S_DASH --> S_REP
  S_DASH --> S_APP

  %% Reviewer
  R_DASH["Reviewer Console"]:::rev
  R_MOD["Public Moderation"]:::rev
  R_SCH["Physics Schemas"]:::rev
  R_GAP["Law Gaps"]:::rev
  R_CMP["Content Complaints"]:::rev

  LOGIN --> R_DASH
  R_DASH --> R_MOD
  R_DASH --> R_SCH
  R_DASH --> R_GAP
  R_DASH --> R_CMP

  %% Manager
  M_DASH["Manager Dashboard"]:::mgr
  M_SCH["Schools & Plans"]:::mgr
  M_PAY["VNPAY Payments"]:::mgr
  M_USE["Usage & Emails"]:::mgr
  M_USR["Global Accounts"]:::mgr
  M_CUR["Curriculum Tree"]:::mgr
  M_VAL["Validation Logs"]:::mgr
  M_SUP["Support Inbox"]:::mgr

  LOGIN --> M_DASH
  M_DASH --> M_SCH --> M_PAY
  M_DASH --> M_USE
  M_DASH --> M_USR
  M_DASH --> M_CUR
  M_DASH --> M_VAL
  M_DASH --> M_SUP

  %% Admin
  A_DASH["Admin Analytics"]:::adm
  A_USR["Manager Directory"]:::adm

  LOGIN --> A_DASH --> A_USR

  %% Android Mobile App
  MOB_SRV("Mobile Server Config"):::mob
  MOB_LOG("Mobile Login"):::mob
  MOB_SHL["Mobile Role Shell"]:::mob
  MOB_STG["Offline 2D Stage"]:::mob

  MOB_SRV --> MOB_LOG --> MOB_SHL --> MOB_STG
```

---

## D06. Flow F1 - School Onboarding, VNPAY & Monthly Quota Reset (`Report 3`)

```mermaid
flowchart TD
  S1["1. GUEST opens /signup, selects LicensePlan (studentQuota, monthlyTokenQuota, price VND)"]
  S2["2. Enter school & SCHOOL admin info -> POST /api/auth/school-checkout"]
  S3["3. Backend creates PENDING school_payment & signs URL with HmacSHA512"]
  S4["4. User completes payment on VNPAY Sandbox -> GET /api/auth/payments/vnpay/ipn"]
  S5{"IPN HmacSHA512 valid & seat eligibility OK?"}
  S6["Mark PAID -> Activate school_id immediately"]
  S7["Flag REQUIRES_REVIEW -> Manager reconciles at /manager/payments"]
  S8["5. Monthly Token Metering: REQUIRES_NEW + SELECT FOR UPDATE (No rollover -> resets to 0 on 1st of month)"]
  S9["6. Expiry <= 30d: SchoolDashboard banner + Resend reminders (V66) -> Past license_end: Read-Only Grace Mode"]

  S1 --> S2 --> S3 --> S4 --> S5
  S5 -->|Yes| S6 --> S8 --> S9
  S5 -->|Conflict/Anomaly| S7 --> S8
```

---

## D07. Flow F2 - Problem Ingestion, Clarification & Bounded RK4 Verification (`Report 3`)

```mermaid
flowchart TD
  F1["1. STAFF (TEACH) enters VN/EN problem text or uploads photo (<= 10 MB) at /workspace"]
  F2["2. Text & Image Extraction (OCR) + Check School monthlyTokenQuota"]
  F3{"Missing forces or ambiguous assumptions?"}
  F4["Pause -> Show Clarification Chips for teacher confirmation"]
  F5["3. AI Support API parses schemaId, objects, quantities & SI units"]
  F6["4. Execute Adaptive RK4 Numerical Integrator + PhysicsLawValidator"]
  F7{"Law invariant passed?"}
  F8["Tag Verified / Partly verified / Illustrative -> Open 2D PixiJS Lab (~60 FPS)"]
  F9{"repairCount < MAX_MODEL_REPAIRS (2)?"}
  F10["Send exact failed-law diagnostics back to AI Support to repair equations"]
  F11["Tag Flagged -> Auto-log to Reviewer Law Gaps (/reviewer/gaps)"]

  F1 --> F2 --> F3
  F3 -->|Yes| F4 --> F5
  F3 -->|No| F5
  F5 --> F6 --> F7
  F7 -->|Pass| F8
  F7 -->|Fail| F9
  F9 -->|Yes| F10 --> F6
  F9 -->|No| F11 --> F8
```

---

## D08. Flow F3 - Class Roster, Activity Support & Reports (`Report 3`)

```mermaid
flowchart TD
  C1["1. SCHOOL imports CSV (/school/import) or creates classes (Grade 10-12); HOD assigns rosters (/department)"]
  C2["2. Teacher creates class activity (/assignments/workspace): chooses verified simulation & 1 of 4 modes"]
  C3["3. Configure PRNG bounds & allow_late_submission toggle (V59) -> Distribute to class"]
  C4["4. Student enters POE Step 1 prediction (canvas locked until prediction saved)"]
  C5["5. Student runs PixiJS simulation (Web/Android offline), records measurements & submits explanation"]
  C6{"Past deadline & late disabled?"}
  C7["Settle MISSED_DEADLINE (0 pts, V59)"]
  C8["Teacher writes feedback notes, confirms/adjusts score (V57 audit) or clicks Reopen (retryAllowed=true)"]
  C9["Teacher exports CSV grades (/grades.csv) & views /lab/reports + student profile (non-LMS support)"]

  C1 --> C2 --> C3 --> C4 --> C5 --> C6
  C6 -->|Yes| C7 --> C9
  C6 -->|No| C8 --> C9
```

---

## D09. 4-Tier Layered System Architecture (`Report 4` — synced 1:1 with Draw.io `Diagram-System Architecture Diagram.drawio.png`)

```mermaid
flowchart TB
  classDef t1 fill:#FDF2F8,stroke:#BE185D,stroke-width:1.4px,color:#0F172A
  classDef t2 fill:#ECFEFF,stroke:#0E7490,stroke-width:1.4px,color:#0F172A
  classDef t3a fill:#EFF6FF,stroke:#1D4ED8,stroke-width:1.4px,color:#0F172A
  classDef t3b fill:#F5F3FF,stroke:#6D28D9,stroke-width:1.4px,color:#0F172A
  classDef t3c fill:#FFF7ED,stroke:#C2410C,stroke-width:1.4px,color:#0F172A
  classDef t4 fill:#FEFCE8,stroke:#A16207,stroke-width:1.4px,color:#0F172A
  classDef t5 fill:#ECFDF5,stroke:#047857,stroke-width:1.4px,color:#0F172A

  subgraph TIER1 ["1. Client Presentation Tier"]
    direction LR
    WEB["Web Browser SPA<br/>(React 19, Vite 7, TanStack Query)"]:::t1
    PIXI["2D Playback Stage<br/>(Pixi.js v8 Web Worker)"]:::t1
    MOB["Android Companion App<br/>(Flutter v2.0.0 / Dart)"]:::t1
    WV["Offline WebView Stage<br/>(assets/player/player.html)"]:::t1
    WEB <--> PIXI
    MOB <--> WV
  end

  subgraph TIER2 ["2. Security & API Gateway Tier (Spring Security 6)"]
    direction LR
    JWT["JwtFilter & CORS<br/>Stateless Bearer Auth"]:::t2
    RBAC["RBAC Guard<br/>(6 Canonical DB Roles + user_permissions)"]:::t2
    CAP["AccountCapabilityInterceptor &<br/>SuspendedPortalFilter"]:::t2
    JWT --> RBAC --> CAP
  end

  subgraph TIER3 ["3. Application & Domain Service Tier (Spring Boot 3.3.4 — 37 REST Controllers + SSE)"]
    direction LR

    subgraph ENG_SIM ["Ingestion & Physics Verification Core"]
      direction TB
      ING["Problem Ingestion &<br/>OCR Service"]:::t3a
      LAW["PhysicsLawValidator<br/>(GDPT 2018, Max 2 Repairs)"]:::t3a
      RK4["Adaptive RK4 Numerical Solver<br/>+ SHA-256 ComputeResultCache"]:::t3a
      SIM["Simulation & 5-Format<br/>Export Service"]:::t3a
      ING --> LAW --> RK4 --> SIM
    end

    subgraph ENG_CLS ["Classroom & Curriculum Core"]
      direction TB
      CUR["4-Tier GDPT 2018<br/>Curriculum Service (V54)"]:::t3b
      ACT["Class Activity & PRNG<br/>Seeder Service (V59)"]:::t3b
      REP["Teacher Reports & Student<br/>Profile Service (V57)"]:::t3b
      CUR --> ACT --> REP
    end

    subgraph ENG_GOV ["Governance, Billing & Moderation"]
      direction TB
      BIL["School Roster, Monthly Quota &<br/>VNPAY Billing Service"]:::t3c
      MOD["HOD School Review & Reviewer<br/>PUBLIC Moderation (V60-V61)"]:::t3c
      APP["Account Appeals (V56/V58) &<br/>Admin Analytics (V62)"]:::t3c
      MAIL["Customer Usage & Automated<br/>Email Ops (V63-V66)"]:::t3c
    end
  end

  subgraph TIER4 ["4. Data Persistence & Infrastructure Tier (Supabase)"]
    direction TB
    POOL["HikariCP & Supavisor<br/>Transaction Pooler"]:::t4
    PG[("PostgreSQL 15/16<br/>(46 Active Tables, Flyway V1-V66)")]:::t4
    RLS["Row-Level Security<br/>(Tenant school_id Isolation)"]:::t4
    POOL --> PG
    RLS --- PG
  end

  subgraph TIER5 ["5. External Cloud Services & Edge Plane"]
    direction LR
    AI_API["AI Support API<br/>(Vision OCR & Spec Parsing)"]:::t5
    VNPAY["VNPAY Sandbox Gateway<br/>(HmacSHA512 & IPN)"]:::t5
    RESEND["Resend Gateway + Edge<br/>Function (customer-mail)"]:::t5
    STOR["Supabase Storage<br/>(OCR, Appeals & Exports)"]:::t5
  end

  WEB -->|"HTTPS / TLS 1.3 (REST JSON / SSE)"| JWT
  MOB -->|"HTTPS (REST JSON)"| JWT

  CAP --> ENG_SIM
  CAP --> ENG_CLS
  CAP --> ENG_GOV

  ENG_SIM -->|"Spring Data JPA / Hibernate"| POOL
  ENG_CLS -->|"Spring Data JPA / Hibernate"| POOL
  ENG_GOV -->|"Spring Data JPA / Hibernate"| POOL

  ING <-->|"REST JSON / Image"| AI_API
  SIM -->|"Artifact Upload"| STOR
  BIL <-->|"Signed Checkout & IPN"| VNPAY
  MAIL <-->|"Reminders & Webhooks"| RESEND
```
---

## D10. Package Diagram - Web Frontend & Mobile App (`Report 4` — synced 1:1 with `D10_package_frontend_mobile.drawio`)

```mermaid
flowchart TB
  classDef pkg fill:#E1F5FE,stroke:#0F172A,stroke-width:1.2px,color:#0F172A
  classDef ext fill:#E2E8F0,stroke:#0F172A,stroke-width:1.2px,color:#0F172A,font-weight:bold

  subgraph CLIENT ["Client Applications (Presentation & Feature Layers)"]
    direction LR

    subgraph WEB_APP ["react-client/src (React 19 + TypeScript + Vite 7)"]
      direction TB

      subgraph W_APP ["Application Shell Layer"]
        direction LR
        W_ROUTER["app (AppRoutes, hooks)"]:::pkg
        W_CFG["config & styles"]:::pkg
      end

      subgraph W_FEAT ["Feature Packages (features/*)"]
        direction TB
        F_PUB["public, auth & account"]:::pkg
        F_SIM["simulation (PixiJS v8) & curriculum"]:::pkg
        F_LAB["assignments & library"]:::pkg
        F_SCH["school & billing (VNPAY)"]:::pkg
        F_GOV["reviewer, management & support"]:::pkg
      end

      subgraph W_SHARED ["Cross-Cutting Shared Layer (shared/*)"]
        direction LR
        S_API["shared/api & shared/auth"]:::pkg
        S_UI["shared/ui, layout & theme"]:::pkg
        S_LIB["shared/hooks, types & lib"]:::pkg
      end

      W_APP -.-> W_FEAT
      W_FEAT -.-> W_SHARED
    end

    subgraph MOB_APP ["mobile-app/lib (Flutter v2.0.0 / Dart)"]
      direction TB

      subgraph M_FEAT ["Mobile Feature Packages (features/*)"]
        direction TB
        MF_AUTH["auth, home & account"]:::pkg
        MF_LEARN["student, teacher & library"]:::pkg
        MF_SIM["simulation (assets/player/player.html)"]:::pkg
        MF_OPS["school & manager"]:::pkg
      end

      subgraph M_CORE ["Mobile Core & UI Layer"]
        direction LR
        M_CORE_PKG["core (API, JWT, Server)"]:::pkg
        M_UI_PKG["ui (Theme & Widgets)"]:::pkg
      end

      M_FEAT -.-> M_CORE
    end
  end

  BE_API["PhysLive Backend REST API & SSE (HTTPS / TLS 1.3)"]:::ext

  S_API -.->|"REST JSON / SSE"| BE_API
  M_CORE_PKG -.->|"REST JSON"| BE_API
```
---

## D11. Package Diagram - Backend & Edge Function (`Report 4` — synced 1:1 with `D11_package_backend_edge.drawio`)

```mermaid
flowchart TB
  classDef pkg fill:#E1F5FE,stroke:#0F172A,stroke-width:1.2px,color:#0F172A
  classDef edge fill:#F3E8FF,stroke:#0F172A,stroke-width:1.2px,color:#0F172A,font-weight:bold
  classDef ext fill:#E2E8F0,stroke:#0F172A,stroke-width:1.2px,color:#0F172A,font-weight:bold

  subgraph BE_ROOT ["com.example.backend (Spring Boot 3.3.4 Modular Monolith)"]
    direction LR

    subgraph MAIN_STACK ["Core Layered Packages"]
      direction TB

      subgraph L_PRES ["Presentation & Bootstrap Layer"]
        direction LR
        P_BOOT["bootstrap"]:::pkg
        P_BASE["base (base.web, base.crud)"]:::pkg
        P_CTRL["REST Controllers (37) & system.realtime"]:::pkg
      end

      subgraph L_BIZ ["Business Domain Layer (system.*)"]
        direction TB
        B_PHYS["system.problem & system.physics (RK4)"]:::pkg
        B_SIM["system.simulation & system.assignment"]:::pkg
        B_CUR["system.curriculum, library & reviewer"]:::pkg
        B_GOV["system.account, school, operations & support"]:::pkg
      end

      subgraph L_DATA ["Data Access & Integration Layer"]
        direction LR
        D_JPA["Spring Data JPA Repositories"]:::pkg
        D_AI["integration.ai (AI Support Adapters)"]:::pkg
        D_PAY["VNPAY & Resend Clients"]:::pkg
      end

      L_PRES -.-> L_BIZ
      L_BIZ -.-> L_DATA
    end

    subgraph L_CROSS ["Cross-Cutting Layer"]
      direction TB
      C_SEC["security (JwtFilter, RBAC, CapabilityInterceptor)"]:::pkg
      C_CFG["config (Security, VNPAY, Mail Properties)"]:::pkg
      C_EXC["exception (RFC 7807 Handler)"]:::pkg
      C_COM["common (common.dto, common.text)"]:::pkg
    end

    L_PRES -.-> L_CROSS
    L_BIZ -.-> L_CROSS
    L_DATA -.-> L_CROSS
  end

  EXT_PG["PostgreSQL 15/16 (Flyway V1-V66, RLS)"]:::ext
  EXT_AI["AI Support API (OCR & Spec Parsing)"]:::ext
  EXT_VP["VNPAY Sandbox & Resend Gateway"]:::ext
  EXT_EDGE["supabase/functions/customer-mail (Edge)"]:::edge

  D_JPA -.-> EXT_PG
  D_AI -.-> EXT_AI
  D_PAY -.-> EXT_VP
  D_PAY -.-> EXT_EDGE
  EXT_EDGE -.-> EXT_VP
```
---

## D12. Core Logical ERD (`Report 3` mục `3.1.5` — 20 bảng lõi, synced 1:1 with Draw.io `Diagram-ERD.drawio.png`)

```mermaid
erDiagram
  topics ||--o{ content_modules : "branches"
  content_modules ||--o{ grade_levels : "categorizes"
  grade_levels ||--o{ lessons : "structures"
  license_plans ||--o{ schools : "subscribes"
  roles ||--o{ users : "assigns"
  schools ||--o{ users : "employs_or_enrolls"
  schools ||--o{ school_payments : "records"
  schools ||--o{ school_classes : "contains"
  users ||--o{ school_payments : "manager_pays"
  users ||--o{ problem_submissions : "authors"
  lessons ||--o{ problem_submissions : "assigned_under"
  users ||--o{ class_teacher_assignments : "teacher"
  school_classes ||--o{ class_teacher_assignments : "assigns"
  users ||--o{ class_enrollments : "student"
  school_classes ||--o{ class_enrollments : "enrolls"
  problem_submissions ||--o{ specifications : "produces"
  specifications ||--o{ simulations : "modeled_into"
  users ||--o{ simulations : "owns"
  specifications ||--o{ library_items : "specified_by"
  simulations ||--o{ library_items : "shares_model"
  lessons ||--o{ library_items : "mapped_lesson"
  users ||--o{ library_items : "publishes"
  simulations ||--o{ simulation_runs : "executes"
  library_items ||--o{ library_comments : "receives"
  users ||--o{ library_comments : "comments"
  users ||--o{ assignments : "teacher_assigns"
  school_classes ||--o{ assignments : "assigned_to_class"
  specifications ||--o{ assignments : "exercises_spec"
  assignments ||--o{ assignment_submissions : "receives"
  users ||--o{ assignment_submissions : "student_submits"
  users ||--o{ assignment_submissions : "graded_by_teacher"

  topics {
    uuid id PK
    jsonb name
    varchar slug UK
    int sort_order
    boolean enabled
  }
  content_modules {
    uuid id PK
    uuid topic_id FK
    varchar name
    varchar slug
    int sort_order
    boolean active
  }
  grade_levels {
    uuid id PK
    uuid module_id FK
    varchar name
    int sort_order
    boolean active
  }
  lessons {
    uuid id PK
    uuid level_id FK
    varchar name
    varchar slug
    int sort_order
    boolean active
  }
  license_plans {
    varchar code PK
    varchar name
    int student_quota
    int monthly_token_quota
    bigint annual_price_vnd
    boolean active
  }
  schools {
    uuid id PK
    varchar code UK
    varchar name
    varchar plan_code FK
    boolean active
    date license_start
    date license_end
    bigint annual_price_vnd
  }
  roles {
    int id PK
    varchar name UK
  }
  users {
    int id PK
    varchar email UK
    varchar password
    varchar full_name
    int role_id FK
    uuid school_id FK
    boolean active
    varchar account_status
    timestamptz last_login
  }
  school_classes {
    uuid id PK
    uuid school_id FK
    varchar name
    int grade_level
    varchar school_year
    boolean is_active
  }
  school_payments {
    uuid id PK
    uuid school_id FK
    int manager_id FK
    varchar plan_code
    bigint amount_vnd
    varchar purpose
    timestamptz paid_at
  }
  problem_submissions {
    uuid id PK
    int owner_id FK
    uuid lesson_id FK
    varchar source_mode
    varchar status
    text original_text
  }
  class_teacher_assignments {
    uuid id PK
    uuid class_id FK
    int teacher_id FK
    boolean is_active
    timestamptz assigned_at
  }
  class_enrollments {
    uuid id PK
    uuid class_id FK
    int student_id FK
    varchar status
    timestamptz enrolled_at
  }
  specifications {
    uuid id PK
    uuid submission_id FK
    varchar schema_id
    varchar schema_version
    numeric confidence
    jsonb objects
    jsonb quantities
    jsonb relations
  }
  simulations {
    uuid id PK
    uuid specification_id FK
    int owner_id FK
    varchar schema_id
    varchar solver_version
    varchar status
  }
  assignments {
    uuid id PK
    int teacher_id FK
    uuid school_class_id FK
    uuid specification_id FK
    varchar title
    text description
    jsonb questions
    numeric max_score
    boolean auto_grade
    varchar status
    timestamptz due_at
  }
  library_items {
    uuid id PK
    int owner_id FK
    uuid specification_id FK
    uuid simulation_id FK
    uuid lesson_id FK
    varchar title
    varchar visibility
    varchar moderation_status
    boolean active
  }
  simulation_runs {
    uuid id PK
    uuid simulation_id FK
    varchar run_type
    boolean validation_passed
    double duration_seconds
    jsonb result
  }
  assignment_submissions {
    uuid id PK
    uuid assignment_id FK
    int student_id FK
    int graded_by FK
    jsonb predictions
    numeric score
    varchar grading_status
    text feedback
    timestamptz submitted_at
  }
  library_comments {
    uuid id PK
    uuid item_id FK
    int author_id FK
    text body
    timestamptz created_at
  }
```
---

## D12b. Physical ERD Part 1 (`Report 4` mục `2.2` — Identity, RBAC, Schools, VNPAY Billing & Email Ops: 20 Bảng)

> Embedded full Physical ERD in Report 4 Section 2.2: `Drawio/dbdiagram.png` — Interactive web viewer: https://dbdiagram.io/d/6b09e1184af980b2fbaed270

```mermaid
erDiagram
  roles ||--o{ users : "assigns role"
  roles ||--o{ permissions : "scopes role"
  permissions ||--o{ user_permissions : "defines"
  users ||--o{ user_permissions : "grants N-N"
  users ||--o{ users : "deactivated_by"
  users ||--o{ account_appeals : "files appeal"
  account_appeals ||--o{ account_appeal_evidence : "attaches <= 3 V58"
  users ||--o{ account_administration_audits : "audits MANAGER V62"

  license_plans ||--o{ schools : "plan_code / next_plan"
  license_plans ||--o{ school_payments : "billed plan"
  schools ||--o{ users : "school tenant"
  schools ||--o{ school_payments : "pays VNPAY"
  users ||--o{ school_payments : "manager_id"
  schools ||--o{ token_usage_audits : "meters monthly"
  users ||--o{ token_usage_audits : "user_id"

  schools ||--o{ school_classes : "owns classes"
  school_classes ||--o{ class_enrollments : "enrolls student"
  users ||--o{ class_enrollments : "student_id"
  school_classes ||--o{ class_teacher_assignments : "assigns teacher"
  users ||--o{ class_teacher_assignments : "teacher_id"

  schools ||--o{ school_customer_contacts : "logs outreach V63"
  users ||--o{ school_customer_contacts : "actor_id"
  schools ||--o{ school_customer_emails : "sends V64/V66"
  users ||--o{ school_customer_emails : "actor_id"
  school_customer_emails ||--o{ school_customer_email_events : "webhook status"
  school_customer_emails ||--o{ school_customer_email_replies : "inbound reply"
  school_customer_email_replies ||--o{ school_customer_email_reads : "read receipt V65"
  users ||--o{ school_customer_email_reads : "actor_id"
  users ||--o{ support_items : "sender / responder / assigned"

  roles {
    integer id PK
    varchar name UK
  }
  permissions {
    serial id PK
    varchar code UK
    integer role_id FK
    varchar label
  }
  user_permissions {
    integer user_id PK,FK
    integer permission_id PK,FK
    integer granted_by FK
    timestamptz granted_at
  }
  users {
    integer id PK
    varchar email UK
    varchar password
    varchar full_name
    integer role_id FK
    uuid school_id FK
    boolean active
    varchar account_status
    varchar suspension_scope
    uuid suspension_id
    boolean must_change_password
    integer deactivated_by FK
  }
  account_appeals {
    uuid id PK
    integer user_id FK
    varchar reason
    varchar status
    varchar suspension_scope
    uuid school_id
    integer suspended_by
    timestamptz created_at
  }
  account_appeal_evidence {
    uuid id PK
    uuid appeal_id FK
    varchar content_type
    bytea content
  }
  account_administration_audits {
    uuid id PK
    timestamp occurred_at
    integer actor_id
    varchar actor_role
    integer target_id
    varchar action
    text before_state
    text after_state
  }
  license_plans {
    varchar code PK
    varchar name
    integer student_quota
    integer monthly_token_quota
    bigint annual_price_vnd
    boolean active
  }
  schools {
    uuid id PK
    varchar code UK
    varchar name UK
    varchar plan_code FK
    varchar next_plan_code FK
    date license_start
    date license_end
    integer student_quota
    integer monthly_token_quota
    bigint used_tokens
    date token_usage_month
  }
  school_payments {
    uuid id PK
    uuid school_id FK
    varchar plan_code FK
    varchar previous_plan_code FK
    integer manager_id FK
    bigint amount_vnd
    varchar purpose
    varchar status
    varchar provider_transaction_no
    timestamp paid_at
  }
  token_usage_audits {
    uuid id PK
    uuid school_id FK
    integer user_id FK
    bigint tokens
    varchar operation
    date usage_month
    timestamp recorded_at
  }
  school_classes {
    uuid id PK
    uuid school_id FK
    varchar name
    integer grade_level
    varchar school_year
    boolean is_active
  }
  class_enrollments {
    uuid id PK
    uuid class_id FK
    integer student_id FK
    varchar status
    varchar school_year
  }
  class_teacher_assignments {
    uuid id PK
    uuid class_id FK,UK
    integer teacher_id FK
    boolean is_active
    timestamp assigned_at
  }
  school_customer_contacts {
    uuid id PK
    uuid school_id FK
    integer actor_id FK
    varchar channel
    varchar reason
    varchar outcome
    timestamp contacted_at
  }
  school_customer_emails {
    uuid id PK
    uuid school_id FK,UK
    integer actor_id FK
    uuid request_id
    varchar recipient
    varchar reason
    varchar status
    uuid provider_id UK
    varchar reminder_key
  }
  school_customer_email_events {
    varchar event_id PK
    uuid provider_id
    varchar event_type
    varchar delivery_status
    timestamp occurred_at
  }
  school_customer_email_replies {
    uuid id PK
    uuid email_id FK
    uuid provider_id UK
    varchar sender
    text body
    timestamp received_at
  }
  school_customer_email_reads {
    integer actor_id PK,FK
    uuid reply_id PK,FK
    timestamp read_at
  }
  support_items {
    uuid id PK
    integer sender_id FK
    integer responded_by FK
    integer assigned_to_id FK
    uuid law_gap_id
    varchar kind
    varchar status
    boolean reviewer_referred
    jsonb simulation_snapshot
  }
```

---

## D12c. Physical ERD Part 2 (`Report 4` mục `2.2` — Curriculum, Schemas, Benchmarks, Simulations, Library & Activities: 27 Bảng)

```mermaid
erDiagram
  topics ||--o{ content_modules : "groups"
  content_modules ||--o{ grade_levels : "splits"
  grade_levels ||--o{ lessons : "contains"
  schema_versions ||--o{ schema_version_audits : "audits V61"
  users ||--o{ schema_version_audits : "actor_id"

  benchmark_problems ||--o{ gold_annotations : "annotated"
  benchmark_problems ||--o{ benchmark_adjudications : "adjudicated"
  evaluation_runs ||--o{ benchmark_adjudications : "evaluates"

  users ||--o{ problem_submissions : "owner_id"
  lessons ||--o{ problem_submissions : "lesson_id"
  problem_submissions ||--o{ extraction_runs : "logs parse"
  problem_submissions ||--o{ specifications : "produces"
  extraction_runs ||--o{ specifications : "source run"
  specifications ||--o{ simulations : "generates"
  users ||--o{ simulations : "owner_id"
  simulations ||--o{ simulation_runs : "executes"
  users ||--o{ law_gaps : "decided_by / assigned"
  law_gaps ||--o{ law_gap_audits : "audits V67"
  users ||--o{ law_gap_audits : "actor_id"

  users ||--o{ library_folders : "owns"
  library_folders ||--o{ library_items : "organizes"
  simulations ||--o{ library_items : "publishes"
  specifications ||--o{ library_items : "specifies"
  lessons ||--o{ library_items : "maps"
  users ||--o{ library_items : "owner / assigned"
  library_items ||--o{ library_moderation_audits : "audits"
  users ||--o{ library_moderation_audits : "reviewer_id"
  library_items ||--o{ library_comments : "discusses"
  users ||--o{ library_comments : "author_id"
  library_items ||--o{ library_likes : "liked"
  users ||--o{ library_likes : "user_id"

  users ||--o{ assignments : "teacher_id"
  school_classes ||--o{ assignments : "school_class_id"
  library_items ||--o{ assignments : "library_item_id"
  specifications ||--o{ assignments : "specification_id"
  simulation_runs ||--o{ assignments : "assigned_run_id"
  assignments ||--o{ assignment_students : "targets"
  users ||--o{ assignment_students : "student_id"
  assignments ||--o{ assignment_submissions : "collects"
  users ||--o{ assignment_submissions : "student / grader"
  assignment_submissions ||--o{ assignment_grade_changes : "audits V57"
  users ||--o{ assignment_grade_changes : "actor_id"
  assignments ||--o{ student_action_logs : "logs"
  users ||--o{ student_action_logs : "student_id"

  users {
    integer id PK
    varchar email UK
    uuid school_id FK
  }
  school_classes {
    uuid id PK
    uuid school_id FK
    varchar name
  }
  topics {
    uuid id PK
    varchar slug UK
    jsonb name
    varchar code
    boolean enabled
  }
  content_modules {
    uuid id PK
    uuid topic_id FK
    varchar slug
    varchar name
    varchar code
  }
  grade_levels {
    uuid id PK
    uuid module_id FK
    varchar name
    varchar code
  }
  lessons {
    uuid id PK
    uuid level_id FK
    varchar slug
    varchar name
    varchar code
  }
  schema_versions {
    uuid id PK
    varchar schema_id UK
    varchar name
    varchar topic
    varchar version
    jsonb definition
    varchar lifecycle_status
    bigint record_version
  }
  schema_version_audits {
    uuid id PK
    uuid schema_version_id FK
    integer actor_id FK
    varchar action
    varchar from_status
    varchar to_status
  }
  benchmark_problems {
    uuid id PK
    varchar grade_scope
    varchar topic
    varchar source_category
    varchar status
  }
  gold_annotations {
    uuid id PK
    uuid benchmark_problem_id FK
    varchar annotation_status
    jsonb gold_specification
    varchar model_version
  }
  evaluation_runs {
    uuid id PK
    varchar evaluation_type
    varchar status
    integer benchmark_count
    jsonb metrics
  }
  benchmark_adjudications {
    uuid id PK
    uuid benchmark_problem_id FK
    varchar disagreement_state
    jsonb resolved_specification
  }
  problem_submissions {
    uuid id PK
    integer owner_id FK
    uuid lesson_id FK
    varchar source_mode
    varchar status
    uuid current_specification_id
  }
  extraction_runs {
    uuid id PK
    uuid submission_id FK
    varchar extraction_path
    varchar status
    varchar outcome
  }
  specifications {
    uuid id PK
    uuid submission_id FK
    uuid extraction_run_id FK
    varchar schema_id
    varchar confirmation_state
    varchar validation_status
    jsonb quantities
  }
  simulations {
    uuid id PK
    uuid specification_id FK
    integer owner_id FK
    uuid latest_run_id FK
    varchar schema_id
    varchar status
  }
  simulation_runs {
    uuid id PK
    uuid simulation_id FK
    varchar run_type
    boolean validation_passed
    double duration_seconds
    jsonb result
  }
  law_gaps {
    uuid id PK
    varchar gap_key UK
    varchar kind
    varchar topic
    varchar status
    integer decided_by_id FK
    bigint assigned_to_id FK
    timestamptz assigned_at
    uuid source_complaint_id
  }
  law_gap_audits {
    uuid id PK
    uuid law_gap_id FK
    bigint actor_id FK
    varchar action
    varchar from_status
    varchar to_status
    text note
    timestamptz created_at
  }
  library_folders {
    uuid id PK
    integer owner_id UK
    varchar name
    varchar name_key
  }
  library_items {
    uuid id PK
    uuid folder_id FK
    uuid simulation_id FK
    uuid specification_id FK
    uuid lesson_id FK
    integer owner_id FK
    integer assigned_to_id FK
    varchar visibility
    varchar moderation_status
  }
  library_moderation_audits {
    uuid id PK
    uuid library_item_id FK
    integer reviewer_id FK
    varchar from_status
    varchar to_status
  }
  library_comments {
    uuid id PK
    uuid item_id FK
    integer author_id FK
    text body
  }
  library_likes {
    uuid item_id PK,FK
    integer user_id PK,FK
  }
  assignments {
    uuid id PK
    integer teacher_id FK
    uuid school_class_id FK
    uuid library_item_id FK
    uuid specification_id FK
    uuid assigned_simulation_run_id FK
    boolean allow_late_submission
    timestamp due_at
  }
  assignment_students {
    integer student_id PK,FK
    uuid assignment_id PK,FK
  }
  assignment_submissions {
    uuid id PK
    uuid assignment_id FK,UK
    integer student_id FK
    integer graded_by FK
    jsonb assigned_parameters
    jsonb predictions
    numeric score
    varchar grading_status
  }
  assignment_grade_changes {
    uuid id PK
    uuid submission_id FK
    integer actor_id FK
    varchar event_type
    numeric new_score
    varchar reason
  }
  student_action_logs {
    uuid id PK
    uuid assignment_id FK
    integer student_id FK
    varchar action
    jsonb payload
  }
```
---

## D13. Class Diagram - CD-01 / F1: B2B Licensing, VNPAY Billing, Scope Appeals & Email Ops (`Report 4` mục `3.1.1` — synced 1:1 with `CD1_F1_billing_governance_email.drawio`)

```mermaid
classDiagram
  class AdminOperationsService {
    <<Service>>
    -AdminAuditRepo adminAuditRepo
    -AccountAppealService appealSvc
    +manageManagerAccountCrud(req) UserDto
    +getPeriodAnalyticsOverview(range) AnalyticsDto
    +listValidationRunAudits(filter) Page
  }
  class SchoolPaymentService {
    <<Service>>
    -VnpayProperties vnpayProps
    -SchoolPaymentRepo paymentRepo
    +createCheckoutUrl(schoolId, plan) String
    +handleIpnWebhook(params) IpnStatus
    +reconcileRequiresReview(id) void
  }
  class AiQuotaAndLicenseService {
    <<Service>>
    -SchoolRepo schoolRepo
    -TokenUsageAuditRepo tokenAuditRepo
    +consumeTokensRequiresNew(schoolId, used) void
    +resetMonthlyQuotaNoRollover() int
    +checkLicenseAndGraceMode(schoolId) LicenseState
  }
  class SchoolImportAndRosterService {
    <<Service>>
    -SchoolRepo schoolRepo
    -SchoolClassRepo classRepo
    -AiQuotaAndLicenseService quotaSvc
    +previewCsvBatch(mode, file) ImportPreview
    +commitCsvRosterAtomic(batch) ImportSummary
    +assignTeacherToClassHOD(classId, tId) void
  }
  class AccountAppealService {
    <<Service>>
    -AccountAppealRepo appealRepo
    -AppealEvidenceRepo evidenceRepo
    +submitAppeal(userId, msg) AppealDto
    +uploadPrivateEvidence(id, files) void
    +resolveByScope(id, actor, dec) void
  }
  class CustomerEmailOpsService {
    <<Service>>
    -CustomerContactRepo contactRepo
    -CustomerEmailRepo emailRepo
    +logOutreachContact(req) ContactDto
    +dispatchAutomatedReminders() void
    +handleResendWebhook(sig, evt) void
    +markInboxReadReceipt(msgId) void
  }

  AdminOperationsService ..> SchoolPaymentService : audits revenue
  AdminOperationsService --> AccountAppealService : resolves SYSTEM V56
  SchoolPaymentService --> AiQuotaAndLicenseService : activates plan
  SchoolImportAndRosterService --> AiQuotaAndLicenseService : checks seat cap
  CustomerEmailOpsService ..> AiQuotaAndLicenseService : reads 30d & quota
```

---

## D14. Class Diagram - CD-02 / F2: Ingestion, AI Support Parsing & Adaptive RK4 Verification (`Report 4` mục `3.2.1` — synced 1:1 with `CD2_F2_ingestion_rk4_verification.drawio`)

```mermaid
classDiagram
  class AIController {
    <<RestController>>
    -AIService ai
    -UploadProperties upload
    +understandText(req)
    +understandImage(file)
    +generate(req)
    +revise(req)
    +compute(req)
  }
  class AIService {
    <<Service>>
    -SchemaService schemas
    -PhysicsLawValidator validator
    -AdaptiveRk4Solver rk4Solver
    -ComputeResultCache resultCache
    -int MAX_MODEL_REPAIRS = 2
    +understandText(text, ownerId)
    +understandImage(file, ownerId)
    +generate(req) SimulationDto
    +compute(req) RunSnapshotDto
    +revise(req) SimulationDto
  }
  class SimulationService {
    <<Service>>
    -SimulationRepo simulationRepo
    -SimulationRunRepo runRepo
    -ComputeResultCache resultCache
    -AccountAccessService access
    +history(ownerId) List
    +getById(id) SimulationDto
    +getShared(id) SimulationDto
    +replay(simId, runId) RunSnapshotDto
  }
  class SchemaService {
    <<Service>>
    -SchemaVersionRepo schemaRepo
    -SchemaVersionAuditRepo auditRepo
    +createDraft(req) SchemaVersion
    +dryRun(id) ValidationResult
    +approveSinglePerFamily(id) void
    +activeContract(topicSlug) JsonNode
  }
  class PhysicsLawValidator {
    <<Component>>
    -Map lawCatalogue
    -List conservationRules
    -List dimensionalRules
    +checkUnitsSI(spec) UnitReport
    +validateLawInvariants(spec, steps) Verdict
    +checkConservationLaws(steps) LawReport
  }
  class AdaptiveRk4Solver {
    <<Component>>
    -int maxSteps
    -double absTol
    -double relTol
    +integrate(odeSystem, tSpan) Timeline
    +computeEnergyDelta(steps) double
  }
  class ComputeResultCache {
    <<Component>>
    -Map digestCache
    +computeDigestSha256(spec, params) String
    +getOrCompute(key, supplier) RunSnapshot
  }

  AIController --> AIService : delegates
  SimulationService ..> AIService : recomputes
  AIService --> SchemaService : loads V60 contract
  AIService --> PhysicsLawValidator : verifies (max 2)
  AIService --> AdaptiveRk4Solver : solves ODE
  AIService --> ComputeResultCache : writes SHA-256
  SimulationService ..> ComputeResultCache : reads timeline
```

---

## D15a. Class Diagram - CD-03 / F3: Interactive 2D Classroom Player & Activity Engine (`Report 4` mục `3.3.1` — synced 1:1 with `CD3_F3_classroom_poe_player.drawio`)

```mermaid
classDiagram
  class SimulationWorkspace {
    <<React 19 UI>>
    -TanStackQuery queryClient
    -SimulationZustandStore store
    +onUnderstandProblem() void
    +onConfirmClarifyChips(chips) void
    +onSliderRecompute(params) void
    +onAssignActivity(payload) void
  }
  class SvgPixiWorkerStage {
    <<PixiJS v8 Worker>>
    -Worker worker
    -VisualContract contract
    +initWorkerStage(contract) void
    +renderKeyframe(tSeconds) void
    +drawForceVectors(forces) void
  }
  class MobileSimulationPlayer {
    <<Flutter Android v2.0>>
    -WebViewController webView
    -String stageAsset
    +loadOfflineTimeline(json) void
    +postParameterUpdate(params) void
    +submitStudentWork(poe) void
  }
  class AssignmentController {
    <<RestController>>
    -AssignmentService assignmentSvc
    -TeacherClassReportService reportSvc
    +createActivity(req) AssignmentDto
    +submitPoePrediction(id, req) void
    +completeSubmission(id, req) void
    +reopenAttempt(id, subId) void
  }
  class AssignmentService {
    <<Service>>
    -AssignmentRepo assignmentRepo
    -SubmissionRepo submissionRepo
    -GradeChangeRepo gradeChangeRepo
    -AssignmentDeadlinePolicy deadlinePolicy
    +generateStudentPrngSeed(id, stId) JsonNode
    +verifyPoeLockBeforePlay(id, stId) boolean
    +saveTeacherFeedbackAndScore(subId) void
    +reopenForRetry(subId) void
  }
  class AssignmentDeadlinePolicy {
    <<DomainPolicy>>
    -boolean allowLateSubmission
    -Instant dueAt
    +canSubmit(now) boolean
    +settleMissedDeadlines() int
  }
  class TeacherClassReportService {
    <<Service>>
    -EnrollmentRepo enrollmentRepo
    -SubmissionRepo submissionRepo
    +getClassReport(classId) ReportDto
    +getStudentProfile(classId, stId) ProfileDto
    +exportGradesCsvUtf8(classId) byte[]
  }

  SimulationWorkspace --> SvgPixiWorkerStage : renders 60 FPS
  SimulationWorkspace ..> AssignmentController : REST JSON
  MobileSimulationPlayer ..> AssignmentController : REST JSON / sync
  AssignmentController --> AssignmentService : delegates
  AssignmentService --> AssignmentDeadlinePolicy : enforces V59
  TeacherClassReportService ..> AssignmentService : reads V57
```

---

## D15b. Class Diagram - CD-04 / F4: Community Library, Two-Tier Moderation & Export (`Report 4` mục `3.4.1` — synced 1:1 with `CD4_F4_library_moderation_export.drawio`)

```mermaid
classDiagram
  class LibraryController {
    <<RestController>>
    -LibraryService librarySvc
    -ExportService exportSvc
    +listPublicCommunity(filter) Page
    +listPersonalAndSchool(filter) Page
    +cloneToPersonalLibrary(itemId) LibraryItemDto
    +exportSimulation(simId, fmt) ResponseEntity
  }
  class LibraryService {
    <<Service>>
    -LibraryItemRepo itemRepo
    -LibraryFolderRepo folderRepo
    -LibraryCommentRepo commentRepo
    +publishItem(req, visibility) LibraryItemDto
    +organizeFolderTree(folderReq) FolderDto
    +addCommentAndLike(itemId, body) void
  }
  class ExportService {
    <<Service>>
    -ApachePdfBox pdfBoxEngine
    -SimulationService simSvc
    +exportJsonOrCsv(simId, fmt) byte[]
    +exportWorksheetPdf(simId) byte[]
    +exportOfflineHtmlOrSlides(simId) String
  }
  class SchoolLibraryModerationService {
    <<Service - HOD>>
    -LibraryItemRepo itemRepo
    -LibraryModerationAuditRepo auditRepo
    +listPendingSchoolItems(schoolId) List
    +reviewSchoolAcademicPhysics(itemId, dec) void
  }
  class LibraryModerationService {
    <<Service - Reviewer>>
    -LibraryItemRepo itemRepo
    -LibraryModerationAuditRepo auditRepo
    +claimPublicSubmission(itemId, revId) void
    +moderatePublicStandards(itemId, dec) void
  }
  class SupportComplaintAndLawGapService {
    <<Service>>
    -SupportItemRepo supportRepo
    -LawGapRepo lawGapRepo
    +submitDirectComplaint(simSnapshot) TicketDto
    +resolveReviewerComplaint(ticketId) void
    +escalateComplaintToLawGap(ticketId) LawGapDto
  }

  LibraryController --> LibraryService : delegates
  LibraryController ..> ExportService : exports 5 formats
  LibraryService --> SchoolLibraryModerationService : submits SCHOOL
  LibraryService --> LibraryModerationService : submits PUBLIC
  LibraryModerationService ..> SupportComplaintAndLawGapService : links V61 complaints
  SchoolLibraryModerationService ..> ExportService : verifies contract
```
---

## D16. SD-01 (F1): VNPAY HmacSHA512 IPN Verification & Atomic Monthly Quota (`Report 4` mục `3.1.3` — synced 1:1 with `SD01_F1_vnpay_ipn_monthly_quota.drawio`)

```mermaid
sequenceDiagram
  autonumber
  actor U as School / Guest
  participant UI as Web SPA (/signup, /billing)
  participant CTRL as SchoolPaymentController
  participant SVC as SchoolPaymentService
  participant VP as VNPAY Sandbox Gateway
  participant QTA as AiQuotaAndLicenseService
  participant DB as PostgreSQL (Supabase V1-V66)

  U->>UI: Select annual LicensePlan & trigger checkout
  UI->>CTRL: POST /api/school-payments/checkout (planCode)
  CTRL->>SVC: createCheckoutUrl(schoolId, planCode)
  SVC->>DB: INSERT INTO school_payments (status = PENDING)
  SVC->>SVC: Sign vnp_SecureHash (HmacSHA512)
  SVC-->>CTRL: Signed VNPAY URL
  CTRL-->>UI: HTTP 200 (redirectUrl)
  U->>VP: Complete payment in VNPAY Sandbox
  VP->>CTRL: GET IPN Webhook (vnp_ResponseCode, Hash)
  CTRL->>SVC: handleIpnWebhook(params)
  SVC->>SVC: Verify HmacSHA512 & amount match
  alt IPN Valid & Seat Quota Consistent
    SVC->>DB: UPDATE school_payments SET status = PAID
    SVC->>QTA: activateSchoolLicense(license_start/end, quota)
    QTA->>DB: UPDATE schools SET active = true & reset meter
  else Seat Quota Conflict / Invalid Hash
    SVC->>DB: Flag payment = REQUIRES_REVIEW (Manager audit)
  end
  Note over SVC,DB: Atomic Quota Metering: REQUIRES_NEW + SELECT ... FOR UPDATE (Monthly No-Rollover Reset)
  UI->>QTA: consumeTokensRequiresNew(schoolId, used)
  QTA->>DB: INSERT token_usage_audits / Guard Grace Mode
  QTA-->>U: Allow AI Support OR HTTP 403/429 (Grace / Exhausted)
```

---

## D17. SD-02 (F1): B2B Customer Usage, Automated Reminders & Resend / customer-mail (`Report 4` mục `3.1.4` — synced 1:1 with `SD02_F1_customer_usage_resend_email.drawio`)

```mermaid
sequenceDiagram
  autonumber
  actor MGR as Manager / Cron
  participant UI as Web SPA (/manager/emails)
  participant CTRL as CustomerEmail*Controllers
  participant SVC as CustomerEmailOpsService
  participant EDGE as Edge Function (customer-mail)
  participant RES as Resend Email Gateway
  participant DB as PostgreSQL (Flyway V63-V66)

  MGR->>UI: Export customer usage CSV & add V63 outreach note
  UI->>CTRL: POST /api/manager/customer-contacts
  CTRL->>SVC: logOutreachContact(req)
  SVC->>DB: INSERT INTO school_customer_contacts (V63)
  MGR->>SVC: V66 Scheduler / Manual Reminder Trigger
  SVC->>DB: Query schools expiring <= 30d or low monthly quota
  DB-->>SVC: Target school contact list
  Note over SVC,RES: Outbound Email Delivery via Supabase Edge Function (customer-mail) & Resend API
  SVC->>EDGE: POST /functions/v1/customer-mail (template, recipient)
  EDGE->>RES: Send transactional reminder email (HTTPS)
  RES-->>EDGE: Return Resend messageId
  SVC->>DB: INSERT INTO school_customer_emails (V64 / V66)
  opt Resend Webhook Event & Manager Inbox Read Receipt
    RES->>EDGE: POST webhook (delivered / opened / reply)
    EDGE->>CTRL: Forward signed webhook payload
    CTRL->>SVC: handleResendWebhook(signature, event)
    SVC->>DB: INSERT email_events & email_replies (V64)
    MGR->>UI: Open thread in /manager/emails
    UI->>SVC: POST /read-receipt (V65)
    SVC->>DB: INSERT school_customer_email_reads (V65)
  end
```

---

## D18. SD-03 (F2): Multi-Modal Problem Ingestion & AI Support Parsing (`Report 4` mục `3.2.3` — synced 1:1 with `SD03_F2_problem_ingestion_ai_parsing.drawio`)

```mermaid
sequenceDiagram
  autonumber
  actor T as Teacher
  participant UI as Web SPA (/workspace)
  participant CTRL as AIController
  participant SVC as AIService
  participant SCH as SchemaService (V60)
  participant AI as AI Support API (OCR & Spec)
  participant DB as PostgreSQL (Supabase V1-V66)

  T->>UI: Paste physics text or upload image (<= 10 MB)
  alt Image Upload Source Mode
    UI->>CTRL: POST /api/simulation/understand-image (MultipartFile)
    CTRL->>SVC: understandImage(file, ownerId)
    SVC->>AI: Extract Vietnamese/English statement & LaTeX
    AI-->>UI: Return OCR text for teacher verification
    T->>UI: Confirm extracted problem statement
  else Text Ingestion Flow
    UI->>CTRL: POST /api/simulation/understand (ProblemTextDto)
    CTRL->>SVC: understandText(text, ownerId)
  end
  SVC->>SCH: activeContract(topicSlug) — 1 APPROVED per family (V60)
  SCH-->>SVC: Return SchemaVersion contract & bounds
  SVC->>AI: POST structured spec extraction request
  Note over SVC,AI: SI Unit Normalization & Physical Parameter Extraction (AI Support)
  AI-->>SVC: Return draft specification JSON + confidence
  opt Missing Friction / Boundary Assumptions
    SVC-->>UI: SSE / JSON ClarifyQuestion chips
    UI-->>T: Render clarification chips (select assumptions)
    T->>UI: Select boundary condition chip
    UI->>CTRL: POST /api/simulation/generate (ClarifiedAnswer)
    CTRL->>SVC: resolveMissingConditions(answer)
  end
  SVC->>DB: INSERT problem_submissions & specifications
  SVC-->>CTRL: Extracted Specification JSON
  CTRL-->>UI: HTTP 201 Created
  UI-->>T: Display parsed SI quantities & formulas
```

---

## D19. SD-04 (F2): Adaptive RK4 Verification & Bounded Self-Repair (`Report 4` mục `3.2.4` — synced 1:1 with `SD04_F2_rk4_verification_self_repair.drawio`)

```mermaid
sequenceDiagram
  autonumber
  actor U as Teacher / Client
  participant CTRL as AIController
  participant SVC as AIService
  participant CACHE as ComputeResultCache (SHA-256)
  participant RK4 as AdaptiveRk4Solver
  participant LAW as PhysicsLawValidator
  participant DB as PostgreSQL / LawGapRepo

  U->>CTRL: Trigger build or live parameter slider /compute
  CTRL->>SVC: generate(req) / compute(req)
  SVC->>CACHE: computeDigestSha256(spec, params)
  alt ComputeResultCache HIT
    CACHE-->>SVC: Return cached deterministic RunSnapshot
    SVC-->>CTRL: Cached timeline contract
  else ComputeResultCache MISS -> Bounded Verification Loop
    Note over SVC,LAW: Bounded Self-Repair Strictly Capped at MAX_MODEL_REPAIRS = 2
    loop attempt = 0 .. MAX_MODEL_REPAIRS (2)
      SVC->>RK4: integrate(odeSystem, tSpan, absTol, relTol)
      RK4-->>SVC: Solved state timeline & keyframes
      SVC->>LAW: checkUnitsSI(spec) & validateLawInvariants(spec, steps)
      LAW-->>SVC: VerificationVerdict (Verified / Partly / Illustrative / Flagged)
      alt Law Invariant Violation Detected
        SVC->>SVC: If attempt < 2 -> invoke bounded model repair
      else attempt == 2 Exhausted
        SVC->>DB: Tag FLAGGED & INSERT INTO law_gaps (Reviewer triage)
      end
    end
    SVC->>DB: INSERT INTO simulations & simulation_runs
    SVC->>CACHE: put(sha256Digest, verifiedRunSnapshot)
  end
  CTRL-->>U: Render PixiJS v8 timeline + Law Badge
```

---

## D20. SD-05 (F3): Class Activity Assignment, PRNG Seeding & Late Policy (`Report 4` mục `3.3.3` — synced 1:1 with `SD05_F3_assignment_prng_late_policy.drawio`)

```mermaid
sequenceDiagram
  autonumber
  actor U as Teacher / Student
  participant CLI as Web / Flutter Client
  participant CTRL as AssignmentController
  participant SVC as AssignmentService
  participant POL as AssignmentDeadlinePolicy (V59)
  participant DB as PostgreSQL (Flyway V1-V66)

  U->>CLI: Select verified simulation & pedagogical mode (POE / Meas / Inv / Free)
  CLI->>CTRL: POST /api/v1/assignments (bounds, dueAt, allow_late_submission)
  CTRL->>SVC: createActivity(req, teacherId)
  SVC->>DB: Verify school_classes RLS, simulation & INSERT assignments
  SVC-->>CTRL: AssignmentDto
  CTRL-->>CLI: HTTP 201 Published to Class
  U->>CLI: Student opens assigned activity (Web / Android)
  CLI->>CTRL: GET /api/v1/assignments/{id}/student-view
  CTRL->>SVC: resolveStudentActivity(assignmentId, studentId)
  Note over SVC,POL: Anti-Cheat PRNG Seed: Deterministic per (student_id + assignment_id)
  SVC->>POL: canSubmit(now, dueAt, allowLateSubmission)
  alt Past dueAt AND allow_late_submission == false (V59)
    SVC->>DB: Settle unsubmitted status -> MISSED_DEADLINE (0 pts)
    SVC-->>CTRL: Locked overdue response
    CTRL-->>CLI: Show MISSED_DEADLINE banner
  else Submission Window Active
    SVC->>SVC: generateStudentPrngSeed(assignmentId, studentId)
    SVC->>DB: Persist/load assigned_parameters JSONB
    SVC-->>CTRL: Personalized bounds + POE Step 1 gate
    CTRL-->>U: Display personalized parameters & hypothesis input
  end
```

---

## D21. SD-06 (F3): Student POE Prediction Lock, 2D Playback & Teacher Reopen (`Report 4` mục `3.3.4` — synced 1:1 with `SD06_F3_student_poe_playback_reopen.drawio`)

```mermaid
sequenceDiagram
  autonumber
  actor U as Student / Teacher
  participant UI as Web SPA / Android Workbench
  participant STG as PixiJS v8 / WebView Stage
  participant CTRL as AssignmentController
  participant SVC as Assignment & Report Service
  participant DB as PostgreSQL (Flyway V57)

  U->>UI: Enter Step 1 POE hypothesis & lock prediction
  UI->>CTRL: POST /api/v1/assignments/{id}/prediction
  CTRL->>SVC: savePoePrediction(assignmentId, studentId, hypothesis)
  SVC->>DB: Persist predictions JSONB & unlock canvas gate
  SVC-->>UI: HTTP 200 (POE Canvas Unlocked)
  Note over UI,STG: Sandboxed 60 FPS Offline Playback (Web Worker / assets/player/player.html)
  UI->>STG: Play pre-solved RK4 keyframes & measure
  UI->>CTRL: POST /complete (student_action_logs + answers)
  CTRL->>SVC: completeSubmission(req)
  SVC->>DB: INSERT assignment_submissions & student_action_logs
  U->>UI: Teacher opens /lab/reports & authorized student profile
  UI->>SVC: getClassReport(classId) / getStudentProfile(studentId)
  SVC-->>UI: Return POE comparison, telemetry & formative score
  alt Teacher Adjusts Score / Writes Formative Note
    UI->>CTRL: PUT /submissions/{subId}/grade-note
    CTRL->>SVC: saveTeacherFeedbackAndScore(subId, score, note)
    SVC->>DB: INSERT INTO assignment_grade_changes audit trail (V57)
  else Teacher Clicks Reopen (Tra bai lam lai)
    UI->>CTRL: POST /submissions/{subId}/reopen
    CTRL->>SVC: reopenForRetry(subId)
    SVC->>DB: UPDATE SET retry_allowed = true, grading_status = RETURNED
    SVC-->>U: Student receives retry access on Web & Mobile
  end
```

---

## D22. SD-07 (F4): Two-Tier Sharing (HOD vs Reviewer) & Complaint Snapshot (`Report 4` mục `3.4.3` — synced 1:1 with `SD07_F4_two_tier_moderation_complaints.drawio`)

```mermaid
sequenceDiagram
  autonumber
  actor U as Teacher / HOD / Rev
  participant UI as Web SPA (/department, /reviewer)
  participant CTRL as LibraryModerationController
  participant HOD as SchoolLibraryModService (HOD)
  participant REV as LibraryModerationSvc (Reviewer)
  participant SUP as Support & LawGap Service (V61)
  participant DB as PostgreSQL (Flyway V60-V61)

  U->>UI: Teacher submits verified simulation to Library (SCHOOL or PUBLIC)
  UI->>CTRL: POST /api/library/items/{id}/submit (visibility)
  alt Tier 1: SCHOOL Visibility — HOD Internal Academic Physics Review (/department)
    U->>UI: HOD (STAFF) opens /department review queue
    UI->>HOD: listPendingSchoolItems(schoolId) -> reviewSchoolAcademicPhysics(dec)
    HOD->>DB: UPDATE library_items & library_moderation_audits (SCHOOL)
    HOD-->>U: Approved item visible within Tenant School Library
  else Tier 2: PUBLIC Visibility — Reviewer Community & Cultural Standards Review
    U->>UI: Reviewer claims item in /reviewer/moderation
    UI->>REV: claimPublicSubmission(itemId, reviewerId) (V61)
    REV->>REV: Check community standards & cultural appropriateness
    REV->>DB: UPDATE status = APPROVED -> visible on /community
  end
  Note over CTRL,DB: Direct Teacher COMPLAINT (V61): Freezes simulation_snapshot -> Sent Directly to Reviewer (Manager Read-Only)
  opt Direct Teacher Simulation COMPLAINT
    U->>UI: Submit complaint at /lab/complaints
    UI->>SUP: submitDirectComplaint(simId, snapshot) -> support_items (COMPLAINT)
    SUP->>DB: Persist frozen simulation_snapshot JSONB (V61)
    U->>UI: Reviewer inspects complaint at /reviewer/complaints
    UI->>SUP: resolveReviewerComplaint() / escalateComplaintToLawGap()
    SUP->>DB: INSERT law_gaps & link law_gap_id (V61)
  end
```

---

## D23. SD-08 (F4): 5-Format Portable Export & Scope-Separated Suspension Appeal (`Report 4` mục `3.4.4` — synced 1:1 with `SD08_F4_portable_export_scope_appeals.drawio`)

```mermaid
sequenceDiagram
  autonumber
  actor U as User / Authority
  participant UI as Web SPA (/workspace, /support)
  participant CTRL as Export & Appeal Controllers
  participant EXP as ExportService (PDFBox / HTML)
  participant APP as AccountAppealService (V56/V58)
  participant DB as PostgreSQL & Supabase Storage

  U->>UI: Click Export Deliverable (json / csv / pdf / html / slides)
  UI->>CTRL: GET /api/export/{simId}?format=...
  CTRL->>EXP: exportSimulationArtifact(simId, fmt)
  EXP->>DB: Load verified Specification & RK4 RunSnapshot
  EXP->>EXP: Generate Apache PDFBox worksheet or standalone Offline HTML
  EXP-->>UI: Stream portable deliverable file
  UI-->>U: Download offline artifact
  Note over CTRL,DB: Scope-Separated Suspension (V56): SUSPENDED_READ_ONLY Can Appeal with <= 3 Private Images (V58)
  U->>UI: Suspended user opens /support -> submits formal appeal
  UI->>CTRL: POST /api/appeals + multipart evidence images (<= 3)
  CTRL->>APP: submitAppeal & uploadPrivateEvidence(id, files)
  APP->>DB: Store account_appeals & account_appeal_evidence (V58)
  U->>UI: Authority (SCHOOL / MANAGER / ADMIN) opens appeal queue
  UI->>CTRL: POST /api/appeals/{id}/resolve (decision)
  CTRL->>APP: resolveByScope(appealId, actor, decision)
  alt Authority Role Matches Account suspension_scope (V56)
    APP->>DB: UPDATE users SET account_status = ACTIVE (V62 audit if MANAGER)
    APP-->>U: Full role write capabilities restored
  else Cross-Scope Violation (e.g. SCHOOL attempts to unlock SYSTEM)
    APP-->>U: Reject with HTTP 403 Forbidden (scope isolation enforced)
  end
```
