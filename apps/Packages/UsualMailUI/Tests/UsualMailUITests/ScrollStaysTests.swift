import AppKit
import Observation
import SwiftUI
import Testing

@testable import UsualMailKit
@testable import UsualMailUI

/// A list scrolled to the middle of a row stays there while a mail further down is marked, checked off or archived, and
/// while the undo strip comes under it (the owner's report of 2026-12-28: checking or swiping a mail moved the list).
/// The scroll view had been given the kept row again, and put its top at the list's.
@MainActor
@Suite(.serialized)
struct ScrollStaysTests {
    enum Page: CaseIterable { case home, receipts, updates, tasks, inbox }
    enum Change: CaseIterable { case marked, archived, strip }

    @Test(arguments: Page.allCases)
    func theListStaysWhereItIsScrolledTo(_ page: Page) async throws {
        let store = try await MailStore.sample(LongListTests.sample(threads: 400), keepsActions: true)
        let list = Hosted(page, store)
        defer { list.close() }
        // On a busy Mac the rows can take longer than the pause: a scroll before them stops at the list's end.
        try await waitUntil("the list has its rows", every: .milliseconds(25)) { list.height > 2_000 }
        try await pause(.milliseconds(200))
        try await list.scrollDown(by: 851)
        #expect(list.offset == 851)
        for change in Change.allCases {
            // Between the actions a little further, so another row is at the top than the one last read.
            try await list.scrollDown(by: 74)
            let before = list.offset
            let row = try #require(list.showing.ids.compactMap { mail($0, in: store) }.dropFirst(4).first)
            switch change {
            case .marked:
                if row.unread {
                    await store.markRead(opening: [row.id])
                } else if page != .home, page != .receipts {
                    // There it goes to New, over the screen, and the distance grows by its row.
                    await store.markUnread([row.id])
                }
            case .archived: await store.perform(.done, on: [row.id])
            case .strip: list.knobs.strip = 60
            }
            for _ in 0..<16 {
                try await pause(.milliseconds(25))
                #expect(list.offset == before, "\(page), \(change)")
                if list.offset != before { break }
            }
        }
    }

    /// The mail of a row, or a group's newest.
    private func mail(_ row: ListRowID, in store: MailStore) -> MailThread? {
        row.thread.split(separator: "\0").last.flatMap { store.lists.thread(id: String($0)) }
    }

    @MainActor private final class Showing { var ids: [ListRowID] = [] }

    @MainActor @Observable fileprivate final class Knobs { var strip: CGFloat = 0 }

    /// A page as the iPhone's window has it, over a strip's room, as tall as an iPhone.
    @MainActor
    private final class Hosted {
        let showing = Showing()
        let knobs = Knobs()
        private let places = ScrollPlaces()
        private let window: NSWindow

        init(_ page: Page, _ store: MailStore) {
            let key = ScrollPlaces.Key(place: .tab(.home), inbox: nil)
            let showing = showing
            let view: AnyView =
                switch page {
                case .home: LongListTests.view(.home)
                case .receipts: LongListTests.view(.receipts)
                case .updates: LongListTests.view(.notifications)
                case .tasks: AnyView(TasksView(inboxId: nil, open: { _ in }))
                case .inbox: AnyView(InboxView(inboxId: nil, top: places.top(key), open: { _ in }))
                }
            let shown =
                view
                .onScrollTargetVisibilityChange(idType: ListRowID.self, threshold: 0.01) {
                    if page != .inbox { showing.ids = $0 }
                }
                .onScrollTargetVisibilityChange(idType: String.self, threshold: 0.01) {
                    if page == .inbox { showing.ids = $0.map { .row($0) } }
                }
                .modifier(Strip(knobs: knobs))
                .environment(\.keptScroll, places.kept(key))
                .environment(\.listPicks, ListPicks())
                .environment(store)
            let frame = CGRect(x: 0, y: 0, width: 402, height: 800)
            window = NSWindow(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: true)
            window.contentView = NSHostingView(rootView: AnyView(shown))
            window.contentView?.frame = frame
            window.contentView?.layoutSubtreeIfNeeded()
        }

        private var scroll: NSScrollView? { window.contentView.flatMap(Self.scrollView(in:)) }
        var offset: CGFloat { scroll?.contentView.bounds.origin.y ?? -1 }
        /// Of all its rows, as far as they are laid out or guessed.
        var height: CGFloat { scroll?.documentView?.frame.height ?? 0 }

        /// The person's scroll on a trackpad: only that tells SwiftUI's kept row. On a busy Mac pieces of it get lost, so
        /// it goes on until the list is there.
        func scrollDown(by distance: CGFloat) async throws {
            let goal = offset + distance
            for _ in 0..<5 where offset < goal {
                wheel(phase: 1, 0)
                var left = Int32(goal - offset)
                while left > 0 {
                    wheel(phase: 2, -min(left, 37))
                    left -= 37
                    try await pause(.milliseconds(25))
                }
                wheel(phase: 4, 0)
                try await pause(.milliseconds(300))
            }
        }

        private func wheel(phase: Int64, _ delta: Int32) {
            let event = CGEvent(
                scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: delta, wheel2: 0, wheel3: 0)!
            event.setIntegerValueField(.scrollWheelEventScrollPhase, value: phase)
            event.location = CGPoint(x: 200, y: 400)
            scroll?.scrollWheel(with: NSEvent(cgEvent: event)!)
        }

        func close() { window.contentView = nil }

        private static func scrollView(in view: NSView) -> NSScrollView? {
            if let scroll = view as? NSScrollView { return scroll }
            return view.subviews.lazy.compactMap { scrollView(in: $0) }.first
        }
    }

    private struct Strip: ViewModifier {
        let knobs: Knobs

        func body(content: Content) -> some View {
            content.safeAreaInset(edge: .bottom, spacing: 0) { Color.clear.frame(height: 60 + knobs.strip) }
        }
    }
}
