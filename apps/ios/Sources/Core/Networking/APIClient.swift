// URLSession client for the Wayfinder HTTP contract; feature view models depend on WayfinderAPI, not this type.
import Foundation

public protocol WayfinderAPI: Sendable {
    func signUp(_ request: SignUpRequest) async throws -> CurrentUser
    func signIn(_ request: SignInRequest) async throws -> CurrentUser
    func signOut() async throws
    func currentUser() async throws -> CurrentUser
    func currentTerms() async throws -> CurrentTerms
    func listMaps(cursor: String?) async throws -> Page<MapSummary>
    func map(id: String) async throws -> MapSummary
    func listStops(mapId: String, cursor: String?) async throws -> Page<Stop>
    func listMapStyles() async throws -> [MapStyle]
}

public struct APIClient: WayfinderAPI {
    public static let clientHeader = "X-Wayfinder-Client"
    public static let clientValue = "ios"

    private let baseURL: URL
    private let session: URLSession

    public init(baseURL: URL, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.session = session
    }

    public func signUp(_ request: SignUpRequest) async throws -> CurrentUser {
        try await send(method: "POST", path: "/accounts", body: request)
    }

    public func signIn(_ request: SignInRequest) async throws -> CurrentUser {
        try await send(method: "POST", path: "/sessions", body: request)
    }

    public func signOut() async throws {
        let _: EmptyResponse = try await send(method: "DELETE", path: "/sessions/current")
    }

    public func currentUser() async throws -> CurrentUser {
        try await send(method: "GET", path: "/me")
    }

    public func currentTerms() async throws -> CurrentTerms {
        try await send(method: "GET", path: "/terms/current")
    }

    public func listMaps(cursor: String?) async throws -> Page<MapSummary> {
        try await send(method: "GET", path: "/maps", query: pageQuery(cursor: cursor))
    }

    public func map(id: String) async throws -> MapSummary {
        try await send(method: "GET", path: "/maps/\(id)")
    }

    public func listStops(mapId: String, cursor: String?) async throws -> Page<Stop> {
        try await send(method: "GET", path: "/maps/\(mapId)/stops", query: pageQuery(cursor: cursor))
    }

    public func listMapStyles() async throws -> [MapStyle] {
        let page: Page<MapStyle> = try await send(method: "GET", path: "/map-styles")
        return page.items
    }

    private func pageQuery(cursor: String?) -> [URLQueryItem] {
        guard let cursor else { return [] }
        return [URLQueryItem(name: "cursor", value: cursor)]
    }

    private func send<Response: Decodable & Sendable>(
        method: String,
        path: String,
        query: [URLQueryItem] = [],
        body: (any Encodable & Sendable)? = nil
    ) async throws -> Response {
        let request = try makeRequest(method: method, path: path, query: query, body: body)
        let (data, response): (Data, URLResponse)
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            throw WayfinderError.transport
        }
        guard let http = response as? HTTPURLResponse else {
            throw WayfinderError.invalidResponse
        }
        guard (200..<300).contains(http.statusCode) else {
            let code = (try? JSONDecoder().decode(ErrorEnvelope.self, from: data))?.error.code ?? "UNKNOWN"
            throw WayfinderError.api(status: http.statusCode, code: code)
        }
        if data.isEmpty, let empty = EmptyResponse() as? Response {
            return empty
        }
        do {
            return try Self.makeDecoder().decode(Response.self, from: data)
        } catch {
            throw WayfinderError.decoding
        }
    }

    private func makeRequest(
        method: String,
        path: String,
        query: [URLQueryItem],
        body: (any Encodable & Sendable)?
    ) throws -> URLRequest {
        guard var components = URLComponents(url: baseURL.appending(path: path), resolvingAgainstBaseURL: false) else {
            throw WayfinderError.configuration
        }
        if !query.isEmpty {
            components.queryItems = query
        }
        guard let url = components.url else {
            throw WayfinderError.configuration
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if method != "GET" {
            request.setValue(Self.clientValue, forHTTPHeaderField: Self.clientHeader)
        }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONEncoder().encode(AnyEncodable(body))
        }
        return request
    }

    static func makeDecoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let text = try container.decode(String.self)
            if let date = fractionalFormatter.date(from: text) ?? plainFormatter.date(from: text) {
                return date
            }
            throw DecodingError.dataCorruptedError(in: container, debugDescription: "Invalid date")
        }
        return decoder
    }

    private static let fractionalFormatter: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    private static let plainFormatter: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter
    }()
}

private struct AnyEncodable: Encodable {
    private let encodeValue: (Encoder) throws -> Void

    init(_ value: any Encodable) {
        encodeValue = { try value.encode(to: $0) }
    }

    func encode(to encoder: Encoder) throws {
        try encodeValue(encoder)
    }
}
