// Maps list and overview in one adaptive list-detail layout; the pane split adapts to window size and fold posture.
@file:OptIn(ExperimentalMaterial3AdaptiveApi::class)

package com.wayfinder.feature.maps

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.Button
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.adaptive.ExperimentalMaterial3AdaptiveApi
import androidx.compose.material3.adaptive.layout.AnimatedPane
import androidx.compose.material3.adaptive.layout.ListDetailPaneScaffoldRole
import androidx.compose.material3.adaptive.navigation.NavigableListDetailPaneScaffold
import androidx.compose.material3.adaptive.navigation.rememberListDetailPaneScaffoldNavigator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.wayfinder.network.MapSummary
import kotlinx.coroutines.launch

@Composable
fun MapsRoute(
    onOpenPlan: (String) -> Unit,
    onOpenMap: (String) -> Unit,
    viewModel: MapsViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    MapsScreen(
        state = state,
        onRetry = viewModel::load,
        onOpenPlan = onOpenPlan,
        onOpenMap = onOpenMap,
    )
}

@Composable
fun MapsScreen(
    state: MapsUiState,
    onRetry: () -> Unit,
    onOpenPlan: (String) -> Unit,
    onOpenMap: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val navigator = rememberListDetailPaneScaffoldNavigator<String>()
    val selectedId = navigator.currentDestination?.contentKey
    val scope = rememberCoroutineScope()

    NavigableListDetailPaneScaffold(
        navigator = navigator,
        listPane = {
            AnimatedPane {
                MapsList(
                    state = state,
                    selectedId = selectedId,
                    onSelect = { id -> scope.launch { navigator.navigateTo(ListDetailPaneScaffoldRole.Detail, id) } },
                    onRetry = onRetry,
                )
            }
        },
        detailPane = {
            AnimatedPane {
                val map = (state as? MapsUiState.Content)?.maps?.firstOrNull { it.id == selectedId }
                if (map == null) {
                    CenteredMessage(stringResource(R.string.maps_select_prompt))
                } else {
                    MapOverview(map = map, onOpenPlan = onOpenPlan, onOpenMap = onOpenMap)
                }
            }
        },
        modifier = modifier,
    )
}

@Composable
private fun MapsList(
    state: MapsUiState,
    selectedId: String?,
    onSelect: (String) -> Unit,
    onRetry: () -> Unit,
) {
    when (state) {
        MapsUiState.Loading -> CenteredMessage(stringResource(R.string.maps_loading))
        is MapsUiState.Error -> ErrorContent(state.error, onRetry)
        is MapsUiState.Content -> if (state.maps.isEmpty()) {
            CenteredMessage(stringResource(R.string.maps_empty))
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .safeDrawingPadding(),
            ) {
                items(state.maps, key = { it.id }) { map ->
                    ListItem(
                        headlineContent = { Text(map.name) },
                        supportingContent = { Text(map.visibility) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .selectable(
                                selected = map.id == selectedId,
                                onClick = { onSelect(map.id) },
                                role = Role.Button,
                            ),
                    )
                }
            }
        }
    }
}

@Composable
private fun MapOverview(
    map: MapSummary,
    onOpenPlan: (String) -> Unit,
    onOpenMap: (String) -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(text = map.name, style = MaterialTheme.typography.headlineSmall)
        Text(text = stringResource(R.string.map_detail_visibility, map.visibility))
        Text(text = stringResource(R.string.map_detail_theme, map.defaultTheme))
        Button(onClick = { onOpenPlan(map.id) }, modifier = Modifier.fillMaxWidth()) {
            Text(stringResource(R.string.map_open_plan))
        }
        TextButton(onClick = { onOpenMap(map.id) }, modifier = Modifier.fillMaxWidth()) {
            Text(stringResource(R.string.map_open_map))
        }
    }
}

@Composable
private fun ErrorContent(
    error: LoadError,
    onRetry: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            text = stringResource(
                when (error) {
                    LoadError.SIGNED_OUT -> R.string.maps_error_signed_out
                    LoadError.NETWORK -> R.string.maps_error_network
                    LoadError.UNKNOWN -> R.string.maps_error_unknown
                },
            ),
            color = MaterialTheme.colorScheme.error,
        )
        Button(onClick = onRetry) {
            Text(stringResource(R.string.maps_retry))
        }
    }
}

@Composable
private fun CenteredMessage(message: String) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .padding(24.dp),
    ) {
        Text(text = message)
    }
}
