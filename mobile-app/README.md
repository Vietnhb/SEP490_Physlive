# PhysLive Android

A native Flutter app for every role of PhysLive. Guests can open the community library before signing in.

| Role | In the app |
| --- | --- |
| Student | Assignments, prediction before the simulation, lab notebook, handing in, scores and comments, school and community library |
| Teacher | Classes, giving assignments, grading, sending work back, gradebook, class reports, library, reporting a wrong simulation |
| Department head | The same as a teacher, with class assignment and the school's review queue |
| School | Accounts, classes, promotion, reports, plan, unlock requests |
| Reviewer | Community submissions, physics topics, law gaps, teachers' reports |
| Manager | Schools, accounts, plans, payments, usage, email log, support |
| Admin | Platform statistics, user directory, manager accounts |

Only on the Web: creating simulations, importing lists, paying, and editing laws.

## The simulation stage

Every control, reading and slider is native. Only the authored scene is drawn by the web player's own PixiJS runtime. It runs offline from `assets/player/player.html`, in a sandboxed frame with no network access, and the drawing happens in a worker on OffscreenCanvas. The physics comes from the backend as a timeline, so the phone only replays it.

`player.html` is generated from the web sources. Rebuild it whenever `react-client/src/features/simulation/engine/pixiRuntime.ts` or PixiJS changes:

```sh
cd ../react-client && node scripts/build-mobile-player.mjs
```

## Run

Use Flutter 3.41.9 and Android SDK 36 or newer.

```sh
flutter pub get
flutter run
```

A debug build talks to the backend on the developer's machine through the emulator (`http://10.0.2.2:8080/api`). The address is set in code only (there is no server picker in the app). A release build gets its address at build time:

```sh
flutter build apk --release --dart-define=PHYSLIVE_API_URL=https://your-physlive-deployment.example/api
```

Production addresses must use HTTPS. Plain HTTP is accepted only for localhost and 10.0.2.2, and cleartext traffic is enabled only in debug builds.

Release signing reads android/key.properties with storeFile, storePassword, keyAlias and keyPassword. storeFile is relative to the android directory. The keystore and properties are ignored by git.
