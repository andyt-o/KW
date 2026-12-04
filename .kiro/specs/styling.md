# Styling: Wayfinder Visual Design

Status: draft 3. Section 5 uses the atlas palette (draft 3). Draft 2 added user-selectable themes and preferences. Items marked "Confirm" need your decision before the web client is built.

## 1. Design direction

Wayfinder ships with two built-in themes, and every user can switch between them and adjust the look in settings.

- Notebook (default): a travel journal the group writes on together. The plan is a paper-like canvas, annotations look like sticky notes and stickers, and the map sits behind the plan as a quiet backdrop.
- Professional: a clean, plain layout for users who want a document-style planner. Flat surfaces, no rotation, no sticker styling, and a neutral palette.

Both themes use the same components, the same tokens, and the same behavior. A theme changes tokens and a few component variants. It never changes what a control does.

Seasonal accents are out of scope for the app. The Kiroween 2026 acknowledgment stays in the README only.

## 2. Themes

- 2.1 A theme is a named set of design tokens plus component variants. Built-in themes are `notebook` and `professional`.
- 2.2 The default for a new user is `notebook`.
- 2.3 A user switches themes in settings. The change applies at once, without a reload.
- 2.4 Each theme declares whether it supports dark mode. Notebook and Professional each ship a light and a dark variant (Confirm).
- 2.5 A trip owner can set a default theme for a trip. A member's own theme choice still applies to what that member sees.
- 2.6 Theme definitions are data, not code. Adding a theme means adding a token file and registering it, without changing components.

## 3. Preferences and customization

Preferences are stored per user on the backend, so they follow the user across devices. Until a user signs in, preferences are stored in the browser. Preferences never contain personal data beyond the settings listed here, which keeps them within the data collection rules in the requirements (section 12).

Appearance:

- 3.1 Theme: notebook or professional.
- 3.2 Color mode: light, dark, or follow the system setting.
- 3.3 Accent color: a small set of preset accents for the primary color. Custom hex input is not offered, so contrast stays checked.
- 3.4 Font family: Fraunces and Inter for headings and interface text, or a system font stack.
- 3.5 Interface zoom: 90%, 100%, 110%, 125%, or 150%.
- 3.6 Text size: small, default, or large. Changes body text only, not the plan's zoom.
- 3.7 Density: comfortable or compact spacing for lists and forms.

Plan and annotations:

- 3.8 Plan format: rich-text document layout (paper page or continuous canvas).
- 3.9 Annotation style: sticky notes with rotation, or flat cards without rotation. The professional theme sets this to flat by default.
- 3.10 Sticker and icon visibility: show or hide decorative stickers. Functional icons (transport modes, status) always show.
- 3.11 Default annotation color: one of the pastel note colors, or neutral.

Map:

- 3.12 Map base style: choose from the styles offered by the configured providers. The choice is limited to options the backend lists, so no unlisted provider is loaded.
- 3.13 Map labels: on or off.
- 3.14 Route line style: solid, or dashed for non-driving modes.

Motion and accessibility:

- 3.15 Reduced motion: on, off, or follow the system setting. Turning it on stops note rotation and all transitions.
- 3.16 High contrast: on or off. Raises border and text contrast above the AA minimum.
- 3.17 Focus ring style: default or thicker.

Notifications and language:

- 3.18 Display language: one of the languages in the message catalog (requirements 16.4).
- 3.19 Date and time format: 12-hour or 24-hour, and day-first or month-first.
- 3.20 Units: metric or imperial, for distance on route options.

Reset:

- 3.21 Each preference group has a "reset to theme default" action. A full "reset all settings" action is also available.

## 4. Typography

Fonts are open-source (SIL Open Font License) and served locally through Fontsource. The app does not send visitor requests to a third-party font CDN.

- Display and headings: Fraunces, variable weight. Notebook theme uses it for trip titles and plan headings. Professional theme uses Inter for headings.
- Interface text: Inter, variable weight. Used in both themes.
- Annotation text: Caveat. Notebook theme only, for note and sticker labels. Professional theme uses Inter for annotation text.
- Monospace (developer views only): JetBrains Mono. Not shown to end users.

Type scale (rem, base 16px, before the user's zoom and text size settings are applied):

- Display: 2.5 rem, weight 600.
- Heading 1: 2.0 rem, weight 600.
- Heading 2: 1.5 rem, weight 600.
- Heading 3: 1.2 rem, weight 600.
- Body: 1.0 rem, weight 400, line height 1.6.
- Small (captions, timestamps, source labels): 0.875 rem, weight 400.
- Annotation label: 1.1 rem, weight 500.

Text size setting scales body text between 0.9 and 1.25 times the base. Body text never goes below 16px at the default setting. Line length for the plan document is capped at about 70 characters.

## 5. Color palette

Colors are named by role. Each theme defines its own values for the same role names, so components read the role name and never a hex value.

The notebook palette follows the atlas direction in `docs/ui_refactor/Wayfinder-agent-blueprint.md`: warm white and ivory surfaces, charcoal ink, forest green for the principal action, dark teal for supporting actions and routes, and terracotta used sparingly.

Notebook theme, light (default):

- `paper`: #FAF7F0. Page background and contour margins.
- `surface`: #FFFFFF. Cards, dialogs, and form fields.
- `ink`: #1E2A32. Primary text. About 13.7:1 on `paper`.
- `ink-muted`: #4F5B62. Secondary text and captions. About 6.5:1 on `paper`.
- `line`: #D8D0BE. Dividers and card borders (decorative, not a text color).
- `line-strong`: #7E7563. Input borders and outline controls. 3:1 or more on `paper` and `surface`.
- `primary`: #3D6A28 (forest green). Primary buttons, the selected tab underline, and the focus ring. About 6.0:1 on `paper`.
- `primary-ink`: #FFFFFF. Text on `primary`.
- `primary-tint`: #E3ECD6. Soft background for selected rows, selected tabs, and hover. Text on it is `ink`.
- `secondary`: #1D5F5C (dark teal). Links, supporting actions, and route lines.
- `accent`: #A4482A (terracotta). Used sparingly: the selected stop, one stop category, or a route that must stand apart.
- `accent-ink`: #FFFFFF. Text on `accent`.

Professional theme, light:

- `paper`: #F5F7FA. Page background.
- `surface`: #FFFFFF. Cards, dialogs, and fields.
- `ink`: #1A202C. Primary text.
- `ink-muted`: #4A5568. Secondary text.
- `line`: #CBD2DC. Borders and dividers.
- `line-strong`: #7B8594. Input borders and outline controls.
- `primary`: #1D4ED8 (blue). Primary buttons and selected states.
- `primary-ink`: #FFFFFF.
- `primary-tint`: #E6EEFD.
- `secondary`: #0F766E (teal). Route lines and supporting actions.
- `accent`: #9A4A12. Selected stop and categories.
- `accent-ink`: #FFFFFF.

Shared status and promotion roles (both themes, adjusted per theme for contrast):

- `success`: #2F7D4F.
- `warning`: #9A6700.
- `danger`: #B42318.
- `promo`: #6B4FA0 (plum). Promotions. Always paired with a text label or icon.

Notebook sticky-note colors (pastel, used only for note annotations):

- `note-yellow`: #FFF1A8
- `note-pink`: #FFD6E0
- `note-green`: #D8F0C9
- `note-blue`: #D6E9FF

Dark variants:

- Notebook dark: `paper` #1A1D1C, `surface` #23282A, `ink` #EEECE5, `ink-muted` #B9C0BB, `line` #4B524F, `line-strong` #8C938F, `primary` #8FC56B with `primary-ink` #14200F, `primary-tint` #2E3A2B, `secondary` #7FD0C8, `accent` #F0A287 with `accent-ink` #14200F, `promo` #C4B0F2.
- Professional dark: `paper` #111827, `surface` #1F2937, `primary` #6FA3FA with `primary-ink` #0B1220, `primary-tint` #1E3A66, `accent` #FDBA74 with `accent-ink` #1C1208.

Every role pair named in `src/styles/themes/contrast.test.ts` meets WCAG 2.2 AA: text at 4.5:1, and non-text UI and fills at 3:1. The test checks the list of pairs in both themes and both color modes.

Accent presets (setting 3.3) replace only `primary` and `secondary`. Each preset is checked against both `paper` and `surface`.

Member colors (presence cursors and name pills) are a fixed set of six, shared by both themes:

- #B5482A, #1F6F6B, #6B4FA0, #9A6700, #2F7D4F, #1D4ED8.

Map colors follow the map style, except stop markers and route lines, which use `primary`, `secondary`, and `accent`.

## 6. Iconography

- UI icons: Lucide (ISC license), used as Svelte components. One stroke width (2 px) in both themes.
- Annotation stickers (notebook theme only): a small set of original or permissively licensed SVG icons. Confirm the source. Each sticker needs a license entry in `docs/`.
- Transport mode icons: one per mode (walking, vehicle, bus, train, plane), the same in both themes.
- Icon-only buttons always have an accessible label and a visible tooltip on hover or focus.
- Icons are 20 px in controls and 24 px in navigation. Color follows the surrounding text color.

## 7. Layout and components

Both themes use the same three-area shell: top bar, plan canvas, and map panel. On narrow screens the map becomes a tab beside the plan.

- Spacing uses a 4 px base scale: 4, 8, 12, 16, 24, 32, 48. Density setting 3.7 scales the spacing for lists and forms only.
- Corner radius: notebook 8 px for cards and inputs, professional 6 px. Both use 999 px for chips and badges.
- Elevation: notebook has a soft shadow on floating notes and dialogs. Professional uses a border instead of a shadow on cards.
- Notebook annotations are draggable cards with slight rotation (up to 2 degrees), which setting 3.9 can turn off. Professional annotations are flat cards with no rotation.
- Presence cursors show each member's name in a pill with that member's color.

## 8. Motion

- Short transitions only, 150 to 200 ms, for hover, focus, and panel changes.
- Dragging an annotation has no easing delay, so it tracks the pointer.
- All motion stops when reduced motion is on (setting 3.15).

## 9. Accessibility

Targets are WCAG 2.2 AA (see requirements 16.3). High contrast (setting 3.16) raises the bar further.

- Body text contrast is at least 4.5:1. Large text and UI components are at least 3:1.
- Focus rings are visible on every interactive element, using a 2 px `primary` outline with a 2 px offset. Setting 3.17 can make it thicker.
- Every annotation is reachable by keyboard, with arrow keys to move and Enter to edit.
- Color is never the only signal. Roles, statuses, and promotions use text or icons too.
- Touch targets are at least 44 by 44 px on touch screens.
- Zoom (setting 3.5) must not break the layout at 150%.

## 10. Implementation notes

These notes guide the Svelte build. They do not add packages yet.

- Tokens live in `apps/web/src/styles/themes/`, one file per theme (`notebook.css`, `professional.css`), plus a shared `base.css`.
- A theme is applied by setting a `data-theme` attribute and a `data-color-mode` attribute on the root element. Preferences set CSS custom properties for zoom, text size, and density.
- Components read tokens only. No hardcoded hex values in components.
- Preferences are a typed object validated at the backend boundary. The web client keeps a copy in `localStorage` for signed-out users.
- Fonts load through Fontsource, with `font-display: swap`.
- Icons come in as individual Svelte components, so unused icons are not bundled.
- The map style is limited to the options the backend returns.

## 11. Open decisions to confirm

- Confirm the default theme is notebook, and professional is the alternative.
- Confirm the typefaces for each theme.
- Confirm whether dark variants ship in release 1, for both themes.
- Confirm the source of the sticker set and its license.
- Confirm whether trip owners can set a default theme for a trip (2.5).
- Confirm which preferences are stored on the backend and which stay in the browser.
- Confirm the settings that need account data are within the privacy scope in requirements section 12.
