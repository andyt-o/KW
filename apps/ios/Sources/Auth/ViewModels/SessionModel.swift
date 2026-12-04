// Holds the signed-in account for the app; restores it from the session cookie at launch and clears it on sign-out.
import Foundation
import Observation
import WayTogetherCore

@MainActor
@Observable
final class SessionModel {
    private(set) var me: Me?
    private(set) var isRestoring = true
    private(set) var signOutError: WayTogetherError?

    private let api: any WayTogetherAPI

    init(api: any WayTogetherAPI) {
        self.api = api
    }

    func restore() async {
        guard isRestoring else { return }
        me = try? await api.currentUser()
        isRestoring = false
    }

    func didSignIn(_ account: Me) {
        me = account
    }

    func signOut() async {
        do {
            try await api.signOut()
            me = nil
            signOutError = nil
        } catch let error as WayTogetherError {
            signOutError = error
        } catch {
            signOutError = .invalidResponse
        }
    }
}
