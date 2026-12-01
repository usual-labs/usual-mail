import CoreGraphics
import Testing

@testable import UsualMailUI

/// The Mac's row swipes with two fingers on the trackpad (the owner's words of 2026-12-01: "also the swipe controls on
/// iphone should also be on mac. user can swipe with trackpad"): which gestures a row takes, how far it has gone, and
/// how fast it went, as `SwipeRow` reads a finger on the iPhone.
struct TrackpadSwipeTests {
    /// A gesture's events: `(phase, dx, dy, time)`, then its momentum's.
    private func run(
        _ events: [(TrackpadSwipeTracker.Phase, CGFloat, CGFloat, Double)], momentum: Int = 0
    ) -> [TrackpadSwipeTracker.Outcome] {
        var tracker = TrackpadSwipeTracker()
        var out = events.map { tracker.gesture($0.0, dx: $0.1, dy: $0.2, time: $0.3) }
        let last = events.last?.3 ?? 0
        for index in 0..<momentum {
            out.append(tracker.momentum(ending: index == momentum - 1, time: last + Double(index + 1) * 0.016))
        }
        return out
    }

    @Test func aSidewaysSwipeMovesTheRowAndItsEndSaysHowFarAndHowFast() {
        let out = run([
            (.began, 0, 0, 0), (.changed, 2, 0, 0.01), (.changed, 3, 1, 0.02), (.changed, 20, 1, 0.03),
            (.changed, 30, 0, 0.04), (.ended, 0, 0, 0.05),
        ])
        // Undecided until it has gone 4 points; then the row has it, from where the fingers are.
        #expect(Array(out.prefix(3)) == [.pass, .pass, .moved(5)])
        #expect(out[3] == .moved(25) && out[4] == .moved(55))
        guard case .ended(let translation, let velocity) = out[5] else {
            Issue.record("no end: \(out[5])")
            return
        }
        #expect(translation == 55)
        // 50 points in the last 0.03 seconds: a fast flick, as the iPhone measures one.
        #expect(velocity > 1_000)
    }

    @Test func anUpAndDownScrollIsTheListsAndNeverMovesTheRow() {
        let out = run(
            [
                (.began, 0, 0, 0), (.changed, 1, 6, 0.01), (.changed, 10, 2, 0.02), (.ended, 0, 0, 0.03),
            ], momentum: 3)
        #expect(out.allSatisfy { $0 == .pass })
    }

    @Test func anAlmostDiagonalOneIsTheLists() {
        // Sideways must be clearly more than up or down (1.2 times), as the iPhone's pan decides.
        #expect(run([(.began, 0, 0, 0), (.changed, 5, 4.5, 0.01)]) == [.pass, .pass])
        #expect(run([(.began, 0, 0, 0), (.changed, 5, 4, 0.01)]) == [.pass, .moved(5)])
    }

    @Test func fingersThatStopBeforeLiftingAreNoFlick() {
        let out = run([
            (.began, 0, 0, 0), (.changed, 40, 0, 0.02), (.changed, 0, 0, 0.2), (.changed, 0, 0, 0.3),
            (.ended, 0, 0, 0.31),
        ])
        guard case .ended(let translation, let velocity) = out.last else {
            Issue.record("no end")
            return
        }
        #expect(translation == 40 && velocity == 0)
    }

    @Test func aCancelledSwipeGoesBackAndDoesNothing() {
        let out = run([(.began, 0, 0, 0), (.changed, 60, 0, 0.02), (.cancelled, 0, 0, 0.03)])
        #expect(out.last == .ended(0, 0))
    }

    @Test func theMomentumAfterASwipeIsTheRowsSoTheListDoesntDrift() {
        let out = run([(.began, 0, 0, 0), (.changed, 60, 0, 0.02), (.ended, 0, 0, 0.03)], momentum: 3)
        #expect(Array(out.suffix(3)) == [.hold, .hold, .hold])
        // After it, a new gesture decides afresh.
        var tracker = TrackpadSwipeTracker()
        _ = tracker.gesture(.began, dx: 0, dy: 0, time: 0)
        _ = tracker.gesture(.changed, dx: 60, dy: 0, time: 0.02)
        _ = tracker.gesture(.ended, dx: 0, dy: 0, time: 0.03)
        _ = tracker.momentum(ending: false, time: 0.05)
        #expect(tracker.gesture(.began, dx: 0, dy: 0, time: 0.2) == .pass)
        #expect(tracker.gesture(.changed, dx: 0, dy: 8, time: 0.21) == .pass)
        #expect(tracker.momentum(ending: true, time: 0.3) == .pass)
    }

    @Test func aRowStillOutWhenANewGestureBeginsGoesBack() {
        var tracker = TrackpadSwipeTracker()
        _ = tracker.gesture(.began, dx: 0, dy: 0, time: 0)
        _ = tracker.gesture(.changed, dx: 60, dy: 0, time: 0.02)
        let first = tracker.abandon()
        let second = tracker.abandon()
        let after = tracker.gesture(.changed, dx: 10, dy: 0, time: 0.04)
        #expect(first && !second, "once")
        #expect(after == .pass)
    }

    @Test func eventsWithoutABeginningAreTheLists() {
        // A gesture that began before the row was under the pointer, or a mouse's wheel, which has no phases.
        var tracker = TrackpadSwipeTracker()
        #expect(tracker.gesture(.changed, dx: 30, dy: 0, time: 0) == .pass)
        #expect(tracker.gesture(.ended, dx: 0, dy: 0, time: 0.1) == .pass)
        #expect(tracker.gesture(.other, dx: 30, dy: 0, time: 0.2) == .pass)
    }

    @Test func theRowUnderThePointerIsTheInnermostOne() {
        // A notification group's row holds its older rows: the one under the pointer is the smallest that holds it.
        let group = CGRect(x: 0, y: 0, width: 400, height: 200)
        let older = CGRect(x: 0, y: 120, width: 400, height: 60)
        #expect(TrackpadSwipeTracker.innermost([group, older], containing: CGPoint(x: 10, y: 150)) == 1)
        #expect(TrackpadSwipeTracker.innermost([group, older], containing: CGPoint(x: 10, y: 50)) == 0)
        #expect(TrackpadSwipeTracker.innermost([group, older], containing: CGPoint(x: 10, y: 250)) == nil)
    }
}
