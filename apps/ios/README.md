# apps/ios

SwiftUI client for iOS. Owner agent: `swift-ios` (`.kiro/agents/swift-ios.md`).

## Layout

- `project.yml`: XcodeGen spec for the app, unit tests, and UI tests. Generates `WayTogether.xcodeproj` (not committed).
- `Package.swift`: SwiftPM package for `WayTogetherCore` (`Sources/Core/Networking/`) and `DesignSystem` (`Sources/Core/UI/`), with the Core tests.
- `Sources/App/`: entry point, root layout, configuration, and `Localizable.xcstrings`.
- `Sources/Auth/`, `Sources/Maps/`, `Sources/Plan/`, `Sources/Map/`: features, each with `Views/` and `ViewModels/`.
- `Tests/CoreTests/`: XCTest suites for the API client (URLProtocol stub).
- `Tests/AppTests/`: view-model tests with a scripted API double.
- `Tests/UITests/`: XCUITest smoke test that attaches a screenshot.
- `codemagic.yaml`: iOS 17 test fallback for Codemagic (the repo must be connected there).

## Commands

Run from `apps/ios`. Xcode 26 or newer on macOS is required.

- Generate the project: `xcodegen generate`
- Lint: `swiftlint lint --strict`
- Core tests: `swift test --filter WayTogetherCoreTests`
- App and UI tests: `xcodebuild test -project WayTogether.xcodeproj -scheme WayTogether -destination 'platform=iOS Simulator,name=iPhone 17 Pro,OS=26.5' CODE_SIGNING_ALLOWED=NO`

The API base URL comes from `WAYTOGETHER_API_BASE_URL` in `project.yml`. The current value is a placeholder.
