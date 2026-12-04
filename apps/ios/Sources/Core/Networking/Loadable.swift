// Load state used by view models for every API-backed value, and the helper that fills it from an API call.
import Foundation

public enum Loadable<Value: Sendable>: Sendable {
    case idle
    case loading
    case loaded(Value)
    case failed(WayTogetherError)
}

extension Loadable: Equatable where Value: Equatable {
    public static func == (lhs: Loadable<Value>, rhs: Loadable<Value>) -> Bool {
        switch (lhs, rhs) {
        case (.idle, .idle), (.loading, .loading):
            return true
        case (.loaded(let left), .loaded(let right)):
            return left == right
        case (.failed(let left), .failed(let right)):
            return left == right
        default:
            return false
        }
    }
}

public func loadState<Value: Sendable>(_ work: @Sendable () async throws -> Value) async -> Loadable<Value> {
    do {
        return .loaded(try await work())
    } catch let error as WayTogetherError {
        return .failed(error)
    } catch {
        return .failed(.invalidResponse)
    }
}
