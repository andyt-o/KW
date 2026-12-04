// Unit tests for PlanViewModel: stop partitioning and date ordering, plus the error path.
package com.waytogether.feature.plan

import androidx.lifecycle.SavedStateHandle
import com.waytogether.network.ApiException
import com.waytogether.network.MapSummary
import com.waytogether.network.Page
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
class PlanViewModelTest {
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
    fun `dated stops are ordered by time and undated stops are kept apart`() {
        coEvery { api.getMap("m1") } returns
            MapSummary("m1", "Lisbon", "private", "notebook", false, "2026-01-01T00:00:00Z")
        coEvery { api.listStops("m1") } returns Page(
            listOf(
                stop("late", "2026-06-02T10:00:00Z"),
                stop("loose", null),
                stop("early", "2026-06-01T09:00:00Z"),
            ),
        )

        val viewModel = PlanViewModel(api, SavedStateHandle(mapOf(PlanViewModel.MAP_ID_ARG to "m1")))

        val content = viewModel.state.value as PlanUiState.Content
        assertEquals("Lisbon", content.title)
        assertEquals(listOf("early", "late"), content.scheduled.map { it.id })
        assertEquals(listOf("loose"), content.unscheduled.map { it.id })
    }

    @Test
    fun `a 401 response is reported as a signed-out error`() {
        coEvery { api.getMap(any()) } throws ApiException(401, "AUTH_REQUIRED", "no session")

        val viewModel = PlanViewModel(api, SavedStateHandle(mapOf(PlanViewModel.MAP_ID_ARG to "m1")))

        assertEquals(PlanUiState.Error(LoadError.SIGNED_OUT), viewModel.state.value)
    }

    private fun stop(id: String, scheduledAt: String?) = Stop(
        id = id,
        mapId = "m1",
        label = "Stop $id",
        scheduledAt = scheduledAt,
        createdAt = "2026-01-01T00:00:00Z",
    )
}
