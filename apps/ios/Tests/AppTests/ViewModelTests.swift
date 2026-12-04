// XCTest suite for the plan, maps, and map canvas view models: sectioning, marker mapping, and load states.
import XCTest
@testable import WayTogether
@testable import WayTogetherCore

@MainActor
final class ViewModelTests: XCTestCase {
    private func stop(id: String, label: String?, place: Place?, scheduledAt: Date?) -> Stop {
        Stop(id: id, mapId: "m1", place: place, label: label, scheduledAt: scheduledAt)
    }

    private let lisbon = Place(
        id: "p1",
        name: "Belém Tower",
        address: Place.Address(formatted: "Av. Brasília"),
        latitude: 38.6916,
        longitude: -9.2160
    )

    func testPlanSectionsOrdersDatedStopsAndKeepsUndatedSeparate() {
        let early = Date(timeIntervalSince1970: 1_000)
        let late = Date(timeIntervalSince1970: 2_000)
        let stops = [
            stop(id: "b", label: "Late", place: nil, scheduledAt: late),
            stop(id: "x", label: "Someday", place: nil, scheduledAt: nil),
            stop(id: "a", label: "Early", place: nil, scheduledAt: early),
        ]

        let sections = PlanSections(stops: stops)

        XCTAssertEqual(sections.scheduled.map(\.id), ["a", "b"])
        XCTAssertEqual(sections.unscheduled.map(\.id), ["x"])
    }

    func testMarkersSkipStopsWithoutPlaceAndPreferLabel() {
        let stops = [
            stop(id: "s1", label: "Dinner spot", place: lisbon, scheduledAt: nil),
            stop(id: "s2", label: "Floating note", place: nil, scheduledAt: nil),
            stop(id: "s3", label: nil, place: lisbon, scheduledAt: nil),
        ]

        let markers = StopMarker.markers(from: stops)

        XCTAssertEqual(markers.map(\.id), ["s1", "s3"])
        XCTAssertEqual(markers[0].title, "Dinner spot")
        XCTAssertEqual(markers[1].title, "Belém Tower")
        XCTAssertEqual(markers[0].latitude, 38.6916)
    }

    func testCanvasLoadsStyleAndMarkers() async {
        let api = FakeAPI()
        let styleURL = URL(string: "https://tiles.example/style.json")!
        api.styles = .success([MapStyle(id: "s", name: "Notebook", styleUrl: styleURL)])
        api.stops = .success(Page(items: [stop(id: "s1", label: nil, place: lisbon, scheduledAt: nil)], nextCursor: nil))
        let model = MapCanvasViewModel(api: api)

        await model.load(mapId: "m1")

        XCTAssertEqual(
            model.state,
            .loaded(MapCanvasContent(styleURL: styleURL, markers: [StopMarker(id: "s1", title: "Belém Tower", latitude: 38.6916, longitude: -9.2160)]))
        )
    }

    func testCanvasFailsWhenNoStyleIsConfigured() async {
        let api = FakeAPI()
        api.styles = .success([])
        let model = MapCanvasViewModel(api: api)

        await model.load(mapId: "m1")

        XCTAssertEqual(model.state, .failed(.invalidResponse))
    }

    func testMapsListReportsFailure() async {
        let api = FakeAPI()
        api.maps = .failure(WayTogetherError.transport)
        let model = MapsViewModel(api: api)

        await model.loadMaps()

        XCTAssertEqual(model.maps.failureError, .transport)
    }
}

private extension Loadable {
    var failureError: WayTogetherError? {
        if case .failed(let error) = self { return error }
        return nil
    }
}
