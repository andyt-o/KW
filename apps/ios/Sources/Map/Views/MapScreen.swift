// Map screen for one map: full-bleed MapLibre canvas with a glass marker-count chip, or a message when the style or stops cannot load.
import SwiftUI
import DesignSystem
import WayTogetherCore

struct MapScreen: View {
    let mapId: String
    @State private var model: MapCanvasViewModel
    @Environment(\.palette) private var palette

    init(api: any WayTogetherAPI, mapId: String) {
        self.mapId = mapId
        _model = State(initialValue: MapCanvasViewModel(api: api))
    }

    var body: some View {
        content
            .navigationTitle(Text("map.canvas"))
            .navigationBarTitleDisplayMode(.inline)
            .task(id: mapId) {
                await model.load(mapId: mapId)
            }
    }

    @ViewBuilder
    private var content: some View {
        switch model.state {
        case .idle, .loading:
            ProgressView()
        case .failed(let error):
            Text(LocalizedStringKey(error.messageKey))
                .foregroundStyle(palette.danger)
                .padding()
        case .loaded(let canvas):
            MapCanvasView(styleURL: canvas.styleURL, markers: canvas.markers)
                .ignoresSafeArea(edges: .bottom)
                .overlay(alignment: .top) {
                    Text("map.marker_count \(canvas.markers.count)")
                        .font(.footnote)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .glassSurface(in: Capsule())
                        .padding(.top, 8)
                        .accessibilityLabel(Text("map.marker_count \(canvas.markers.count)"))
                }
        }
    }
}
