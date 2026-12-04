---
name: web-map-view
description: Build the interactive map view in apps/web with MapLibre GL JS, including markers, route lines, and map events. Use when adding or changing map rendering on the web client.
---

# Web Map View

## Authority

- The map page is `#/trips/:id/map` in `docs/pages.md`. The plan and lists must keep working when the map cannot render.
- Stop markers and route lines use `primary` and `secondary` from `.kiro/specs/styling.md`; other map colors follow the style.
- MapLibre v6 requires WebGL2. The wrapper in `apps/web/src/lib/map/` checks it with `supportsWebGL2()` and exposes the v6 loader, with a v5 fallback.
- Requirements 6 and 7 define markers, route overlays, and the fallback message.

## When to use

Rendering map tiles, adding markers or route overlays, or handling map interactions on the web.

## Steps

1. **Load the style from the backend.** Request the style URL from the WayTogether API. Do not embed provider keys in the client bundle.
2. **Check the renderer first.** Call `supportsWebGL2()`. When it fails, render the "map unavailable" state and keep the rest of the page usable.
3. **Create the map once.** Initialize MapLibre inside `$effect` with a bound element. Remove it when the effect tears down with `map.remove()`.
4. **Manage overlays as data.** Add markers and route lines as GeoJSON sources and layers. Update the source data rather than recreating layers.
5. **Handle events.** Debounce viewport requests to the API. Use `moveend`, not `move`, for fetches.
6. **Respect privacy.** Request the user's location only after a user action. Round coordinates to the precision the feature needs before sending them to the API.
7. **Degrade gracefully.** If tiles or the style fail to load, show a message in the map area and keep the plan and lists usable.
8. **Check.** Run `pnpm --filter @waytogether/web lint`, `typecheck`, and `build`. Verify the map renders in a dev build and that the fallback appears when WebGL2 is disabled.

## Checks

- Map and layer objects are cleaned up on teardown.
- No provider API key appears in the client code or bundle.
- Coordinates sent to the API are rounded as specified.
- The page keeps its plan and lists when the map is unavailable.
