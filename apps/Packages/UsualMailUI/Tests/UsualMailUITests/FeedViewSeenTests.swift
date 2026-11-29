import AppKit
import Foundation
import SwiftUI
import Testing
import UsualMailKit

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

        var scrollView: NSScrollView? { Self.scrollView(in: host) }

        /// How far down the feed is scrolled.
        var offset: CGFloat { scrollView?.contentView.bounds.origin.y ?? -1 }

        /// A scroll the app makes, as layout does: no phase.
        func scrollByCode(to y: CGFloat) {
            guard let scroll = scrollView else { return }
            scroll.contentView.scroll(to: NSPoint(x: 0, y: y))
            scroll.reflectScrolledClipView(scroll.contentView)
        }

        /// The person's scroll on a trackpad: began, moved by `delta` points a few times, ended.
        func scrollByHand(_ delta: Int32) async throws {
            guard let scroll = scrollView else { return }
            scroll.scrollWheel(with: Self.wheel(phase: 1, delta: 0))
            for _ in 0..<4 {
                scroll.scrollWheel(with: Self.wheel(phase: 2, delta: delta))
                try await Task.sleep(for: .milliseconds(20))
            }
            scroll.scrollWheel(with: Self.wheel(phase: 4, delta: 0))
        }

        func close() {
            window.contentView = nil
        }

        /// A wheel event with a trackpad's phase (1 began, 2 changed, 4 ended).
        private static func wheel(phase: Int64, delta: Int32) -> NSEvent {
            let event = CGEvent(
                scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: delta, wheel2: 0, wheel3: 0)!
            event.setIntegerValueField(.scrollWheelEventScrollPhase, value: phase)
            event.location = CGPoint(x: 200, y: 400)
            return NSEvent(cgEvent: event)!
        }

        private static func scrollView(in view: NSView) -> NSScrollView? {
            if let scroll = view as? NSScrollView { return scroll }
            return view.subviews.lazy.compactMap { scrollView(in: $0) }.first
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
        // The two new posts, short, whole on the first screen; the last seen one far under it.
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

    @Test func aScrollTheAppMakesMarksNothing() async throws {
        let store = try await MailStore.sample(textOnly())
        let seen = FeedSeen()
        let marks = Marks()
        let feed = try await hosted(store, seen, marks: marks)
        defer { feed.close() }
        seen.inFront(true)
        try await Task.sleep(for: .milliseconds(500))
        // Moved far down without the person: both new posts off the top.
        feed.scrollByCode(to: 2000)
        try await waitFor(seconds: 3) { seen.place(of: "thr_8") == .past }
        #expect(seen.place(of: "thr_8") == .past)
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
}
