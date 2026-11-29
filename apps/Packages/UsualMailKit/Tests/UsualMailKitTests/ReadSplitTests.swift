import Foundation
import Testing

@testable import UsualMailKit

/// What is new and what has been seen in Feed and Receipts (the owner's words of 2026-11-29): the unread first, then
/// the read, each newest first; and the Feed's showing, which holds every post where it stood until the feed is next
/// shown.
struct ReadSplitTests {
    private static let start = Date(timeIntervalSince1970: 1_800_000_000)

    private func thread(_ id: String, unread: Bool, minutesAgo: Double = 0) -> MailThread {
        MailThread(
            id: id, inboxId: "inb_northwind", subject: id,
            lastMessageAt: Self.start.addingTimeInterval(-minutesAgo * 60), unread: unread, category: .newsletter)
    }

    /// Newest first, as the lists give them: a, b and d unread; c, e read.
    private var listed: [MailThread] {
        [
            thread("a", unread: true, minutesAgo: 1), thread("b", unread: true, minutesAgo: 2),
            thread("c", unread: false, minutesAgo: 3), thread("d", unread: true, minutesAgo: 4),
            thread("e", unread: false, minutesAgo: 5),
        ]
    }

    private func marked(_ threads: [MailThread], _ id: String, unread: Bool) -> [MailThread] {
        threads.map { $0.id == id ? thread($0.id, unread: unread, minutesAgo: 0) : $0 }
    }

    @Test func theUnreadComeFirstThenTheReadEachInTheListsOrder() {
        let split = ReadSplit(listed)
        #expect(split.new.map(\.id) == ["a", "b", "d"])
        #expect(split.seen.map(\.id) == ["c", "e"])
        #expect(split.all.map(\.id) == ["a", "b", "d", "c", "e"])
        #expect(!split.isEmpty && ReadSplit([]).isEmpty)
    }

    @Test func receiptsSplitNewestFirstInEachPart() throws {
        // The sample's invoices and receipts as the copy lists them, newest first: the unpaid invoice is new, the
        // refund, the hosting bill and the pinned train tickets have been read; the done receipt isn't listed.
        let sample = SampleData.bundled
        let listed = sample.threads
            .filter { [.invoice, .receipt].contains($0.category) && !$0.done && !$0.trashed && !$0.screened }
            .sorted { $0.lastMessageAt > $1.lastMessageAt }
        let split = ReadSplit(listed)
        #expect(split.new.map(\.id) == ["thr_6"])
        #expect(split.seen.map(\.id) == ["thr_17", "thr_18", "thr_10"])
    }

    @Test func theFeedsSampleHasNewAndSeenPosts() {
        let listed = SampleData.bundled.threads
            .filter { $0.category == .newsletter && !$0.done && !$0.trashed && !$0.screened }
            .sorted { $0.lastMessageAt > $1.lastMessageAt }
        let split = FeedShowing(listed).split(listed)
        #expect(split.new.map(\.id) == ["thr_8", "thr_4"])
        #expect(split.seen.map(\.id) == ["thr_29", "thr_30", "thr_31"])
        #expect(split.showsMarker)
    }

    @Test func aShowingPlacesTheUnreadAboveTheMarkerAndTheReadUnder() {
        let split = FeedShowing(listed).split(listed)
        #expect(split.new.map(\.id) == ["a", "b", "d"])
        #expect(split.seen.map(\.id) == ["c", "e"])
        #expect(split.posts.map(\.id) == ["a", "b", "d", "c", "e"])
        #expect(split.showsMarker && split.waiting == 0)
        // Only these may be marked read by scrolling (`FeedSeen.markable`).
        #expect(FeedShowing(listed).newIDs == ["a", "b", "d"])
        // As the list stands, with no showing to keep, the same.
        #expect(FeedSplit(live: listed) == split)
    }

    @Test func theMarkerIsOnTopWhenNothingIsNewAndGoneWhenNothingIsSeen() {
        let read = listed.map { thread($0.id, unread: false) }
        let allSeen = FeedShowing(read).split(read)
        #expect(allSeen.new.isEmpty && allSeen.showsMarker)
        let unread = listed.map { thread($0.id, unread: true) }
        let nothingSeen = FeedShowing(unread).split(unread)
        #expect(nothingSeen.seen.isEmpty && !nothingSeen.showsMarker)
        // An empty feed: no marker, nothing to hold.
        #expect(!FeedShowing([]).split([]).showsMarker && FeedShowing([]).isEmpty)
    }

    @Test func aPostMarkedReadStaysAboveTheMarkerUntilTheNextShowing() {
        let showing = FeedShowing(listed)
        // Scrolled past: a and b read now.
        let later = marked(marked(listed, "a", unread: false), "b", unread: false)
        let held = showing.split(later)
        #expect(held.new.map(\.id) == ["a", "b", "d"])
        #expect(held.seen.map(\.id) == ["c", "e"])
        // As they are now: read.
        #expect(held.new.prefix(2).allSatisfy { !$0.unread })
        // The next showing puts them under the marker.
        let next = FeedShowing(later).split(later)
        #expect(next.new.map(\.id) == ["d"])
        #expect(next.seen.map(\.id) == ["a", "b", "c", "e"])
    }

    @Test func aPostMarkedUnreadStaysUnderTheMarkerUntilTheNextShowing() {
        let showing = FeedShowing(listed)
        let later = marked(listed, "e", unread: true)
        #expect(showing.split(later).seen.map(\.id) == ["c", "e"])
        #expect(FeedShowing(later).split(later).new.map(\.id) == ["a", "b", "d", "e"])
    }

    @Test func aPostWithANewMessageKeepsItsPlace() {
        let showing = FeedShowing(listed)
        // e has a new message: unread and the newest, so the list now gives it first.
        let later = [thread("e", unread: true, minutesAgo: -10)] + listed.filter { $0.id != "e" }
        let held = showing.split(later)
        #expect(held.posts.map(\.id) == ["a", "b", "d", "c", "e"])
        #expect(held.seen.last?.unread == true)
    }

    @Test func aPostThatLeavesTheListLeavesAtOnce() {
        let showing = FeedShowing(listed)
        let later = listed.filter { $0.id != "b" && $0.id != "c" }
        let held = showing.split(later)
        #expect(held.new.map(\.id) == ["a", "d"])
        #expect(held.seen.map(\.id) == ["e"])
    }

    @Test func aPostIsStillNewOnlyWhileItsUnreadStampIsUnchanged() {
        let stamps = ["a": 3, "b": 0]
        let showing = FeedShowing(listed) { stamps[$0] ?? 0 }
        #expect(showing.newStamps == ["a": 3, "b": 0, "d": 0])
        #expect(showing.stillNew("a", stamp: 3) && showing.stillNew("d", stamp: 0))
        // Read, or marked unread, since: the stamp moved on.
        #expect(!showing.stillNew("a", stamp: 4))
        // Seen when shown: never.
        #expect(!showing.stillNew("c", stamp: 0))
    }

    @Test func aListHoldingAThreadTwiceDoesntStopTheApp() {
        let twice = listed + [thread("a", unread: true, minutesAgo: 9)]
        let showing = FeedShowing(twice) { $0 == "a" ? 7 : 0 }
        #expect(showing.newStamps["a"] == 7)
    }

    @Test func onlyUnreadPostsThatComeAreCountedForTheCapsule() {
        let showing = FeedShowing(listed)
        // A read newsletter moved into the feed, back from a snooze: it waits too, uncounted.
        let later = [thread("r", unread: false, minutesAgo: -5)] + listed
        let held = showing.split(later)
        #expect(held.waiting == 0 && !held.posts.contains { $0.id == "r" })
        #expect(FeedShowing(later).split(later).seen.first?.id == "r")
    }

    @Test func postsThatComeMeanwhileWaitForTheNextShowing() {
        let showing = FeedShowing(listed)
        let later = [thread("z", unread: true, minutesAgo: -5)] + listed
        let held = showing.split(later)
        #expect(held.posts.map(\.id) == ["a", "b", "d", "c", "e"])
        #expect(held.waiting == 1)
        #expect(FeedShowing(later).split(later).new.map(\.id) == ["z", "a", "b", "d"])
    }
}
