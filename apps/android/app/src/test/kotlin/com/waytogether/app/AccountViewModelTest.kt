// Unit tests for AccountViewModel: sign-out outcomes for success, session expiry, network loss, and server errors.
package com.waytogether.app

import com.waytogether.network.ApiException
import com.waytogether.network.WayTogetherApi
import io.mockk.coEvery
import io.mockk.mockk
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class AccountViewModelTest {
    private val dispatcher = UnconfinedTestDispatcher()
    private val api = mockk<WayTogetherApi>()

    @Before
    fun setUp() {
        Dispatchers.setMain(dispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `a successful sign-out ends in SignedOut`() {
        coEvery { api.deleteCurrentSession() } returns Unit
        val viewModel = AccountViewModel(api)

        viewModel.signOut()

        assertEquals(AccountUiState.SignedOut, viewModel.state.value)
    }

    @Test
    fun `an expired session counts as signed out`() {
        coEvery { api.deleteCurrentSession() } throws ApiException(401, "AUTH_REQUIRED", "no session")
        val viewModel = AccountViewModel(api)

        viewModel.signOut()

        assertEquals(AccountUiState.SignedOut, viewModel.state.value)
    }

    @Test
    fun `a lost connection is reported as NETWORK`() {
        coEvery { api.deleteCurrentSession() } throws IOException("offline")
        val viewModel = AccountViewModel(api)

        viewModel.signOut()

        assertEquals(AccountUiState.Failed(AccountError.NETWORK), viewModel.state.value)
    }

    @Test
    fun `a server error is reported as UNKNOWN`() {
        coEvery { api.deleteCurrentSession() } throws ApiException(500, "INTERNAL", "boom")
        val viewModel = AccountViewModel(api)

        viewModel.signOut()

        assertEquals(AccountUiState.Failed(AccountError.UNKNOWN), viewModel.state.value)
    }
}
