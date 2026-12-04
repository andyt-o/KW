---
inclusion: always
---

# Code Standards

These rules apply to every language in the repo. Language-specific details are in each agent's profile and skill.

## General

- Keep functions small and single-purpose. Name things for what they do.
- TypeScript runs in `strict` mode. Do not use `any`, `@ts-ignore`, or non-null assertions to silence errors.
- Prefer explicit errors over silent defaults. Never swallow an exception that hides a failure the user must know about; when a failure is intentionally ignored, fall back to a safe default.
- Remove dead code instead of commenting it out.
- Follow the comment convention in `AGENTS.md`: one brief header per source file stating its purpose and where it is used. Do not narrate reasoning or restate the code in comments.
- Keep TODOs tied to an issue reference.

## Security

- Validate all input at the trust boundary: HTTP handlers, deep links, and database results that come from outside. In the backend, validate with `class-validator` DTOs.
- Use parameterized SQL only, through the `pg` pool. Never build SQL with string concatenation.
- Store credentials in environment variables (backend), the iOS Keychain, or the Android Keystore. Never in source, plist, or resource files.
- Never log tokens, passwords, API keys, or raw user coordinates tied to an identity. Provider keys are returned only where the requirements record the decision.
- Use HTTPS for all network calls. Pin certificates only when the architect asks for it.
- Hash passwords with `crypto.scrypt` and a per-user salt; compare with `crypto.timingSafeEqual`.

## Errors and logging

- Return a consistent error shape from the API: `{ "error": { "code": "...", "message": "..." } }`. The shared schema is `packages/contracts/schemas/error.json`.
- Map domain errors to that shape in one exception filter in the backend, not per route.
- Log with structured fields. Use levels: `error` for failures needing action, `warn` for recoverable issues, `info` for lifecycle events, `debug` for development only.

## Accessibility and i18n (clients)

- Every interactive element has an accessibility label.
- No hardcoded user-facing strings. Route them through the platform's localization layer.
- The web client supports 13 locales, with English fallback, plural forms, and `dir` for Arabic. Follow requirements 24.28.
- Target WCAG 2.2 AA, and follow `.kiro/specs/styling.md` for contrast, focus, and motion.

## UI and theming (web)

- Components read design tokens only. No hardcoded hex values; the token roles and values are in `.kiro/specs/styling.md`.
- Follow the Svelte 5 runes model (`$state`, `$derived`, `$effect`). Do not mix runes with legacy stores.
- Keep map and layer objects cleaned up on unmount.

## Reviews

- Keep changes focused. A change that touches more than one owned area should be split, unless the architect approved it as one unit.
- Describe behavior changes in the commit body.
