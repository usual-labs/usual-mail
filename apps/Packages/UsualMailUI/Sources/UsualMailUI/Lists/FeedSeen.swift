import Foundation
import Observation
import UsualMailKit

/// What the Feed shows as new and as seen, kept by the window, so the feed comes back from a mail as it was left (the
/// owner's words of 2026-11-29: "the ones we've seen, when we scroll through them, they should be marked as seen … after
/// we've seen all of them, then we should see like a text or card or divider … So we always know until where we've seen
/// stuff in the feed"). Seen is the read state, as everywhere in the apps.
///
/// It holds the showing (`FeedShowing`): every post where it stood when the feed was shown, the new above the marker,
/// the seen under it, until the feed is next shown (`newShowing`: the tab chosen again, the app back in front, a pull
/// to refresh). And it watches the posts as they are scrolled through (`FeedSeenWatch`): each built post says where it
/// is (`place`), the feed says what part is on screen (`visible`) and whether the person is looking (`look`), and a post
/// that counts is marked read on the server, silently, as opening a mail is (`MailStore.markRead(opening:)`), the
/// posts that count close together in one action.
@MainActor
@Observable
final class FeedSeen {
    /// Where a built post is in the feed's scroll view, and whether its mail is shown at its full height.
    struct Frame: Equatable {
        /// Its top, under its header.
        var top: Double
        /// Where its mail ends, above the hairline to the next post.
        var end: Double
        /// Its mail is shown and laid out: no spinner, no web page still to be measured.
        var ready: Bool
    }

    /// How long posts that count wait for others to join them in one action.
    static let batch: Duration = .milliseconds(400)

    /// The showing on screen; nil until the feed is next shown.
    private(set) var showing: FeedShowing?
    @ObservationIgnored private var watch = FeedSeenWatch(looking: false)
    /// The built posts' frames, by thread id.
    @ObservationIgnored private var frames: [String: Frame] = [:]
    /// The part of the scroll view on screen, between the bars over it.
    @ObservationIgnored private var visible: ClosedRange<Double>?
    /// The unread posts in the feed's list now.
    @ObservationIgnored private var unread: Set<String> = []
    /// Posts that counted, waiting to be marked read together.
    @ObservationIgnored private var pending: [String] = []
    @ObservationIgnored private var flushing: Task<Void, Never>?
    @ObservationIgnored private var ticking: Task<Void, Never>?
    @ObservationIgnored private var ticksAt: Date?
    /// How many of the feed's views are on screen.
    @ObservationIgnored private var views = 0
    /// Whether the app is in front with no mail open over the feed.
    @ObservationIgnored private var frontmost = false
    /// Marks threads read on the server; the feed sets it (`MailStore.markRead(opening:)`).
    @ObservationIgnored var mark: (@MainActor ([String]) async -> Void)?
    /// The device's clock; never the sample's fixed moment.
    @ObservationIgnored var clock: () -> Date = { Date() }

    /// The feed's posts as the showing places them, or as the list stands before the feed has been shown.
    func split(_ threads: [MailThread]) -> FeedSplit {
        guard let showing, !showing.isEmpty else { return FeedSplit(live: threads) }
        let held = showing.split(threads)
        // Every post it held has left: nothing on screen to keep in place.
        return held.posts.isEmpty ? FeedSplit(live: threads) : held
    }

    /// The feed is on screen listing `threads`, newest first: takes the showing when there is none, or when the one
    /// kept holds no post (taken before the copy was read, or of an empty feed), so nothing on screen moves.
    func show(_ threads: [MailThread]) {
        unread = Set(threads.filter(\.unread).map(\.id))
        if let showing, !showing.split(threads).posts.isEmpty { return }
        let fresh = FeedShowing(threads)
        if fresh != showing { showing = fresh }
    }

    /// The feed is to be shown afresh: what counted is marked now, and the next showing is taken from the list as it is
    /// then, so posts read meanwhile go under the marker and those marked unread come back above it.
    func newShowing() {
        flush()
        if showing != nil { showing = nil }
        watch.reset()
        // The posts still built start over where they are.
        let now = clock()
        for id in frames.keys { _ = watch.move(id, to: place(of: id), at: now) }
    }

    /// The feed's view came on screen or left it. Counted, as a view coming may arrive before the one going has left.
    func appeared(_ on: Bool) {
        views = max(0, views + (on ? 1 : -1))
        look()
    }

    /// Whether the person can be looking at the feed on screen: the app in front, no mail open over the feed.
    func inFront(_ value: Bool) {
        frontmost = value
        look()
    }

    /// The person is looking at the feed while it is on screen and in front; when they stop, what counted is marked.
    private func look() {
        let looking = views > 0 && frontmost
        counted(watch.look(looking, at: clock()))
        if !looking { flush() }
    }

    /// The part of the scroll view on screen changed.
    func visible(_ range: ClosedRange<Double>) {
        guard range != visible else { return }
        visible = range
        let now = clock()
        var seen: [String] = []
        for id in frames.keys { seen += watch.move(id, to: place(of: id), at: now) }
        counted(seen)
    }

    /// A built post moved, or its mail came; nil once it is no longer built.
    func place(_ id: String, _ frame: Frame?) {
        guard frame != frames[id] else { return }
        frames[id] = frame
        counted(watch.move(id, to: place(of: id), at: clock()))
    }

    /// Where a post is now, as the watch is told.
    func place(of id: String) -> FeedSeenWatch.Place {
        guard let frame = frames[id], frame.ready, let visible else { return .ahead }
        return FeedSeenWatch.Place(top: frame.top, end: frame.end, visible: visible)
    }

    /// Posts that counted: the unread among them wait a moment for others, then are marked read in one action. The
    /// watch is asked again when the next post's end will have been on screen long enough.
    private func counted(_ ids: [String]) {
        let fresh = ids.filter { unread.contains($0) && !pending.contains($0) }
        if !fresh.isEmpty {
            pending += fresh
            if flushing == nil {
                flushing = Task { [weak self] in
                    try? await Task.sleep(for: Self.batch)
                    guard !Task.isCancelled else { return }
                    self?.flush()
                }
            }
        }
        schedule()
    }

    /// Marks what counted, now.
    private func flush() {
        flushing?.cancel()
        flushing = nil
        let ids = pending
        pending = []
        guard !ids.isEmpty, let mark else { return }
        unread.subtract(ids)
        Task { await mark(ids) }
    }

    /// Asks the watch again when the next post's end will have been on screen long enough.
    private func schedule() {
        guard let due = watch.nextDue else {
            ticking?.cancel()
            ticking = nil
            ticksAt = nil
            return
        }
        guard due != ticksAt else { return }
        ticking?.cancel()
        ticksAt = due
        let wait = max(0, due.timeIntervalSince(clock()))
        ticking = Task { [weak self] in
            try? await Task.sleep(for: .seconds(wait))
            guard !Task.isCancelled, let self else { return }
            self.ticksAt = nil
            self.counted(self.watch.tick(at: self.clock()))
        }
    }
}
