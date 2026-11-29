import Foundation
import Observation
import UsualMailKit

/// What the Feed shows as new and as seen, kept by the window, so the feed comes back from a mail as it was left (the
/// owner's words of 2026-11-29: "the ones we've seen, when we scroll through them, they should be marked as seen … after
/// we've seen all of them, then we should see like a text or card or divider … So we always know until where we've seen
/// stuff in the feed"). Seen is the read state, as everywhere in the apps.
///
/// It holds the showing (`FeedShowing`): every post where it stood when the feed was shown, the new above the marker,
/// the seen under it, until the feed is shown afresh (`newShowing`: the tab chosen, another profile, a pull to refresh,
/// the "new posts" capsule, or the app back after `resplitAfter` away), which also scrolls the feed to its top. And it
/// watches the posts as the person scrolls through them (`FeedSeenWatch`): each built post says where it is (`place`),
/// the feed says what part is on screen (`visible`), whether the person's own scroll is moving it (`scrolling`) and
/// whether they are looking (`appeared`, `inFront`).
///
/// Only a post that was new when the feed was shown, is still unread and hasn't been read and marked unread again
/// since is ever marked read (`markable`): silently, as opening a mail is (`MailStore.markRead(opening:)`), those
/// counting close together in one action.
@MainActor
@Observable
final class FeedSeen {
    /// Where a built post is in the feed's scroll view, and whether its mail is shown at its full height.
    struct Frame: Equatable {
        /// Its top, under its header.
        var top: Double
        /// Where its mail ends, above the hairline to the next post.
        var end: Double
        /// Its mail is shown, current and laid out (`FeedPostReadiness`).
        var ready: Bool
    }

    /// How long the app, or the Mac's window, must have been away for the feed to be shown afresh when it comes back
    /// (the coordinator's decision of 2026-11-29). Shorter trips (Control Center, the notification shade, Face ID, a
    /// glance at another app) leave the feed as it was.
    static let resplitAfter: TimeInterval = 5 * 60

    /// How long posts that count wait for others to join them in one action.
    static let batch: Duration = .milliseconds(400)

    /// The showing on screen; nil until the feed is next shown.
    private(set) var showing: FeedShowing?
    /// Rises each time the feed is shown afresh, so the feed on screen scrolls to its top.
    private(set) var toTop = 0
    @ObservationIgnored private var watch = FeedSeenWatch(looking: false)
    /// The built posts' frames, by thread id.
    @ObservationIgnored private var frames: [String: Frame] = [:]
    /// The part of the scroll view on screen, between the bars over it.
    @ObservationIgnored private var visible: ClosedRange<Double>?
    /// The unread posts in the feed's list now.
    @ObservationIgnored private var unread: Set<String> = []
    /// The showing's new posts that have been read since it was taken: marked by the feed, opened, or read elsewhere.
    /// Marked unread again, they stay unmarkable until the feed is next shown.
    @ObservationIgnored private var readSince: Set<String> = []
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

    /// The feed is on screen listing `threads`, newest first, or its list changed: takes the showing when there is
    /// none, or when the one kept holds no post still listed (taken before the copy was read, or of an empty feed), so
    /// nothing on screen moves; and notes which of the showing's new posts have been read since.
    func show(_ threads: [MailThread]) {
        unread = Set(threads.filter(\.unread).map(\.id))
        if let showing, !showing.split(threads).posts.isEmpty {
            readSince.formUnion(threads.filter { !$0.unread && showing.newIDs.contains($0.id) }.map(\.id))
            return
        }
        let fresh = FeedShowing(threads)
        if fresh != showing {
            showing = fresh
            readSince = []
        }
    }

    /// The feed is to be shown afresh: what counted is marked now, the next showing is taken from the list as it is
    /// then (posts read meanwhile go under the marker, those marked unread come back above it, those that came show),
    /// and the feed on screen goes to its top, so no new post is left above it. Nothing counts until the person
    /// scrolls again.
    func newShowing() {
        flush()
        if showing != nil { showing = nil }
        readSince = []
        watch.reset()
        toTop += 1
        // The posts still built start over where they are.
        let now = clock()
        for id in frames.keys { _ = watch.move(id, to: place(of: id), at: now) }
    }

    /// The app, or the Mac's window, came back after being away `away` seconds: once `refresh` (the iPhone's, which
    /// iOS's background makes necessary) is done, the feed is shown afresh if it was away long enough, so what the
    /// refresh brought is among the new posts rather than waiting.
    func cameBack(after away: TimeInterval, refresh: (@MainActor () async -> Void)? = nil) async {
        await refresh?()
        if away >= Self.resplitAfter { newShowing() }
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

    /// The person's own scroll started or ended (`ScrollPhase` interacting or decelerating, never a scroll the app
    /// makes).
    func scrolling(_ on: Bool) {
        guard on != watch.userScrolling else { return }
        counted(watch.scrolling(on, at: clock()))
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

    /// Whether scrolling may mark a post read: it was new when the feed was shown, is unread now, and hasn't been read
    /// since (a post marked unread from its menu or a swipe is never marked read again by the scroll).
    func markable(_ id: String) -> Bool {
        (showing?.newIDs.contains(id) ?? false) && unread.contains(id) && !readSince.contains(id)
    }

    /// Posts that counted: the markable among them wait a moment for others, then are marked read in one action. The
    /// watch is asked again when the next post's end will have been on screen long enough.
    private func counted(_ ids: [String]) {
        let fresh = ids.filter { markable($0) && !pending.contains($0) }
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
        readSince.formUnion(ids)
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

extension MailStore {
    /// Refreshes, and waits for a refresh already running too (`refresh()` only asks that one to run again), for at most
    /// 30 seconds: what the Feed shows afresh after the app was away is then what the server holds.
    func refreshToTheEnd() async {
        await refresh()
        let clock = ContinuousClock()
        let deadline = clock.now + .seconds(30)
        while isRefreshing && clock.now < deadline {
            try? await Task.sleep(for: .milliseconds(100))
        }
    }
}

extension FeedSeen {
    /// How long the app, or the Mac's window, has been away: from when it went (the iPhone's background; the Mac's
    /// window no longer the key one) until it came back. Becoming inactive alone (Control Center, the notification
    /// shade, Face ID) isn't going away.
    struct Away: Equatable {
        private(set) var since: Date?

        /// It went away at `now`; a second going keeps the first time.
        mutating func left(at now: Date) {
            if since == nil { since = now }
        }

        /// It came back at `now`: how long it was away, or nil when it never went.
        mutating func back(at now: Date) -> TimeInterval? {
            defer { since = nil }
            return since.map { now.timeIntervalSince($0) }
        }
    }
}
