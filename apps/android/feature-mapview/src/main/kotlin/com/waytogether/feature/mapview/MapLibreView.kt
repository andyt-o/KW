// MapLibre map composable that loads a style, draws stop pins as a circle layer, and fits the camera to them.
package com.waytogether.feature.mapview

import android.content.Context
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.Point

private const val PIN_SOURCE_ID = "waytogether-stops"
private const val PIN_LAYER_ID = "waytogether-stops-layer"
private const val PIN_RADIUS = 8f
private const val SINGLE_PIN_ZOOM = 14.0
private const val FIT_PADDING_PX = 96

@Composable
internal fun MapLibreView(
    styleUrl: String,
    pins: List<StopPin>,
    contentDescription: String,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val pinColor = MaterialTheme.colorScheme.primary.toArgb()
    val mapView = remember(context) { createMapView(context) }
    var map by remember { mutableStateOf<MapLibreMap?>(null) }
    var loadedStyle by remember { mutableStateOf<Style?>(null) }

    DisposableEffect(lifecycleOwner, mapView) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> mapView.onStart()
                Lifecycle.Event.ON_RESUME -> mapView.onResume()
                Lifecycle.Event.ON_PAUSE -> mapView.onPause()
                Lifecycle.Event.ON_STOP -> mapView.onStop()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            mapView.onDestroy()
        }
    }

    LaunchedEffect(mapView, styleUrl) {
        mapView.getMapAsync { readyMap ->
            map = readyMap
            readyMap.setStyle(
                styleUrl,
                Style.OnStyleLoaded { style -> loadedStyle = style },
            )
        }
    }

    LaunchedEffect(loadedStyle, pins, pinColor) {
        val style = loadedStyle ?: return@LaunchedEffect
        val mapInstance = map ?: return@LaunchedEffect
        renderPins(style, pins, pinColor)
        fitCamera(mapInstance, pins)
    }

    AndroidView(
        factory = { mapView },
        modifier = modifier
            .fillMaxSize()
            .semantics { this.contentDescription = contentDescription },
    )
}

private fun createMapView(context: Context): MapView {
    MapLibre.getInstance(context)
    return MapView(context).apply { onCreate(null) }
}

private fun renderPins(style: Style, pins: List<StopPin>, pinColor: Int) {
    val features = FeatureCollection.fromFeatures(
        pins.map { pin -> Feature.fromGeometry(Point.fromLngLat(pin.longitude, pin.latitude)) },
    )
    val source = style.getSourceAs<GeoJsonSource>(PIN_SOURCE_ID)
    if (source == null) {
        style.addSource(GeoJsonSource(PIN_SOURCE_ID, features))
        style.addLayer(
            CircleLayer(PIN_LAYER_ID, PIN_SOURCE_ID).withProperties(
                PropertyFactory.circleRadius(PIN_RADIUS),
                PropertyFactory.circleColor(pinColor),
            ),
        )
    } else {
        source.setGeoJson(features)
        style.getLayerAs<CircleLayer>(PIN_LAYER_ID)?.setProperties(PropertyFactory.circleColor(pinColor))
    }
}

private fun fitCamera(map: MapLibreMap, pins: List<StopPin>) {
    val latLngs = pins.map { LatLng(it.latitude, it.longitude) }
    when (latLngs.size) {
        0 -> Unit
        1 -> map.moveCamera(CameraUpdateFactory.newLatLngZoom(latLngs.first(), SINGLE_PIN_ZOOM))
        else -> {
            val bounds = LatLngBounds.Builder().includes(latLngs).build()
            map.moveCamera(CameraUpdateFactory.newLatLngBounds(bounds, FIT_PADDING_PX))
        }
    }
}
