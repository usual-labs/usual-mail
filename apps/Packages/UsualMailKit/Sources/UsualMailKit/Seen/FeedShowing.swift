import Foundation

/// The Feed's split as it was when the feed was shown (the coordinator's design of 2026-11-29): which posts were new,
/// unread, and stood above the marker, and which had been seen, read, and stood under it, in the order they stood.
/// While the feed stays on screen nothing moves: a post marked read as it is scrolled past stays above the marker, one
/// marked unread from its menu stays under it, and a post that gets a new message keeps its place, until the feed is
/// next shown (the tab chosen again, the app back in front, a pull to refresh), when a new showing is taken from the
/// list as it is then. Posts that leave the list meanwhile (archived, blocked, filed elsewhere) leave the feed at once,
/// as the person did that. Posts that come meanwhile wait for the next showing, so nothing on screen is pushed down
/// under the person's eyes; the unread among them are counted for the feed's "new posts" capsule (`waiting`).
///
/// It keeps each new post's unread stamp (`MailStore.unreadStamp(of:)`) as it was then: scrolling may mark a post read
/// only while its stamp is unchanged (`stillNew`), so a post whose read state the store has seen change since (here, or
/// on another device once the change has reached this one), even while the feed wasn't on screen, is never marked read
/// by the feed in this showing. Changes the store can't have seen yet are covered by holding marks while its copy may
/// be behind (`MailStore.mayBeBehind`).
///
/// A showing of an empty list holds nothing to keep in place, so the next list with posts in it is shown as it is
/// (`isEmpty`), as when the copy on disk is read after the feed appeared.
public struct FeedShowing: Equatable, Sendable {
    /// Every post listed then, in the order shown: the new ones, then the seen ones.
    public let order: [String]
    /// How many of `order`, from its start, were new.
    public let newCount: Int
    /// Each new post's unread stamp when the feed was shown.
    public let newStamps: [String: Int]

    /// The showing of `threads`, the feed's list in its own order (newest first): the unread ones first, then the read
    /// ones, each newest first (`ReadSplit`), with each new post's unread stamp now (`stamp`).
    public init(_ threads: [MailThread], stamp: (String) -> Int = { _ in 0 }) {
        let split = ReadSplit(threads)
        order = split.all.map(\.id)
        newCount = split.new.count
        // A list holding a thread twice keeps its first stamp rather than stopping the app.
        newStamps = Dictionary(split.new.map { ($0.id, stamp($0.id)) }, uniquingKeysWith: { first, _ in first })
    }

    /// Whether it holds no post, so there is nothing to keep in place.
    public var isEmpty: Bool { order.isEmpty }

    /// The posts that were new, above the marker, when the feed was shown.
    public var newIDs: Set<String> { Set(order.prefix(newCount)) }

    /// Whether scrolling may mark a post read: it was new when the feed was shown, and its unread stamp is the same
    /// now (`stamp`), so it has been neither read nor marked unread since, here or elsewhere.
    public func stillNew(_ id: String, stamp: Int) -> Bool {
        newStamps[id] == stamp
    }

    /// `threads`, the feed's list now, as this showing places them: the threads it holds in the places they had, as
    /// they are now (read or not, summarized, a new message), each above or under the marker as it was then; threads
    /// it doesn't hold are left out until the next showing.
    public func split(_ threads: [MailThread]) -> FeedSplit {
        var now: [String: MailThread] = [:]
        for thread in threads { now[thread.id] = thread }
        let placed = Set(order)
        let new = order.prefix(newCount).compactMap { now[$0] }
        let seen = order.dropFirst(newCount).compactMap { now[$0] }
        return FeedSplit(
            parts: ReadSplit(new: new, seen: seen),
            waiting: threads.count(where: { $0.unread && !placed.contains($0.id) }))
    }
}

/// The Feed's posts as one showing places them (`FeedShowing.split`), or as the list stands when there is no showing to
/// keep (`init(live:)`).
public struct FeedSplit: Equatable, Sendable {
    /// The posts above the marker, then those under it.
    public let parts: ReadSplit
    /// Unread posts that came after the showing was taken, shown at the next: what the "new posts" capsule counts. Read
    /// threads that join the list meanwhile (moved to the feed, back from a snooze) aren't counted; they join at the
    /// next showing too.
    public let waiting: Int

    public init(parts: ReadSplit, waiting: Int = 0) {
        self.parts = parts
        self.waiting = waiting
    }

    /// The list as it stands: the unread posts, then the read ones, each in the list's order.
    public init(live threads: [MailThread]) {
        self.init(parts: ReadSplit(threads))
    }

    /// Above the marker.
    public var new: [MailThread] { parts.new }
    /// Under the marker.
    public var seen: [MailThread] { parts.seen }

    /// Every post in the order shown.
    public var posts: [MailThread] { parts.all }

    /// The marker shows once something has been seen: at the very top when nothing is new, and not at all when
    /// nothing has been seen.
    public var showsMarker: Bool { !parts.seen.isEmpty }
}
