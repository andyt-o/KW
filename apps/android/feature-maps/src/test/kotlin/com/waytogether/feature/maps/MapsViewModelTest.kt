// Unit tests for MapsViewModel: successful load, 401 as a signed-out error, and network failure.
package com.waytogether.feature.maps

import com.waytogether.network.ApiException
import com.waytogether.network.MapSummary
import com.waytogether.network.Page
import com.waytogether.network.WayTogetherApi
import io.mockk.coEvery
import io.mockk.mockk
import java.io.IOException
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
class MapsViewModelTest {
    private val dispatcher = UnconfinedTestDispatcher()

    @BeforeEach
    fun setUp() {
        Dispatchers.setMain(dispatcher)
    }

    @AfterEach
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `loaded maps become the content state`() {
        val api = mockk<WayTogetherApi>()
        coEvery { api.listMaps(view = "all", cursor = null) } returns Page(listOf(summary("m1")))

        val viewModel = MapsViewModel(api)

        assertEquals(MapsUiState.Content(listOf(summary("m1"))), viewModel.state.value)
    }

    @Test
    fun `a 401 response is reported as a signed-out error`() {
        val api = mockk<WayTogetherApi>()
        coEvery { api.listMaps(any(), any()) } throws ApiException(401, "AUTH_REQUIRED", "no session")

        val viewModel = MapsViewModel(api)

        assertEquals(MapsUiState.Error(LoadError.SIGNED_OUT), viewModel.state.value)
    }

    @Test
    fun `a dropped connection is reported as a network error`() {
        val api = mockk<WayTogetherApi>()
        coEvery { api.listMaps(any(), any()) } throws IOException("offline")

        val viewModel = MapsViewModel(api)

        assertEquals(MapsUiState.Error(LoadError.NETWORK), viewModel.state.value)
    }

    private fun summary(id: String) = MapSummary(
        id = id,
        name = "Lisbon",
        visibility = "private",
        defaultTheme = "notebook",
        showcased = false,
        createdAt = "2026-01-01T00:00:00Z",
    )
}
