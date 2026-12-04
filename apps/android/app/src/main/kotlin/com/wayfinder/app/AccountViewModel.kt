// ViewModel for the account tab: signs the current session out through the API.
package com.wayfinder.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.wayfinder.network.ApiException
import com.wayfinder.network.WayfinderApi
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.io.IOException
import javax.inject.Inject

enum class AccountError { NETWORK, UNKNOWN }

sealed interface AccountUiState {
    data object Idle : AccountUiState

    data object Working : AccountUiState

    data object SignedOut : AccountUiState

    data class Failed(
        val error: AccountError,
    ) : AccountUiState
}

@HiltViewModel
class AccountViewModel
    @Inject
    constructor(
        private val api: WayfinderApi,
    ) : ViewModel() {
        private val mutableState = MutableStateFlow<AccountUiState>(AccountUiState.Idle)
        val state: StateFlow<AccountUiState> = mutableState.asStateFlow()

        fun signOut() {
            if (mutableState.value == AccountUiState.Working) return
            mutableState.value = AccountUiState.Working
            viewModelScope.launch {
                mutableState.value =
                    try {
                        api.deleteCurrentSession()
                        AccountUiState.SignedOut
                    } catch (error: ApiException) {
                        if (error.status == HTTP_UNAUTHORIZED) {
                            AccountUiState.SignedOut
                        } else {
                            AccountUiState.Failed(AccountError.UNKNOWN)
                        }
                    } catch (ignored: IOException) {
                        AccountUiState.Failed(AccountError.NETWORK)
                    }
            }
        }

        private companion object {
            const val HTTP_UNAUTHORIZED = 401
        }
    }
