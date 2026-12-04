// ViewModel for the map view: loads the map name, the first map style, and the stops that have a place.
package com.waytogether.feature.mapview

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.waytogether.network.ApiException
import com.waytogether.network.WayTogetherApi
import dagger.hilt.android.lifecycle.HiltViewModel
import java.io.IOException
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

enum class MapViewError { SIGNED_OUT, NO_STYLE, NETWORK, UNKNOWN }

data class StopPin(
    val id: String,
    val label: String,
    val latitude: Double,
    val longitude: Double,
)

sealed interface MapViewUiState {
    data object Loading : MapViewUiState

    data class Content(
        val title: String,
        val styleUrl: String,
        val pins: List<StopPin>,
    ) : MapViewUiState

    data class Error(val error: MapViewError) : MapViewUiState
}

@HiltViewModel
class MapViewViewModel @Inject constructor(
    private val api: WayTogetherApi,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {
    private val mapId: String = checkNotNull(savedStateHandle.get<String>(MAP_ID_ARG)) { "mapId is required" }
    private val mutableState = MutableStateFlow<MapViewUiState>(MapViewUiState.Loading)
    val state: StateFlow<MapViewUiState> = mutableState.asStateFlow()

    init {
        load()
    }

    fun load() {
        mutableState.value = MapViewUiState.Loading
        viewModelScope.launch {
            mutableState.value = try {
                val map = api.getMap(mapId)
                val styleUrl = api.listMapStyles().items.firstOrNull()?.styleUrl
                if (styleUrl == null) {
                    MapViewUiState.Error(MapViewError.NO_STYLE)
                } else {
                    val pins = api.listStops(mapId).items.mapNotNull { stop ->
                        stop.place?.let { StopPin(stop.id, stop.label, it.latitude, it.longitude) }
                    }
                    MapViewUiState.Content(title = map.name, styleUrl = styleUrl, pins = pins)
                }
            } catch (error: ApiException) {
                val reason = if (error.status == HTTP_UNAUTHORIZED) MapViewError.SIGNED_OUT else MapViewError.UNKNOWN
                MapViewUiState.Error(reason)
            } catch (error: IOException) {
                MapViewUiState.Error(MapViewError.NETWORK)
            }
        }
    }

    internal companion object {
        const val MAP_ID_ARG = "mapId"
        private const val HTTP_UNAUTHORIZED = 401
    }
}
