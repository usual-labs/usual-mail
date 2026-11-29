import Foundation
import Testing

@testable import UsualMailKit

/// When a Feed post counts as seen while it is scrolled through (the owner's words of 2026-11-29; the coordinator's
/// rule): its end on screen for a second, or scrolled off the top after being on screen; only while the person looks at
/// the feed; once a showing.
struct FeedSeenWatchTests {
    private static let start = Date(timeIntervalSince1970: 1_800_000_000)

    private func at(_ seconds: Double) -> Date {
        Self.start.addingTimeInterval(seconds)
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
        var watch = FeedSeenWatch()
        #expect(watch.move("a", to: .endShown, at: at(0)).isEmpty)
        #expect(watch.nextDue == at(1))
        #expect(watch.tick(at: at(0.9)).isEmpty)
        #expect(watch.tick(at: at(1)) == ["a"])
        // Once.
        #expect(watch.tick(at: at(5)).isEmpty)
        #expect(watch.nextDue == nil)
    }

    @Test func aShortPostWholeOnScreenWhenTheFeedOpensCountsAfterTheSecond() {
        var watch = FeedSeenWatch()
        #expect(watch.move("a", to: .endShown, at: at(0)).isEmpty)
        #expect(watch.move("b", to: .endShown, at: at(0)).isEmpty)
        #expect(watch.move("c", to: .partly, at: at(0)).isEmpty)
        #expect(watch.tick(at: at(1.2)) == ["a", "b"])
    }

    @Test func theSecondStartsAgainWhenTheEndLeavesTheScreen() {
        var watch = FeedSeenWatch()
        _ = watch.move("a", to: .endShown, at: at(0))
        // Scrolled back up, the end under the foot again.
        #expect(watch.move("a", to: .partly, at: at(0.6)).isEmpty)
        #expect(watch.move("a", to: .endShown, at: at(0.8)).isEmpty)
        #expect(watch.tick(at: at(1.5)).isEmpty)
        #expect(watch.tick(at: at(1.8)) == ["a"])
    }

    @Test func aPostScrolledOffTheTopCounts() {
        var watch = FeedSeenWatch()
        _ = watch.move("a", to: .partly, at: at(0))
        // Long: its end never shown long enough, then past the top.
        _ = watch.move("a", to: .endShown, at: at(2))
        #expect(watch.move("a", to: .past, at: at(2.4)) == ["a"])
        // Read quickly from top to bottom, more than a glimpse.
        _ = watch.move("b", to: .partly, at: at(3))
        #expect(watch.move("b", to: .past, at: at(3.4)) == ["b"])
    }

    @Test func aPostTheFeedJumpsPastDoesntCount() {
        var watch = FeedSeenWatch()
        // Laid out from the top for a moment, then the kept place far below.
        _ = watch.move("a", to: .endShown, at: at(0))
        _ = watch.move("b", to: .partly, at: at(0))
        #expect(watch.move("a", to: .past, at: at(0.02)).isEmpty)
        #expect(watch.move("b", to: .past, at: at(0.02)).isEmpty)
        // Never on screen: from ahead straight to past.
        #expect(watch.move("c", to: .past, at: at(0.02)).isEmpty)
        #expect(watch.tick(at: at(5)).isEmpty)
    }

    @Test func aPostStillOnItsWayDoesntCount() {
        var watch = FeedSeenWatch()
        // Its mail not shown yet: the feed says ahead, however long the spinner is on screen.
        #expect(watch.move("a", to: .ahead, at: at(0)).isEmpty)
        #expect(watch.tick(at: at(3)).isEmpty)
        // Its mail shown: the second starts then.
        _ = watch.move("a", to: .endShown, at: at(3))
        #expect(watch.tick(at: at(3.5)).isEmpty)
        #expect(watch.tick(at: at(4)) == ["a"])
    }

    @Test func nothingCountsWhileTheAppIsInTheBackground() {
        var watch = FeedSeenWatch()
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
        _ = watch.move("a", to: .endShown, at: at(0))
        #expect(watch.tick(at: at(5)).isEmpty)
        _ = watch.look(true, at: at(6))
        #expect(watch.tick(at: at(7)) == ["a"])
    }

    @Test func aPostCountsOnceAShowingAndAgainAfterTheNext() {
        var watch = FeedSeenWatch()
        _ = watch.move("a", to: .endShown, at: at(0))
        #expect(watch.tick(at: at(1)) == ["a"])
        // Marked unread from its menu while still on screen: not marked read again this showing.
        _ = watch.move("a", to: .partly, at: at(2))
        _ = watch.move("a", to: .endShown, at: at(3))
        #expect(watch.tick(at: at(5)).isEmpty)
        #expect(watch.move("a", to: .past, at: at(6)).isEmpty)
        // The next showing.
        watch.reset()
        #expect(watch.counted.isEmpty)
        _ = watch.move("a", to: .endShown, at: at(7))
        #expect(watch.tick(at: at(8)) == ["a"])
    }
}
