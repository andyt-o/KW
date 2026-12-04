// XCUITest smoke test: launches the app on the signed-out path and attaches a screenshot for CI artifacts.
import XCTest

final class SmokeUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testSignedOutLaunchShowsSignInForm() throws {
        let app = XCUIApplication()
        app.launch()

        XCTAssertTrue(app.buttons["Sign in"].waitForExistence(timeout: 15))

        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = "signed-out"
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
