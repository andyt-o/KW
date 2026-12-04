// Sign-in and sign-up screens; AuthRoute connects the view model and AuthScreen holds only form text state.
package com.waytogether.feature.auth

import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTag
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle

@Composable
fun AuthRoute(
    onSignedIn: () -> Unit,
    viewModel: AuthViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    LaunchedEffect(state) {
        if (state == AuthUiState.SignedIn) onSignedIn()
    }
    AuthScreen(
        state = state,
        onModeSelected = viewModel::selectMode,
        onSignIn = viewModel::signIn,
        onSignUp = viewModel::signUp,
    )
}

@Composable
fun AuthScreen(
    state: AuthUiState,
    onModeSelected: (AuthMode) -> Unit,
    onSignIn: (String, String) -> Unit,
    onSignUp: (String, String, String, String?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val mode = when (state) {
        is AuthUiState.Editing -> state.mode
        is AuthUiState.Submitting -> state.mode
        AuthUiState.SignedIn -> AuthMode.SIGN_IN
    }
    val isSubmitting = state is AuthUiState.Submitting
    val isSignUp = mode == AuthMode.SIGN_UP

    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var username by rememberSaveable { mutableStateOf("") }
    var displayName by rememberSaveable { mutableStateOf("") }
    var acceptedTerms by rememberSaveable { mutableStateOf(false) }

    Column(
        modifier = modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            text = stringResource(R.string.auth_title),
            style = MaterialTheme.typography.headlineMedium,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(
                selected = !isSignUp,
                onClick = { onModeSelected(AuthMode.SIGN_IN) },
                enabled = !isSubmitting,
                label = { Text(stringResource(R.string.auth_sign_in_tab)) },
            )
            FilterChip(
                selected = isSignUp,
                onClick = { onModeSelected(AuthMode.SIGN_UP) },
                enabled = !isSubmitting,
                label = { Text(stringResource(R.string.auth_sign_up_tab)) },
            )
        }
        OutlinedTextField(
            value = email,
            onValueChange = { email = it },
            label = { Text(stringResource(R.string.auth_email)) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = password,
            onValueChange = { password = it },
            label = { Text(stringResource(R.string.auth_password)) },
            singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            modifier = Modifier.fillMaxWidth(),
        )
        if (isSignUp) {
            OutlinedTextField(
                value = username,
                onValueChange = { username = it },
                label = { Text(stringResource(R.string.auth_username)) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = displayName,
                onValueChange = { displayName = it },
                label = { Text(stringResource(R.string.auth_display_name)) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            TermsRow(
                accepted = acceptedTerms,
                onAcceptedChange = { acceptedTerms = it },
            )
        }
        val error = (state as? AuthUiState.Editing)?.error
        if (error != null) {
            Text(
                text = stringResource(errorMessage(error)),
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        Button(
            onClick = {
                if (isSignUp) {
                    onSignUp(email, password, username, displayName)
                } else {
                    onSignIn(email, password)
                }
            },
            enabled = !isSubmitting && (!isSignUp || acceptedTerms),
            modifier = Modifier
                .fillMaxWidth()
                .testTag(SUBMIT_TAG),
        ) {
            Text(
                stringResource(
                    if (isSignUp) R.string.auth_create_account else R.string.auth_sign_in,
                ),
            )
        }
    }
}

@Composable
private fun TermsRow(
    accepted: Boolean,
    onAcceptedChange: (Boolean) -> Unit,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .testTag(TERMS_TAG)
            .toggleable(
                value = accepted,
                role = Role.Checkbox,
                onValueChange = onAcceptedChange,
            ),
    ) {
        Checkbox(checked = accepted, onCheckedChange = null)
        Text(
            text = stringResource(R.string.auth_accept_terms),
            modifier = Modifier.padding(start = 8.dp),
        )
    }
}

@StringRes
private fun errorMessage(error: AuthError): Int = when (error) {
    AuthError.INVALID_CREDENTIALS -> R.string.auth_error_invalid_credentials
    AuthError.EMAIL_TAKEN -> R.string.auth_error_email_taken
    AuthError.RATE_LIMITED -> R.string.auth_error_rate_limited
    AuthError.INVALID_INPUT -> R.string.auth_error_invalid_input
    AuthError.NETWORK -> R.string.auth_error_network
    AuthError.UNKNOWN -> R.string.auth_error_unknown
}

const val SUBMIT_TAG = "auth.submit"
const val TERMS_TAG = "auth.terms"
