// XCTest suite for APIClient: request shape, the client header, error envelopes, and date decoding, using a URLProtocol stub.
import XCTest
@testable import WayTogetherCore

final class StubProtocol: URLProtocol {
    nonisolated(unsafe) static var handler: ((URLRequest) throws -> (Int, Data))?
    nonisolated(unsafe) static var lastRequest: URLRequest?

    override class func canInit(with request: URLRequest) -> Bool { true }

    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        StubProtocol.lastRequest = request
        guard let handler = StubProtocol.handler else {
            client?.urlProtocol(self, didFailWithError: URLError(.badServerResponse))
            return
        }
        do {
            let (status, body) = try handler(request)
            let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: body)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    override func stopLoading() {}
}

final class APIClientTests: XCTestCase {
    private var client: APIClient!

    override func setUp() {
        super.setUp()
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [StubProtocol.self]
        let session = URLSession(configuration: configuration)
        client = APIClient(baseURL: URL(string: "https://api.test/v1")!, session: session)
        StubProtocol.lastRequest = nil
    }

    override func tearDown() {
        StubProtocol.handler = nil
        super.tearDown()
    }

    func testSignInSendsClientHeaderAndDecodesAccount() async throws {
        StubProtocol.handler = { _ in
            (200, Data(#"{"id":"u1","label":"Ana","isGuest":false,"email":"a@b.co"}"#.utf8))
        }

        let me = try await client.signIn(SignInRequest(email: "a@b.co", password: "correct-horse"))

        XCTAssertEqual(me.id, "u1")
        XCTAssertEqual(StubProtocol.lastRequest?.httpMethod, "POST")
        XCTAssertEqual(StubProtocol.lastRequest?.url?.path, "/v1/sessions")
        XCTAssertEqual(StubProtocol.lastRequest?.value(forHTTPHeaderField: "X-WayTogether-Client"), "ios")
    }

    func testGetDoesNotSendClientHeader() async throws {
        StubProtocol.handler = { _ in
            (200, Data(#"{"id":"u1","label":"Ana","isGuest":true}"#.utf8))
        }

        _ = try await client.currentUser()

        XCTAssertNil(StubProtocol.lastRequest?.value(forHTTPHeaderField: "X-WayTogether-Client"))
        XCTAssertEqual(StubProtocol.lastRequest?.url?.path, "/v1/me")
    }

    func testErrorEnvelopeMapsToAPIError() async {
        StubProtocol.handler = { _ in
            (401, Data(#"{"error":{"code":"UNAUTHENTICATED","message":"Sign in first."}}"#.utf8))
        }

        do {
            _ = try await client.currentUser()
            XCTFail("Expected an error")
        } catch let error as WayTogetherError {
            XCTAssertEqual(error, .api(status: 401, code: "UNAUTHENTICATED"))
            XCTAssertEqual(error.messageKey, "error.signed_out")
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    func testMalformedErrorBodyFallsBackToUnknownCode() async {
        StubProtocol.handler = { _ in (500, Data("oops".utf8)) }

        do {
            _ = try await client.currentUser()
            XCTFail("Expected an error")
        } catch let error as WayTogetherError {
            XCTAssertEqual(error, .api(status: 500, code: "UNKNOWN"))
        } catch {
            XCTFail("Unexpected error type: \(error)")
        }
    }

    func testStopsDecodeFractionalAndPlainDates() async throws {
        StubProtocol.handler = { _ in
            (200, Data("""
            {"items":[
              {"id":"s1","mapId":"m1","place":null,"label":"Museum","scheduledAt":"2026-05-01T10:00:00.250Z"},
              {"id":"s2","mapId":"m1","place":null,"label":null,"scheduledAt":null}
            ],"nextCursor":"next-1"}
            """.utf8))
        }

        let page = try await client.listStops(mapId: "m1", cursor: nil)

        XCTAssertEqual(page.items.count, 2)
        XCTAssertNotNil(page.items[0].scheduledAt)
        XCTAssertNil(page.items[1].scheduledAt)
        XCTAssertEqual(page.nextCursor, "next-1")
    }

    func testCursorIsSentAsQueryItem() async throws {
        StubProtocol.handler = { _ in (200, Data(#"{"items":[],"nextCursor":null}"#.utf8)) }

        _ = try await client.listMaps(cursor: "abc")

        XCTAssertEqual(StubProtocol.lastRequest?.url?.query, "cursor=abc")
    }

    func testSignOutAcceptsNoContent() async throws {
        StubProtocol.handler = { _ in (204, Data()) }

        try await client.signOut()

        XCTAssertEqual(StubProtocol.lastRequest?.httpMethod, "DELETE")
        XCTAssertEqual(StubProtocol.lastRequest?.value(forHTTPHeaderField: "X-WayTogether-Client"), "ios")
    }
}
