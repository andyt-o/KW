---
name: compose-screen-development
description: Build Jetpack Compose screens and ViewModels in apps/android (phase 2). Use when adding a screen, a reusable composable, or API-backed UI state to the Android app.
---

# Compose Screen Development

## Authority

- Requirements: `.kiro/specs/waytogether-trip-planner/requirements.md`. Android is phase 2 (15.2) and starts after the web client is deployed.
- Visual design: `.kiro/specs/styling.md`, applied where tokens make sense on native.
- `apps/android/` holds only a README today. The first step of the phase is creating the Gradle root (`settings.gradle.kts`, `build.gradle.kts`).

## When to use

Adding or changing a screen, a reusable composable, or a ViewModel that loads data from the WayTogether API, once the Android phase has started.

## Steps

1. **Pick the module.** Put feature screens in `feature-<name>/`. Put shared UI in `core-ui/`. Put networking and data in `core-network/` and `core-data/`.
2. **Model the state.** Expose a single immutable `UiState` sealed type from the ViewModel through `StateFlow`. Cover `Loading`, `Content`, and `Error`.
3. **Use contract models.** Use the models generated from `packages/contracts/`. Do not duplicate them by hand.
4. **Inject dependencies with Hilt.** Declare repositories in the core modules and bind them in a Hilt module.
5. **Write the composable.** Keep composables stateless where possible. Hoist state and pass events up. Use `collectAsStateWithLifecycle()`.
6. **Make it accessible.** Set `contentDescription` on icons and `semantics` where needed. Support font scaling and check TalkBack order.
7. **Localize.** Use `stringResource` with keys in `strings.xml`. No hardcoded user-facing text.
8. **Check.** Run `./gradlew :feature-<name>:build`, `ktlintCheck`, and `detekt`.

## Checks

- ViewModels do not hold references to Context or Activity.
- Every `UiState` branch has a composable.
- No secrets in resources or committed `BuildConfig` fields.
