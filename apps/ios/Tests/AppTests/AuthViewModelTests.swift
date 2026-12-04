// XCTest suite for AuthViewModel and SessionModel: input rules, sign-in and sign-up calls, and failure states.
import XCTest
@testable import Wayfinder
@testable import WayfinderCore

@MainActor
final class AuthViewModelTests: XCTestCase {
    private let account = CurrentUser(id: "u1", label: "Ana", isGuest: false, email: "ana@example.com")

    func testSignInButtonNeedsEmailAndValidPassword() {
        let api = FakeAPI()
        let model = AuthViewModel(api: api, session: SessionModel(api: api))

        model.email = "ana@example.com"
        model.password = "short"
        XCTAssertFalse(model.canSubmit)

        model.password = "long-enough-password"
        XCTAssertTrue(model.canSubmit)
    }

    func testSignUpAlsoNeedsUsername() {
        let api = FakeAPI()
        let model = AuthViewModel(api: api, session: SessionModel(api: api))
        model.mode = .signUp
        model.email = "ana@example.com"
        model.password = "long-enough-password"

        XCTAssertFalse(model.canSubmit)

        model.username = "ana"
        XCTAssertTrue(model.canSubmit)
    }

    func testSuccessfulSignInUpdatesSession() async {
        let api = FakeAPI()
        api.signInResult = .success(account)
        let session = SessionModel(api: api)
        let model = AuthViewModel(api: api, session: session)
        model.email = "ana@example.com"
        model.password = "long-enough-password"

        await model.submit()

        XCTAssertEqual(model.submission, .loaded(account))
        XCTAssertEqual(session.currentUser, account)
        XCTAssertEqual(model.password, "")
    }

    func testSignUpSendsCurrentTermsVersion() async {
        let api = FakeAPI()
        api.signUpResult = .success(account)
        let model = AuthViewModel(api: api, session: SessionModel(api: api))
        model.mode = .signUp
        model.email = "ana@example.com"
        model.username = "ana"
        model.password = "long-enough-password"

        await model.submit()

        XCTAssertEqual(api.lastSignUp?.acceptedTermsVersion, "2026-01")
        XCTAssertEqual(api.lastSignUp?.username, "ana")
    }

    func testFailedSignInKeepsSignedOutAndReportsError() async {
        let api = FakeAPI()
        api.signInResult = .failure(WayfinderError.api(status: 401, code: "INVALID_CREDENTIALS"))
        let session = SessionModel(api: api)
        let model = AuthViewModel(api: api, session: session)
        model.email = "ana@example.com"
        model.password = "wrong-password"

        await model.submit()

        XCTAssertEqual(model.submission, .failed(.api(status: 401, code: "INVALID_CREDENTIALS")))
        XCTAssertNil(session.currentUser)
    }

    func testSubmitIsIgnoredWhenFormIsIncomplete() async {
        let api = FakeAPI()
        api.signInResult = .success(account)
        let session = SessionModel(api: api)
        let model = AuthViewModel(api: api, session: session)

        await model.submit()

        XCTAssertEqual(model.submission, .idle)
        XCTAssertNil(session.currentUser)
    }
}
