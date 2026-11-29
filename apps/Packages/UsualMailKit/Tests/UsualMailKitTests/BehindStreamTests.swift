import Foundation
import Synchronization
import Testing

@testable import UsualMailKit

/// The copy's hold (`MailStore.mayBeBehind`) with the event stream in play, as the review of 0.1.9 asked: the stream
/// dropping puts it behind; only a refresh that ends while the stream is up brings it level, so not one that ends before
/// the stream's first connection, while it waits to reconnect, or after `reconnect()` until it has; and a failed
/// refresh while behind is tried again, after growing waits, while the stream stays up.
@MainActor
struct BehindStreamTests {
    @Test func theStreamDroppingPutsItBehindUntilItConnectsAndRefreshesAgain() async throws {
        let server = SampleServer()
        let first = StreamFeed()
        server.script(first)
        let store = try await listening(to: server)
        let running = Task { await store.start() }
        defer { running.cancel() }
        try await waitUntil("level once connected") { store.connection == .live && !store.mayBeBehind }

        first.drop()
        try await waitUntil("behind once the stream drops") { store.mayBeBehind }
        // A refresh while it is down doesn't bring it level: what changes meanwhile wouldn't reach the copy.
        await store.refresh()
        #expect(store.mayBeBehind)

        // Connected again (its wait cut short), the refresh its connecting starts does.
        server.script(StreamFeed())
        store.reconnect()
        try await waitUntil("level once connected again") { !store.mayBeBehind }
        #expect(server.streamTries == 2)
    }

    @Test func aRefreshThatEndsBeforeTheStreamConnectsLeavesItBehind() async throws {
        let server = SampleServer()
        server.script(StreamFeed())
        let gate = server.holdStreams()
        let store = try await listening(to: server)
        let running = Task { await store.start() }
        defer { running.cancel() }
        // The launch's refresh ends while the stream is still connecting.
        try await waitUntil("the launch's refresh ends") { server.hasAnswered("GET /v1/home") && !store.isRefreshing }
        #expect(store.mayBeBehind)
        await gate.open()
        try await waitUntil("level once connected") { store.connection == .live && !store.mayBeBehind }
    }

    @Test func aFetchStartedBeforeTheStreamConnectedDoesntBringItLevel() async throws {
        // The launch's fetch has landed and its lists are being read when the stream connects: what changed between
        // that fetch and the connection may be missing, so only the fetch the connection starts counts.
        let server = SampleServer()
        server.script(StreamFeed())
        let streams = server.holdStreams()
        let store = try await listening(to: server)
        var second: Gate?
        store.readingLists = {
            guard second == nil, server.hasAnswered("GET /v1/home") else { return }
            second = server.hold("GET /v1/home")
            await streams.open()
            try await waitUntil("connected") { store.connection == .live }
        }
        let running = Task { await store.start() }
        defer { running.cancel() }
        try await waitUntil("the stream connected during the launch's reading") { second != nil }
        // The launch's fetch counted for nothing; the connection's is held.
        try await Task.sleep(for: .milliseconds(200))
        #expect(store.mayBeBehind)
        await second?.open()
        try await waitUntil("level once the connection's refresh has come") { !store.mayBeBehind }
    }

    @Test func reconnectingHoldsItUntilTheNewConnectionsRefresh() async throws {
        let server = SampleServer()
        server.script(StreamFeed())
        let store = try await listening(to: server)
        let running = Task { await store.start() }
        defer { running.cancel() }
        try await waitUntil("level once connected") { !store.mayBeBehind }

        // Back in front: the old connection may be dead without a word. Until the new one is up, no refresh levels it.
        let gate = server.holdStreams()
        server.script(StreamFeed())
        store.reconnect()
        #expect(store.mayBeBehind)
        try await waitUntil("the stream connects again") { server.streamTries == 2 }
        await store.refresh()
        #expect(store.mayBeBehind)
        await gate.open()
        try await waitUntil("level once the new connection's refresh has come") { !store.mayBeBehind }
    }

    @Test func aFailedRefreshWhileBehindIsTriedAgainAfterGrowingWaits() async throws {
        let server = SampleServer()
        server.script(StreamFeed())
        let store = try await listening(to: server)
        let waits = Waits()
        store.catchUpSleep = { await waits.take($0) }
        let running = Task { await store.start() }
        defer { running.cancel() }
        try await waitUntil("level once connected") { !store.mayBeBehind }

        // The Mac's long return: behind, and its refresh answered 502 over a stream still connected.
        store.markBehind()
        server.failOnce("GET /v1/home", with: .error("internal", "Bad gateway", status: 502))
        await store.refresh()
        #expect(store.mayBeBehind)
        try await waitUntil("a try is waiting") { waits.taken == [.seconds(2)] }
        // It fails again: the next wait is longer.
        server.failOnce("GET /v1/home", with: .error("internal", "Bad gateway", status: 502))
        await waits.release()
        try await waitUntil("the next try is waiting") { waits.taken == [.seconds(2), .seconds(5)] }
        // Then it works, and nothing tries any more.
        await waits.release()
        try await waitUntil("level once a try works") { !store.mayBeBehind }
        #expect(store.catchUpTask == nil)
        #expect(MailStore.catchUpDelays == [.seconds(2), .seconds(5), .seconds(15), .seconds(30), .seconds(60)])
    }

    @Test func nothingTriesAgainWhileTheStreamIsDown() async throws {
        let server = SampleServer()
        let feed = StreamFeed()
        server.script(feed)
        let store = try await listening(to: server)
        let waits = Waits()
        store.catchUpSleep = { await waits.take($0) }
        let running = Task { await store.start() }
        defer { running.cancel() }
        try await waitUntil("level once connected") { !store.mayBeBehind }

        store.markBehind()
        server.failOnce("GET /v1/home", with: .error("internal", "Bad gateway", status: 502))
        await store.refresh()
        try await waitUntil("a try is waiting") { waits.taken.count == 1 }
        let homes = server.answers("GET /v1/home")
        // The stream drops: its connecting will refresh, so the waiting try is called off.
        feed.drop()
        try await waitUntil("offline") { store.connection != .live }
        await waits.release()
        try await Task.sleep(for: .milliseconds(100))
        #expect(server.answers("GET /v1/home") == homes)
        #expect(store.mayBeBehind)
    }

    @Test func aReturnWhileATryAgainRunsStillFetches() async throws {
        // The review of 0.1.10: a try again's refresh is on the network when the return calls `reconnect()`, which
        // calls the try off, and asks for its own refresh, which runs inside the one under way. Calling it off ends only
        // its wait: the refresh under way isn't cancelled, so it fetches, and fetches again for the return.
        let server = SampleServer()
        server.script(StreamFeed())
        let network = CancelAware(server)
        let client = APIClient(server: testServer, token: "tok_secret", transport: network)
        let now = SampleData.bundled.now
        let events = EventStream(client: client, sleep: { _ in try await Task.sleep(for: .seconds(3600)) })
        let store = MailStore(client: client, local: try await LocalStore.sample(), events: events, clock: { now })
        let waits = Waits()
        store.catchUpSleep = { await waits.take($0) }
        let running = Task { await store.start() }
        defer { running.cancel() }
        try await waitUntil("level") { !store.mayBeBehind && !store.isRefreshing }

        store.markBehind()
        server.failOnce("GET /v1/home", with: .error("internal", "Bad gateway", status: 502))
        await store.refresh()
        try await waitUntil("a try is waiting") { waits.taken.count == 1 }
        // The try's refresh starts and hangs on the network.
        network.holding = true
        let started = network.homes
        await waits.release()
        try await waitUntil("the try's fetch is on the network") { store.isRefreshing && network.homes == started + 1 }
        let streams = server.holdStreams()
        server.script(StreamFeed())
        let answered = server.answers("GET /v1/home")

        // The return.
        store.reconnect()
        let waited = Task { await store.refresh(within: .seconds(10)) }
        network.holding = false
        #expect(await waited.value)
        // Both reached the server: the try's fetch, and the one run again for the return.
        #expect(server.answers("GET /v1/home") >= answered + 2)
        await streams.open()
    }

    @Test func aConnectionDroppedByAReconnectSaysNothing() async throws {
        // The review of 0.1.10: a `.connected` from a connection begun before the latest `reconnect()` can arrive after
        // it; the stream isn't up for it.
        let server = SampleServer()
        server.script(StreamFeed())
        let store = try await listening(to: server)
        let running = Task { await store.start() }
        defer { running.cancel() }
        try await waitUntil("level once connected") { !store.mayBeBehind }
        let streams = server.holdStreams()
        store.reconnect()
        #expect(store.restartsAsked == 1)
        #expect(await store.follow(.connected(isReconnect: true, restarts: 0)))
        #expect(!store.streamUp && store.mayBeBehind)
        // The new connection's word counts.
        #expect(await store.follow(.connected(isReconnect: true, restarts: 1)))
        #expect(store.streamUp)
        await streams.open()
    }

    @Test func aRefreshWhoseListsDontLoadWhileBehindIsTriedAgain() async throws {
        // The review of 0.1.10: the fetch works but the lists don't load, so the hold stays; the try again follows it
        // too.
        let server = SampleServer()
        server.script(StreamFeed())
        let store = try await listening(to: server)
        let waits = Waits()
        store.catchUpSleep = { await waits.take($0) }
        let running = Task { await store.start() }
        defer { running.cancel() }
        try await waitUntil("level once connected") { !store.mayBeBehind && !store.isRefreshing }
        var fails = 1
        store.readingLists = {
            guard fails > 0 else { return }
            fails -= 1
            throw CocoaError(.fileReadCorruptFile)
        }
        store.markBehind()
        await store.refresh()
        #expect(store.mayBeBehind)
        try await waitUntil("a try is waiting") { waits.taken == [.seconds(2)] }
        await waits.release()
        try await waitUntil("level once a try works") { !store.mayBeBehind }
    }

    @Test func theSampleIsNeverMarkedBehind() async throws {
        let store = try await MailStore.sample()
        store.markBehind()
        store.reconnect()
        #expect(!store.mayBeBehind)
    }

    // MARK: Helpers

    /// A store following `server`'s scripted event stream; its waits before reconnecting last until cut short.
    private func listening(to server: SampleServer) async throws -> MailStore {
        let now = SampleData.bundled.now
        let events = EventStream(client: server.client(), sleep: { _ in try await Task.sleep(for: .seconds(3600)) })
        return MailStore(client: server.client(), local: try await LocalStore.sample(), events: events, clock: { now })
    }

    /// The store's waits before trying again, taken in turn and let go by the test.
    private final class Waits: Sendable {
        private let state = Mutex<(taken: [Duration], gates: [Gate])>(([], []))

        var taken: [Duration] { state.withLock { $0.taken } }

        func take(_ wait: Duration) async {
            let gate = Gate()
            state.withLock {
                $0.taken.append(wait)
                $0.gates.append(gate)
            }
            await gate.wait()
        }

        /// Lets the oldest wait still held end.
        func release() async {
            let gate = state.withLock { $0.gates.isEmpty ? nil : $0.gates.removeFirst() }
            await gate?.open()
        }
    }

    /// The stand-in server behind a network that honours cancellation, as `URLSession` does, and can hold `GET /v1/home`
    /// on the way.
    private final class CancelAware: HTTPTransport, @unchecked Sendable {
        private let server: SampleServer
        private let state = Mutex((holding: false, homes: 0))

        init(_ server: SampleServer) {
            self.server = server
        }

        var holding: Bool {
            get { state.withLock { $0.holding } }
            set { state.withLock { $0.holding = newValue } }
        }

        /// How many `GET /v1/home` have started on the way.
        var homes: Int { state.withLock { $0.homes } }

        func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
            try Task.checkCancellation()
            if request.url?.path == "/v1/home" {
                state.withLock { $0.homes += 1 }
                while holding { try await Task.sleep(for: .milliseconds(5)) }
            }
            let answer = try await server.data(for: request)
            try Task.checkCancellation()
            return answer
        }

        func stream(for request: URLRequest) async throws -> (HTTPURLResponse, AsyncThrowingStream<Data, any Error>) {
            try await server.stream(for: request)
        }
    }
}
