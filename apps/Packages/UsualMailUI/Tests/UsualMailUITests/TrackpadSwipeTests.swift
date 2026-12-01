import CoreGraphics
import Testing

@testable import UsualMailUI

#if os(macOS)
    import AppKit
#endif

/// The Mac's row swipes with two fingers on the trackpad (the owner's words of 2026-12-01: "also the swipe controls on
/// iphone should also be on mac. user can swipe with trackpad"): which gestures a row takes, how far it has gone, how
/// fast it went, which row a gesture goes to, and what the list gets, as `SwipeRow` reads a finger on the iPhone. Sharper
/// after the review of 2026-12-01.
struct TrackpadSwipeTests {
    private typealias Phase = TrackpadSwipeTracker.Phase

    /// A gesture's events: `(phase, dx, dy, time)`, then its momentum's.
    private func run(_ events: [(Phase, CGFloat, CGFloat, Double)], momentum: Int = 0) -> [TrackpadSwipeTracker.Outcome]
    {
        var tracker = TrackpadSwipeTracker()
        var out = events.map { tracker.gesture($0.0, dx: $0.1, dy: $0.2, time: $0.3) }
        let last = events.last?.3 ?? 0
        for index in 0..<momentum {
            out.append(tracker.momentum(ending: index == momentum - 1, time: last + Double(index + 1) * 0.016))
        }
        return out
    }

    private func end(_ outcome: TrackpadSwipeTracker.Outcome?) -> (CGFloat, CGFloat)? {
        guard case .ended(let translation, let velocity) = outcome else { return nil }
        return (translation, velocity)
    }

    // MARK: The tracker

    @Test func aSidewaysSwipeMovesTheRowAndItsEndSaysHowFarAndHowFast() {
        let out = run([
            (.began, 0, 0, 0), (.changed, 4, 0, 0.01), (.changed, 7, 1, 0.02), (.changed, 20, 1, 0.03),
            (.changed, 30, 0, 0.04), (.ended, 0, 0, 0.05),
        ])
        // Undecided until it has gone 10 points; then the row has it, from where the fingers are.
        #expect(Array(out.prefix(5)) == [.pass, .pass, .moved(11), .moved(31), .moved(61)])
        let ended = end(out.last)
        #expect(ended?.0 == 61)
        #expect((ended?.1 ?? 0) > 1_000, "50 points in the last 0.03 seconds: a flick")
    }

    @Test func itDecidesAtTenPointsExactly() {
        #expect(run([(.began, 0, 0, 0), (.changed, 6, 0, 0.01), (.changed, 3.9, 0, 0.02)]).last == .pass)
        #expect(run([(.began, 0, 0, 0), (.changed, 6, 0, 0.01), (.changed, 4, 0, 0.02)]).last == .moved(10))
    }

    @Test func anUpAndDownScrollIsTheListsAndNeverMovesTheRow() {
        let out = run(
            [(.began, 0, 0, 0), (.changed, 1, 12, 0.01), (.changed, 10, 2, 0.02), (.ended, 0, 0, 0.03)], momentum: 3)
        #expect(out.allSatisfy { $0 == .pass })
    }

    @Test func anAlmostDiagonalOneIsTheLists() {
        // Sideways must be more than 1.2 times up or down, as the iPhone's pan decides: exactly 1.2 is the list's.
        #expect(run([(.began, 0, 0, 0), (.changed, 12, 10, 0.01)]).last == .pass)
        #expect(run([(.began, 0, 0, 0), (.changed, 12.1, 10, 0.01)]).last == .moved(12.1))
    }

    @Test func aRowsGestureThatTurnsUpOrDownNearItsPlaceGoesBackToTheList() {
        // More than twice as far up or down as sideways, while the row is within 20 points: the row lets go.
        let back = run([(.began, 0, 0, 0), (.changed, 12, 0, 0.01), (.changed, 0, 24, 0.02), (.changed, 0, 0.5, 0.03)])
        #expect(back.suffix(2) == [.moved(12), .released])
        // After it, the list's.
        var tracker = TrackpadSwipeTracker()
        for event in [(Phase.began, 0.0, 0.0), (.changed, 12, 0), (.changed, 0, 25)] {
            _ = tracker.gesture(event.0, dx: event.1, dy: event.2, time: 0)
        }
        let r1 = tracker.gesture(.changed, dx: 30, dy: 0, time: 0.1)
        #expect(r1 == .pass)
        // A row 20 points out stays the row's, however far up or down.
        #expect(run([(.began, 0, 0, 0), (.changed, 20, 0, 0.01), (.changed, 0, 50, 0.02)]).last == .moved(20))
        #expect(run([(.began, 0, 0, 0), (.changed, 19.5, 0, 0.01), (.changed, 0, 50, 0.02)]).last == .released)
    }

    @Test func aSwipeThatSwingsBackThroughItsPlaceKeepsTheRow() {
        // The re-check of 2026-12-01: 60 points right with a little drift each step, then back left through the row's
        // place. A finger on the iPhone keeps the row the whole way; so does this, as the row went far.
        var steps: [(Phase, CGFloat, CGFloat, Double)] = [(.began, 0, 0, 0)]
        for index in 0..<6 { steps.append((.changed, 10, 2, 0.01 * Double(index + 1))) }
        for index in 0..<7 { steps.append((.changed, -10, 2, 0.07 + 0.01 * Double(index))) }
        let out = run(steps)
        #expect(!out.contains(.released))
        #expect(Array(out.suffix(3)) == [.moved(10), .moved(0), .moved(-10)])
        // The move that decided counts as far as it went: 22 points out at once, then back to 5 and down 11.
        let decided = run([(.began, 0, 0, 0), (.changed, 22, 0, 0.01), (.changed, -17, 11, 0.02)])
        #expect(decided.last == .moved(5))
    }

    @Test func handingBackCountsTheUpAndDownOfTheDecidingTravel() {
        // 9 across and 4 down decides for the row; 15 more down makes 19, more than twice the 9 across: the list's.
        let out = run([(.began, 0, 0, 0), (.changed, 9, 4, 0.01), (.changed, 0, 15, 0.02)])
        #expect(out == [.pass, .moved(9), .released])
    }

    @Test func aSmallFastBrushIsNoFlick() {
        // Under 26 points the speed counts for nothing, so a brush can't mark seen or archive.
        let brush = end(
            run([(.began, 0, 0, 0), (.changed, 10, 0, 0.0), (.changed, 15, 0, 0.01), (.ended, 0, 0, 0.02)]).last)
        #expect(brush?.0 == 25 && brush?.1 == 0)
        let flick = end(
            run([(.began, 0, 0, 0), (.changed, 10, 0, 0.0), (.changed, 16, 0, 0.01), (.ended, 0, 0, 0.02)]).last)
        #expect(flick?.0 == 26 && (flick?.1 ?? 0) > 700)
    }

    @Test func itsSpeedIsReadOverTheLastTenthOfASecond() {
        // 0.05 to 0.12 seconds: 100 points in 0.07 seconds. Over 0.03 it would be 0; over a second, 1,250.
        let out = run([
            (.began, 0, 0, 0), (.changed, 10, 0, 0.0), (.changed, 50, 0, 0.05), (.changed, 100, 0, 0.10),
            (.ended, 0, 0, 0.12),
        ])
        let speed = end(out.last)?.1 ?? 0
        #expect(abs(speed - 1_428.57) < 1, "\(speed)")
    }

    @Test func theLastEventsDeltaCounts() {
        #expect(end(run([(.began, 0, 0, 0), (.changed, 40, 0, 0.01), (.ended, 5, 0, 0.02)]).last)?.0 == 45)
    }

    @Test func fingersThatStopBeforeLiftingAreNoFlick() {
        let out = run([
            (.began, 0, 0, 0), (.changed, 40, 0, 0.02), (.changed, 0, 0, 0.2), (.changed, 0, 0, 0.3),
            (.ended, 0, 0, 0.31),
        ])
        #expect(end(out.last).map { [$0.0, $0.1] } == [40, 0])
    }

    @Test func aMoveThenAPauseThenAMoveReadsOnlyTheLastMove() {
        let out = run([
            (.began, 0, 0, 0), (.changed, 40, 0, 0.02), (.changed, 0, 0, 0.5), (.changed, 30, 0, 0.55),
            (.ended, 0, 0, 0.56),
        ])
        let ended = end(out.last)
        #expect(ended?.0 == 70)
        // 30 points from 0.5 to 0.56 seconds: 500 a second, not 70 over the half second.
        #expect(abs((ended?.1 ?? 0) - 500) < 1)
    }

    @Test func aCancelledSwipeGoesBackAndItsMomentumIsStillTheRows() {
        var tracker = TrackpadSwipeTracker()
        _ = tracker.gesture(.began, dx: 0, dy: 0, time: 0)
        _ = tracker.gesture(.changed, dx: 60, dy: 0, time: 0.02)
        let r2 = tracker.gesture(.cancelled, dx: 0, dy: 0, time: 0.03)
        #expect(r2 == .ended(0, 0))
        let r3 = tracker.momentum(ending: false, time: 0.05)
        #expect(r3 == .hold)
    }

    @Test func aStationaryEventDuringASwipeIsTheRows() {
        var tracker = TrackpadSwipeTracker()
        _ = tracker.gesture(.began, dx: 0, dy: 0, time: 0)
        _ = tracker.gesture(.changed, dx: 60, dy: 0, time: 0.02)
        let r4 = tracker.gesture(.other, dx: 0, dy: 0, time: 0.03)
        #expect(r4 == .hold)
    }

    @Test func anEndOrCancelWhileCoastingIsTheRows() {
        var tracker = TrackpadSwipeTracker()
        _ = tracker.gesture(.began, dx: 0, dy: 0, time: 0)
        _ = tracker.gesture(.changed, dx: 60, dy: 0, time: 0.02)
        _ = tracker.gesture(.ended, dx: 0, dy: 0, time: 0.03)
        let r5 = tracker.gesture(.ended, dx: 0, dy: 0, time: 0.04)
        #expect(r5 == .hold)
        let r6 = tracker.gesture(.cancelled, dx: 0, dy: 0, time: 0.05)
        #expect(r6 == .hold)
    }

    @Test func theMomentumAfterASwipeIsTheRowsUntilItEnds() {
        let out = run([(.began, 0, 0, 0), (.changed, 60, 0, 0.02), (.ended, 0, 0, 0.03)], momentum: 3)
        #expect(Array(out.suffix(3)) == [.hold, .hold, .hold])
        var tracker = TrackpadSwipeTracker()
        _ = tracker.gesture(.began, dx: 0, dy: 0, time: 0)
        _ = tracker.gesture(.changed, dx: 60, dy: 0, time: 0.02)
        _ = tracker.gesture(.ended, dx: 0, dy: 0, time: 0.03)
        _ = tracker.momentum(ending: true, time: 0.05)
        let r7 = tracker.momentum(ending: false, time: 0.06)
        #expect(r7 == .pass, "its end let go")
        // After it, a new gesture decides afresh.
        let r8 = tracker.gesture(.began, dx: 0, dy: 0, time: 0.2)
        #expect(r8 == .pass)
        let r9 = tracker.gesture(.changed, dx: 0, dy: 12, time: 0.21)
        #expect(r9 == .pass)
    }

    @Test func eventsWithoutABeginningAreTheLists() {
        // A gesture that began before the row was under the pointer.
        var tracker = TrackpadSwipeTracker()
        let r10 = tracker.gesture(.changed, dx: 30, dy: 0, time: 0)
        #expect(r10 == .pass)
        let r11 = tracker.gesture(.ended, dx: 0, dy: 0, time: 0.1)
        #expect(r11 == .pass)
        let r12 = tracker.gesture(.other, dx: 30, dy: 0, time: 0.2)
        #expect(r12 == .pass)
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

    @Test func theRowUnderThePointerIsTheSmallestThatHoldsIt() {
        // Rows don't hold rows today; should one ever, the inner one is the one under the pointer.
        let outer = CGRect(x: 0, y: 0, width: 400, height: 200)
        let inner = CGRect(x: 0, y: 120, width: 400, height: 60)
        #expect(TrackpadSwipeTracker.innermost([outer, inner], containing: CGPoint(x: 10, y: 150)) == 1)
        #expect(TrackpadSwipeTracker.innermost([outer, inner], containing: CGPoint(x: 10, y: 50)) == 0)
        #expect(TrackpadSwipeTracker.innermost([outer, inner], containing: CGPoint(x: 10, y: 250)) == nil)
    }

    @Test func aShieldOverTheListKeepsTheGestureFromTheRowBeneath() {
        // The undo strip at the card's foot, in SwiftUI's space (from the top) of a content view 900 tall.
        let strip = CGRect(x: 400, y: 800, width: 300, height: 44)
        // AppKit's points come from the window's foot: 900 - 820 = 80 up is inside the strip.
        #expect(TrackpadSwipeTracker.shielded(CGPoint(x: 500, y: 80), by: [strip], contentHeight: 900))
        #expect(!TrackpadSwipeTracker.shielded(CGPoint(x: 500, y: 300), by: [strip], contentHeight: 900))
        #expect(!TrackpadSwipeTracker.shielded(CGPoint(x: 500, y: 80), by: [], contentHeight: 900))
    }

    @Test func theRowFollowsTheFingersWithNaturalScrollingOrWithout() {
        #expect(TrackpadSwipeTracker.fingers(deltaX: 5, inverted: true) == 5)
        #expect(TrackpadSwipeTracker.fingers(deltaX: 5, inverted: false) == -5)
    }

    // MARK: Which row a gesture goes to

    private final class Row {}

    private func scroll(
        _ phase: Phase, dx: CGFloat = 0, dy: CGFloat = 0, momentum: TrackpadScroll.Momentum = .none,
        precise: Bool = true, time: Double = 0
    ) -> TrackpadScroll {
        TrackpadScroll(phase: phase, momentum: momentum, precise: precise, dx: dx, dy: dy, time: time)
    }

    private func calls(_ routed: TrackpadRouting<Row>.Routed) -> [TrackpadRouting<Row>.Call] {
        routed.calls.map(\.call)
    }

    @Test func aMousesWheelIsNeverARowsAndNeverAsksForOne() {
        var routing = TrackpadRouting<Row>()
        var asked = 0
        let routed = routing.route(scroll(.began, dx: 30, precise: false)) {
            asked += 1
            return Row()
        }
        #expect(routed.passes && routed.calls.isEmpty && asked == 0)
    }

    @Test func theRowUnderTheBeginningIsAskedForOnceAndToldWhereItIs() {
        var routing = TrackpadRouting<Row>()
        let row = Row()
        var asked = 0
        let rowAt = { () -> Row? in
            asked += 1
            return row
        }
        let r13 = routing.route(scroll(.began), rowAt: rowAt)
        #expect(r13.passes)
        let moved = routing.route(scroll(.changed, dx: 30, time: 0.01), rowAt: rowAt)
        #expect(!moved.passes && calls(moved) == [.changed(30)] && moved.calls.first?.row === row)
        let ended = routing.route(scroll(.ended, time: 0.02), rowAt: rowAt)
        #expect(!ended.passes && calls(ended) == [.ended(30, 0)])
        #expect(asked == 1)
        // Its momentum is the row's: the list gets it with nothing in it.
        let r14 = routing.route(scroll(.other, momentum: .moving, time: 0.03), rowAt: rowAt)
        #expect(!r14.passes)
        let r15 = routing.route(scroll(.other, momentum: .ending, time: 0.04), rowAt: rowAt)
        #expect(!r15.passes)
        let r16 = routing.route(scroll(.other, momentum: .moving, time: 0.05), rowAt: rowAt)
        #expect(r16.passes)
    }

    @Test func aGestureAwayFromEveryRowIsTheListsMomentumIncluded() {
        var routing = TrackpadRouting<Row>()
        let row = Row()
        _ = routing.route(scroll(.began)) { row }
        _ = routing.route(scroll(.changed, dx: 30)) { row }
        _ = routing.route(scroll(.ended)) { row }
        let away = routing.route(scroll(.began)) { nil }
        #expect(away.passes && away.calls.isEmpty)
        let r17 = routing.route(scroll(.changed, dx: 30)) { nil }
        #expect(r17.passes)
        let r18 = routing.route(scroll(.other, momentum: .moving)) { nil }
        #expect(r18.passes)
    }

    @Test func aRowStillOutWhenAnotherGestureBeginsIsToldToGoBackFirst() {
        var routing = TrackpadRouting<Row>()
        let first = Row()
        let second = Row()
        _ = routing.route(scroll(.began)) { first }
        _ = routing.route(scroll(.changed, dx: 30)) { first }
        let next = routing.route(scroll(.began)) { second }
        #expect(calls(next) == [.ended(0, 0)] && next.calls.first?.row === first)
    }

    @Test func aRowThatLeavesTheWindowMidSwipeGoesBackAndTheGestureIsOver() {
        var routing = TrackpadRouting<Row>()
        let row = Row()
        _ = routing.route(scroll(.began)) { row }
        _ = routing.route(scroll(.changed, dx: 30)) { row }
        let r19 = routing.removed(Row())
        #expect(r19 == false, "another row")
        let r20 = routing.removed(row)
        #expect(r20)
        #expect(routing.owner == nil)
        let r21 = routing.route(scroll(.changed, dx: 30)) { row }
        #expect(r21.passes)
        let r22 = routing.removed(row)
        #expect(r22 == false, "once")
    }

    @Test func aRowRemovedByItsSwipeLeavesItsMomentumHeld() {
        // The re-check of 2026-12-01: a flick that archives a row in Receipts removes it mid-momentum; the rest of the
        // momentum never scrolls the list.
        var routing = TrackpadRouting<Row>()
        let row = Row()
        _ = routing.route(scroll(.began)) { row }
        _ = routing.route(scroll(.changed, dx: 60, time: 0.02)) { row }
        let ended = routing.route(scroll(.ended, time: 0.03)) { row }
        #expect(calls(ended).count == 1)
        let wasOut = routing.removed(row)
        #expect(!wasOut, "it had ended")
        let r23 = routing.route(scroll(.other, momentum: .moving, time: 0.05)) { nil }
        #expect(!r23.passes)
        let r24 = routing.route(scroll(.other, momentum: .ending, time: 0.06)) { nil }
        #expect(!r24.passes)
        let r25 = routing.route(scroll(.other, momentum: .moving, time: 0.07)) { nil }
        #expect(r25.passes, "after its end, the list's")
    }

    @Test func theRoutingNeverKeepsARowAlive() {
        var routing = TrackpadRouting<Row>()
        var row: Row? = Row()
        _ = routing.route(scroll(.began)) { row }
        row = nil
        #expect(routing.owner == nil)
    }

    @Test func aRowThatLetsGoIsToldSoAndTheListGetsTheEvent() {
        var routing = TrackpadRouting<Row>()
        let row = Row()
        _ = routing.route(scroll(.began)) { row }
        _ = routing.route(scroll(.changed, dx: 12)) { row }
        let back = routing.route(scroll(.changed, dy: 30)) { row }
        #expect(back.passes && calls(back) == [.ended(0, 0)])
    }

    // MARK: AppKit's side

    #if os(macOS)
        private func event(
            phase: Int64 = 0, momentum: Int64 = 0, continuous: Bool = true, dx: Int32 = 0, dy: Int32 = 0
        ) -> NSEvent? {
            guard
                let cg = CGEvent(
                    scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: dy, wheel2: dx, wheel3: 0)
            else { return nil }
            cg.setIntegerValueField(.scrollWheelEventIsContinuous, value: continuous ? 1 : 0)
            cg.setIntegerValueField(.scrollWheelEventScrollPhase, value: phase)
            cg.setIntegerValueField(.scrollWheelEventMomentumPhase, value: momentum)
            return NSEvent(cgEvent: cg)
        }

        @Test func phasesAreReadAsAppKitGivesThem() {
            #expect(TrackpadScroll.phase(.began) == .began)
            #expect(TrackpadScroll.phase(.changed) == .changed)
            #expect(TrackpadScroll.phase(.ended) == .ended)
            #expect(TrackpadScroll.phase(.cancelled) == .cancelled)
            #expect(TrackpadScroll.phase(.mayBegin) == .other)
            #expect(TrackpadScroll.phase(.stationary) == .other)
            #expect(TrackpadScroll.phase([]) == .other)
        }

        @Test func aTrackpadsEventIsPreciseAndAWheelsIsnt() throws {
            // CoreGraphics' phases: 1 began, 2 changed, 4 ended; momentum 2 continuing, 3 ended.
            let began = TrackpadScroll(try #require(event(phase: 1)))
            #expect(began.phase == .began && began.precise && began.momentum == .none)
            let moving = TrackpadScroll(try #require(event(phase: 2, dx: -12)))
            #expect(moving.phase == .changed && moving.precise)
            // A posted event isn't natural scrolling: the fingers go against the delta.
            #expect(moving.dx == 12)
            #expect(TrackpadScroll(try #require(event(phase: 4))).phase == .ended)
            #expect(TrackpadScroll(try #require(event(momentum: 2))).momentum == .moving)
            #expect(TrackpadScroll(try #require(event(momentum: 3))).momentum == .ending)
            // A mouse's wheel: no phases, no precise deltas.
            #expect(!TrackpadScroll(try #require(event(continuous: false, dy: 3))).precise)
            #expect(!TrackpadScroll(try #require(event(continuous: true, dy: 3))).precise, "no phase either")
        }

        @MainActor
        @Test func theListGetsTheRowsEventsWithNothingInThem() throws {
            let original = try #require(event(phase: 2, dx: -12, dy: 7))
            #expect(original.scrollingDeltaX != 0 && original.scrollingDeltaY != 0)
            let empty = try #require(TrackpadSwipes.empty(original))
            #expect(empty.scrollingDeltaX == 0 && empty.scrollingDeltaY == 0)
            #expect(empty.phase == original.phase && empty.hasPreciseScrollingDeltas)
            // Every delta field, as any reader of the event may read one.
            let cg = try #require(empty.cgEvent)
            for field: CGEventField in [
                .scrollWheelEventDeltaAxis1, .scrollWheelEventDeltaAxis2, .scrollWheelEventPointDeltaAxis1,
                .scrollWheelEventPointDeltaAxis2,
            ] {
                #expect(cg.getIntegerValueField(field) == 0, "\(field.rawValue)")
            }
            for field: CGEventField in [.scrollWheelEventFixedPtDeltaAxis1, .scrollWheelEventFixedPtDeltaAxis2] {
                #expect(cg.getDoubleValueField(field) == 0, "\(field.rawValue)")
            }
        }
    #endif

    @Test func aMailWiderThanTheCardOrNotMeasuredYetKeepsItsSidewaysScroll() {
        // The review of 2026-12-01: a wide newsletter's body swiped its post. Its sideways scroll is the mail's.
        #expect(MailWebView.keepsSideways(pageWidth: nil, viewWidth: 700))
        #expect(MailWebView.keepsSideways(pageWidth: 702, viewWidth: 700))
        #expect(!MailWebView.keepsSideways(pageWidth: 701, viewWidth: 700))
        #expect(!MailWebView.keepsSideways(pageWidth: 600, viewWidth: 700))
    }

}
