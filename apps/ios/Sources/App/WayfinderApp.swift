// SwiftUI entry point for the Wayfinder iOS app; builds the API client from configuration and shows RootView or a configuration error.
import SwiftUI
import DesignSystem
import WayfinderCore

@main
struct WayfinderApp: App {
    private let api: (any WayfinderAPI)? = try? AppEnvironment.makeAPI()

    var body: some Scene {
        WindowGroup {
            if let api {
                RootView(api: api)
                    .environment(\.palette, Palette.make(.notebook))
            } else {
                Text("error.configuration", bundle: .main)
                    .padding()
            }
        }
    }
}
