// Read-only plan screen listing dated stops in date order and undated stops under "unscheduled".
import SwiftUI
import DesignSystem
import WayTogetherCore

struct PlanView: View {
    let mapId: String
    @State private var model: PlanViewModel
    @Environment(\.palette) private var palette

    init(api: any WayTogetherAPI, mapId: String) {
        self.mapId = mapId
        _model = State(initialValue: PlanViewModel(api: api))
    }

    var body: some View {
        content
            .navigationTitle(Text("plan.title"))
            .task(id: mapId) {
                await model.load(mapId: mapId)
            }
            .refreshable {
                await model.load(mapId: mapId)
            }
    }

    @ViewBuilder
    private var content: some View {
        switch model.stops {
        case .idle, .loading:
            ProgressView()
        case .failed(let error):
            Text(LocalizedStringKey(error.messageKey))
                .foregroundStyle(palette.danger)
                .padding()
        case .loaded(let sections):
            if sections.scheduled.isEmpty && sections.unscheduled.isEmpty {
                Text("plan.empty")
                    .foregroundStyle(.secondary)
            } else {
                List {
                    Section("plan.scheduled") {
                        ForEach(sections.scheduled) { stop in
                            StopRow(stop: stop)
                        }
                    }
                    Section("plan.unscheduled") {
                        ForEach(sections.unscheduled) { stop in
                            StopRow(stop: stop)
                        }
                    }
                }
            }
        }
    }
}

private struct StopRow: View {
    let stop: Stop

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(stop.label ?? stop.place?.name ?? "")
                .font(.headline)
            if let address = stop.place?.address?.formatted {
                Text(address)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            if let scheduledAt = stop.scheduledAt {
                Text(scheduledAt, style: .date)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
