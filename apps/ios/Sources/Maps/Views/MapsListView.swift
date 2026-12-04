// Sidebar list of the signed-in user's maps with a sign-out button; selecting a row opens MapOverviewView in the detail column.
import SwiftUI
import DesignSystem
import WayfinderCore

struct MapsListView: View {
    @State private var model: MapsViewModel
    let session: SessionModel
    @Binding private var selection: String?
    @Environment(\.palette) private var palette

    init(api: any WayfinderAPI, session: SessionModel, selection: Binding<String?>) {
        _model = State(initialValue: MapsViewModel(api: api))
        self.session = session
        _selection = selection
    }

    var body: some View {
        content
            .navigationTitle(Text("maps.title"))
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(role: .destructive) {
                        Task { await session.signOut() }
                    } label: {
                        Text("auth.sign_out")
                    }
                    .accessibilityLabel(Text("auth.sign_out"))
                }
            }
            .task {
                await model.loadMaps()
            }
            .refreshable {
                await model.loadMaps()
            }
    }

    @ViewBuilder
    private var content: some View {
        switch model.maps {
        case .idle, .loading:
            ProgressView()
        case .failed(let error):
            VStack(spacing: 12) {
                Text(LocalizedStringKey(error.messageKey))
                    .foregroundStyle(palette.danger)
                Button("maps.retry") {
                    Task { await model.loadMaps() }
                }
            }
            .padding()
        case .loaded(let maps) where maps.isEmpty:
            Text("maps.empty")
                .foregroundStyle(.secondary)
        case .loaded(let maps):
            List(maps, selection: $selection) { map in
                Text(map.name)
                    .tag(map.id)
            }
        }
    }
}
