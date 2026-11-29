import Foundation
import Testing

@testable import UsualMailKit

/// The store's unread stamps (the review of 2026-11-29): a thread's stamp changes each time the store sees its unread
/// flag change, from the person's actions here, the server's events or a refresh, and when a refresh brings an unread
/// thread two or more versions newer (a read and an unread elsewhere while this device wasn't listening). The Feed
/// marks a post read by scrolling only while its stamp is unchanged. And `refreshed()`, which returns once a refresh
/// under way has loaded its lists.
@MainActor
struct UnreadStampTests {
    private func store(_ server: SampleServer) async throws -> MailStore {
        let store = try await makeStore(server)
        await store.loadFromDisk()
        return store
    }

    private func thread(_ store: MailStore, _ id: String) throws -> MailThread {
        try #require(store.lists.thread(id: id))
    }

    @Test func readingAndMarkingUnreadHereChangeTheStamp() async throws {
        let server = SampleServer()
        let store = try await store(server)
        let before = store.unreadStamp(of: "thr_8")
        // Opened (read), then Mark as unread from its menu.
        await store.markRead(opening: ["thr_8"])
        let read = store.unreadStamp(of: "thr_8")
        #expect(read != before)
        await store.perform(.unread, on: ["thr_8"])
        #expect(try thread(store, "thr_8").unread)
        #expect(store.unreadStamp(of: "thr_8") != read && store.unreadStamp(of: "thr_8") != before)
        // Another thread untouched.
        #expect(store.unreadStamp(of: "thr_4") == 0)
    }

    @Test func eventsFromAnotherDeviceChangeTheStamp() async throws {
        let server = SampleServer()
        let store = try await store(server)
        var thread = try thread(store, "thr_8")
        let before = store.unreadStamp(of: "thr_8")
        thread.version += 1
        thread.unread = false
        await store.receive(.threadChanged(thread))
        thread.version += 1
        thread.unread = true
        await store.receive(.threadChanged(thread))
        #expect(try self.thread(store, "thr_8").unread)
        #expect(store.unreadStamp(of: "thr_8") != before)
    }

    @Test func aThreadDoneReadUnreadAndBackHereGetsANewStamp() async throws {
        // Swiped to Done, opened in search (read), marked unread, moved back to the inbox: each shown at once, before
        // the server has answered, so no version moves; while done the thread is in no list, so its read and unread
        // aren't seen. Coming back into the lists is what tells.
        let server = SampleServer()
        let store = try await store(server)
        let gate = server.hold("POST /v1/actions")
        let before = store.unreadStamp(of: "thr_8")
        let version = try thread(store, "thr_8").version
        /// thr_8 as the Feed's list holds it, or nil while it is in no list.
        let listed = { store.lists.threads(in: .newsletter, inbox: nil).first { $0.id == "thr_8" } }
        var tasks: [Task<Void, Never>] = []
        tasks.append(Task { await store.perform(.done, on: ["thr_8"]) })
        try await waitUntil("thr_8 is done") { listed() == nil }
        tasks.append(Task { await store.markRead(opening: ["thr_8"]) })
        try await waitUntil("thr_8 is read") { store.lists.thread(id: "thr_8")?.unread == false }
        tasks.append(Task { await store.perform(.unread, on: ["thr_8"]) })
        try await waitUntil("thr_8 is unread") { store.lists.thread(id: "thr_8")?.unread == true }
        #expect(listed() == nil)
        tasks.append(Task { await store.perform(.notDone, on: ["thr_8"]) })
        try await waitUntil("thr_8 is back") { listed() != nil }
        #expect(listed()?.unread == true && listed()?.version == version)
        #expect(store.unreadStamp(of: "thr_8") != before)
        await gate.open()
        for task in tasks { await task.value }
    }

    @Test func aThreadDoneReadUnreadAndBackByEventsGetsANewStamp() async throws {
        let server = SampleServer()
        let store = try await store(server)
        let before = store.unreadStamp(of: "thr_8")
        var thread = try thread(store, "thr_8")
        for change in [
            { (t: inout MailThread) in t.done = true }, { $0.unread = false }, { $0.unread = true },
            { $0.done = false },
        ] {
            change(&thread)
            thread.version += 1
            await store.receive(.threadChanged(thread))
        }
        #expect(try self.thread(store, "thr_8").unread)
        #expect(store.unreadStamp(of: "thr_8") != before)
    }

    @Test func aListedThreadTwoVersionsOnAndStillUnreadGetsANewStamp() async throws {
        // At any reload, not only a refresh's.
        let server = SampleServer()
        let store = try await store(server)
        var thread = try thread(store, "thr_8")
        thread.version += 2
        await store.receive(.threadChanged(thread))
        #expect(store.unreadStamp(of: "thr_8") != 0)
    }

    @Test func aChangeThatLeavesTheFlagLeavesTheStamp() async throws {
        let server = SampleServer()
        let store = try await store(server)
        var thread = try thread(store, "thr_8")
        thread.version += 1
        thread.summary = "A new summary"
        await store.receive(.threadChanged(thread))
        #expect(store.unreadStamp(of: "thr_8") == 0)
    }

    @Test func aRefreshBringingAReadAndUnreadMissedChangesTheStamp() async throws {
        let server = SampleServer()
        let store = try await store(server)
        // While this device wasn't listening, thr_8 was read and marked unread elsewhere: unread, two versions newer.
        server.state.withLock { state in
            guard let index = state.data.threads.firstIndex(where: { $0.id == "thr_8" }) else { return }
            state.data.threads[index].version += 2
        }
        await store.refresh()
        #expect(try thread(store, "thr_8").unread)
        #expect(store.unreadStamp(of: "thr_8") != 0)
    }

    @Test func aRefreshBringingOneNewerVersionLeavesTheStamp() async throws {
        let server = SampleServer()
        let store = try await store(server)
        server.state.withLock { state in
            guard let index = state.data.threads.firstIndex(where: { $0.id == "thr_8" }) else { return }
            state.data.threads[index].version += 1
            state.data.threads[index].summary = "Summarized while away"
        }
        await store.refresh()
        #expect(store.unreadStamp(of: "thr_8") == 0)
        // A thread read elsewhere while away: its flag changed.
        server.state.withLock { state in
            guard let index = state.data.threads.firstIndex(where: { $0.id == "thr_4" }) else { return }
            state.data.threads[index].version += 1
            state.data.threads[index].unread = false
        }
        await store.refresh()
        #expect(store.unreadStamp(of: "thr_4") != 0)
    }

    @Test func refreshedWaitsForTheRefreshUnderWayAndItsLists() async throws {
        let server = SampleServer()
        let store = try await store(server)
        // A thread read elsewhere; the refresh's answer held back.
        server.state.withLock { state in
            guard let index = state.data.threads.firstIndex(where: { $0.id == "thr_4" }) else { return }
            state.data.threads[index].version += 1
            state.data.threads[index].unread = false
        }
        let gate = server.hold("GET /v1/home")
        let first = Task { await store.refresh() }
        try await waitUntil("the refresh is under way") { store.isRefreshing }
        // A second ask returns at once, asking it to run again; `refreshed()` waits for it all.
        await store.refresh()
        #expect(store.isRefreshing)
        let waiting = Task { await store.refreshed() }
        await gate.open()
        await waiting.value
        #expect(!store.isRefreshing)
        #expect(try thread(store, "thr_4").unread == false)
        await first.value
        // With none under way, at once.
        await store.refreshed()
    }
}
