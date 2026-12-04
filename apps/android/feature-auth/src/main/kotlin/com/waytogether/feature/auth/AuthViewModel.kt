// ViewModel for sign-in and sign-up; maps API failures to AuthError so the screen shows localized messages.
package com.waytogether.feature.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.waytogether.network.ApiException
import com.waytogether.network.SignUpRequest
import com.waytogether.network.WayTogetherApi
import dagger.hilt.android.lifecycle.HiltViewModel
import java.io.IOException
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

enum class AuthMode { SIGN_IN, SIGN_UP }

enum class AuthError { INVALID_CREDENTIALS, EMAIL_TAKEN, RATE_LIMITED, INVALID_INPUT, NETWORK, UNKNOWN }

sealed interface AuthUiState {
    data class Editing(val mode: AuthMode, val error: AuthError? = null) : AuthUiState

    data class Submitting(val mode: AuthMode) : AuthUiState

    data object SignedIn : AuthUiState
}

@HiltViewModel
class AuthViewModel @Inject constructor(
    private val api: WayTogetherApi,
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
            } catch (error: IOException) {
                AuthUiState.Editing(mode, AuthError.NETWORK)
            }
        }
    }

    private fun ApiException.toAuthError(): AuthError = when (status) {
        401 -> AuthError.INVALID_CREDENTIALS
        409 -> AuthError.EMAIL_TAKEN
        422 -> AuthError.INVALID_INPUT
        429 -> AuthError.RATE_LIMITED
        else -> AuthError.UNKNOWN
    }
}
