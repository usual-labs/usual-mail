import AppKit
import Foundation
import SwiftUI
import Testing
import UsualMailKit

@testable import UsualMailUI

/// What was marked read, call by call.
@MainActor
final class Marks {
    var calls: [[String]] = []
}

/// Waits until `condition` holds, for at most `seconds`: the other suites keep the main actor busy, so a fixed wait
/// could end before the marking's timers have run.
@MainActor
func waitFor(seconds: Double = 10, _ condition: () -> Bool) async throws {
    let clock = ContinuousClock()
    let deadline = clock.now + .seconds(seconds)
    while !condition() && clock.now < deadline {
        try await Task.sleep(for: .milliseconds(50))
    }
}

/// The Feed's new and seen posts as the window keeps them (`FeedSeen`, the owner's words of 2026-11-29, the
/// coordinator's rules after the review of the same day): the showing holding every post in its place until the feed is
/// shown afresh, from its top; and the posts the person scrolls through marked read, silently, together, only those new
/// when the feed was shown and not marked unread since, only once their mail is laid out, while the person looks.
@MainActor
struct FeedSeenTests {
    /// The sample's feed: thr_8 and thr_4 unread, thr_29, thr_30 and thr_31 read.
    private func feed(_ store: MailStore) -> [MailThread] {
        CategoryList(store.lists, tab: .reads, inbox: nil, now: store.now).threads
    }

    private func marked(_ threads: [MailThread], read ids: Set<String>, unread: Set<String> = []) -> [MailThread] {
        threads.map { thread in
            var thread = thread
            if ids.contains(thread.id) { thread.unread = false }
            if unread.contains(thread.id) { thread.unread = true }
            return thread
        }
    }

    /// A clock the test moves.
    private final class Clock {
        var now = Date(timeIntervalSince1970: 1_800_000_000)
        func advance(_ seconds: Double) { now = now.addingTimeInterval(seconds) }
    }

    /// A `FeedSeen` on screen and looked at, with the screen 800 points tall, marking into `marks`.
    private func watching(_ threads: [MailThread], marks: Marks, clock: Clock? = nil) -> FeedSeen {
        let seen = FeedSeen()
        if let clock { seen.clock = { clock.now } }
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

    @Test func theSamplesFeedShowsTheNewThenTheMarkerThenTheSeen() async throws {
        let store = try await MailStore.sample()
        let split = FeedSeen().split(feed(store))
        #expect(split.new.map(\.id) == ["thr_8", "thr_4"])
        #expect(split.seen.map(\.id) == ["thr_29", "thr_30", "thr_31"])
        #expect(split.showsMarker)
        #expect(FeedMarker.title == "You're all caught up" && FeedMarker.subtitle == "Posts you've already seen")
    }

    @Test func aPostMarkedReadKeepsItsPlaceUntilTheFeedIsShownAfreshFromItsTop() async throws {
        let store = try await MailStore.sample()
        let seen = FeedSeen()
        seen.show(feed(store))
        let later = marked(feed(store), read: ["thr_8"])
        #expect(seen.split(later).new.map(\.id) == ["thr_8", "thr_4"])
        // Coming back from a mail is the same showing: shown again, nothing moves.
        seen.show(later)
        #expect(seen.split(later).new.map(\.id) == ["thr_8", "thr_4"])
        // The tab chosen, another profile, a pull, the capsule: afresh, and to the top.
        let top = seen.toTop
        seen.newShowing()
        #expect(seen.toTop == top + 1)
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

    @Test func aPostsLinesUnderItsStuckHeaderArentOnScreen() async throws {
        let store = try await MailStore.sample()
        let seen = watching(feed(store), marks: Marks())
        seen.place("thr_8", frame(-600, 30))
        #expect(seen.place(of: "thr_8") == .endShown)
        // A 40-point header stuck at the top covers its last 30 points: scrolled past.
        seen.header(height: 40)
        #expect(seen.place(of: "thr_8") == .past)
        seen.place("thr_4", frame(10, 700))
        #expect(seen.place(of: "thr_4") == .endShown)
    }

    @Test func aPostTakenDownAsThePersonScrollsItOffTheTopCounts() async throws {
        // The review of 2026-12-05: a fast step takes a long post down before a frame past the top comes.
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = watching(feed(store), marks: marks, clock: clock)
        seen.place("thr_8", frame(100, 1_700))
        clock.advance(1)
        seen.scrolling(true)
        seen.place("thr_8", frame(-1_500, 60))
        clock.advance(0.05)
        seen.place("thr_8", nil)
        seen.scrolling(false)
        try await waitFor { !marks.calls.isEmpty }
        #expect(marks.calls.flatMap { $0 } == ["thr_8"])
        // One taken down off the bottom, or not by the person, doesn't.
        let others = Marks()
        let quiet = watching(feed(store), marks: others, clock: clock)
        quiet.place("thr_4", frame(100, 1_700))
        clock.advance(1)
        quiet.place("thr_4", frame(-1_500, 60))
        quiet.place("thr_4", nil)
        quiet.scrolling(true)
        quiet.place("thr_8", frame(700, 2_300))
        quiet.place("thr_8", nil)
        quiet.scrolling(false)
        try await Task.sleep(for: FeedSeen.batch + .milliseconds(200))
        #expect(others.calls.isEmpty)
    }

    @Test func aTallPostTakenDownHalfReadDoesntCount() async throws {
        // The final review of 2026-12-05: its top above, but most of it still below the top when the list took it
        // down (a jump past it), so its end was never near the top.
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = watching(feed(store), marks: marks, clock: clock)
        seen.place("thr_8", frame(100, 4_000))
        clock.advance(1)
        seen.scrolling(true)
        seen.place("thr_8", frame(-1_000, 2_900))
        clock.advance(0.05)
        seen.place("thr_8", nil)
        seen.scrolling(false)
        try await Task.sleep(for: FeedSeen.batch + .milliseconds(200))
        #expect(marks.calls.isEmpty)
        // Its end within reach of the top when taken down: scrolled past.
        let near = watching(feed(store), marks: marks, clock: clock)
        near.place("thr_8", frame(100, 4_000))
        clock.advance(1)
        near.scrolling(true)
        near.place("thr_8", frame(-3_800, FeedSeen.takenDownReach - 1))
        clock.advance(0.05)
        near.place("thr_8", nil)
        near.scrolling(false)
        try await waitFor { !marks.calls.isEmpty }
        #expect(marks.calls.flatMap { $0 } == ["thr_8"])
    }

    @Test func postsTheNewOnesScrolledPastAreMarkedTogether() async throws {
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = watching(feed(store), marks: marks, clock: clock)
        seen.scrolling(true)
        seen.place("thr_8", frame(0, 300))
        seen.place("thr_4", frame(400, 700))
        seen.place("thr_29", frame(760, 1400))
        clock.advance(0.5)
        // Scrolled on: thr_8 and thr_4 off the top, thr_29, already read when shown, too.
        seen.place("thr_8", frame(-1500, -1200))
        seen.place("thr_4", frame(-1100, -800))
        seen.place("thr_29", frame(-700, -60))
        #expect(marks.calls.isEmpty)
        // Waiting a moment for others; looking away marks them at once.
        seen.inFront(false)
        await settle()
        #expect(marks.calls == [["thr_8", "thr_4"]])
    }

    /// A `FeedSeen` on the sample store's stamps, looked at and scrolled once, marking into `marks` through the store.
    private func onStore(_ store: MailStore, marks: Marks, clock: Clock) -> FeedSeen {
        let seen = watching(feed(store), marks: marks, clock: clock)
        seen.stamp = { store.unreadStamp(of: $0) }
        // Noted once the store has it, so a test acting next acts after it.
        seen.mark = { ids in
            await store.markRead(opening: ids)
            marks.calls.append(ids)
        }
        seen.newShowing()
        seen.show(feed(store))
        seen.scrolling(true)
        return seen
    }

    @Test func aPostReadOrMarkedUnreadSinceTheShowingIsNeverMarkedByTheScroll() async throws {
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = onStore(store, marks: marks, clock: clock)
        #expect(seen.markable("thr_8") && seen.markable("thr_4") && !seen.markable("thr_29"))
        // thr_4 opened (read), then Mark as unread from its menu; thr_29, seen and under the marker, marked unread.
        await store.markRead(opening: ["thr_4"])
        await store.perform(.unread, on: ["thr_4"])
        await store.perform(.unread, on: ["thr_29"])
        #expect(!seen.markable("thr_4") && !seen.markable("thr_29") && seen.markable("thr_8"))
        seen.place("thr_4", frame(0, 300))
        seen.place("thr_29", frame(400, 1200))
        clock.advance(0.5)
        seen.place("thr_4", frame(-900, -100))
        seen.place("thr_29", frame(-900, -100))
        seen.inFront(false)
        await settle()
        #expect(marks.calls.isEmpty)
        // Shown afresh, they may be marked again.
        seen.newShowing()
        seen.show(feed(store))
        #expect(seen.markable("thr_4"))
    }

    @Test func aPostReadAndUnreadWhileTheFeedWasAwayIsNeverMarked() async throws {
        // The review's case: the feed scrolled once, then search opened over it (the feed leaves); there thr_8 is
        // opened and marked unread, or another device reads it and marks it unread; then search closes.
        for elsewhere in [false, true] {
            let store = try await MailStore.sample()
            let marks = Marks()
            let clock = Clock()
            let seen = onStore(store, marks: marks, clock: clock)
            seen.scrolling(false)
            seen.place("thr_8", nil)
            seen.appeared(false)
            if elsewhere {
                var thread = try #require(feed(store).first { $0.id == "thr_8" })
                thread.version += 1
                thread.unread = false
                await store.receive(.threadChanged(thread))
                thread.version += 1
                thread.unread = true
                await store.receive(.threadChanged(thread))
            } else {
                await store.markRead(opening: ["thr_8"])
                await store.perform(.unread, on: ["thr_8"])
            }
            #expect(try #require(feed(store).first { $0.id == "thr_8" }).unread)
            // Search closed: the same showing, the feed back.
            seen.appeared(true)
            seen.show(feed(store))
            #expect(!seen.markable("thr_8"))
            seen.place("thr_8", frame(0, 300))
            seen.scrolling(true)
            clock.advance(0.5)
            seen.place("thr_8", frame(-900, -100))
            clock.advance(2)
            seen.inFront(false)
            await settle()
            #expect(marks.calls.isEmpty, "elsewhere: \(elsewhere)")
        }
    }

    @Test func aPostTheFeedMarkedAndThePersonMarkedUnreadStaysUnread() async throws {
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = onStore(store, marks: marks, clock: clock)
        seen.place("thr_8", frame(0, 300))
        clock.advance(0.5)
        seen.place("thr_8", frame(-900, -100))
        seen.inFront(false)
        try await waitFor { !marks.calls.isEmpty }
        #expect(marks.calls == [["thr_8"]])
        // Then Mark as unread from its menu.
        await store.perform(.unread, on: ["thr_8"])
        #expect(!seen.markable("thr_8"))
    }

    @Test func aShowingTakenWhenTheOldOneEmptiedWaitsForAScroll() async throws {
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = watching(feed(store), marks: marks, clock: clock)
        seen.scrolling(true)
        seen.scrolling(false)
        // Every post the showing held left; one newsletter came meanwhile, shown as the list now stands.
        var came = try #require(feed(store).first { $0.id == "thr_29" })
        came.id = "thr_came"
        came.unread = true
        for id in feed(store).map(\.id) { seen.place(id, nil) }
        seen.show([came])
        #expect(seen.split([came]).new.map(\.id) == ["thr_came"])
        seen.place("thr_came", frame(0, 300))
        clock.advance(5)
        seen.place("thr_came", frame(0, 300.5))
        seen.inFront(false)
        await settle()
        #expect(marks.calls.isEmpty)
    }

    @Test func comingBackAfterFiveMinutesLeavesAFeedThePersonIsScrolling() async throws {
        let store = try await MailStore.sample()
        let seen = FeedSeen()
        seen.show(feed(store))
        let showing = seen.showing
        // Back, and scrolling the feed before the refresh has come: no jump to the top; the capsule says what came.
        let resplit = await seen.cameBack(after: FeedSeen.resplitAfter) {
            seen.scrolling(true)
            seen.scrolling(false)
            return true
        }
        #expect(!resplit && seen.showing == showing && seen.toTop == 0)
    }

    @Test func comingBackAfterFiveMinutesLeavesTheFeedWhenTheRefreshStalls() async throws {
        let store = try await MailStore.sample()
        let seen = FeedSeen()
        seen.show(feed(store))
        let showing = seen.showing
        // The refresh didn't end within its 30 seconds: no re-split minutes later; the capsule says what comes.
        let resplit = await seen.cameBack(after: FeedSeen.resplitAfter) { false }
        #expect(!resplit && seen.showing == showing && seen.toTop == 0)
    }

    @Test func aPostDoneReadUnreadAndBackWhileTheFeedWasAwayIsNeverMarked() async throws {
        // The re-check's case: thr_8 swiped to Done; in search opened (read), marked unread, moved back to the inbox;
        // search closed: the same showing. By the server's events, as another device's changes come too.
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = onStore(store, marks: marks, clock: clock)
        seen.scrolling(false)
        seen.place("thr_8", nil)
        seen.appeared(false)
        var thread = try #require(feed(store).first { $0.id == "thr_8" })
        for change in [
            { (t: inout MailThread) in t.done = true }, { $0.unread = false }, { $0.unread = true },
            { $0.done = false },
        ] {
            change(&thread)
            thread.version += 1
            await store.receive(.threadChanged(thread))
        }
        #expect(try #require(feed(store).first { $0.id == "thr_8" }).unread)
        seen.appeared(true)
        seen.show(feed(store))
        #expect(!seen.markable("thr_8") && seen.markable("thr_4"))
        seen.place("thr_8", frame(0, 300))
        seen.scrolling(true)
        clock.advance(0.5)
        seen.place("thr_8", frame(-900, -100))
        seen.inFront(false)
        await settle()
        #expect(marks.calls.isEmpty)
    }

    @Test func aPostSnoozedReadUnreadAndBackIsNeverMarked() async throws {
        // Snoozed, it leaves the Feed but not the lists (Snoozed holds it): its read and unread there are seen.
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = onStore(store, marks: marks, clock: clock)
        var thread = try #require(feed(store).first { $0.id == "thr_8" })
        for change in [
            { (t: inout MailThread) in t.comeBackAt = store.now.addingTimeInterval(3600) }, { $0.unread = false },
            { $0.unread = true }, { $0.comeBackAt = nil },
        ] {
            change(&thread)
            thread.version += 1
            await store.receive(.threadChanged(thread))
        }
        #expect(feed(store).contains { $0.id == "thr_8" })
        seen.show(feed(store))
        #expect(!seen.markable("thr_8"))
    }

    @Test func whileTheCopyMayBeBehindMarksWaitAndAreCheckedWhenItIsLevel() async throws {
        // The post-release review's case: back from the background, thr_8 still new in the showing on screen; on the
        // Mac it was opened and marked unread meanwhile. A flick past it before the return's refresh has come: held.
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = onStore(store, marks: marks, clock: clock)
        seen.mark = { ids in marks.calls.append(ids) }
        seen.hold(true)
        seen.place("thr_8", frame(0, 300))
        seen.place("thr_4", frame(400, 700))
        clock.advance(0.5)
        seen.place("thr_8", frame(-1500, -1200))
        seen.place("thr_4", frame(-1100, -800))
        try await Task.sleep(for: FeedSeen.batch + .milliseconds(300))
        seen.inFront(false)
        await settle()
        #expect(marks.calls.isEmpty)
        // The refresh brings the Mac's read and unread of thr_8: its stamp moves. Level again: only thr_4 goes.
        var thread = try #require(feed(store).first { $0.id == "thr_8" })
        thread.version += 1
        thread.unread = false
        await store.receive(.threadChanged(thread))
        thread.version += 1
        thread.unread = true
        await store.receive(.threadChanged(thread))
        seen.hold(false)
        await settle()
        #expect(marks.calls == [["thr_4"]])
    }

    @Test func heldMarksAreDroppedByANewShowing() async throws {
        // On the safe side (the review of 0.1.9): what counted while held belongs to its showing. The feed shown
        // afresh meanwhile (another profile, the tab chosen again, the five-minute return) starts over, and the person
        // scrolls past those posts again before they are marked.
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = onStore(store, marks: marks, clock: clock)
        seen.mark = { ids in marks.calls.append(ids) }
        seen.hold(true)
        seen.place("thr_8", frame(0, 300))
        seen.place("thr_4", frame(400, 700))
        clock.advance(0.5)
        seen.place("thr_8", frame(-1500, -1200))
        seen.place("thr_4", frame(-1100, -800))
        try await Task.sleep(for: FeedSeen.batch + .milliseconds(300))
        seen.newShowing()
        seen.show(feed(store))
        seen.hold(false)
        await settle()
        #expect(marks.calls.isEmpty)
    }

    @Test func aMarkWaitingInTheBatchIsDroppedWhenThePostChanges() async throws {
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = onStore(store, marks: marks, clock: clock)
        // What is sent, noted at once.
        seen.mark = { ids in marks.calls.append(ids) }
        seen.place("thr_8", frame(0, 300))
        clock.advance(0.5)
        // Counted: waiting its moment for others to join.
        seen.place("thr_8", frame(-900, -100))
        // Meanwhile opened elsewhere and marked unread: its stamp moved.
        var thread = try #require(feed(store).first { $0.id == "thr_8" })
        thread.version += 1
        thread.unread = false
        await store.receive(.threadChanged(thread))
        thread.version += 1
        thread.unread = true
        await store.receive(.threadChanged(thread))
        seen.inFront(false)
        await settle()
        #expect(marks.calls.isEmpty)
    }

    @Test func shownAfreshTheFeedForgetsItsKeptPlace() async throws {
        let store = try await MailStore.sample()
        let seen = FeedSeen()
        var forgot = 0
        seen.forgetPlace = { forgot += 1 }
        seen.show(feed(store))
        seen.newShowing()
        #expect(forgot == 1 && seen.toTop == 1 && seen.appliedTop == 0)
    }

    @Test func theMarksGoAfterAMomentOnTheirOwn() async throws {
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = watching(feed(store), marks: marks, clock: clock)
        seen.scrolling(true)
        seen.place("thr_8", frame(0, 300))
        clock.advance(0.5)
        seen.place("thr_8", frame(-900, -100))
        await settle()
        #expect(marks.calls.isEmpty)
        try await waitFor { !marks.calls.isEmpty }
        #expect(marks.calls == [["thr_8"]])
    }

    @Test func aPostReadInPlaceIsMarkedOnlyOnceThePersonScrolls() async throws {
        let store = try await MailStore.sample()
        let marks = Marks()
        // The device's clock: a short post whole on screen as the feed opens, a long one only partly.
        let seen = watching(feed(store), marks: marks)
        seen.place("thr_8", frame(0, 300))
        seen.place("thr_4", frame(400, 1600))
        // Looked at well over a second without a scroll: a feed that fits marks nothing by being looked at.
        try await Task.sleep(for: .seconds(FeedSeenWatch.dwell) + FeedSeen.batch + .milliseconds(300))
        #expect(marks.calls.isEmpty)
        // The first scroll: the short post, read in place by then, counts.
        seen.scrolling(true)
        try await waitFor { !marks.calls.isEmpty }
        #expect(marks.calls == [["thr_8"]])
    }

    @Test func postsMovedOffTheTopByLayoutAreNotMarked() async throws {
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = watching(feed(store), marks: marks, clock: clock)
        // The person scrolled earlier, and the scroll has ended.
        seen.scrolling(true)
        seen.scrolling(false)
        seen.place("thr_8", frame(0, 900))
        seen.place("thr_4", frame(950, 1600))
        clock.advance(2)
        // Posts above left, a page measured again, the Mac's window widened: both pushed off the top.
        seen.place("thr_8", frame(-1800, -900))
        seen.place("thr_4", frame(-850, -200))
        seen.inFront(false)
        await settle()
        #expect(marks.calls.isEmpty)
    }

    @Test func afterAnotherProfileNothingCountsUntilTheNextScroll() async throws {
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = watching(feed(store), marks: marks, clock: clock)
        seen.scrolling(true)
        seen.scrolling(false)
        // Another profile: shown afresh.
        seen.newShowing()
        seen.show(feed(store))
        seen.place("thr_8", frame(0, 300))
        clock.advance(0.5)
        seen.place("thr_8", frame(-900, -100))
        clock.advance(5)
        seen.place("thr_4", frame(0, 300))
        clock.advance(5)
        seen.inFront(false)
        await settle()
        #expect(marks.calls.isEmpty)
    }

    @Test func nothingIsMarkedBeforeItsMailIsLaidOutNorWhileNobodyLooks() async throws {
        let store = try await MailStore.sample()
        let marks = Marks()
        let clock = Clock()
        let seen = watching(feed(store), marks: marks, clock: clock)
        seen.scrolling(true)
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
        seen.scrolling(true)
        seen.place("thr_8", frame(0, 300))
        clock.advance(0.5)
        seen.place("thr_8", frame(-900, -100))
        seen.inFront(false)
        await settle()
        #expect(marks.calls == [["thr_8"]])
    }

    @Test func comingBackAfterFiveMinutesShowsTheFeedAfreshOnceTheRefreshHasCome() async throws {
        let store = try await MailStore.sample()
        let before = feed(store)
        var arrived = before[0]
        arrived.id = "thr_came"
        arrived.lastMessageAt = arrived.lastMessageAt.addingTimeInterval(600)
        let after = [arrived] + before
        let seen = FeedSeen()
        seen.show(before)
        let top = seen.toTop
        var refreshed = false
        // While the refresh runs the feed on screen still lists what it had, and shows it.
        await seen.cameBack(after: FeedSeen.resplitAfter) {
            seen.show(before)
            refreshed = true
            return true
        }
        #expect(refreshed && seen.toTop == top + 1)
        // The list the refresh brought: what came is new, not waiting.
        seen.show(after)
        #expect(seen.split(after).waiting == 0)
        #expect(seen.split(after).new.map(\.id) == ["thr_came", "thr_8", "thr_4"])
    }

    @Test func aShortTripAwayRefreshesButLeavesTheFeedAsItWas() async throws {
        let store = try await MailStore.sample()
        let seen = FeedSeen()
        seen.show(feed(store))
        let showing = seen.showing
        var refreshed = false
        await seen.cameBack(after: FeedSeen.resplitAfter - 1) {
            refreshed = true
            return true
        }
        #expect(refreshed && seen.showing == showing && seen.toTop == 0)
        #expect(FeedSeen.resplitAfter == 300)
    }

    @Test func goingAwayIsTheBackgroundOrTheWindowNotInFrontNotInactive() {
        var away = FeedSeen.Away()
        let start = Date(timeIntervalSince1970: 1_800_000_000)
        // Control Center, the notification shade, Face ID: inactive only, never gone.
        #expect(away.back(at: start) == nil)
        away.left(at: start)
        // Going again keeps the first time.
        away.left(at: start.addingTimeInterval(10))
        #expect(away.back(at: start.addingTimeInterval(30)) == 30)
        #expect(away.back(at: start.addingTimeInterval(40)) == nil)
    }

    @Test func postsThatCameAreCountedForTheCapsuleAndShownByIt() async throws {
        let store = try await MailStore.sample()
        let seen = FeedSeen()
        seen.show(feed(store))
        var came = feed(store)[0]
        came.id = "thr_came"
        let later = [came] + feed(store)
        seen.show(later)
        #expect(seen.split(later).waiting == 1)
        #expect(FeedWords.newPosts(1) == "1 new post" && FeedWords.newPosts(3) == "3 new posts")
        // Pressing it: afresh, from the top.
        let top = seen.toTop
        seen.newShowing()
        seen.show(later)
        #expect(seen.toTop == top + 1 && seen.split(later).waiting == 0)
        #expect(seen.split(later).new.first?.id == "thr_came")
    }

    @Test func aPostIsReadyOnlyWithItsCurrentMessageLaidOut() async throws {
        let sample = SampleData.bundled
        let detail = try #require(sample.detail(threadId: "thr_8"))
        let message = try #require(FeedWords.shown(in: detail))
        #expect(message.html?.isEmpty == false)
        typealias Ready = FeedPostReadiness
        #expect(Ready(state: .shown(detail), current: true, laidOut: message.id).isReady)
        // Not measured yet, or measured for the message before.
        #expect(!Ready(state: .shown(detail), current: true, laidOut: nil).isReady)
        #expect(!Ready(state: .shown(detail), current: true, laidOut: "msg_before").isReady)
        // A new message on its way: the post still shows the one before.
        #expect(!Ready(state: .shown(detail), current: false, laidOut: message.id).isReady)
        // A spinner, or a fetch that failed.
        #expect(!Ready(state: .loading, current: false, laidOut: nil).isReady)
        #expect(!Ready(state: .unavailable, current: false, laidOut: nil).isReady)
        // A text message needs no measuring.
        var text = detail
        text.messages = text.messages.map {
            var m = $0; m.html = nil; return m
        }
        #expect(Ready(state: .shown(text), current: true, laidOut: nil).isReady)
    }

    @Test func aPostsKeptMessagesAreCurrentUntilTheThreadHasANewOne() async throws {
        let sample = SampleData.bundled
        let detail = try #require(sample.detail(threadId: "thr_8"))
        var thread = try #require(sample.threads.first { $0.id == "thr_8" })
        let posts = FeedPosts()
        await posts.load(thread) { _ in detail }
        #expect(posts.isCurrent(thread))
        thread.messageCount += 1
        thread.lastMessageAt = thread.lastMessageAt.addingTimeInterval(60)
        #expect(!posts.isCurrent(thread))
    }

    @Test func thePersonLooksOnlyWithTheAppInFrontAndNoMailOverTheFeed() {
        // The Mac: the window the key one of the app in front.
        #expect(FeedView.looking(scenePhase: .active, appearsActive: true, covered: false))
        #expect(!FeedView.looking(scenePhase: .active, appearsActive: false, covered: false))
        #expect(!FeedView.looking(scenePhase: .background, appearsActive: true, covered: false))
        // The iPhone: the scene active.
        #expect(FeedView.looking(scenePhase: .active, appearsActive: nil, covered: false))
        #expect(!FeedView.looking(scenePhase: .inactive, appearsActive: nil, covered: false))
        #expect(!FeedView.looking(scenePhase: .background, appearsActive: nil, covered: false))
        // A mail open over the feed.
        #expect(!FeedView.looking(scenePhase: .active, appearsActive: nil, covered: true))
        #expect(!FeedView.looking(scenePhase: .active, appearsActive: true, covered: true))
        // Only the person's own scroll.
        #expect(FeedView.isPersonsScroll(.interacting) && FeedView.isPersonsScroll(.decelerating))
        #expect(!FeedView.isPersonsScroll(.animating) && !FeedView.isPersonsScroll(.idle))
        #expect(!FeedView.isPersonsScroll(.tracking))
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
