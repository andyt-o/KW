// View model for the map canvas: loads the backend map style and one marker per stop that has a place.
import Foundation
import Observation
import WayTogetherCore

struct StopMarker: Identifiable, Equatable, Sendable {
    let id: String
    let title: String
    let latitude: Double
    let longitude: Double

    static func markers(from stops: [Stop]) -> [StopMarker] {
        stops.compactMap { stop in
            guard let place = stop.place else { return nil }
            return StopMarker(
                id: stop.id,
                title: stop.label ?? place.name,
                latitude: place.latitude,
                longitude: place.longitude
            )
        }
    }
}

struct MapCanvasContent: Equatable, Sendable {
    let styleURL: URL
    let markers: [StopMarker]
}

@MainActor
@Observable
final class MapCanvasViewModel {
    private(set) var state: Loadable<MapCanvasContent> = .idle

    private let api: any WayTogetherAPI

    init(api: any WayTogetherAPI) {
        self.api = api
    }

    func load(mapId: String) async {
        state = .loading
        let api = self.api
        state = await loadState {
            guard let style = try await api.listMapStyles().first else {
                throw WayTogetherError.invalidResponse
            }
            let stops = try await api.listStops(mapId: mapId, cursor: nil).items
            return MapCanvasContent(styleURL: style.styleUrl, markers: StopMarker.markers(from: stops))
        }
    }
}
