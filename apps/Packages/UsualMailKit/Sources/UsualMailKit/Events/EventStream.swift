import Foundation
import Synchronization

/// Listens to `GET /v1/events` and reconnects when the connection drops, waiting longer after each
/// failure. The server doesn't replay what was missed, so `connected(isReconnect: true)` tells the
/// listener to reload its lists.
public struct EventStream: Sendable {
    public enum Update: Hashable, Sendable {
        /// The stream is open. After a reconnect, lists may have missed changes and should reload. `restarts`: how many
        /// restarts had been asked for (`restart()`) when this connection began; one begun before the latest was dropped
        /// by it, and its `.connected` may still arrive after it (the review of 0.1.10).
        case connected(isReconnect: Bool, restarts: Int = 0)
        case event(MailEvent)
        /// The connection dropped or couldn't be made; the next try comes after `retryIn`.
        case disconnected(reason: String, retryIn: Duration)
        /// The server refused the token. The stream stops; the device must pair again.
        case unauthorized
    }

    /// How long to wait before each new try: `initial`, doubling up to `maximum`. Resets once connected.
    public struct Backoff: Hashable, Sendable {
        public var initial: Duration
        public var maximum: Duration

        public init(initial: Duration = .seconds(1), maximum: Duration = .seconds(60)) {
            self.initial = initial
            self.maximum = maximum
        }

        public func delay(afterFailures failures: Int, initial override: Duration? = nil) -> Duration {
            let start = override ?? initial
            let factor = 1 << min(max(failures, 0), 16)
            return min(start * factor, maximum)
        }
    }

    private let client: APIClient
    private let backoff: Backoff
    private let sleep: @Sendable (Duration) async throws -> Void
    private let restarts = StreamRestart()

    public init(
        client: APIClient, backoff: Backoff = Backoff(),
        sleep: @escaping @Sendable (Duration) async throws -> Void = { try await Task.sleep(for: $0) }
    ) {
        self.client = client
        self.backoff = backoff
        self.sleep = sleep
    }

    /// Connects and keeps reconnecting until the caller stops iterating or the token is refused.
    public func updates() -> AsyncStream<Update> {
        AsyncStream { continuation in
            let task = Task {
                await run(continuation)
                continuation.finish()
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }

    /// Drops the connection, or the wait before the next try, and connects again at once (`StreamRestart`): coming
    /// back to the app or the Mac waking, when a connection may have died without a word. Nothing is said for the
    /// connection dropped; the next `connected(isReconnect: true)` says the lists should reload. Returns how many
    /// restarts have been asked for, as the connections begun after this one say (`Update.connected`).
    @discardableResult
    public func restart() -> Int {
        restarts.restart()
    }

    /// How one try ended.
    private enum Attempt: Sendable {
        /// The connection closed or couldn't be made, for `reason`; the next try comes after a wait.
        case ended(reason: String)
        case unauthorized
        /// The listener stopped.
        case stopped
        /// A restart was asked for: connect again at once.
        case restarted
    }

    /// What the tries so far have learnt: whether one connected (so the next is a reconnect), the failures since the
    /// last that did, and the wait the server asked for.
    private final class Progress: Sendable {
        struct Values {
            var hasConnected = false
            var failures = 0
            var serverRetry: Duration?
        }

        let values = Mutex(Values())
    }

    private func run(_ continuation: AsyncStream<Update>.Continuation) async {
        let progress = Progress()
        while !Task.isCancelled {
            let seen = restarts.count
            switch await race(beyond: seen, { await connect(continuation, progress: progress, restarts: seen) }) {
            case .unauthorized:
                continuation.yield(.unauthorized)
                return
            case .stopped:
                return
            case .restarted:
                progress.values.withLock { $0.failures = 0 }
            case .ended(let reason):
                let delay = progress.values.withLock { values in
                    defer { values.failures += 1 }
                    return backoff.delay(afterFailures: values.failures, initial: values.serverRetry)
                }
                continuation.yield(.disconnected(reason: reason, retryIn: delay))
                // A restart asked for meanwhile, or during the wait, cuts the wait short.
                let waited = await race(beyond: seen) {
                    do {
                        try await sleep(delay)
                        return .ended(reason: reason)
                    } catch {
                        return .stopped
                    }
                }
                if case .stopped = waited { return }
                if case .restarted = waited { progress.values.withLock { $0.failures = 0 } }
            }
        }
    }

    /// One try, begun after `restarts` restarts: connects and passes on what comes until the connection closes.
    private func connect(
        _ continuation: AsyncStream<Update>.Continuation, progress: Progress, restarts: Int
    ) async -> Attempt {
        do {
            let (response, chunks) = try await client.transport.stream(for: client.eventsRequest())
            if response.statusCode == 401 { return .unauthorized }
            guard (200..<300).contains(response.statusCode) else {
                throw APIClient.error(status: response.statusCode, body: Data())
            }
            // Restarted away as it connected: it says nothing.
            if Task.isCancelled { return .stopped }
            let again = progress.values.withLock { values in
                defer {
                    values.hasConnected = true
                    values.failures = 0
                }
                return values.hasConnected
            }
            continuation.yield(.connected(isReconnect: again, restarts: restarts))
            var parser = SSEParser()
            for try await chunk in chunks {
                for message in parser.feed(chunk) {
                    if let event = Self.decode(message) { continuation.yield(.event(event)) }
                }
                if let retry = parser.retry { progress.values.withLock { $0.serverRetry = .milliseconds(retry) } }
            }
            parser.finish()
            if Task.isCancelled { return .stopped }
            return .ended(reason: "The server closed the connection.")
        } catch {
            if error is CancellationError || Task.isCancelled { return .stopped }
            let mapped = error is APIError ? error : APIClient.transportError(error)
            if mapped is CancellationError { return .stopped }
            if case .notPaired = mapped as? APIError { return .unauthorized }
            return .ended(reason: (mapped as? APIError)?.localizedDescription ?? mapped.localizedDescription)
        }
    }

    /// `work` until it ends, or until a restart beyond `seen` is asked for, whichever comes first; the other is
    /// cancelled.
    private func race(beyond seen: Int, _ work: @escaping @Sendable () async -> Attempt) async -> Attempt {
        await withTaskGroup(of: Attempt.self) { group in
            group.addTask { await work() }
            group.addTask { [restarts] in
                await restarts.wait(beyond: seen)
                return Task.isCancelled ? .stopped : .restarted
            }
            let first = await group.next() ?? .stopped
            group.cancelAll()
            return first
        }
    }

    /// The event in a message's data. A message that isn't a readable event is skipped, so one bad event
    /// doesn't close the stream.
    static func decode(_ message: ServerSentEvent) -> MailEvent? {
        try? MailJSON.decoder().decode(MailEvent.self, from: Data(message.data.utf8))
    }
}
