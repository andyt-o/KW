// Account tab: shows the sign-out action and its state; the route calls onSignedOut once the session ends.
package com.wayfinder.app

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle

@Composable
fun AccountRoute(
    onSignedOut: () -> Unit,
    viewModel: AccountViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    LaunchedEffect(state) {
        if (state == AccountUiState.SignedOut) onSignedOut()
    }
    AccountScreen(state = state, onSignOut = viewModel::signOut)
}

@Composable
fun AccountScreen(
    state: AccountUiState,
    onSignOut: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier =
            modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .padding(24.dp),
    ) {
        Text(
            text = stringResource(R.string.account_title),
            style = MaterialTheme.typography.headlineSmall,
        )
        if (state == AccountUiState.Working) {
            CircularProgressIndicator(modifier = Modifier.padding(top = 16.dp))
        }
        (state as? AccountUiState.Failed)?.let { failed ->
            Text(
                text = stringResource(errorMessage(failed.error)),
                modifier = Modifier.padding(top = 16.dp),
            )
        }
        Button(
            onClick = onSignOut,
            enabled = state != AccountUiState.Working,
            modifier =
                Modifier
                    .fillMaxWidth()
                    .padding(top = 24.dp),
        ) {
            Text(text = stringResource(R.string.account_sign_out))
        }
    }
}

private fun errorMessage(error: AccountError): Int =
    when (error) {
        AccountError.NETWORK -> R.string.account_error_network
        AccountError.UNKNOWN -> R.string.account_error_unknown
    }
