// Map view screen: MapLibre map with one pin per stop that has a place, plus loading and error states.
package com.wayfinder.feature.mapview

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle

@Composable
fun MapViewRoute(
    onBack: () -> Unit,
    viewModel: MapViewViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    MapViewScreen(state = state, onBack = onBack, onRetry = viewModel::load)
}

@Composable
fun MapViewScreen(
    state: MapViewUiState,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .fillMaxSize()
            .safeDrawingPadding(),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp),
        ) {
            IconButton(onClick = onBack) {
                Icon(
                    imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = stringResource(R.string.map_view_back),
                )
            }
            Text(
                text = (state as? MapViewUiState.Content)?.title ?: stringResource(R.string.map_view_loading),
                style = MaterialTheme.typography.titleLarge,
            )
        }
        when (state) {
            MapViewUiState.Loading -> LoadingContent()
            is MapViewUiState.Error -> ErrorContent(error = state.error, onRetry = onRetry)
            is MapViewUiState.Content -> MapLibreView(
                styleUrl = state.styleUrl,
                pins = state.pins,
                contentDescription = stringResource(R.string.map_view_content_description, state.pins.size),
                modifier = Modifier.fillMaxSize(),
            )
        }
    }
}

@Composable
private fun LoadingContent() {
    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        CircularProgressIndicator(modifier = Modifier.padding(bottom = 12.dp))
        Text(text = stringResource(R.string.map_view_loading))
    }
}

@Composable
private fun ErrorContent(error: MapViewError, onRetry: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
    ) {
        Text(text = stringResource(errorMessage(error)))
        Button(onClick = onRetry) {
            Text(text = stringResource(R.string.map_view_retry))
        }
    }
}

private fun errorMessage(error: MapViewError): Int = when (error) {
    MapViewError.SIGNED_OUT -> R.string.map_view_error_signed_out
    MapViewError.NO_STYLE -> R.string.map_view_error_no_style
    MapViewError.NETWORK -> R.string.map_view_error_network
    MapViewError.UNKNOWN -> R.string.map_view_error_unknown
}
