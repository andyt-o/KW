// Unit tests for AuthViewModel: state transitions, error mapping, and the terms version sent at sign-up.
package com.waytogether.feature.auth

import com.waytogether.network.ApiException
import com.waytogether.network.CurrentTerms
import com.waytogether.network.Me
import com.waytogether.network.SignUpRequest
import com.waytogether.network.WayTogetherApi
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.mockk
import io.mockk.slot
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
class AuthViewModelTest {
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
    fun `a successful sign in ends in SignedIn`() {
        coEvery { api.createSession("a@example.com", "password123") } returns me()
        val viewModel = AuthViewModel(api)

        viewModel.signIn("a@example.com", "password123")

        assertEquals(AuthUiState.SignedIn, viewModel.state.value)
    }

    @Test
    fun `a 401 response shows invalid credentials on the sign-in form`() {
        coEvery { api.createSession(any(), any()) } throws ApiException(401, "AUTH_INVALID", "no")
        val viewModel = AuthViewModel(api)

        viewModel.signIn("a@example.com", "wrong")

        assertEquals(
            AuthUiState.Editing(AuthMode.SIGN_IN, AuthError.INVALID_CREDENTIALS),
            viewModel.state.value,
        )
    }

    @Test
    fun `a dropped connection shows the network error`() {
        coEvery { api.createSession(any(), any()) } throws IOException("offline")
        val viewModel = AuthViewModel(api)

        viewModel.signIn("a@example.com", "password123")

        assertEquals(AuthUiState.Editing(AuthMode.SIGN_IN, AuthError.NETWORK), viewModel.state.value)
    }

    @Test
    fun `sign up sends the current terms version and omits a blank display name`() {
        val request = slot<SignUpRequest>()
        coEvery { api.getCurrentTerms() } returns
            CurrentTerms("2026-01", "https://terms.example", "2026-01-01T00:00:00Z")
        coEvery { api.createAccount(capture(request)) } returns me()
        val viewModel = AuthViewModel(api)

        viewModel.signUp("a@example.com", "password123", "ana_01", "  ")

        assertEquals("2026-01", request.captured.acceptedTermsVersion)
        assertEquals(null, request.captured.displayName)
        assertEquals(AuthUiState.SignedIn, viewModel.state.value)
    }

    @Test
    fun `a 409 response on sign up shows the email taken error`() {
        coEvery { api.getCurrentTerms() } returns
            CurrentTerms("2026-01", "https://terms.example", "2026-01-01T00:00:00Z")
        coEvery { api.createAccount(any()) } throws ApiException(409, "CONFLICT", "taken")
        val viewModel = AuthViewModel(api)

        viewModel.signUp("a@example.com", "password123", "ana_01", null)

        assertEquals(AuthUiState.Editing(AuthMode.SIGN_UP, AuthError.EMAIL_TAKEN), viewModel.state.value)
        coVerify(exactly = 1) { api.createAccount(any()) }
    }

    private fun me() = Me(
        id = "user-1",
        label = "Ana",
        isGuest = false,
        profileVisibility = "private",
        planTier = "free",
        email = "a@example.com",
        createdAt = "2026-01-01T00:00:00Z",
    )
}
