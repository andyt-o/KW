// UIViewRepresentable wrapper around MapLibre Native's MLNMapView that renders the style and stop markers.
import SwiftUI
import MapLibre

struct MapCanvasView: UIViewRepresentable {
    let styleURL: URL
    let markers: [StopMarker]

    func makeUIView(context: Context) -> MLNMapView {
        let view = MLNMapView(frame: .zero, styleURL: styleURL)
        view.accessibilityLabel = String(localized: "map.canvas_label")
        return view
    }

    func updateUIView(_ view: MLNMapView, context: Context) {
        if view.styleURL != styleURL {
            view.styleURL = styleURL
        }
        guard context.coordinator.renderedMarkers != markers else { return }
        context.coordinator.renderedMarkers = markers
        if let existing = view.annotations {
            view.removeAnnotations(existing)
        }
        let annotations: [MLNAnnotation] = markers.map { marker in
            let annotation = MLNPointAnnotation()
            annotation.coordinate = CLLocationCoordinate2D(latitude: marker.latitude, longitude: marker.longitude)
            annotation.title = marker.title
            return annotation
        }
        view.addAnnotations(annotations)
        if let first = markers.first {
            view.setCenter(
                CLLocationCoordinate2D(latitude: first.latitude, longitude: first.longitude),
                zoomLevel: 11,
                animated: false
            )
        }
    }

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    final class Coordinator {
        var renderedMarkers: [StopMarker] = []
    }
}
