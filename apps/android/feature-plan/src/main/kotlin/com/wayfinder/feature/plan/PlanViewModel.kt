// ViewModel for the read-only plan: loads the map name and its stops, split into dated and unscheduled lists.
package com.wayfinder.feature.plan

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.wayfinder.network.ApiException
import com.wayfinder.network.Stop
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

sealed interface PlanUiState {
    data object Loading : PlanUiState

    data class Content(
        val title: String,
        val scheduled: List<Stop>,
        val unscheduled: List<Stop>,
    ) : PlanUiState

    data class Error(val error: LoadError) : PlanUiState
}

@HiltViewModel
class PlanViewModel @Inject constructor(
    private val api: WayfinderApi,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {
    private val mapId: String = checkNotNull(savedStateHandle.get<String>(MAP_ID_ARG)) { "mapId is required" }
    private val mutableState = MutableStateFlow<PlanUiState>(PlanUiState.Loading)
    val state: StateFlow<PlanUiState> = mutableState.asStateFlow()

    init {
        load()
    }

    fun load() {
        mutableState.value = PlanUiState.Loading
        viewModelScope.launch {
            mutableState.value = try {
                val map = api.getMap(mapId)
                val stops = api.listStops(mapId).items
                val (scheduled, unscheduled) = stops.partition { it.scheduledAt != null }
                PlanUiState.Content(
                    title = map.name,
                    scheduled = scheduled.sortedBy { it.scheduledAt.orEmpty() },
                    unscheduled = unscheduled,
                )
            } catch (error: ApiException) {
                PlanUiState.Error(if (error.status == HTTP_UNAUTHORIZED) LoadError.SIGNED_OUT else LoadError.UNKNOWN)
            } catch (ignored: IOException) {
                PlanUiState.Error(LoadError.NETWORK)
            }
        }
    }

    internal companion object {
        const val MAP_ID_ARG = "mapId"
    }
}
