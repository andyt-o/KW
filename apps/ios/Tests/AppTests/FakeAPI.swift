// Scripted WayTogetherAPI double used by the app view-model tests.
import Foundation
import WayTogetherCore

final class FakeAPI: WayTogetherAPI, @unchecked Sendable {
    var signInResult: Result<Me, Error> = .failure(WayTogetherError.transport)
    var signUpResult: Result<Me, Error> = .failure(WayTogetherError.transport)
    var terms = CurrentTerms(version: "2026-01", url: URL(string: "https://waytogether.example/terms")!, publishedAt: Date(timeIntervalSince1970: 0))
    var maps: Result<Page<MapSummary>, Error> = .success(Page(items: [], nextCursor: nil))
    var stops: Result<Page<Stop>, Error> = .success(Page(items: [], nextCursor: nil))
    var styles: Result<[MapStyle], Error> = .success([])
    private(set) var lastSignUp: SignUpRequest?

    func signUp(_ request: SignUpRequest) async throws -> Me {
        lastSignUp = request
        return try signUpResult.get()
    }

    func signIn(_ request: SignInRequest) async throws -> Me {
        try signInResult.get()
    }

    func signOut() async throws {}

    func currentUser() async throws -> Me {
        throw WayTogetherError.api(status: 401, code: "UNAUTHENTICATED")
    }

    func currentTerms() async throws -> CurrentTerms {
        terms
    }

    func listMaps(cursor: String?) async throws -> Page<MapSummary> {
        try maps.get()
    }

    func map(id: String) async throws -> MapSummary {
        throw WayTogetherError.api(status: 404, code: "NOT_FOUND")
    }

    func listStops(mapId: String, cursor: String?) async throws -> Page<Stop> {
        try stops.get()
    }

    func listMapStyles() async throws -> [MapStyle] {
        try styles.get()
    }
}
