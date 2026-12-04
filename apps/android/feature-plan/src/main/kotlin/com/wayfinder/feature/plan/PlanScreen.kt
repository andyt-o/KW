// Read-only plan screen listing dated stops in date order and undated stops in a separate section.
package com.wayfinder.feature.plan

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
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
import com.wayfinder.network.Stop

@Composable
fun PlanRoute(
    onBack: () -> Unit,
    viewModel: PlanViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    PlanScreen(state = state, onBack = onBack, onRetry = viewModel::load)
}

@Composable
fun PlanScreen(
    state: PlanUiState,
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
                    contentDescription = stringResource(R.string.plan_back),
                )
            }
            Text(
                text = (state as? PlanUiState.Content)?.title ?: stringResource(R.string.plan_loading),
                style = MaterialTheme.typography.titleLarge,
            )
        }
        when (state) {
            PlanUiState.Loading -> Text(
                text = stringResource(R.string.plan_loading),
                modifier = Modifier.padding(24.dp),
            )
            is PlanUiState.Error -> Column(
                modifier = Modifier.padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = stringResource(
                        when (state.error) {
                            LoadError.SIGNED_OUT -> R.string.plan_error_signed_out
                            LoadError.NETWORK -> R.string.plan_error_network
                            LoadError.UNKNOWN -> R.string.plan_error_unknown
                        },
                    ),
                    color = MaterialTheme.colorScheme.error,
                )
                Button(onClick = onRetry) {
                    Text(stringResource(R.string.plan_retry))
                }
            }
            is PlanUiState.Content -> PlanContent(state)
        }
    }
}

@Composable
private fun PlanContent(content: PlanUiState.Content) {
    if (content.scheduled.isEmpty() && content.unscheduled.isEmpty()) {
        Text(
            text = stringResource(R.string.plan_empty),
            modifier = Modifier.padding(24.dp),
        )
        return
    }
    LazyColumn(modifier = Modifier.fillMaxSize()) {
        item { SectionHeading(stringResource(R.string.plan_scheduled_heading)) }
        if (content.scheduled.isEmpty()) {
            item { Text(stringResource(R.string.plan_none), modifier = Modifier.padding(horizontal = 16.dp)) }
        }
        items(content.scheduled, key = { it.id }) { stop -> StopRow(stop) }
        item { HorizontalDivider() }
        item { SectionHeading(stringResource(R.string.plan_unscheduled_heading)) }
        if (content.unscheduled.isEmpty()) {
            item { Text(stringResource(R.string.plan_none), modifier = Modifier.padding(horizontal = 16.dp)) }
        }
        items(content.unscheduled, key = { it.id }) { stop -> StopRow(stop) }
    }
}

@Composable
private fun SectionHeading(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.titleMedium,
        modifier = Modifier.padding(start = 16.dp, top = 16.dp, end = 16.dp, bottom = 4.dp),
    )
}

@Composable
private fun StopRow(stop: Stop) {
    ListItem(
        headlineContent = { Text(stop.label) },
        supportingContent = {
            val place = stop.place?.name ?: stringResource(R.string.plan_no_place)
            Text(
                text = listOfNotNull(place, stop.scheduledAt).joinToString(" · "),
            )
        },
    )
}
