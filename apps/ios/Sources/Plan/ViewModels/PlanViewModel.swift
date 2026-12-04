// View model for the read-only plan: loads stops and splits them into dated (in date order) and unscheduled lists.
import Foundation
import Observation
import WayTogetherCore

struct PlanSections: Equatable, Sendable {
    let scheduled: [Stop]
    let unscheduled: [Stop]

    init(stops: [Stop]) {
        let dated = stops.filter { $0.scheduledAt != nil }
        scheduled = dated.sorted { lhs, rhs in
            (lhs.scheduledAt ?? .distantPast) < (rhs.scheduledAt ?? .distantPast)
        }
        unscheduled = stops.filter { $0.scheduledAt == nil }
    }
}

@MainActor
@Observable
final class PlanViewModel {
    private(set) var stops: Loadable<PlanSections> = .idle

    private let api: any WayTogetherAPI

    init(api: any WayTogetherAPI) {
        self.api = api
    }

    func load(mapId: String) async {
        stops = .loading
        let api = self.api
        stops = await loadState {
            PlanSections(stops: try await api.listStops(mapId: mapId, cursor: nil).items)
        }
    }
}
