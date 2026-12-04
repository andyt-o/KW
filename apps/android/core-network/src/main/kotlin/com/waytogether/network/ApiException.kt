// Error thrown for non-2xx responses, carrying the HTTP status and the error code from the contract error envelope.
package com.waytogether.network

import kotlinx.serialization.Serializable

class ApiException(
    val status: Int,
    val code: String,
    message: String,
) : Exception(message)

@Serializable
internal data class ErrorBody(
    val code: String,
    val message: String,
)

@Serializable
internal data class ErrorEnvelope(
    val error: ErrorBody,
)
