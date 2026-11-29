import Foundation
import Testing

@testable import UsualMailKit

/// When a Feed post counts as seen while the person scrolls through it (the owner's words of 2026-11-29; the
/// coordinator's rules after the review of the same day): its end on screen for a second once the person has scrolled,
/// or scrolled off the top by the person's own scroll; only while they look at the feed; once a showing.
struct FeedSeenWatchTests {
    private static let start = Date(timeIntervalSince1970: 1_800_000_000)

    private func at(_ seconds: Double) -> Date {
        Self.start.addingTimeInterval(seconds)
    }

    /// A watch the person has started scrolling at 0.
    private func scrolled() -> FeedSeenWatch {
        var watch = FeedSeenWatch()
        _ = watch.scrolling(true, at: at(0))
        return watch
    }

    @Test func aPostsPlaceOnTheScreen() {
        let screen = 0.0...800.0
        typealias Place = FeedSeenWatch.Place
        #expect(Place(top: 900, end: 1500, visible: screen) == .ahead)
        #expect(Place(top: 800, end: 1500, visible: screen) == .ahead)
        #expect(Place(top: 500, end: 1500, visible: screen) == .partly)
        #expect(Place(top: -400, end: 1500, visible: screen) == .partly)
        #expect(Place(top: 200, end: 700, visible: screen) == .endShown)
        #expect(Place(top: -900, end: 10, visible: screen) == .endShown)
        #expect(Place(top: -900, end: 0, visible: screen) == .past)
        // Under a bar at the foot, the end isn't on screen yet.
        #expect(Place(top: 200, end: 760, visible: 0...720) == .partly)
    }

    @Test func aPostsEndShownForASecondCounts() {
        var watch = scrolled()
        #expect(watch.move("a", to: .endShown, at: at(0)).isEmpty)
        #expect(watch.nextDue == at(1))
        #expect(watch.tick(at: at(0.9)).isEmpty)
        #expect(watch.tick(at: at(1)) == ["a"])
        // Once.
        #expect(watch.tick(at: at(5)).isEmpty)
        #expect(watch.nextDue == nil)
    }

    @Test func nothingIsReadInPlaceBeforeThePersonScrolls() {
        var watch = FeedSeenWatch()
        // A feed that fits on the screen: looked at, never scrolled.
        _ = watch.move("a", to: .endShown, at: at(0))
        _ = watch.move("b", to: .endShown, at: at(0))
        #expect(watch.nextDue == nil)
        #expect(watch.tick(at: at(30)).isEmpty)
        // The first scroll: what has been read in place by then counts at once.
        #expect(watch.scrolling(true, at: at(31)) == ["a", "b"])
    }

    @Test func aShortPostOnScreenBeforeTheFirstScrollCountsOnceItsSecondHasPassed() {
        var watch = FeedSeenWatch()
        _ = watch.move("a", to: .endShown, at: at(0))
        // Scrolled at once: its second is still running.
        #expect(watch.scrolling(true, at: at(0.4)).isEmpty)
        #expect(watch.tick(at: at(1)) == ["a"])
    }

    @Test func theSecondStartsAgainWhenTheEndLeavesTheScreen() {
        var watch = scrolled()
        _ = watch.move("a", to: .endShown, at: at(0))
        // Scrolled back up, the end under the foot again.
        #expect(watch.move("a", to: .partly, at: at(0.6)).isEmpty)
        #expect(watch.move("a", to: .endShown, at: at(0.8)).isEmpty)
        #expect(watch.tick(at: at(1.5)).isEmpty)
        #expect(watch.tick(at: at(1.8)) == ["a"])
    }

    @Test func aPostThePersonScrollsOffTheTopCounts() {
        var watch = scrolled()
        _ = watch.move("a", to: .partly, at: at(0))
        // Long: its end never shown long enough, then past the top.
        _ = watch.move("a", to: .endShown, at: at(2))
        #expect(watch.move("a", to: .past, at: at(2.4)) == ["a"])
        // Read quickly from top to bottom, more than a glimpse, in the glide after the finger lifted.
        _ = watch.move("b", to: .partly, at: at(3))
        #expect(watch.move("b", to: .past, at: at(3.4)) == ["b"])
    }

    @Test func aPostMovedOffTheTopByLayoutDoesntCount() {
        var watch = scrolled()
        _ = watch.scrolling(false, at: at(0))
        _ = watch.move("a", to: .partly, at: at(0))
        _ = watch.move("b", to: .partly, at: at(0))
        // Posts above left (a rule, the AI, another device), a page measured again, another profile: the feed moved
        // with no scroll of the person's.
        #expect(watch.move("a", to: .past, at: at(2)).isEmpty)
        #expect(watch.move("b", to: .past, at: at(2)).isEmpty)
        #expect(watch.counted.isEmpty)
        // The person's scroll does count.
        _ = watch.move("c", to: .partly, at: at(3))
        _ = watch.scrolling(true, at: at(3.5))
        #expect(watch.move("c", to: .past, at: at(4)) == ["c"])
    }

    @Test func aPostTheFeedJumpsPastDoesntCount() {
        var watch = scrolled()
        // Laid out from the top for a moment, then the kept place far below, while a scroll is under way.
        _ = watch.move("a", to: .endShown, at: at(0))
        _ = watch.move("b", to: .partly, at: at(0))
        #expect(watch.move("a", to: .past, at: at(0.02)).isEmpty)
        #expect(watch.move("b", to: .past, at: at(0.02)).isEmpty)
        // Never on screen: from ahead straight to past.
        #expect(watch.move("c", to: .past, at: at(0.02)).isEmpty)
        #expect(watch.tick(at: at(5)).isEmpty)
    }

    @Test func aPostStillOnItsWayDoesntCount() {
        var watch = scrolled()
        // Its mail not shown yet: the feed says ahead, however long the spinner is on screen.
        #expect(watch.move("a", to: .ahead, at: at(0)).isEmpty)
        #expect(watch.tick(at: at(3)).isEmpty)
        // Its mail shown: the second starts then.
        _ = watch.move("a", to: .endShown, at: at(3))
        #expect(watch.tick(at: at(3.5)).isEmpty)
        #expect(watch.tick(at: at(4)) == ["a"])
    }

    @Test func nothingCountsWhileTheAppIsInTheBackground() {
        var watch = scrolled()
        _ = watch.move("a", to: .endShown, at: at(0))
        _ = watch.move("b", to: .partly, at: at(0))
        // Away after half a second.
        #expect(watch.look(false, at: at(0.5)).isEmpty)
        #expect(watch.nextDue == nil)
        #expect(watch.tick(at: at(10)).isEmpty)
        // Nothing scrolls past meanwhile either.
        #expect(watch.move("b", to: .past, at: at(11)).isEmpty)
        // Back in front: a's second starts again.
        #expect(watch.look(true, at: at(20)).isEmpty)
        #expect(watch.nextDue == at(21))
        #expect(watch.tick(at: at(20.9)).isEmpty)
        #expect(watch.tick(at: at(21)) == ["a"])
    }

    @Test func aWatchStartedInTheBackgroundCountsNothingUntilLookedAt() {
        var watch = FeedSeenWatch(looking: false)
        _ = watch.scrolling(true, at: at(0))
        _ = watch.move("a", to: .endShown, at: at(0))
        #expect(watch.tick(at: at(5)).isEmpty)
        _ = watch.look(true, at: at(6))
        #expect(watch.tick(at: at(7)) == ["a"])
    }

    @Test func aPostCountsOnceAShowingAndANewShowingWaitsForAScroll() {
        var watch = scrolled()
        _ = watch.move("a", to: .endShown, at: at(0))
        #expect(watch.tick(at: at(1)) == ["a"])
        // Marked unread from its menu while still on screen: not counted again this showing.
        _ = watch.move("a", to: .partly, at: at(2))
        _ = watch.move("a", to: .endShown, at: at(3))
        #expect(watch.tick(at: at(5)).isEmpty)
        #expect(watch.move("a", to: .past, at: at(6)).isEmpty)
        // The next showing (a pull, the capsule) while a scroll is still under way: nothing counts until the person
        // scrolls again, not even a post the new layout pushes off the top.
        watch.reset()
        #expect(watch.counted.isEmpty && !watch.scrolled && !watch.userScrolling)
        _ = watch.move("b", to: .partly, at: at(6.6))
        #expect(watch.move("b", to: .past, at: at(7)).isEmpty)
        _ = watch.move("a", to: .endShown, at: at(7))
        #expect(watch.tick(at: at(9)).isEmpty)
        #expect(watch.scrolling(true, at: at(10)) == ["a"])
    }
}
