// Error type for every API call; the UI maps it to a localized message key.
import Foundation

public enum WayTogetherError: Error, Equatable, Sendable {
    case api(status: Int, code: String)
    case transport
    case invalidResponse
    case decoding
    case configuration

    public var messageKey: String {
        switch self {
        case .api(let status, _) where status == 401:
            return "error.signed_out"
        case .transport:
            return "error.network"
        case .configuration:
            return "error.configuration"
        case .api, .invalidResponse, .decoding:
            return "error.generic"
        }
    }
}

public struct ErrorEnvelope: Decodable, Sendable {
    public struct Body: Decodable, Sendable {
        public let code: String
        public let message: String
    }

    public let error: Body
}
