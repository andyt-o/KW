// swift-tools-version:5.10
// SwiftPM manifest for WayTogetherCore, DesignSystem, and their tests; the Xcode app is generated from project.yml.
import PackageDescription

let package = Package(
    name: "WayTogetherKit",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "WayTogetherCore", targets: ["WayTogetherCore"]),
        .library(name: "DesignSystem", targets: ["DesignSystem"]),
    ],
    dependencies: [],
    targets: [
        .target(
            name: "WayTogetherCore",
            path: "Sources/Core/Networking"
        ),
        .target(
            name: "DesignSystem",
            path: "Sources/Core/UI"
        ),
        .testTarget(
            name: "WayTogetherCoreTests",
            dependencies: ["WayTogetherCore"],
            path: "Tests/CoreTests"
        ),
    ]
)
