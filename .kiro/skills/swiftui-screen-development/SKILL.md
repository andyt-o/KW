---
name: swiftui-screen-development
description: Build SwiftUI screens and view models in apps/ios (phase 3). Use when adding a screen, a reusable view, or networking-backed state to the iOS app.
---

# SwiftUI Screen Development

## Authority

- Requirements: `.kiro/specs/waytogether-trip-planner/requirements.md`. iOS is phase 3 (15.2) and starts after the web client is deployed.
- Visual design: `.kiro/specs/styling.md`, applied where tokens make sense on native.
- `apps/ios/` holds only a README today. The first step of the phase is creating `Package.swift`.

## When to use

Adding or changing a screen, a reusable view, or a view model that loads data from the WayTogether API, once the iOS phase has started.

## Steps

1. **Pick the location.** Feature code goes in `Sources/<Feature>/` with `Views/` and `ViewModels/` subfolders. Shared UI goes in `Sources/Core/UI/`.
2. **Model the state.** Give each screen a view model marked `@MainActor` and an enum describing its states: `idle`, `loading`, `loaded(T)`, `failed(WayTogetherError)`.
3. **Use the contract models.** Decode API responses into models generated from `packages/contracts/`. Do not duplicate them by hand.
4. **Call the network with async/await.** Use the shared API client in `Sources/Core/Networking/`. Cancel tasks on disappear.
5. **Make it accessible.** Add `.accessibilityLabel` for icons and controls. Support Dynamic Type. Check VoiceOver order.
6. **Localize.** Use `String(localized:)` or a `Localizable.xcstrings` key. No hardcoded user-facing text.
7. **Check.** Run `swift build` and `swiftlint` in `apps/ios`. Run `swift test` only when tests were requested.

## Checks

- View models are `@MainActor`. No network calls in `body`.
- Every state in the enum has a view.
- No tokens stored outside the Keychain.
