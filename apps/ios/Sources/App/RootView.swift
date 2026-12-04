// Root layout: signed-out users see AuthView; signed-in users see NavigationSplitView, which shows a stack on iPhone and split columns on iPad.
import SwiftUI
import WayTogetherCore

struct RootView: View {
    private let api: any WayTogetherAPI
    @State private var session: SessionModel
    @State private var selectedMapId: String?

    init(api: any WayTogetherAPI) {
        self.api = api
        _session = State(initialValue: SessionModel(api: api))
    }

    var body: some View {
        Group {
            if session.isRestoring {
                ProgressView()
            } else if session.me == nil {
                AuthView(api: api, session: session)
            } else {
                signedInLayout
            }
        }
        .task {
            await session.restore()
        }
    }

    private var signedInLayout: some View {
        NavigationSplitView {
            MapsListView(api: api, session: session, selection: $selectedMapId)
        } detail: {
            NavigationStack {
                if let selectedMapId {
                    MapOverviewView(api: api, mapId: selectedMapId)
                } else {
                    Text("maps.select_prompt")
                        .foregroundStyle(.secondary)
                }
            }
        }
    }
}
