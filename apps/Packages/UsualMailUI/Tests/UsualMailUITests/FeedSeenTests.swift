import AppKit
import Foundation
import SwiftUI
import Testing
import UsualMailKit

@testable import UsualMailUI

/// The Feed's new and seen posts as the window keeps them (`FeedSeen`, the owner's words of 2026-11-29): the showing
/// holding every post in its place until the feed is next shown, and the posts scrolled through marked read, silently,
/// together, only the unread ones, only once their mail is laid out and while the person looks.
@MainActor
struct FeedSeenTests {
    /// The sample's feed: thr_8 and thr_4 unread, thr_29, thr_30 and thr_31 read.
    private func feed(_ store: MailStore) -> [MailThread] {
        CategoryList(store.lists, tab: .reads, inbox: nil, now: store.now).threads
    }

    private func marked(_ threads: [MailThread], read ids: Set<String>) -> [MailThread] {
        threads.map { thread in
            var thread = thread
            if ids.contains(thread.id) { thread.unread = false }
            return thread
        }
    }

    /// What was marked read, call by call.
    private final class Marks {
        var calls: [[String]] = []
    }

    /// A clock the test moves.
    private final class Clock {
        var now = Date(timeIntervalSince1970: 1_800_000_000)
        func advance(_ seconds: Double) { now = now.addingTimeInterval(seconds) }
    }

    /// A `FeedSeen` on screen and looked at, with the screen 800 points tall, marking into `marks`.
    private func watching(_ threads: [MailThread], marks: Marks, clock: Clock) -> FeedSeen {
        let seen = FeedSeen()
        seen.clock = { clock.now }
        seen.mark = { ids in marks.calls.append(ids) }
        seen.show(threads)
        seen.appeared(true)
        seen.inFront(true)
        seen.visible(0...800)
        return seen
    }

    private func frame(_ top: Double, _ end: Double, ready: Bool = true) -> FeedSeen.Frame {
        FeedSeen.Frame(top: top, end: end, ready: ready)
    }

    /// Lets the marking task run.
    private func settle() async {
        for _ in 0..<5 { await Task.yield() }
    }

    /// Waits until something has been marked, for at most ten seconds: the other suites keep the main actor busy, so a
    /// fixed wait could end before the marking's timers have run.
    private func marked(_ marks: Marks) async throws {
        let clock = ContinuousClock()
        let deadline = clock.now + .seconds(10)
        while marks.calls.isEmpty && clock.now < deadline {
            try await Task.sleep(for: .milliseconds(50))
        }
    }

    @Test func theSamplesFeedShowsTheNewThenTheMarkerThenTheSeen() async throws {
        let store = try await MailStore.sample()
        let split = FeedSeen().split(feed(store))
        #expect(split.new.map(\.id) == ["thr_8", "thr_4"])
        #expect(split.seen.map(\.id) == ["thr_29", "thr_30", "thr_31"])
        #expect(split.showsMarker)
        #expect(FeedMarker.title == "You're all caught up" && FeedMarker.subtitle == "Posts you've already seen")
    }

    @Test func aPostMarkedReadKeepsItsPlaceUntilTheFeedIsNextShown() async throws {
        let store = try await MailStore.sample()
        let seen = FeedSeen()
        seen.show(feed(store))
        let later = marked(feed(store), read: ["thr_8"])
        #expect(seen.split(later).new.map(\.id) == ["thr_8", "thr_4"])
        // Coming back from a mail is the same showing: shown again, nothing moves.
        seen.show(later)
        #expect(seen.split(later).new.map(\.id) == ["thr_8", "thr_4"])
        // The tab chosen again, the app back in front, a pull.
        seen.newShowing()
        seen.show(later)
        #expect(seen.split(later).new.map(\.id) == ["thr_4"])
        #expect(seen.split(later).seen.map(\.id) == ["thr_8", "thr_29", "thr_30", "thr_31"])
    }

    @Test func aShowingTakenOfAnEmptyFeedGivesWayToTheFirstPosts() async throws {
        let store = try await MailStore.sample()
        let seen = FeedSeen()
        seen.show([])
        #expect(seen.split(feed(store)).posts.count == 5)
        seen.show(feed(store))
        #expect(seen.showing == FeedShowing(feed(store)))
    }

    @Test func postsScrolledPastAreMarkedReadTogetherOnlyTheUnread() async throws {
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = watching(feed(store), marks: marks, clock: clock)
        seen.place("thr_8", frame(0, 300))
        seen.place("thr_4", frame(400, 700))
        seen.place("thr_29", frame(760, 1400))
        clock.advance(0.5)
        // Scrolled on: thr_8 and thr_4 off the top, thr_29, already read, too.
        seen.place("thr_8", frame(-1500, -1200))
        seen.place("thr_4", frame(-1100, -800))
        seen.place("thr_29", frame(-700, -60))
        #expect(marks.calls.isEmpty)
        // Waiting a moment for others; looking away marks them at once.
        seen.inFront(false)
        await settle()
        #expect(marks.calls == [["thr_8", "thr_4"]])
    }

    @Test func theMarksGoAfterAMomentOnTheirOwn() async throws {
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = watching(feed(store), marks: marks, clock: clock)
        seen.place("thr_8", frame(0, 300))
        clock.advance(0.5)
        seen.place("thr_8", frame(-900, -100))
        await settle()
        #expect(marks.calls.isEmpty)
        try await marked(marks)
        #expect(marks.calls == [["thr_8"]])
    }

    @Test func aPostWhoseEndStaysOnScreenForASecondIsMarked() async throws {
        let store = try await MailStore.sample()
        let marks = Marks()
        let seen = FeedSeen()
        seen.mark = { ids in marks.calls.append(ids) }
        seen.show(feed(store))
        seen.appeared(true)
        seen.inFront(true)
        seen.visible(0...800)
        // The device's clock: a short post whole on screen as the feed opens, a long one only partly.
        seen.place("thr_8", frame(0, 300))
        seen.place("thr_4", frame(400, 1600))
        await settle()
        #expect(marks.calls.isEmpty)
        try await marked(marks)
        #expect(marks.calls == [["thr_8"]])
    }

    @Test func nothingIsMarkedBeforeItsMailIsLaidOutNorWhileNobodyLooks() async throws {
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = watching(feed(store), marks: marks, clock: clock)
        // A spinner, or a page not yet measured, on screen and then scrolled past.
        seen.place("thr_8", frame(0, 120, ready: false))
        clock.advance(2)
        seen.place("thr_8", frame(-400, -20, ready: false))
        // In the background.
        seen.inFront(false)
        seen.place("thr_4", frame(0, 300))
        clock.advance(2)
        seen.place("thr_4", frame(-500, -100))
        // A mail open over the feed.
        seen.inFront(true)
        seen.appeared(false)
        clock.advance(2)
        seen.inFront(false)
        await settle()
        #expect(marks.calls.isEmpty)
    }

    @Test func aFeedComingBeforeTheOldOneLeftStillLooks() async throws {
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = watching(feed(store), marks: marks, clock: clock)
        // The new view appears, then the old one's disappearing arrives.
        seen.appeared(true)
        seen.appeared(false)
        seen.place("thr_8", frame(0, 300))
        clock.advance(0.5)
        seen.place("thr_8", frame(-900, -100))
        seen.inFront(false)
        await settle()
        #expect(marks.calls == [["thr_8"]])
    }

    @Test func aReceiptReadOrUnreadMovesBetweenNewAndSeenAtOnce() async throws {
        let store = try await MailStore.sample()
        let receipts = { CategoryList(store.lists, tab: .receipts, inbox: nil, now: store.now).split }
        #expect(receipts().new.map(\.id) == ["thr_6"])
        #expect(receipts().seen.map(\.id) == ["thr_17", "thr_18", "thr_10"])
        // Read, as a swipe, the menu or opening it marks it: in Seen, newest first among them.
        let read = marked(
            CategoryList(store.lists, tab: .receipts, inbox: nil, now: store.now).threads, read: ["thr_6"])
        #expect(ReadSplit(read).new.isEmpty)
        #expect(ReadSplit(read).seen.map(\.id) == ["thr_6", "thr_17", "thr_18", "thr_10"])
    }

    @Test func aReadReceiptIsDimmedAsASeenNotificationWithoutTheTick() {
        #expect(HomeItem.look(seen: nil, dimsWhenRead: true, unread: false) == .seen)
        #expect(HomeItem.look(seen: nil, dimsWhenRead: true, unread: true) == .normal)
        // Home and the other lists stay as they were.
        #expect(HomeItem.look(seen: nil, dimsWhenRead: false, unread: false) == .normal)
        #expect(RowLook.seen == RowLook(title: Theme.time, subtitle: Theme.time, avatar: 0.5, count: Theme.quietTime))
    }
}

/// The Feed's view tells `FeedSeen` where its posts are: laid out in an offscreen window as tall as an iPhone, the
/// short posts on its first screen have their end shown (as text, and as HTML once each web page has been measured),
/// the one under the screen is ahead, and once the person looks the posts shown are marked after their second. The
/// view leaves a `mark` already set alone, so the test sees what is marked.
@MainActor
@Suite(.serialized)
struct FeedViewSeenTests {
    /// The sample with its newsletters as text, so a post is ready without a web page to measure.
    private func textOnly() -> SampleData {
        var data = SampleData.bundled
        let newsletters = Set(data.threads.filter { $0.category == .newsletter }.map(\.id))
        for index in data.messages.indices where newsletters.contains(data.messages[index].threadId) {
            data.messages[index].html = nil
        }
        return data
    }

    private final class Marks {
        var calls: [[String]] = []
    }

    @Test(arguments: [false, true])
    func theFeedSaysWhereItsPostsAreAndMarksThoseShown(html: Bool) async throws {
        // As text; and as HTML, each post ready once its web page has been measured.
        let store = try await MailStore.sample(html ? .bundled : textOnly())
        let seen = FeedSeen()
        let marks = Marks()
        seen.mark = { ids in marks.calls.append(ids) }
        let view = FeedView(inboxId: nil, posts: FeedPosts(), seen: seen, open: { _ in }).environment(store)
        let frame = CGRect(x: 0, y: 0, width: 402, height: 800)
        let host = NSHostingView(rootView: AnyView(view))
        host.frame = frame
        let window = NSWindow(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: true)
        window.contentView = host
        defer { window.contentView = nil }
        host.layoutSubtreeIfNeeded()
        let clock = ContinuousClock()
        let deadline = clock.now + .seconds(10)
        while seen.place(of: "thr_4") != .endShown && clock.now < deadline {
            try await Task.sleep(for: .milliseconds(100))
            host.layoutSubtreeIfNeeded()
        }
        // The two new posts, short, whole on the first screen; the last seen one far under it.
        #expect(seen.place(of: "thr_8") == .endShown)
        #expect(seen.place(of: "thr_4") == .endShown)
        #expect(seen.place(of: "thr_31") == .ahead)
        // An offscreen window is never the key one, so nobody looks until told; then the posts shown count.
        #expect(marks.calls.isEmpty)
        seen.inFront(true)
        while marks.calls.isEmpty && clock.now < deadline + .seconds(5) {
            try await Task.sleep(for: .milliseconds(100))
        }
        #expect(marks.calls.first.map(Set.init) == ["thr_8", "thr_4"])
    }
}
