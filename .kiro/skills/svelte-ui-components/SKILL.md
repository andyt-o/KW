---
name: svelte-ui-components
description: Build Svelte 5 pages and components in apps/web. Use when creating routes, reusable components, forms, or API-backed views for the trip planner.
---

# Svelte UI Components

## Authority

- Design tokens, themes, and typography: `.kiro/specs/styling.md`. Read roles from `src/styles/themes/notebook.css` and `professional.css`. No hardcoded hex values.
- Routes and page status: `docs/pages.md`.
- States and rules: `.kiro/specs/waytogether-trip-planner/requirements.md`.

## When to use

Adding a page, a reusable component, a form, or a view that loads data from the WayTogether API.

## Steps

1. **Pick the location.** Pages go in `src/pages/<Page>.svelte` and are wired from `src/App.svelte` with hash routes. Reusable components go in `src/lib/<name>/` with an `index.ts`.
2. **Type the data.** Import request and response types generated from `packages/contracts/`. Do not hand-write them.
3. **Fetch through the API layer.** Put calls in a typed client under `src/lib/`. Components do not call `fetch` directly.
4. **Use runes.** State with `$state`, derived values with `$derived`, side effects with `$effect`. Do not add Svelte stores.
5. **Handle all states.** Render loading, empty, error (using the shared error shape), and success states.
6. **Make it accessible.** Use semantic elements, visible focus states, and an accessible name for every control. Target WCAG 2.2 AA, including contrast and reduced motion from the styling spec.
7. **Localize.** Route user-facing strings through the i18n layer. No hardcoded strings.
8. **Check.** Run `pnpm --filter @waytogether/web lint`, `typecheck`, and `build`.

## Checks

- No `any` and no `@ts-ignore` added.
- No hardcoded user-facing strings.
- No color value that is not a token from the styling spec.
- The page works with keyboard alone and at 150% zoom.
