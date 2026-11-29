import Foundation
import Synchronization

/// Asks an `EventStream` to drop its connection, or its wait before the next try, and connect again at once (the review
/// of 0.1.9): coming back to the app, or the Mac waking, a connection that died unnoticed would otherwise only be found
/// out by its 90-second silence. Each `restart()` counts; a wait for one after a given count ends as soon as there is
/// one, or when its task is cancelled.
final class StreamRestart: Sendable {
    private struct State {
        var count = 0
        var waiters: [UUID: CheckedContinuation<Void, Never>] = [:]
    }

    private let state = Mutex(State())

    /// How many restarts have been asked for.
    var count: Int { state.withLock { $0.count } }

    /// Asks for one, and returns how many have been asked for.
    @discardableResult
    func restart() -> Int {
        let (count, waiters) = state.withLock { state in
            state.count += 1
            let waiters = state.waiters.values
            state.waiters = [:]
            return (state.count, Array(waiters))
        }
        for waiter in waiters { waiter.resume() }
        return count
    }

    /// Returns once a restart has been asked for beyond `seen`, or the task is cancelled.
    func wait(beyond seen: Int) async {
        let id = UUID()
        await withTaskCancellationHandler {
            await withCheckedContinuation { (waiter: CheckedContinuation<Void, Never>) in
                let now = state.withLock { state -> Bool in
                    if state.count > seen || Task.isCancelled { return true }
                    state.waiters[id] = waiter
                    return false
                }
                if now { waiter.resume() }
            }
        } onCancel: {
            let waiter = state.withLock { $0.waiters.removeValue(forKey: id) }
            waiter?.resume()
        }
    }
}
