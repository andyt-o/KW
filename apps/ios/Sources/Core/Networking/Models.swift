// Codable payloads mirroring packages/contracts/schemas for the iOS screens; fields not used on iOS yet are left out.
import Foundation

public struct CurrentUser: Codable, Equatable, Sendable {
    public let id: String
    public let label: String
    public let isGuest: Bool
    public let email: String?
}

public struct MapSummary: Codable, Equatable, Sendable, Identifiable {
    public let id: String
    public let name: String
    public let visibility: String
    public let defaultTheme: String
    public let role: String?
}

public struct Place: Codable, Equatable, Sendable {
    public struct Address: Codable, Equatable, Sendable {
        public let formatted: String
    }

    public let id: String
    public let name: String
    public let address: Address?
    public let latitude: Double
    public let longitude: Double
}

public struct Stop: Codable, Equatable, Sendable, Identifiable {
    public let id: String
    public let mapId: String
    public let place: Place?
    public let label: String?
    public let scheduledAt: Date?
}

public struct Page<Item: Codable & Equatable & Sendable>: Codable, Equatable, Sendable {
    public let items: [Item]
    public let nextCursor: String?
}

public struct MapStyle: Codable, Equatable, Sendable, Identifiable {
    public let id: String
    public let name: String
    public let styleUrl: URL
}

public struct CurrentTerms: Codable, Equatable, Sendable {
    public let version: String
    public let url: URL
    public let publishedAt: Date
}

public struct SignUpRequest: Codable, Sendable {
    public let email: String
    public let password: String
    public let username: String
    public let acceptedTermsVersion: String

    public init(email: String, password: String, username: String, acceptedTermsVersion: String) {
        self.email = email
        self.password = password
        self.username = username
        self.acceptedTermsVersion = acceptedTermsVersion
    }
}

public struct SignInRequest: Codable, Sendable {
    public let email: String
    public let password: String

    public init(email: String, password: String) {
        self.email = email
        self.password = password
    }
}

public struct EmptyResponse: Decodable, Sendable {}
