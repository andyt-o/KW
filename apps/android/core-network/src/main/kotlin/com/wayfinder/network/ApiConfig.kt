// Holds the Wayfinder API base URL, read from Gradle property wayfinder.apiBaseUrl at build time.
package com.wayfinder.network

import javax.inject.Inject

class ApiConfig(val baseUrl: String) {
    @Inject
    constructor() : this(BuildConfig.API_BASE_URL)
}
