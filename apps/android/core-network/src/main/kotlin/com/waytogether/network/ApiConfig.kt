// Holds the WayTogether API base URL, read from Gradle property waytogether.apiBaseUrl at build time.
package com.waytogether.network

import javax.inject.Inject

class ApiConfig(val baseUrl: String) {
    @Inject
    constructor() : this(BuildConfig.API_BASE_URL)
}
