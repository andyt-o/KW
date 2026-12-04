// Typed calls for the WayTogether v1 endpoints the Android client uses, one function per contract operation.
package com.waytogether.network

import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.parameter
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.http.encodeURLPathPart
import io.ktor.http.isSuccess
import javax.inject.Inject

private const val DEFAULT_PAGE_SIZE = 50

class WayTogetherApi @Inject constructor(
    private val client: HttpClient,
    private val config: ApiConfig,
) {
    suspend fun createSession(email: String, password: String): Me =
        checked(
            client.post(url("sessions")) {
                contentType(ContentType.Application.Json)
                setBody(SignInRequest(email, password))
            },
        )

    suspend fun createAccount(request: SignUpRequest): Me =
        checked(
            client.post(url("accounts")) {
                contentType(ContentType.Application.Json)
                setBody(request)
            },
        )

    suspend fun deleteCurrentSession() {
        val response = client.delete(url("sessions/current"))
        if (!response.status.isSuccess()) throw response.toApiException()
    }

    suspend fun getMe(): Me = checked(client.get(url("me")))

    suspend fun getCurrentTerms(): CurrentTerms = checked(client.get(url("terms/current")))

    suspend fun listMaps(view: String = "all", cursor: String? = null): Page<MapSummary> =
        checked(
            client.get(url("maps")) {
                parameter("view", view)
                parameter("limit", DEFAULT_PAGE_SIZE)
                cursor?.let { parameter("cursor", it) }
            },
        )

    suspend fun getMap(mapId: String): MapSummary = checked(client.get(url("maps/${mapId.encodeURLPathPart()}")))

    suspend fun listStops(mapId: String, cursor: String? = null): Page<Stop> =
        checked(
            client.get(url("maps/${mapId.encodeURLPathPart()}/stops")) {
                parameter("limit", DEFAULT_PAGE_SIZE)
                cursor?.let { parameter("cursor", it) }
            },
        )

    suspend fun listMapStyles(): Page<MapStyle> = checked(client.get(url("map-styles")))

    private fun url(path: String): String = "${config.baseUrl.trimEnd('/')}/$path"

    private suspend inline fun <reified T> checked(response: HttpResponse): T =
        if (response.status.isSuccess()) response.body() else throw response.toApiException()

    private suspend fun HttpResponse.toApiException(): ApiException {
        val error = runCatching { body<ErrorEnvelope>().error }.getOrNull()
        return ApiException(
            status = status.value,
            code = error?.code ?: UNKNOWN_CODE,
            message = error?.message ?: status.description,
        )
    }

    private companion object {
        const val UNKNOWN_CODE = "UNKNOWN"
    }
}
