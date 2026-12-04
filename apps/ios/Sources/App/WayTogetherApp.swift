// SwiftUI entry point for the WayTogether iOS app; builds the API client from configuration and shows RootView or a configuration error.
import SwiftUI
import DesignSystem
import WayTogetherCore

@main
struct WayTogetherApp: App {
    private let api: (any WayTogetherAPI)? = try? AppEnvironment.makeAPI()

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
