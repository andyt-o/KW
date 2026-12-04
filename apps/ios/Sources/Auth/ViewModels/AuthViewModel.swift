// View model for sign-in and sign-up; validates input against the contract limits and reports results through Loadable.
import Foundation
import Observation
import WayfinderCore

@MainActor
@Observable
final class AuthViewModel {
    enum Mode: Sendable, Hashable {
        case signIn
        case signUp
    }

    static let passwordLength = 8...256

    var mode: Mode = .signIn
    var email = ""
    var password = ""
    var username = ""
    private(set) var submission: Loadable<CurrentUser> = .idle

    private let api: any WayfinderAPI
    private let session: SessionModel

    init(api: any WayfinderAPI, session: SessionModel) {
        self.api = api
        self.session = session
    }

    var canSubmit: Bool {
        guard !email.isEmpty, Self.passwordLength.contains(password.count) else { return false }
        return mode == .signIn || !username.isEmpty
    }

    func submit() async {
        guard canSubmit else { return }
        submission = .loading
        let api = self.api
        let mode = self.mode
        let email = self.email
        let password = self.password
        let username = self.username
        submission = await loadState {
            switch mode {
            case .signIn:
                return try await api.signIn(SignInRequest(email: email, password: password))
            case .signUp:
                let terms = try await api.currentTerms()
                return try await api.signUp(
                    SignUpRequest(
                        email: email,
                        password: password,
                        username: username,
                        acceptedTermsVersion: terms.version
                    )
                )
            }
        }
        if case .loaded(let account) = submission {
            session.didSignIn(account)
            self.password = ""
        }
    }
}
