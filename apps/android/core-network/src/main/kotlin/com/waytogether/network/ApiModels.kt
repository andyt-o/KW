// Wire models for packages/contracts/openapi.yaml, limited to the fields the Android client reads.
package com.waytogether.network

import kotlinx.serialization.Serializable

@Serializable
data class Me(
    val id: String,
    val label: String,
    val isGuest: Boolean,
    val profileVisibility: String,
    val planTier: String,
    val email: String? = null,
    val createdAt: String,
)

@Serializable
data class MapSummary(
    val id: String,
    val name: String,
    val visibility: String,
    val defaultTheme: String,
    val showcased: Boolean,
    val createdAt: String,
    val lastAccessedAt: String? = null,
)

@Serializable
data class Address(
    val formatted: String,
    val countryCode: String? = null,
)

@Serializable
data class Place(
    val id: String,
    val name: String,
    val address: Address,
    val latitude: Double,
    val longitude: Double,
)

@Serializable
data class Stop(
    val id: String,
    val mapId: String,
    val place: Place? = null,
    val label: String,
    val scheduledAt: String? = null,
    val timezone: String? = null,
    val section: String? = null,
    val createdAt: String,
)

@Serializable
data class MapStyle(
    val id: String,
    val name: String,
    val styleUrl: String,
)

@Serializable
data class Page<T>(
    val items: List<T>,
    val nextCursor: String? = null,
)

@Serializable
data class CurrentTerms(
    val version: String,
    val url: String,
    val publishedAt: String,
)

@Serializable
data class SignInRequest(
    val email: String,
    val password: String,
)

@Serializable
data class SignUpRequest(
    val email: String,
    val password: String,
    val username: String,
    val displayName: String? = null,
    val acceptedTermsVersion: String,
)
