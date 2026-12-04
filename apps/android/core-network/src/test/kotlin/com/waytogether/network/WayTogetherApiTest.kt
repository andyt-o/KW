// Exercises WayTogetherApi against a MockEngine to check headers, query parameters, and error mapping.
package com.waytogether.network

import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.MockRequestHandler
import io.ktor.client.engine.mock.respond
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class WayTogetherApiTest {
    private val jsonHeaders = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())

    @Test
    fun `sign in sends the android client header and parses the account`() = runTest {
        var seenHeader: String? = null
        val api = apiWith { request ->
            seenHeader = request.headers[CLIENT_HEADER]
            respond(content = ME_JSON, status = HttpStatusCode.OK, headers = jsonHeaders)
        }

        val me = api.createSession("a@example.com", "password123")

        assertEquals("android", seenHeader)
        assertEquals("user-1", me.id)
        assertEquals(false, me.isGuest)
    }

    @Test
    fun `error envelope becomes an ApiException with the status and code`() = runTest {
        val api = apiWith {
            respond(
                content = """{"error":{"code":"AUTH_INVALID","message":"Wrong email or password."}}""",
                status = HttpStatusCode.Unauthorized,
                headers = jsonHeaders,
            )
        }

        val error = assertThrows<ApiException> { api.createSession("a@example.com", "wrong") }

        assertEquals(401, error.status)
        assertEquals("AUTH_INVALID", error.code)
    }

    @Test
    fun `a non-JSON error body falls back to the status description`() = runTest {
        val api = apiWith { respond(content = "<html>", status = HttpStatusCode.BadGateway) }

        val error = assertThrows<ApiException> { api.getMe() }

        assertEquals(502, error.status)
        assertEquals("UNKNOWN", error.code)
    }

    @Test
    fun `list maps sends the view and limit query parameters`() = runTest {
        var seenView: String? = null
        var seenLimit: String? = null
        val api = apiWith { request ->
            seenView = request.url.parameters["view"]
            seenLimit = request.url.parameters["limit"]
            respond(content = """{"items":[],"nextCursor":null}""", status = HttpStatusCode.OK, headers = jsonHeaders)
        }

        val page = api.listMaps(view = "recent")

        assertEquals("recent", seenView)
        assertEquals("50", seenLimit)
        assertEquals(0, page.items.size)
    }

    @Test
    fun `map styles are read from the items envelope`() = runTest {
        val api = apiWith {
            respond(
                content = """{"items":[{"id":"s1","name":"Offline","styleUrl":"https://tiles.example/style.json"}]}""",
                status = HttpStatusCode.OK,
                headers = jsonHeaders,
            )
        }

        val styles = api.listMapStyles().items

        assertEquals("https://tiles.example/style.json", styles.single().styleUrl)
    }

    @Test
    fun `sign out treats a 204 response as success`() = runTest {
        val api = apiWith { respond(content = ByteArray(0), status = HttpStatusCode.NoContent) }

        api.deleteCurrentSession()
    }

    private fun apiWith(handler: MockRequestHandler): WayTogetherApi {
        val client = buildWayTogetherClient(MockEngine(handler))
        return WayTogetherApi(client, ApiConfig("https://api.test/v1"))
    }

    private companion object {
        const val ME_JSON = """
            {"id":"user-1","label":"Ana","isGuest":false,"profileVisibility":"private",
             "planTier":"free","email":"a@example.com","createdAt":"2026-01-01T00:00:00Z"}
        """
    }
}
