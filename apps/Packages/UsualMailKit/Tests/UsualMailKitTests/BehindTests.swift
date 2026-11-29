import Foundation
import Testing

@testable import UsualMailKit

/// Whether the copy may be behind the server (`MailStore.mayBeBehind`, the post-release review of 2026-11-29): from the
/// start, after `markBehind()` (the background, a long time away) and while the event stream is down, until a refresh
/// started after that has loaded its lists. And a refresh started without waiting for it, waited for within a limit
/// (`refresh(within:)`), so the iPhone's return doesn't wait on a stalled network.
@MainActor
struct BehindTests {
    @Test func aStoreIsBehindUntilItsFirstRefreshHasLoaded() async throws {
        let server = SampleServer()
        let store = try await makeStore(server)
        await store.loadFromDisk()
        // The copy on disk may be old.
        #expect(store.mayBeBehind)
        await store.refresh()
        #expect(!store.mayBeBehind)
    }

    @Test func onlyARefreshStartedAfterFallingBehindBringsItLevel() async throws {
        let server = SampleServer()
        let store = try await makeStore(server)
        await store.loadFromDisk()
        await store.refresh()
        // A refresh under way, its answer held; then the app goes to the background.
        let gate = server.hold("GET /v1/home")
        let running = Task { await store.refresh() }
        try await waitUntil("the refresh is under way") { store.isRefreshing }
        store.markBehind()
        await gate.open()
        await running.value
        // That refresh began before: it may have missed what came while away.
        #expect(store.mayBeBehind)
        await store.refresh()
        #expect(!store.mayBeBehind)
    }

    @Test func aRefreshThatFailsLeavesItBehind() async throws {
        let server = SampleServer()
        let store = try await makeStore(server)
        await store.loadFromDisk()
        server.failOnce("GET /v1/home", with: .error("internal", "Down for a moment", status: 500))
        await store.refresh()
        #expect(store.mayBeBehind)
        await store.refresh()
        #expect(!store.mayBeBehind)
    }

    @Test func aRefreshWhoseListsDontLoadLeavesItBehind() async throws {
        let server = SampleServer()
        let store = try await makeStore(server)
        await store.loadFromDisk()
        // The fetch works, but reading the lists back from the copy fails: what shows isn't level yet.
        var fails = 1
        store.readingLists = {
            guard fails > 0 else { return }
            fails -= 1
            throw CocoaError(.fileReadCorruptFile)
        }
        await store.refresh()
        #expect(store.mayBeBehind)
        await store.refresh()
        #expect(!store.mayBeBehind)
    }

    @Test func theSampleIsNeverBehind() async throws {
        let store = try await MailStore.sample()
        #expect(!store.mayBeBehind)
    }

    @Test func aRefreshStartedForTheReturnIsWaitedForWithinItsLimit() async throws {
        // No refresh running when the app comes back: the return starts one and waits at most its limit.
        let server = SampleServer()
        let store = try await makeStore(server)
        await store.loadFromDisk()
        let gate = server.hold("GET /v1/home")
        let answer = Answer()
        Task { answer.ended = await store.refresh(within: .milliseconds(300)) }
        do {
            // Within its limit, not when the held refresh ends (a wait that awaited the whole refresh hangs here).
            try await waitUntil("the return's wait ends", timeout: .seconds(3)) { answer.ended != nil }
        } catch {
            await gate.open()
            throw error
        }
        #expect(answer.ended == false)
        // Still running, and it ends once answered.
        #expect(store.isRefreshing)
        await gate.open()
        #expect(await store.refresh(within: .seconds(10)))
        #expect(!store.isRefreshing)
    }

    @Test func refreshedWithinSaysWhetherTheRefreshEnded() async throws {
        let server = SampleServer()
        let store = try await makeStore(server)
        await store.loadFromDisk()
        // None running: at once.
        #expect(await store.refreshed(within: .milliseconds(10)))
        let gate = server.hold("GET /v1/home")
        store.startRefresh()
        // Started at once, without waiting for it.
        #expect(store.isRefreshing)
        #expect(await store.refreshed(within: .milliseconds(200)) == false)
        await gate.open()
        #expect(await store.refreshed(within: .seconds(10)))
    }

    /// What a wait answered, once it has.
    private final class Answer {
        var ended: Bool?
    }
}
