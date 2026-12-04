// Detail view for one map: shows its name and links to the plan and the map canvas.
import SwiftUI
import DesignSystem
import WayTogetherCore

struct MapOverviewView: View {
    let mapId: String
    private let api: any WayTogetherAPI
    @State private var model: MapsViewModel
    @Environment(\.palette) private var palette

    init(api: any WayTogetherAPI, mapId: String) {
        self.api = api
        self.mapId = mapId
        _model = State(initialValue: MapsViewModel(api: api))
    }

    var body: some View {
        content
            .navigationTitle(navigationTitle)
            .navigationBarTitleDisplayMode(.inline)
            .task(id: mapId) {
                await model.loadSelected(mapId: mapId)
            }
    }

    private var navigationTitle: Text {
        if case .loaded(let map) = model.selected {
            return Text(map.name)
        }
        return Text("maps.title")
    }

    @ViewBuilder
    private var content: some View {
        switch model.selected {
        case .idle, .loading:
            ProgressView()
        case .failed(let error):
            Text(LocalizedStringKey(error.messageKey))
                .foregroundStyle(palette.danger)
                .padding()
        case .loaded(let map):
            List {
                NavigationLink {
                    PlanView(api: api, mapId: map.id)
                } label: {
                    Label("map.plan", systemImage: "list.bullet.rectangle")
                }
                NavigationLink {
                    MapScreen(api: api, mapId: map.id)
                } label: {
                    Label("map.canvas", systemImage: "map")
                }
            }
        }
    }
}
