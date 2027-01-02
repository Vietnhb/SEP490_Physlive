# PhysLive

**Interactive Physics Simulation Platform for High School Teachers**
Nền tảng mô phỏng vật lý tương tác dành cho giáo viên trung học phổ thông

A teacher types or photographs a physics problem. PhysLive builds a 2D simulation, solves it on the server with a fourth-order Runge–Kutta method, and checks every time step against the physics laws of Vietnam's 2018 programme (Grades 10–12). Teachers then give it to a class, and students predict, measure, and explain.

- Website: https://physlive.tech
- Capstone project FA26SE309, group GFA26SE173, FPT University

| Member | Student ID |
| --- | --- |
| Nguyễn Hoàng Bảo Việt (Leader) | SE183457 |
| Trần Bảo Minh | SE184103 |
| Nguyễn Thế Hùng | SE183807 |
| Võ Trần Tuấn Kiệt | SE182808 |

Supervisor: Nguyễn Tấn Phúc

## Structure

| Folder | Content |
| --- | --- |
| `backend/` | Java 21, Spring Boot 3.3: REST API, solver, law checks, database migrations |
| `react-client/` | React 19, TypeScript, Vite 7: the Web application and the PixiJS player |
| `mobile-app/` | Flutter: the Android app for every role |
| `supabase/functions/` | Email function, used when the main email service cannot send |
| `.github/workflows/` | Automated checks for the three parts |

## Requirements

Java 21, Node.js 22 or newer, PostgreSQL 16 or newer, and Docker for the container setup. The app needs Flutter 3.41.9 and Android SDK 36.

## Run on your machine

```sh
git clone https://github.com/Vietnhb/SEP490_Physlive.git
cd SEP490_Physlive
cp backend/.env.example backend/.env.local            # fill in the database, JWT, AI, VNPAY and email values
cp react-client/.env.example react-client/.env.local
```

Backend, at http://localhost:8080:

```sh
cd backend
./mvnw spring-boot:run          # Windows: .\mvnw.cmd spring-boot:run
```

Web, at http://localhost:5173:

```sh
cd react-client
npm ci --ignore-scripts
npm run dev
```

Android app: see [mobile-app/README.md](mobile-app/README.md).

### A new, empty database

The first migrations add to tables that JPA creates, so an empty database needs two starts:

1. Start once with `FLYWAY_ENABLED=false`, `JPA_DDL_AUTO=update`, `BOOTSTRAP_CATALOGS_ENABLED=false`, then stop.
2. Start again with `FLYWAY_ENABLED=true`, `FLYWAY_BASELINE_ON_MIGRATE=true`, `JPA_DDL_AUTO=validate`, `BOOTSTRAP_CATALOGS_ENABLED=true`.

After that, keep `FLYWAY_BASELINE_ON_MIGRATE=false`, `FLYWAY_ENABLED=true`, and `JPA_DDL_AUTO=validate`.

### With Docker

```sh
docker compose up --build -d    # Web at :5173, API at :8080, PostgreSQL at :5432
```

## Check

| Part | Command |
| --- | --- |
| Backend | `./mvnw test` |
| Web | `npm run check` (architecture, lint, types, build) and `npm test` |
| Mobile | `flutter analyze` |

## Deployment

| Part | Where | How a new version arrives |
| --- | --- | --- |
| Web | Vercel, physlive.tech | Built from `main` |
| API | Oracle Cloud VPS behind Cloudflare, api.physlive.tech | Installed from `main` after the checks pass |
| Database | Supabase PostgreSQL 17 | Flyway migrations, run when the API starts |

Secrets are set on each service and are never stored in this repository.
