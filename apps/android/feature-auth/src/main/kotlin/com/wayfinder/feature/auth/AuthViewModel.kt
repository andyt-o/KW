// ViewModel for sign-in and sign-up; maps API failures to AuthError so the screen shows localized messages.
package com.wayfinder.feature.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.wayfinder.network.ApiException
import com.wayfinder.network.SignUpRequest
import com.wayfinder.network.WayfinderApi
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.io.IOException
import javax.inject.Inject

private const val HTTP_UNAUTHORIZED = 401
private const val HTTP_CONFLICT = 409
private const val HTTP_UNPROCESSABLE = 422
private const val HTTP_TOO_MANY_REQUESTS = 429

enum class AuthMode { SIGN_IN, SIGN_UP }

enum class AuthError { INVALID_CREDENTIALS, EMAIL_TAKEN, RATE_LIMITED, INVALID_INPUT, NETWORK, UNKNOWN }

sealed interface AuthUiState {
    data class Editing(val mode: AuthMode, val error: AuthError? = null) : AuthUiState

    data class Submitting(val mode: AuthMode) : AuthUiState

    data object SignedIn : AuthUiState
}

@HiltViewModel
class AuthViewModel @Inject constructor(
    private val api: WayfinderApi,
) : ViewModel() {
    private val mutableState = MutableStateFlow<AuthUiState>(AuthUiState.Editing(AuthMode.SIGN_IN))
    val state: StateFlow<AuthUiState> = mutableState.asStateFlow()

    fun selectMode(mode: AuthMode) {
        if (mutableState.value is AuthUiState.Submitting) return
        mutableState.value = AuthUiState.Editing(mode)
    }

    fun signIn(email: String, password: String) {
        submit(AuthMode.SIGN_IN) {
            api.createSession(email, password)
        }
    }

    fun signUp(email: String, password: String, username: String, displayName: String?) {
        submit(AuthMode.SIGN_UP) {
            val terms = api.getCurrentTerms()
            api.createAccount(
                SignUpRequest(
                    email = email,
                    password = password,
                    username = username,
                    displayName = displayName?.takeIf { it.isNotBlank() },
                    acceptedTermsVersion = terms.version,
                ),
            )
        }
    }

    private fun submit(mode: AuthMode, call: suspend () -> Unit) {
        if (mutableState.value is AuthUiState.Submitting) return
        mutableState.value = AuthUiState.Submitting(mode)
        viewModelScope.launch {
            mutableState.value = try {
                call()
                AuthUiState.SignedIn
            } catch (error: ApiException) {
                AuthUiState.Editing(mode, error.toAuthError())
            } catch (ignored: IOException) {
                AuthUiState.Editing(mode, AuthError.NETWORK)
            }
        }
    }

    private fun ApiException.toAuthError(): AuthError = when (status) {
        HTTP_UNAUTHORIZED -> AuthError.INVALID_CREDENTIALS
        HTTP_CONFLICT -> AuthError.EMAIL_TAKEN
        HTTP_UNPROCESSABLE -> AuthError.INVALID_INPUT
        HTTP_TOO_MANY_REQUESTS -> AuthError.RATE_LIMITED
        else -> AuthError.UNKNOWN
    }
}
