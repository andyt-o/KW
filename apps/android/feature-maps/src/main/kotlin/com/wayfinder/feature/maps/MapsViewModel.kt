// ViewModel that loads the signed-in user's maps for the maps list; failures become a LoadError state.
package com.wayfinder.feature.maps

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.wayfinder.network.ApiException
import com.wayfinder.network.MapSummary
import com.wayfinder.network.WayfinderApi
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.io.IOException
import javax.inject.Inject

private const val HTTP_UNAUTHORIZED = 401

enum class LoadError { SIGNED_OUT, NETWORK, UNKNOWN }

sealed interface MapsUiState {
    data object Loading : MapsUiState

    data class Content(val maps: List<MapSummary>) : MapsUiState

    data class Error(val error: LoadError) : MapsUiState
}

@HiltViewModel
class MapsViewModel @Inject constructor(
    private val api: WayfinderApi,
) : ViewModel() {
    private val mutableState = MutableStateFlow<MapsUiState>(MapsUiState.Loading)
    val state: StateFlow<MapsUiState> = mutableState.asStateFlow()

    init {
        load()
    }

    fun load() {
        mutableState.value = MapsUiState.Loading
        viewModelScope.launch {
            mutableState.value = try {
                MapsUiState.Content(api.listMaps(view = "all").items)
            } catch (error: ApiException) {
                MapsUiState.Error(if (error.status == HTTP_UNAUTHORIZED) LoadError.SIGNED_OUT else LoadError.UNKNOWN)
            } catch (ignored: IOException) {
                MapsUiState.Error(LoadError.NETWORK)
            }
        }
    }
}
