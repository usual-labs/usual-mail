import Foundation

/// When a Feed post counts as seen as it is scrolled through (the owner's words of 2026-11-29: "the ones we've seen,
/// when we scroll through them, they should be marked as seen"; the coordinator's rule): once its end has been on
/// screen for `dwell` without a break, or once it has been scrolled off the top after being on screen for at least
/// `glimpse`, both only while the person is looking at the feed (the app in front, no mail open over it). A short post
/// whole on screen when the feed opens counts once `dwell` has passed. A post still on its way (its mail not yet
/// shown) is `ahead` to the watch, so neither a spinner nor a post passed before its mail came counts.
///
/// `glimpse` keeps a post the feed jumps past from counting: coming back to its kept place, a fresh list is laid out
/// from its top for a moment before it moves to the post it was at.
///
/// It counts each post once a showing: a post marked unread again from its menu isn't marked read again until the
/// feed is next shown (`reset`). It only says which posts count; the feed marks them read, leaving out those already
/// read. Times are the device's clock, never the sample's fixed moment.
public struct FeedSeenWatch: Sendable {
    /// How long a post's end stays on screen before it counts.
    public static let dwell: TimeInterval = 1
    /// How long a post must have been on screen before scrolling it off the top counts.
    public static let glimpse: TimeInterval = 0.3

    /// Where a post is against the part of the feed on screen.
    public enum Place: Equatable, Sendable {
        /// Not reached: under the screen, or its mail not shown yet.
        case ahead
        /// On screen, its end still under the screen's foot.
        case partly
        /// Its end on screen.
        case endShown
        /// Its end above the screen's top: scrolled past.
        case past

        /// The place of a post from `top` to `end` (its end, where its mail stops) on a screen showing `visible`,
        /// all in one coordinate space whose y grows downwards.
        public init(top: Double, end: Double, visible: ClosedRange<Double>) {
            if end <= visible.lowerBound {
                self = .past
            } else if top >= visible.upperBound {
                self = .ahead
            } else if end <= visible.upperBound {
                self = .endShown
            } else {
                self = .partly
            }
        }

        var onScreen: Bool { self == .partly || self == .endShown }
    }

    private struct Watched {
        var place: Place = .ahead
        /// Since when it has been on screen while looked at.
        var onScreenSince: Date?
        /// Since when its end has been on screen while looked at.
        var endShownSince: Date?
    }

    private var watched: [String: Watched] = [:]
    /// The posts counted this showing.
    public private(set) var counted: Set<String> = []
    /// Whether the person is looking at the feed.
    public private(set) var looking: Bool

    public init(looking: Bool = true) {
        self.looking = looking
    }

    /// A post is now at `place`. Returns the posts that count as seen now: this one, when scrolled past.
    public mutating func move(_ id: String, to place: Place, at now: Date) -> [String] {
        var post = watched[id] ?? Watched()
        let was = post
        post.place = place
        var seen: [String] = []
        if looking {
            if place.onScreen {
                if post.onScreenSince == nil { post.onScreenSince = now }
            } else {
                // Scrolled off the top having been on screen long enough.
                if place == .past, was.place.onScreen, let since = was.onScreenSince,
                    now.timeIntervalSince(since) >= Self.glimpse
                {
                    seen.append(id)
                }
                post.onScreenSince = nil
            }
            if place == .endShown {
                if post.endShownSince == nil { post.endShownSince = now }
            } else {
                post.endShownSince = nil
            }
        }
        watched[id] = post
        return count(seen) + tick(at: now)
    }

    /// The person started or stopped looking at the feed: the app came to the front or went away, a mail was opened
    /// over the feed or closed. The posts on screen start their time again when the person looks again.
    public mutating func look(_ looking: Bool, at now: Date) -> [String] {
        guard looking != self.looking else { return tick(at: now) }
        self.looking = looking
        for (id, post) in watched {
            var post = post
            post.onScreenSince = looking && post.place.onScreen ? now : nil
            post.endShownSince = looking && post.place == .endShown ? now : nil
            watched[id] = post
        }
        return tick(at: now)
    }

    /// The posts whose end has been on screen for `dwell` by `now`.
    public mutating func tick(at now: Date) -> [String] {
        guard looking else { return [] }
        let due = watched.filter { _, post in
            post.endShownSince.map { now.timeIntervalSince($0) >= Self.dwell } ?? false
        }
        return count(due.keys.sorted())
    }

    /// When the next post on screen will have had its end shown for `dwell`, for a timer; nil when none is waiting.
    public var nextDue: Date? {
        guard looking else { return nil }
        return watched.filter { !counted.contains($0.key) }.values.compactMap(\.endShownSince).min()?
            .addingTimeInterval(Self.dwell)
    }

    /// The feed is shown afresh: every post may count again.
    public mutating func reset() {
        watched = [:]
        counted = []
    }

    /// Those of `ids` not counted before, now counted.
    private mutating func count(_ ids: [String]) -> [String] {
        let fresh = ids.filter { !counted.contains($0) }
        counted.formUnion(fresh)
        return fresh
    }
}
