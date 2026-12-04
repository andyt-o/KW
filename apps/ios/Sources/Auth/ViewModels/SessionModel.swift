// Holds the signed-in account for the app; restores it from the session cookie at launch and clears it on sign-out.
import Foundation
import Observation
import WayfinderCore

@MainActor
@Observable
final class SessionModel {
    private(set) var currentUser: CurrentUser?
    private(set) var isRestoring = true
    private(set) var signOutError: WayfinderError?

    private let api: any WayfinderAPI

    init(api: any WayfinderAPI) {
        self.api = api
    }

    func restore() async {
        guard isRestoring else { return }
        currentUser = try? await api.currentUser()
        isRestoring = false
    }

    func didSignIn(_ account: CurrentUser) {
        currentUser = account
    }

    func signOut() async {
        do {
            try await api.signOut()
            currentUser = nil
            signOutError = nil
        } catch let error as WayfinderError {
            signOutError = error
        } catch {
            signOutError = .invalidResponse
        }
    }
}
