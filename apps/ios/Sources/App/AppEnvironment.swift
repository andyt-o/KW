// Reads the API base URL from the build configuration and builds the shared API client for the app.
import Foundation
import WayTogetherCore

enum AppEnvironment {
    static func makeAPI(bundle: Bundle = .main) throws -> any WayTogetherAPI {
        guard let text = bundle.object(forInfoDictionaryKey: "WayTogetherAPIBaseURL") as? String,
              let url = URL(string: text),
              url.scheme == "https" else {
            throw WayTogetherError.configuration
        }
        return APIClient(baseURL: url)
    }
}
