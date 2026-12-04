# apps/ios

SwiftUI client for iOS. Owner agent: `swift-ios` (`.kiro/agents/swift-ios.md`).

## Layout

- `project.yml`: XcodeGen spec for the app, unit tests, and UI tests. Generates `Wayfinder.xcodeproj` (not committed).
- `Package.swift`: SwiftPM package for `WayfinderCore` (`Sources/Core/Networking/`) and `DesignSystem` (`Sources/Core/UI/`), with the Core tests.
- `Sources/App/`: entry point, root layout, configuration, and `Localizable.xcstrings`.
- `Sources/Auth/`, `Sources/Maps/`, `Sources/Plan/`, `Sources/Map/`: features, each with `Views/` and `ViewModels/`.
- `Tests/CoreTests/`: XCTest suites for the API client (URLProtocol stub).
- `Tests/AppTests/`: view-model tests with a scripted API double.
- `Tests/UITests/`: XCUITest smoke test that attaches a screenshot.
- `codemagic.yaml` at the repository root: iOS 17.5 tests (Xcode 15.4) and newest-iOS tests on Codemagic, which reads its config only from the root.

## Commands

Run from `apps/ios`. Xcode 26 or newer on macOS is required.

- Generate the project: `xcodegen generate`
- Lint: `swiftlint lint --strict`
- Core tests: `swift test --filter WayfinderCoreTests`
- App and UI tests: `xcodebuild test -project Wayfinder.xcodeproj -scheme Wayfinder -destination 'platform=iOS Simulator,name=iPhone 17 Pro,OS=26.5' CODE_SIGNING_ALLOWED=NO`

The API base URL comes from `WAYFINDER_API_BASE_URL` in `project.yml`. The current value is a placeholder.
