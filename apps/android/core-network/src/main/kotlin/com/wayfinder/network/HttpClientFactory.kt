// Builds the Ktor client with JSON, in-memory session cookies, and the X-Wayfinder-Client header on every request.
package com.wayfinder.network

import io.ktor.client.HttpClient
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.plugins.cookies.HttpCookies
import io.ktor.client.plugins.defaultRequest
import io.ktor.client.request.header
import io.ktor.serialization.kotlinx.json.json
import kotlinx.serialization.json.Json

internal const val CLIENT_HEADER = "X-Wayfinder-Client"
internal const val CLIENT_NAME = "android"

fun buildWayfinderClient(engine: HttpClientEngine): HttpClient = HttpClient(engine) {
    expectSuccess = false
    install(ContentNegotiation) {
        json(
            Json {
                ignoreUnknownKeys = true
                explicitNulls = false
            },
        )
    }
    install(HttpCookies)
    defaultRequest {
        header(CLIENT_HEADER, CLIENT_NAME)
    }
}
