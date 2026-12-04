// ViewModel that loads the signed-in user's maps for the maps list; failures become a LoadError state.
package com.waytogether.feature.maps

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.waytogether.network.ApiException
import com.waytogether.network.MapSummary
import com.waytogether.network.WayTogetherApi
import dagger.hilt.android.lifecycle.HiltViewModel
import java.io.IOException
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

enum class LoadError { SIGNED_OUT, NETWORK, UNKNOWN }

sealed interface MapsUiState {
    data object Loading : MapsUiState

    data class Content(val maps: List<MapSummary>) : MapsUiState

    data class Error(val error: LoadError) : MapsUiState
}

@HiltViewModel
class MapsViewModel @Inject constructor(
    private val api: WayTogetherApi,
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
                MapsUiState.Error(if (error.status == 401) LoadError.SIGNED_OUT else LoadError.UNKNOWN)
            } catch (error: IOException) {
                MapsUiState.Error(LoadError.NETWORK)
            }
        }
    }
}
