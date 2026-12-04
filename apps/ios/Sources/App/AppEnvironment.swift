// Reads the API base URL from the build configuration and builds the shared API client for the app.
import Foundation
import WayfinderCore

enum AppEnvironment {
    static func makeAPI(bundle: Bundle = .main) throws -> any WayfinderAPI {
        guard let text = bundle.object(forInfoDictionaryKey: "WayfinderAPIBaseURL") as? String,
              let url = URL(string: text),
              url.scheme == "https" else {
            throw WayfinderError.configuration
        }
        return APIClient(baseURL: url)
    }
}
