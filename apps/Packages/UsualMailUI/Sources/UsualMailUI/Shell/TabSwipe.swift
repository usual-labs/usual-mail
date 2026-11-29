import CoreGraphics

/// The swipe on the iPhone's tabs that turns from one set to the other (`TabSet`), as a drum turns: the set showing
/// follows the finger up or down and fades, the other comes in after it from the opposite side; let go past
/// `threshold`, or flicked, the other set stays, else the drum springs back. A drag that starts mostly sideways isn't
/// the row's and does nothing; a tap stays a tap. Pure, so the Mac's test run decides it as the iPhone does.
enum TabSwipe {
    /// How far the finger moves before a drag is one: less is a tap.
    static let start: CGFloat = 10
    /// How far up or down a drag turns the drum when let go.
    static let threshold: CGFloat = 24
    /// How fast a flick turns it, however short, in points a second.
    static let flick: CGFloat = 300

    enum Direction: Equatable, Sendable {
        case up
        case down
    }

    /// A drag on the tabs as it goes: not begun, not the row's (it began mostly sideways), or the row's, pulled so far
    /// down (up when negative).
    enum Pull: Equatable, Sendable {
        case idle
        case ignored
        case moving(CGFloat)

        /// The finger has got to `width` across and `height` down: as the drag begins, it is the row's or not for good.
        func moved(_ width: CGFloat, _ height: CGFloat) -> Pull {
            switch self {
            case .idle: TabSwipe.claims(width, height) ? .moving(height) : .ignored
            case .moving: .moving(height)
            case .ignored: .ignored
            }
        }

        /// How far it has pulled the set showing, while it is the row's.
        var travel: CGFloat? {
            if case .moving(let travel) = self { travel } else { nil }
        }
    }

    /// One drag, known by where it began, so one cancelled (the system taking the touch) leaves nothing for the next.
    struct Drag: Equatable, Sendable {
        let start: CGPoint
        var pull = Pull.idle
    }

    /// Whether a drag is the row's, from where the finger has got to as it becomes one: more up or down than sideways.
    static func claims(_ width: CGFloat, _ height: CGFloat) -> Bool {
        abs(height) > abs(width)
    }

    /// At a drag's end, `travel` points down (up when negative) at `speed` points a second: which way the drum turned,
    /// or nil when it springs back. Past `threshold` it turns, unless flicked back against the drag; short of it, a
    /// flick the drag's way turns it.
    static func turn(travel: CGFloat, speed: CGFloat) -> Direction? {
        let way: Direction = travel < 0 ? .up : .down
        let flicked = abs(speed) >= flick
        if abs(travel) >= threshold {
            return flicked && speed * travel < 0 ? nil : way
        }
        return flicked && speed * travel > 0 ? way : nil
    }
}

/// Where the drum's two sets are drawn: the set showing as far down as the finger has pulled it (up when negative), as
/// far as out of sight, and the other a `travel` further on, on `side` (1 below it, -1 above), each fading and
/// shrinking a little with its distance. The numbers are the same just before a turn and just after it (`turned`), so
/// the sets don't jump as the one showing changes, and from there they settle.
struct TabDrum: Equatable, Sendable {
    /// How far a set moves from showing to out of sight: about the row's height.
    static let travel: CGFloat = 44
    /// How small a set is at `travel`.
    static let smallest: CGFloat = 0.85
    /// How long the drum takes to settle once let go (`Motion.move` and a margin), after which the set behind isn't drawn.
    static let settling: Duration = .seconds(1)

    /// Where the other set waits: below (1) at first, so a turn by VoiceOver or a new page brings it up from there.
    private(set) var side: CGFloat = 1

    /// A set's place, how much of it shows and its size.
    struct Look: Equatable, Sendable {
        let offset: CGFloat
        let opacity: Double
        let scale: CGFloat

        init(offset: CGFloat) {
            self.offset = offset
            let gone = min(1, abs(offset) / TabDrum.travel)
            opacity = Double(1 - gone)
            scale = 1 - (1 - TabDrum.smallest) * gone
        }
    }

    /// The set showing, with the finger `pull` points down (up when negative), or at rest.
    func shown(pull: CGFloat? = nil) -> Look {
        Look(offset: Self.reach(pull))
    }

    /// The other set, after the one showing.
    func other(pull: CGFloat? = nil) -> Look {
        Look(offset: Self.reach(pull) + side * Self.travel)
    }

    /// The finger has moved `pull` points down (up when negative): the other set waits on the opposite side, to come
    /// in after the one showing.
    mutating func lean(_ pull: CGFloat) {
        if pull != 0 { side = pull < 0 ? 1 : -1 }
    }

    /// The other set is now the one showing; the one that showed waits on the side it went to.
    mutating func turned() {
        side = -side
    }

    /// How far the set showing has gone with the finger: no further than out of sight.
    private static func reach(_ pull: CGFloat?) -> CGFloat {
        max(-travel, min(travel, pull ?? 0))
    }
}
