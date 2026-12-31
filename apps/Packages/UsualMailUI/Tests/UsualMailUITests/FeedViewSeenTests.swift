import AppKit
import Foundation
import Observation
import SwiftUI
import Testing

@testable import UsualMailKit
@testable import UsualMailUI

/// The real `FeedView`, laid out in an offscreen window as tall as an iPhone, and `FeedSeen` together: the feed says
/// where its posts are from its first layout (as text, and as HTML once each page is measured); posts are marked only
/// once the person scrolls (trackpad events sent to its scroll view), never by a scroll the app makes; shown afresh it
/// goes back to its top; and a post that comes while it is on screen waits (behind the "1 new post" capsule) until the
/// feed is shown afresh. An offscreen window is never the key one, so the tests say when the person looks (`inFront`). The view leaves a
/// `mark` already set alone, so the tests see what is marked.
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

    /// The feed in an offscreen window, held until the test ends.
    @MainActor
    private final class Hosted {
        let host: NSHostingView<AnyView>
        let window: NSWindow

        init(_ view: some View) {
            let frame = CGRect(x: 0, y: 0, width: 402, height: 800)
            host = NSHostingView(rootView: AnyView(view))
            host.frame = frame
            window = NSWindow(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: true)
            window.contentView = host
            host.layoutSubtreeIfNeeded()
        }

        /// The feed's scroll view: the last one built (a feed built again, not one left going).
        var scrollView: NSScrollView? { Self.scrollViews(in: host).last { !$0.isHiddenOrHasHiddenAncestor } }

        /// How far down the feed is scrolled.
        var offset: CGFloat { scrollView?.contentView.bounds.origin.y ?? -1 }

        /// A scroll the app makes, as layout does: no phase.
        func scrollByCode(to y: CGFloat) {
            guard let scroll = scrollView else { return }
            scroll.contentView.scroll(to: NSPoint(x: 0, y: y))
            scroll.reflectScrolledClipView(scroll.contentView)
        }

        /// The person's scroll on a trackpad: began, moved by `delta` points `steps` times, ended.
        func scrollByHand(_ delta: Int32, steps: Int = 4, every interval: Duration = .milliseconds(20)) async throws {
            guard let scroll = scrollView else { return }
            scroll.scrollWheel(with: Self.wheel(phase: 1, delta: 0, units: .pixel))
            for _ in 0..<steps {
                scroll.scrollWheel(with: Self.wheel(phase: 2, delta: delta, units: .pixel))
                // In turns, each step drawn: on a busy Mac two would be one, which takes a post past unseen.
                try await pause(interval)
            }
            scroll.scrollWheel(with: Self.wheel(phase: 4, delta: 0, units: .pixel))
        }

        /// A mouse wheel's clicks: no phase, no momentum, in lines.
        func scrollByWheel(_ lines: Int32, clicks: Int = 4) async throws {
            guard let scroll = scrollView else { return }
            for _ in 0..<clicks {
                scroll.scrollWheel(with: Self.wheel(phase: 0, delta: lines, units: .line))
                try await Task.sleep(for: .milliseconds(40))
            }
        }

        /// The Page Down key's action.
        func pageDown() {
            scrollView?.pageDown(nil)
        }

        func close() {
            window.contentView = nil
        }

        /// A wheel event with a trackpad's phase (1 began, 2 changed, 4 ended), or none (0) as a mouse wheel's.
        private static func wheel(phase: Int64, delta: Int32, units: CGScrollEventUnit) -> NSEvent {
            let event = CGEvent(
                scrollWheelEvent2Source: nil, units: units, wheelCount: 1, wheel1: delta, wheel2: 0, wheel3: 0)!
            event.setIntegerValueField(.scrollWheelEventScrollPhase, value: phase)
            event.location = CGPoint(x: 200, y: 400)
            return NSEvent(cgEvent: event)!
        }

        private static func scrollViews(in view: NSView) -> [NSScrollView] {
            (view as? NSScrollView).map { [$0] } ?? view.subviews.flatMap { scrollViews(in: $0) }
        }
    }

    /// The feed of `store` hosted, with `seen` marking into `marks`, once its first posts are placed.
    private func hosted(_ store: MailStore, _ seen: FeedSeen, marks: Marks) async throws -> Hosted {
        seen.mark = { ids in marks.calls.append(ids) }
        let hosted = Hosted(FeedView(inboxId: nil, posts: FeedPosts(), seen: seen, open: { _ in }).environment(store))
        try await waitFor {
            hosted.host.layoutSubtreeIfNeeded()
            return seen.place(of: "thr_4") == .endShown
        }
        return hosted
    }

    @Test(arguments: [false, true])
    func theFeedPlacesItsPostsAndMarksThoseShownOnceThePersonScrolls(html: Bool) async throws {
        // As text; and as HTML, each post ready once its web page has been measured.
        let store = try await MailStore.sample(html ? .bundled : textOnly())
        let seen = FeedSeen()
        let marks = Marks()
        let feed = try await hosted(store, seen, marks: marks)
        defer { feed.close() }
        // The two new posts, short, whole on the first screen; the last seen one far under it. Their web pages are measured
        // in either order.
        try await waitFor { seen.place(of: "thr_8") == .endShown }
        #expect(seen.place(of: "thr_8") == .endShown)
        #expect(seen.place(of: "thr_4") == .endShown)
        #expect(seen.place(of: "thr_31") == .ahead)
        // Looked at for well over a second, never scrolled: nothing.
        seen.inFront(true)
        try await Task.sleep(for: .seconds(FeedSeenWatch.dwell) + FeedSeen.batch + .milliseconds(300))
        #expect(marks.calls.isEmpty)
        // The person scrolls a little: both, read in place by then, count.
        try await feed.scrollByHand(-4)
        try await waitFor { !marks.calls.isEmpty }
        #expect(marks.calls.first.map(Set.init) == ["thr_8", "thr_4"])
    }

    /// The person's own scroll carries both new posts off the top before their ends have been on screen for a second
    /// since it began: they count as scrolled past, which needs each to be seen leaving by the top while it is still
    /// built. With the headers stuck (2026-12-05) a post above the screen isn't kept built for long.
    @Test func postsThePersonScrollsPastAreMarked() async throws {
        let store = try await MailStore.sample(textOnly())
        let seen = FeedSeen()
        let marks = Marks()
        let feed = try await hosted(store, seen, marks: marks)
        defer { feed.close() }
        seen.inFront(true)
        // On screen long enough to be glimpsed, not long enough to be read in place once the scroll begins.
        try await Task.sleep(for: .seconds(FeedSeenWatch.glimpse) + .milliseconds(100))
        try await feed.scrollByHand(-60, steps: 16)
        // Counted as each leaves, so maybe in two batches.
        try await waitFor(seconds: 5) { Set(marks.calls.flatMap { $0 }).count >= 2 }
        #expect(Set(marks.calls.flatMap { $0 }) == ["thr_8", "thr_4"])
    }

    /// The sample's feed as ten long new posts (about 1,600 points each) and nothing else, newest first `long_0`.
    static func longFeed() -> SampleData {
        var data = SampleData.bundled
        let newsletters = Set(data.threads.filter { $0.category == .newsletter }.map(\.id))
        data.threads.removeAll { newsletters.contains($0.id) }
        data.messages.removeAll { newsletters.contains($0.threadId) }
        let text = (1...90).map { "Paragraph \($0) of a long issue, with enough words to fill its line." }
            .joined(separator: "\n")
        for index in 0..<10 {
            let at = data.now.addingTimeInterval(-Double(index + 1) * 3600)
            data.threads.append(
                MailThread(
                    id: "long_\(index)", inboxId: "inb_northwind", subject: "Issue \(index)", lastMessageAt: at,
                    unread: true, category: .newsletter, sender: "news\(index)@weekly.example",
                    summary: "Issue \(index), long."))
            data.messages.append(
                Message(
                    id: "msg_long_\(index)", threadId: "long_\(index)", inboxId: "inb_northwind",
                    from: Address(name: "Weekly \(index)", email: "news\(index)@weekly.example"), date: at,
                    subject: "Issue \(index)", text: text, unread: true))
        }
        return data
    }

    /// The review of 2026-12-05: with the headers stuck, a post isn't kept built for long once its end leaves the top,
    /// so a fast scroll's step could take a post from on screen straight to unbuilt, never seen leaving by the top.
    /// Every post the person's quick scroll carries off the top counts, at 60 and at 90 points a step, and at steps of
    /// 240 to 900, as a frame's hitch in a moderate scroll makes them (the narrow review of that day).
    @Test(arguments: [60, 90, 240, 330, 600, 900])
    func aFastScrollPastLongPostsMarksEachOne(step: Int32) async throws {
        let store = try await MailStore.sample(Self.longFeed())
        let seen = FeedSeen()
        let marks = Marks()
        seen.mark = { ids in marks.calls.append(ids) }
        let feed = Hosted(FeedView(inboxId: nil, posts: FeedPosts(), seen: seen, open: { _ in }).environment(store))
        defer { feed.close() }
        try await waitFor {
            feed.host.layoutSubtreeIfNeeded()
            return seen.place(of: "long_0") != .ahead
        }
        seen.inFront(true)
        // The first post on screen for more than the glimpse before the scroll, with room for a loaded machine (the
        // full suite once ran out of 100 ms, and the first post never counted).
        try await Task.sleep(for: .seconds(FeedSeenWatch.glimpse) + .milliseconds(500))
        // Down the whole feed in one gesture, a step every 20 ms; a bigger step no faster than 3,000 points a second, the
        // 60-point step's pace, as a frame's hitch in a moderate scroll (faster still, a post is on screen for less than
        // the glimpse and never counts, which the rule wants).
        let every = Duration.milliseconds(max(20, Int(step) * 1_000 / 3_000))
        try await feed.scrollByHand(-step, steps: 18_000 / Int(step), every: every)
        try await Task.sleep(for: FeedSeen.batch + .milliseconds(300))
        let marked = Set(marks.calls.flatMap { $0 })
        // The first eight are well past the top by the end; the last two may still be on screen.
        let past = Set((0..<8).map { "long_\($0)" })
        #expect(past.isSubset(of: marked), "missed \(past.subtracting(marked).sorted())")
    }

    /// Where the header standing at the top of the feed is, if one is.
    private final class Stuck {
        var frame: CGRect?
    }

    /// The posts' headers stick, on the Mac as on the iPhone (the owner's words of 2026-12-05: "In the desktop app, in
    /// the feeds, the header won't stick when we scroll"): scrolled into the first long post, its header stands at the
    /// top of the feed; not stuck, it would have scrolled away with the post's start.
    @Test func aPostsHeaderStandsAtTheTopWhileItsPostScrollsUnderIt() async throws {
        let store = try await MailStore.sample(Self.longFeed())
        let seen = FeedSeen()
        let stuck = Stuck()
        let view = FeedView(inboxId: nil, posts: FeedPosts(), seen: seen, open: { _ in })
            .environment(store)
            .overlayPreferenceValue(LayoutMarks.self) { marks in
                GeometryReader { proxy in
                    let frame = marks[.stuckHeader].map { proxy[$0] }
                    Color.clear
                        .onAppear { stuck.frame = frame }
                        .onChange(of: frame) { _, now in stuck.frame = now }
                }
            }
        let feed = Hosted(view)
        defer { feed.close() }
        try await waitFor {
            feed.host.layoutSubtreeIfNeeded()
            return seen.place(of: "long_0") != .ahead
        }
        // At the feed's top no header is stuck yet.
        #expect(stuck.frame == nil)
        feed.scrollByCode(to: 800)
        try await waitFor(seconds: 3) {
            feed.host.layoutSubtreeIfNeeded()
            return stuck.frame != nil
        }
        let frame = try #require(stuck.frame)
        #expect(abs(frame.minY) < 1, "\(frame)")
    }

    @Test func aScrollTheAppMakesMarksNothing() async throws {
        let store = try await MailStore.sample(textOnly())
        let seen = FeedSeen()
        let marks = Marks()
        let feed = try await hosted(store, seen, marks: marks)
        defer { feed.close() }
        seen.inFront(true)
        try await pause(.milliseconds(500))
        // Moved down without the person, a step at a time, until both new posts are off the top: seen leaving while
        // still built (with the headers stuck, a post above the screen isn't kept built for long, and one jumped past
        // reads `ahead`).
        var sawPast: Set<String> = []
        for y in stride(from: 50, through: 2000, by: 50) {
            feed.scrollByCode(to: CGFloat(y))
            // Laid out at the new place before the posts are asked where they are.
            feed.host.layoutSubtreeIfNeeded()
            try await Task.sleep(for: .milliseconds(30))
            for id in ["thr_8", "thr_4"] where seen.place(of: id) == .past { sawPast.insert(id) }
        }
        #expect(sawPast == ["thr_8", "thr_4"])
        for id in ["thr_8", "thr_4"] { #expect(seen.place(of: id) == .past || seen.place(of: id) == .ahead) }
        try await Task.sleep(for: .seconds(FeedSeenWatch.dwell) + FeedSeen.batch + .milliseconds(300))
        #expect(marks.calls.isEmpty)
    }

    @Test func shownAfreshTheFeedGoesBackToItsTop() async throws {
        let store = try await MailStore.sample(textOnly())
        let seen = FeedSeen()
        let feed = try await hosted(store, seen, marks: Marks())
        defer { feed.close() }
        feed.scrollByCode(to: 600)
        try await waitFor(seconds: 3) { feed.offset >= 599 }
        #expect(feed.offset >= 599)
        seen.newShowing()
        try await waitFor(seconds: 5) { feed.offset < 1 }
        #expect(feed.offset < 1)
    }

    @Test func aPostThatComesWaitsUntilTheFeedIsShownAfresh() async throws {
        let store = try await MailStore.sample(textOnly())
        let seen = FeedSeen()
        let feed = try await hosted(store, seen, marks: Marks())
        defer { feed.close() }
        var came = try #require(SampleData.bundled.threads.first { $0.id == "thr_29" })
        came.id = "thr_came"
        came.unread = true
        came.lastMessageAt = SampleData.bundled.now
        await store.receive(.threadChanged(came))
        let list = { CategoryList(store.lists, tab: .reads, inbox: nil, now: store.now).threads }
        try await waitFor(seconds: 3) { list().contains { $0.id == "thr_came" } }
        #expect(seen.split(list()).waiting == 1)
        #expect(!seen.split(list()).posts.contains { $0.id == "thr_came" })
        // What the capsule's press does (an offscreen window builds no accessibility tree to press it through): the
        // feed shown afresh, from its top, the post that came first above the marker.
        feed.scrollByCode(to: 600)
        try await waitFor(seconds: 3) { feed.offset >= 599 }
        seen.newShowing()
        try await waitFor(seconds: 5) { seen.split(list()).waiting == 0 && feed.offset < 1 }
        #expect(seen.split(list()).new.first?.id == "thr_came")
        #expect(feed.offset < 1)
    }

    /// The feed's place on screen, or another page there instead (a mail on the Mac, search), as `Pages` shows them.
    private struct Switcher: View {
        let shown: Shown
        let posts: FeedPosts
        let seen: FeedSeen
        let kept: KeptScroll?
        var covered = false

        var body: some View {
            ZStack {
                if shown.on {
                    FeedView(inboxId: nil, posts: posts, seen: seen, covered: covered, open: { _ in })
                        .environment(\.keptScroll, kept)
                } else {
                    Text(verbatim: "Search")
                }
            }
            .frame(width: 402, height: 800)
        }
    }

    @MainActor
    @Observable
    final class Shown {
        var on = true
    }

    private func feed(_ store: MailStore) -> [MailThread] {
        CategoryList(store.lists, tab: .reads, inbox: nil, now: store.now).threads
    }

    @Test func aPostReadAndMarkedUnreadInSearchIsNeverMarkedWhenTheFeedComesBack() async throws {
        let store = try await MailStore.sample(textOnly())
        let seen = FeedSeen()
        let marks = Marks()
        seen.mark = { ids in marks.calls.append(ids) }
        let shown = Shown()
        let feed = Hosted(Switcher(shown: shown, posts: FeedPosts(), seen: seen, kept: nil).environment(store))
        defer { feed.close() }
        try await waitFor {
            feed.host.layoutSubtreeIfNeeded()
            return seen.place(of: "thr_4") == .endShown
        }
        // The person looks and scrolls a little, then opens search before a second has passed.
        seen.inFront(true)
        try await feed.scrollByHand(-2)
        shown.on = false
        feed.host.layoutSubtreeIfNeeded()
        // In search: thr_8 opened (read), then Mark as unread; the store shows each change.
        var thread = try #require(self.feed(store).first { $0.id == "thr_8" })
        thread.version += 1
        thread.unread = false
        await store.receive(.threadChanged(thread))
        thread.version += 1
        thread.unread = true
        await store.receive(.threadChanged(thread))
        // Search closed: the feed as it was. The person scrolls on.
        shown.on = true
        try await waitFor(seconds: 3) {
            feed.host.layoutSubtreeIfNeeded()
            return seen.place(of: "thr_8") == .endShown
        }
        seen.inFront(true)
        try await feed.scrollByHand(-2)
        try await waitFor(seconds: 4) { !marks.calls.isEmpty }
        #expect(!marks.calls.joined().contains("thr_8"), "marked: \(marks.calls)")
        #expect(marks.calls.joined().contains("thr_4"))
    }

    @Test func shownAfreshWhileAMailIsOpenTheFeedComesBackAtItsTop() async throws {
        let store = try await MailStore.sample(textOnly())
        let seen = FeedSeen()
        seen.mark = { _ in }
        let shown = Shown()
        let places = ScrollPlaces()
        let key = ScrollPlaces.Key(place: .tab(.reads), inbox: nil)
        let feed = Hosted(
            Switcher(shown: shown, posts: FeedPosts(), seen: seen, kept: places.kept(key)).environment(store))
        defer { feed.close() }
        try await waitFor {
            feed.host.layoutSubtreeIfNeeded()
            return seen.place(of: "thr_4") == .endShown
        }
        // A mail opened (the Mac's card shows it instead of the feed); a newsletter comes; the window is back after
        // five minutes away: shown afresh while the feed isn't there.
        shown.on = false
        feed.host.layoutSubtreeIfNeeded()
        var came = try #require(SampleData.bundled.threads.first { $0.id == "thr_29" })
        came.id = "thr_came"
        came.unread = true
        came.lastMessageAt = SampleData.bundled.now
        await store.receive(.threadChanged(came))
        seen.newShowing()
        // Where the feed was when the mail opened, as its scroll recorded it, even written late.
        places.top(key).wrappedValue = "thr_30"
        // Back from the mail: at the top, the new post first.
        shown.on = true
        try await pause(.milliseconds(800))
        try await waitFor(seconds: 3) {
            feed.host.layoutSubtreeIfNeeded()
            return feed.offset < 1 && feed.offset >= 0
        }
        let split = seen.split(self.feed(store))
        #expect(split.new.first?.id == "thr_came" && split.waiting == 0)
        #expect(feed.offset < 1 && feed.offset >= 0)
    }

    @Test func theFeedHoldsItsMarksWhileTheCopyMayBeBehind() async throws {
        let store = try await MailStore.sample(textOnly())
        // As a server's copy, which can fall behind (the sample can't since the review of 0.1.9). Back from the
        // background: the store says its copy may be behind until a refresh comes (none can in the sample).
        store.isSample = false
        store.markBehind()
        let seen = FeedSeen()
        let marks = Marks()
        let feed = try await hosted(store, seen, marks: marks)
        defer { feed.close() }
        seen.inFront(true)
        try await feed.scrollByHand(-4)
        try await waitFor(seconds: 2.5) { !marks.calls.isEmpty }
        #expect(marks.calls.isEmpty)
    }

    @Test func theFeedSendsItsHeldMarksOnceTheCopyIsLevel() async throws {
        let store = try await MailStore.sample(textOnly())
        store.isSample = false
        store.markBehind()
        let seen = FeedSeen()
        let marks = Marks()
        let feed = try await hosted(store, seen, marks: marks)
        defer { feed.close() }
        seen.inFront(true)
        try await feed.scrollByHand(-4)
        try await waitFor(seconds: 2.5) { !marks.calls.isEmpty }
        #expect(marks.calls.isEmpty)
        // A refresh has brought the copy level (the review of 0.1.9): the feed lets go of what it held.
        store.mayBeBehind = false
        try await waitFor { !marks.calls.isEmpty }
        #expect(marks.calls.first.map(Set.init) == ["thr_8", "thr_4"])
    }

    @Test func aPostBuiltAgainIsPlacedAtOnce() async throws {
        let store = try await MailStore.sample(textOnly())
        let seen = FeedSeen()
        seen.mark = { _ in }
        let shown = Shown()
        let feed = Hosted(Switcher(shown: shown, posts: FeedPosts(), seen: seen, kept: nil).environment(store))
        defer { feed.close() }
        try await waitFor {
            feed.host.layoutSubtreeIfNeeded()
            return seen.place(of: "thr_4") == .endShown
        }
        shown.on = false
        feed.host.layoutSubtreeIfNeeded()
        try await waitFor(seconds: 3) { seen.place(of: "thr_4") == .ahead }
        #expect(seen.place(of: "thr_4") == .ahead)
        // Built again with its mail kept: placed without moving.
        shown.on = true
        try await waitFor(seconds: 3) {
            feed.host.layoutSubtreeIfNeeded()
            return seen.place(of: "thr_4") == .endShown
        }
        #expect(seen.place(of: "thr_4") == .endShown)
    }

    @Test(arguments: ["wheel", "page down"])
    func aMouseWheelAndPageDownAreThePersonsScroll(way: String) async throws {
        let store = try await MailStore.sample(textOnly())
        let seen = FeedSeen()
        let marks = Marks()
        let feed = try await hosted(store, seen, marks: marks)
        defer { feed.close() }
        seen.inFront(true)
        try await Task.sleep(for: .seconds(FeedSeenWatch.dwell) + FeedSeen.batch + .milliseconds(300))
        #expect(marks.calls.isEmpty)
        let before = feed.offset
        if way == "wheel" { try await feed.scrollByWheel(-1) } else { feed.pageDown() }
        try await waitFor(seconds: 4) { !marks.calls.isEmpty }
        #expect(feed.offset != before)
        #expect(marks.calls.first.map(Set.init) == ["thr_8", "thr_4"])
    }

    @Test(arguments: [false, true])
    func aMailOverTheFeedStopsItCounting(covered: Bool) async throws {
        // The window key and the app in front, as `FeedView.looking` reads them (an offscreen window is never key, so
        // they are given), with a mail open over the feed or not.
        let store = try await MailStore.sample(textOnly())
        let seen = FeedSeen()
        let marks = Marks()
        seen.mark = { ids in marks.calls.append(ids) }
        let feed = Hosted(
            Switcher(shown: Shown(), posts: FeedPosts(), seen: seen, kept: nil, covered: covered)
                .environment(\.appearsActive, true)
                .environment(\.scenePhase, .active)
                .environment(store))
        defer { feed.close() }
        try await waitFor {
            feed.host.layoutSubtreeIfNeeded()
            return seen.place(of: "thr_4") == .endShown
        }
        try await feed.scrollByHand(-4)
        try await waitFor(seconds: covered ? 2.5 : 5) { !marks.calls.isEmpty }
        #expect(marks.calls.isEmpty == covered, "marked: \(marks.calls)")
    }
}
