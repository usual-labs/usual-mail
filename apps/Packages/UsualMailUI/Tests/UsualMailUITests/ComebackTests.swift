import AppKit
import Foundation
import SwiftUI
import Synchronization
import Testing

@testable import UsualMailKit
@testable import UsualMailUI

/// How the app goes away and comes back (`Comeback`, the reviews of 2026-11-29), tested on the Mac for both platforms:
/// the iPhone's background marks the copy behind and its return starts a refresh, waited for at most 30 seconds, then
/// shows the Feed afresh after five minutes; inactive alone changes nothing; the Mac's window away five minutes does
/// the same, a short time nothing. And since the review of 0.1.9: each return connects the event stream again, the
/// Mac's waking does too, its sleep counting as away, and the window hears the Mac sleep and wake.
@MainActor
struct ComebackTests {
    private let start = Date(timeIntervalSince1970: 1_800_000_000)

    private func feed(_ store: MailStore) -> [MailThread] {
        CategoryList(store.lists, tab: .reads, inbox: nil, now: store.now).threads
    }

    @Test func theIPhonesControlCenterChangesNothing() async throws {
        let store = try await MailStore.sample()
        let seen = FeedSeen()
        seen.show(feed(store))
        var comeback = Comeback()
        let inactive = comeback.phone(.inactive, at: start, store: store, feed: seen)
        let active = comeback.phone(.active, at: start.addingTimeInterval(600), store: store, feed: seen)
        #expect(inactive == nil && active == nil)
        #expect(!store.mayBeBehind && seen.toTop == 0)
    }

    @Test func theIPhonesBackgroundMarksTheCopyBehindAndAShortTripKeepsTheFeed() async throws {
        let store = try await serverCopy()
        let seen = FeedSeen()
        seen.show(feed(store))
        var comeback = Comeback()
        _ = comeback.phone(.inactive, at: start, store: store, feed: seen)
        _ = comeback.phone(.background, at: start, store: store, feed: seen)
        #expect(store.mayBeBehind)
        let returned = comeback.phone(.active, at: start.addingTimeInterval(60), store: store, feed: seen)
        let back = try #require(returned)
        await back.value
        #expect(seen.toTop == 0)
    }

    @Test func theIPhoneBackAfterFiveMinutesShowsTheFeedAfresh() async throws {
        let store = try await MailStore.sample()
        let seen = FeedSeen()
        seen.show(feed(store))
        var comeback = Comeback()
        _ = comeback.phone(.background, at: start, store: store, feed: seen)
        // The sample's refresh can't reach a server and ends at once: in time.
        let returned = comeback.phone(
            .active, at: start.addingTimeInterval(FeedSeen.resplitAfter), store: store, feed: seen)
        let back = try #require(returned)
        await back.value
        #expect(seen.toTop == 1)
        #expect(Comeback.refreshLimit == .seconds(30))
    }

    @Test func theMacsWindowAwayFiveMinutesIsShownAfreshAShortTimeNot() async throws {
        let store = try await serverCopy()
        let seen = FeedSeen()
        seen.show(feed(store))
        var comeback = Comeback()
        _ = comeback.mac(active: false, at: start, store: store, feed: seen)
        let short = comeback.mac(active: true, at: start.addingTimeInterval(60), store: store, feed: seen)
        #expect(short == nil)
        #expect(!store.mayBeBehind)
        _ = comeback.mac(active: false, at: start, store: store, feed: seen)
        let returned = comeback.mac(
            active: true, at: start.addingTimeInterval(FeedSeen.resplitAfter), store: store, feed: seen)
        let back = try #require(returned)
        #expect(store.mayBeBehind)
        await back.value
        #expect(seen.toTop == 1)
    }

    @Test func eachReturnConnectsTheStreamAgain() async throws {
        // A connection that died while away may not have said so: back in front, the stream connects again at once.
        let (store, transport, running) = try await listening()
        defer { running.cancel() }
        let seen = FeedSeen()
        var comeback = Comeback()
        _ = comeback.phone(.background, at: start, store: store, feed: seen)
        _ = comeback.phone(.active, at: start.addingTimeInterval(30), store: store, feed: seen)
        try await waitUntil("connected again") { transport.connections == 2 }
        #expect(store.mayBeBehind)
        // The Mac's window back after five minutes, the same.
        _ = comeback.mac(active: false, at: start, store: store, feed: seen)
        _ = comeback.mac(active: true, at: start.addingTimeInterval(FeedSeen.resplitAfter), store: store, feed: seen)
        try await waitUntil("connected a third time") { transport.connections == 3 }
    }

    @Test func theMacWakingConnectsAgainAndCountsItsSleepAsAway() async throws {
        let (store, transport, running) = try await listening()
        defer { running.cancel() }
        let seen = FeedSeen()
        seen.show(feed(store))
        var comeback = Comeback()
        // Asleep with its window the key one all along: `mac(active:)` hears nothing.
        comeback.macSleeps(at: start)
        let woke = comeback.macWoke(
            at: start.addingTimeInterval(FeedSeen.resplitAfter), active: true, store: store, feed: seen)
        // Behind at once; the one refresh is the return's own (the review of 0.1.10: it fetched twice).
        #expect(store.mayBeBehind && !store.isRefreshing)
        try await waitUntil("connected again") { transport.connections == 2 }
        await woke.value
        #expect(seen.toTop == 1)
        // A short sleep connects again too, and leaves the feed.
        comeback.macSleeps(at: start)
        await comeback.macWoke(at: start.addingTimeInterval(60), active: true, store: store, feed: seen).value
        try await waitUntil("connected a third time") { transport.connections == 3 }
        #expect(seen.toTop == 1)
    }

    @Test func aWakeWithAnotherAppInFrontStaysAway() async throws {
        // The review of 0.1.10: the Mac wakes with another app in front; the window is still away from the wake, so
        // coming back to it five minutes later counts.
        let store = try await serverCopy()
        let seen = FeedSeen()
        seen.show(feed(store))
        var comeback = Comeback()
        _ = comeback.mac(active: false, at: start, store: store, feed: seen)
        comeback.macSleeps(at: start)
        let wake = start.addingTimeInterval(60)
        await comeback.macWoke(at: wake, active: false, store: store, feed: seen).value
        let back = comeback.mac(
            active: true, at: wake.addingTimeInterval(FeedSeen.resplitAfter), store: store, feed: seen)
        #expect(back != nil)
        // With its window the key one, the wake is the return: nothing more.
        comeback.macSleeps(at: start)
        await comeback.macWoke(at: wake, active: true, store: store, feed: seen).value
        #expect(comeback.mac(active: true, at: wake.addingTimeInterval(600), store: store, feed: seen) == nil)
    }

    @Test func theWindowHearsTheMacSleepAndWake() async throws {
        let center = NotificationCenter()
        let heard = Heard()
        let host = NSHostingView(
            rootView: Color.clear.modifier(
                SleepAndWake(
                    center: center, sleeps: { heard.calls.append("sleeps") }, wakes: { heard.calls.append("wakes") })))
        host.frame = CGRect(x: 0, y: 0, width: 10, height: 10)
        let window = NSWindow(contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: true)
        window.contentView = host
        host.layoutSubtreeIfNeeded()
        defer { window.contentView = nil }
        try await Task.sleep(for: .milliseconds(50))
        center.post(name: NSWorkspace.willSleepNotification, object: nil)
        center.post(name: NSWorkspace.didWakeNotification, object: nil)
        try await waitUntil("both heard") { heard.calls.count == 2 }
        #expect(heard.calls == ["sleeps", "wakes"])
    }

    // MARK: Helpers

    /// The sample's copy as a server's would be: it can fall behind, and its refresh, reaching nothing, ends at once.
    private func serverCopy() async throws -> MailStore {
        let store = try await MailStore.sample()
        store.isSample = false
        return store
    }

    /// A store started over a server whose event stream connects and stays open, counting its connections, and whose
    /// every other request fails at once; once connected.
    private func listening() async throws -> (MailStore, Listening, Task<Void, Never>) {
        let transport = Listening()
        let client = APIClient(server: try ServerAddress(parsing: "mail.example.com"), token: "t", transport: transport)
        let now = SampleData.bundled.now
        let store = MailStore(
            client: client, local: try await LocalStore.sample(),
            events: EventStream(client: client, sleep: { _ in try await Task.sleep(for: .seconds(3600)) }),
            clock: { now })
        // Its tries again wait out the test.
        store.catchUpSleep = { _ in try await Task.sleep(for: .seconds(3600)) }
        let running = Task { await store.start() }
        // Its refreshes fail, so the store says it is offline; the stream itself is up.
        try await waitUntil("connected, its refreshes over") {
            transport.connections == 1 && store.connection != .connecting && !store.isRefreshing
        }
        return (store, transport, running)
    }

    private final class Listening: HTTPTransport, Sendable {
        private let opened = Mutex(0)

        var connections: Int { opened.withLock { $0 } }

        func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
            throw URLError(.cannotConnectToHost)
        }

        func stream(for request: URLRequest) async throws -> (HTTPURLResponse, AsyncThrowingStream<Data, any Error>) {
            opened.withLock { $0 += 1 }
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (
                response, AsyncThrowingStream { continuation in continuation.onTermination = { _ in _ = continuation } }
            )
        }
    }

    /// What the window heard, in order.
    private final class Heard {
        var calls: [String] = []
    }
}
