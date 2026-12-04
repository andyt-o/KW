---
name: ios-map-and-location
description: Integrate the map and Core Location in apps/ios (phase 3), including map rendering, markers, route overlays, and location permission flows. Use when adding map or location features to the iOS app.
---

# iOS Map and Location

## Authority

- Requirements section 6 defines the map, markers, and location precision. iOS is phase 3 (15.2).
- Providers and keys: `docs/api_list.md` and `docs/map-provider-keys.md`. Provider keys never enter the app bundle.
- `apps/ios/` holds only a README today; the map work starts with the phase.

## When to use

Showing a map, placing markers or route overlays, or requesting the user's location, once the iOS phase has started.

## Steps

1. **Choose the renderer.** Use MapLibre Native (open source).
2. **Get the style from the backend.** Fetch style or tile configuration from the WayTogether API. Do not put provider keys in `Info.plist` or the binary.
3. **Request permission at the right time.** Show an in-app explanation first, then call `CLLocationManager.requestWhenInUseAuthorization()`. Add the usage string to `Info.plist`, written for the user.
4. **Handle denial.** If permission is denied, the feature shows a clear path to Settings and keeps working without location.
5. **Reduce precision.** Round coordinates to the precision the feature needs before sending them to the API.
6. **Manage overlays.** Update annotations and overlays incrementally. Remove them when the view disappears.
7. **Check.** Run `swift build` in `apps/ios`. Verify on a simulator with a simulated location.

## Checks

- Location is requested only after a user action that needs it.
- The usage description string exists and is user-facing.
- No provider key is committed to the project.
