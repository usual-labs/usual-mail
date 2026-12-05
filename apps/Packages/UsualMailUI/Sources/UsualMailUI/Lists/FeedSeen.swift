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
/// Only a post that was new when the feed was shown and whose unread stamp hasn't moved since is ever marked read
/// (`markable`; `MailStore.unreadStamp(of:)`): one whose read or unread the store has seen meanwhile, here with the feed
/// on screen or not, or from another device, is left alone until the feed is shown afresh. While the store's copy may
/// be behind the server (back from the background, a dropped connection, the start), what counts is held, and checked
/// again once it is level (`hold`). A change on another device at the same moment as the scroll can still cross with
/// the mark. Marking is silent, as opening a mail is (`MailStore.markRead(opening:)`), those counting close together
/// in one action.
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
    /// How tall a post's header is: stuck at the top, it covers that much of the post under it (`shown`).
    @ObservationIgnored private var headerHeight: Double = 0
    /// The `toTop` the feed on screen last went to the top for: one it missed while it wasn't there (a re-split while
    /// a mail or search was open) it applies when it comes back. Observed, so the feed records its place again once it
    /// has.
    var appliedTop = 0
    /// How many times the person's own scroll has started, so coming back can tell whether they scrolled meanwhile.
    @ObservationIgnored private var personsScrolls = 0
    /// Whether the store's copy may be behind the server (`MailStore.mayBeBehind`): marks wait until it isn't.
    @ObservationIgnored private var holding = false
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
    /// A thread's unread stamp now; the feed sets it (`MailStore.unreadStamp(of:)`). Without it every stamp is 0.
    @ObservationIgnored var stamp: (@MainActor (String) -> Int)?
    /// Forgets the feed's kept place, so it next appears at its top; the feed sets it (`ScrollPlaces.forget`).
    @ObservationIgnored var forgetPlace: (@MainActor () -> Void)?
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
    /// nothing on screen moves. A showing taken here starts as `newShowing` does: nothing counts until the person
    /// scrolls.
    func show(_ threads: [MailThread]) {
        if let showing, !showing.split(threads).posts.isEmpty { return }
        let fresh = FeedShowing(threads) { self.stampNow($0) }
        guard fresh != showing else { return }
        showing = fresh
        restartWatch()
    }

    /// The feed is to be shown afresh: what counted is marked now, the next showing is taken from the list as it is
    /// then (posts read meanwhile go under the marker, those marked unread come back above it, those that came show),
    /// and the feed on screen goes to its top, so no new post is left above it. Nothing counts until the person
    /// scrolls again.
    func newShowing() {
        flush()
        // Marks held for the showing gone: its posts aren't this one's new ones.
        pending.removeAll()
        if showing != nil { showing = nil }
        toTop += 1
        // A feed not on screen now (a mail or search open over it) comes back at the top, not at its kept place.
        forgetPlace?()
        restartWatch()
    }

    /// A new showing's watch: nothing counted, nothing until the person scrolls, the posts still built starting over
    /// where they are.
    private func restartWatch() {
        watch.reset()
        let now = clock()
        for id in frames.keys { _ = watch.move(id, to: place(of: id), at: now) }
        schedule()
    }

    /// The app, or the Mac's window, came back after being away `away` seconds: once `refresh` (the iPhone's, which
    /// iOS's background makes necessary) is done, the feed is shown afresh if it was away long enough, so what the
    /// refresh brought is among the new posts rather than waiting. Not if the refresh didn't end in time (`refresh`
    /// answers false; a stalled network), as a re-split minutes later would move the feed under the person, nor if the
    /// person has scrolled the feed since coming back, which a jump to the top would interrupt: then the capsule says
    /// what came. Returns whether it was shown afresh.
    @discardableResult
    func cameBack(after away: TimeInterval, refresh: (@MainActor () async -> Bool)? = nil) async -> Bool {
        let scrolls = personsScrolls
        let refreshed = await refresh?() ?? true
        guard refreshed, away >= Self.resplitAfter, personsScrolls == scrolls else { return false }
        newShowing()
        return true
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
        if on { personsScrolls += 1 }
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
        moveEveryPost()
    }

    /// A post's header is `height` tall, stuck at the top over its post (the review of 2026-12-05: a post's last lines
    /// under its own header aren't on screen).
    func header(height: Double) {
        guard height != headerHeight else { return }
        headerHeight = height
        moveEveryPost()
    }

    /// The part of the feed a post is seen in: what is on screen less the header stuck at its top.
    private var shown: ClosedRange<Double>? {
        visible.map { min($0.lowerBound + headerHeight, $0.upperBound)...$0.upperBound }
    }

    /// Tells the watch where every built post is now.
    private func moveEveryPost() {
        let now = clock()
        var seen: [String] = []
        for id in frames.keys { seen += watch.move(id, to: place(of: id), at: now) }
        counted(seen)
    }

    /// How far below the top a post's end may last have been seen, at least, when the list takes it down during the
    /// person's scroll and still count as scrolled past (`takenDownReach(visible:)`). The list keeps a post built only
    /// until its end has left the top, so its last frame is a scroll step behind at most: in the long feed
    /// (`FeedViewSeenTests`) its end was last seen 7 to 87 points above the top at 60- and 90-point steps, and at most
    /// 113 below at 240-point steps (2026-12-05).
    static let takenDownReach: Double = 200

    /// The reach for a feed `visible` points tall: one screen, or `takenDownReach` when that is more. A frame's hitch in
    /// a moderate scroll makes a step of 600 points, and steps up to 900 still count (the narrow review of 2026-12-05:
    /// 200 alone missed posts at 330 to 900); a post jumped past half read, its end 1,600 or more below the top, doesn't
    /// (the final review of that day).
    static func takenDownReach(visible: Double) -> Double {
        max(takenDownReach, visible)
    }

    /// A built post moved, or its mail came; nil once it is no longer built. A post taken down while the person's own
    /// scroll moves the feed, its last frame already reaching above the top and its end at the top or within a screen
    /// below it (`takenDownReach(visible:)`), left by the top, though a fast step can take it down before a frame with its end past
    /// the top comes (the review of 2026-12-05: with the headers stuck a post isn't kept built for long once it leaves):
    /// it is told the watch as scrolled past first, the glimpse rule still applying.
    func place(_ id: String, _ frame: Frame?) {
        guard frame != frames[id] else { return }
        if frame == nil, let last = frames[id], last.ready, let shown, watch.userScrolling,
            last.top < shown.lowerBound,
            last.end < shown.lowerBound + Self.takenDownReach(visible: shown.upperBound - shown.lowerBound)
        {
            counted(watch.move(id, to: .past, at: clock()))
        }
        frames[id] = frame
        counted(watch.move(id, to: place(of: id), at: clock()))
    }

    /// Where a post is now, as the watch is told.
    func place(of id: String) -> FeedSeenWatch.Place {
        guard let frame = frames[id], frame.ready, let shown else { return .ahead }
        return FeedSeenWatch.Place(top: frame.top, end: frame.end, visible: shown)
    }

    /// Whether scrolling may mark a post read: it was new when the feed was shown and its unread stamp hasn't moved
    /// since (`FeedShowing.stillNew`): neither read nor marked unread anywhere, by anyone.
    func markable(_ id: String) -> Bool {
        showing?.stillNew(id, stamp: stampNow(id)) ?? false
    }

    private func stampNow(_ id: String) -> Int {
        stamp?(id) ?? 0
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

    /// The store's copy may be behind the server, or is level again (`MailStore.mayBeBehind`). While it may be behind
    /// (the app back from the background, a dropped connection, the start), a post read and marked unread elsewhere
    /// still looks new here, so what counts is held; once level, the held marks are checked again (`markable`) and
    /// sent.
    func hold(_ behind: Bool) {
        guard behind != holding else { return }
        holding = behind
        if !behind { flush() }
    }

    /// Marks what counted, now; while held, they wait (`hold`).
    private func flush() {
        flushing?.cancel()
        flushing = nil
        guard !holding else { return }
        // Still markable now: a stamp that moved within the batch's moment (opened, marked unread) stops it.
        let ids = pending.filter(markable)
        pending = []
        guard !ids.isEmpty, let mark else { return }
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
