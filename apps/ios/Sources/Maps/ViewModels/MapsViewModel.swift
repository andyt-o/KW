// View model for the maps list and the selected map header; loads the first page only.
import Foundation
import Observation
import WayTogetherCore

@MainActor
@Observable
final class MapsViewModel {
    private(set) var maps: Loadable<[MapSummary]> = .idle
    private(set) var selected: Loadable<MapSummary> = .idle

    private let api: any WayTogetherAPI

    init(api: any WayTogetherAPI) {
        self.api = api
    }

    func loadMaps() async {
        maps = .loading
        let api = self.api
        maps = await loadState {
            try await api.listMaps(cursor: nil).items
        }
    }

    func loadSelected(mapId: String) async {
        selected = .loading
        let api = self.api
        selected = await loadState {
            try await api.map(id: mapId)
        }
    }
}
