// swift-tools-version:5.10
// SwiftPM manifest for WayfinderCore, DesignSystem, and their tests; the Xcode app is generated from project.yml.
import PackageDescription

let package = Package(
    name: "WayfinderKit",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "WayfinderCore", targets: ["WayfinderCore"]),
        .library(name: "DesignSystem", targets: ["DesignSystem"]),
    ],
    dependencies: [],
    targets: [
        .target(
            name: "WayfinderCore",
            path: "Sources/Core/Networking"
        ),
        .target(
            name: "DesignSystem",
            path: "Sources/Core/UI"
        ),
        .testTarget(
            name: "WayfinderCoreTests",
            dependencies: ["WayfinderCore"],
            path: "Tests/CoreTests"
        ),
    ]
)
