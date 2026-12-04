---
name: android-map-and-location
description: Integrate the map and fused location in apps/android (phase 2), including map rendering, markers, route overlays, and runtime permission flows. Use when adding map or location features to the Android app.
---

# Android Map and Location

## Authority

- Requirements section 6 defines the map, markers, and location precision. Android is phase 2 (15.2).
- Providers and keys: `docs/api_list.md` and `docs/map-provider-keys.md`. Provider keys never enter the app.
- `apps/android/` holds only a README today; the map work starts with the phase.

## When to use

Showing a map, placing markers or route overlays, or requesting the device location, once the Android phase has started.

## Steps

1. **Choose the renderer.** Use the MapLibre Android SDK, per the provider decision in `docs/api_list.md`.
2. **Get the style from the backend.** Fetch style or tile configuration from the WayTogether API. Do not put provider keys in `AndroidManifest.xml`, `strings.xml`, or a committed `local.properties`.
3. **Request permission at the right time.** Show a rationale first, then request `ACCESS_COARSE_LOCATION` or `ACCESS_FINE_LOCATION` with the Activity Result API.
4. **Handle denial.** Support both "denied" and "permanently denied". Keep the feature usable without location.
5. **Reduce precision.** Use coarse location when the feature allows it. Round coordinates before sending them to the API.
6. **Manage lifecycle.** Pause and resume the map view with the Compose lifecycle. Remove listeners on dispose.
7. **Check.** Run `./gradlew :feature-<name>:build` and the lint tasks. Verify on an emulator with a mock location.

## Checks

- Location is requested only after a user action that needs it.
- Permission rationale text is user-facing and localized.
- No provider key is committed to the project.
