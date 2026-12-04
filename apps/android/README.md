# apps/android

Jetpack Compose client for Android (package prefix `com.waytogether`). Owner agent: `kotlin-android` (`.kiro/agents/kotlin-android.md`). The client calls the same backend API as the web client, using the contracts in `packages/contracts/`.

## Targets

- minSdk 24, compileSdk 36, targetSdk 36.
- Kotlin 2.4.21, Android Gradle Plugin 9.5.3 with built-in Kotlin, Gradle 9.9.3, JDK 17 bytecode (CI runs on JDK 21).

## Modules

- `app`: launcher activity, Hilt application, adaptive root navigation (`WayTogetherRoot.kt`), account tab, and the screenshot and Compose tests.
- `core-designsystem`: Material 3 theme with the Notebook and Professional palettes, light and dark, and dynamic colour on API 31 and later.
- `core-network`: Ktor client (OkHttp engine, in-memory cookie session, `X-WayTogether-Client` header), wire models, and `WayTogetherApi`.
- `feature-auth`: sign-in and sign-up screen.
- `feature-maps`: maps list and map overview in a list-detail layout.
- `feature-plan`: read-only plan with dated and unscheduled stops.
- `feature-mapview`: MapLibre map with one pin per stop that has a place.

## Adaptive layout

- Navigation: `NavigationSuiteScaffold` shows a bottom bar on compact windows and a rail on medium windows. On expanded windows (width 840 dp or more) it shows a permanent drawer.
- Maps list and detail use `NavigableListDetailPaneScaffold`. A book-posture fold splits the panes at the hinge through the default directive.
- Edge-to-edge is enabled in `MainActivity`. Screens use `safeDrawingPadding()`.
- Predictive back is enabled with `android:enableOnBackInvokedCallback="true"`.

## Build and run

Gradle wrapper files are not committed. Generate them once on a machine with Gradle installed:

- `gradle wrapper --gradle-version 9.9.3` inside `apps/android/`, which writes `gradlew`, `gradlew.bat`, and `gradle/wrapper/gradle-wrapper.jar`.

Then run:

- Lint and static checks: `./gradlew ktlintCheck detekt lint`
- Unit tests: `./gradlew testDebugUnitTest`
- Screenshots: `./gradlew recordRoborazziDebug` writes PNGs to `app/build/outputs/roborazzi/`.
- Debug build: `./gradlew assembleDebug`

The API base URL comes from the Gradle property `waytogether.apiBaseUrl`, with the default `https://api.example.com/v1`. Pass it on the command line: `./gradlew assembleDebug -Pwaytogether.apiBaseUrl=https://your-api.example/v1`.

## Known gaps

- Sign-in fails against the backend until the contract and backend accept the `android` client value. `packages/contracts/openapi.yaml` (`WayTogetherClient`) and `services/backend/src/common/csrf.guard.ts` currently accept only `web`. The architect must change both paths.
- DTOs in `core-network/src/main/kotlin/com/waytogether/network/ApiModels.kt` are written by hand, covering only the fields the client reads. They are not generated from the contract yet.
- Session cookies live in memory. The user signs in again after the app restarts.
- Location is not requested. The map view has no location permission flow yet.
- The plan screen is read-only and does not show the rich-text plan. The Hocuspocus document sync is not implemented.
- Map style choice takes the first style returned by `GET /map-styles`.
- Screenshot tests run under Robolectric. The tabletop posture cannot be reproduced there, so it is not covered. No emulator job runs in CI yet.
- The Gradle build has not been run in this repository yet. The first CI run is the first compile.
