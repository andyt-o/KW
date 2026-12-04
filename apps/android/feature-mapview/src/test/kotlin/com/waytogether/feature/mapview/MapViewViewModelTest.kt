// Unit tests for MapViewViewModel: pins come only from stops with a place, and error mapping for the style and session.
package com.waytogether.feature.mapview

import androidx.lifecycle.SavedStateHandle
import com.waytogether.network.Address
import com.waytogether.network.ApiException
import com.waytogether.network.MapStyle
import com.waytogether.network.MapSummary
import com.waytogether.network.Page
import com.waytogether.network.Place
import com.waytogether.network.Stop
import com.waytogether.network.WayTogetherApi
import io.mockk.coEvery
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

@OptIn(ExperimentalCoroutinesApi::class)
class MapViewViewModelTest {
    private val dispatcher = UnconfinedTestDispatcher()
    private val api = mockk<WayTogetherApi>()

    @BeforeEach
    fun setUp() {
        Dispatchers.setMain(dispatcher)
    }

    @AfterEach
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `only stops with a place become pins`() {
        coEvery { api.getMap("m1") } returns map()
        coEvery { api.listMapStyles() } returns Page(listOf(MapStyle("s1", "Default", STYLE_URL)))
        coEvery { api.listStops("m1") } returns Page(
            listOf(
                stop("placed", place(lat = 38.7, lng = -9.1)),
                stop("unplaced", place = null),
            ),
        )

        val viewModel = viewModel()

        val content = viewModel.state.value as MapViewUiState.Content
        assertEquals("Lisbon", content.title)
        assertEquals(STYLE_URL, content.styleUrl)
        assertEquals(listOf(StopPin("placed", "Stop placed", 38.7, -9.1)), content.pins)
    }

    @Test
    fun `no map style is reported as NO_STYLE`() {
        coEvery { api.getMap("m1") } returns map()
        coEvery { api.listMapStyles() } returns Page(emptyList())

        val viewModel = viewModel()

        assertEquals(MapViewUiState.Error(MapViewError.NO_STYLE), viewModel.state.value)
    }

    @Test
    fun `a 401 response is reported as SIGNED_OUT`() {
        coEvery { api.getMap(any()) } throws ApiException(401, "AUTH_REQUIRED", "no session")

        val viewModel = viewModel()

        assertEquals(MapViewUiState.Error(MapViewError.SIGNED_OUT), viewModel.state.value)
    }

    private fun viewModel() = MapViewViewModel(api, SavedStateHandle(mapOf(MapViewViewModel.MAP_ID_ARG to "m1")))

    private fun map() = MapSummary("m1", "Lisbon", "private", "notebook", false, "2026-01-01T00:00:00Z")

    private fun place(lat: Double, lng: Double) = Place(
        id = "p-$lat",
        name = "Place",
        address = Address(formatted = "Somewhere"),
        latitude = lat,
        longitude = lng,
    )

    private fun stop(id: String, place: Place?) = Stop(
        id = id,
        mapId = "m1",
        place = place,
        label = "Stop $id",
        createdAt = "2026-01-01T00:00:00Z",
    )

    private companion object {
        const val STYLE_URL = "https://styles.example/default.json"
    }
}
