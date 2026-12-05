import SwiftUI
import UsualMailDesign
import UsualMailKit

/// The iPhone's two sets of tabs in the row at the card's foot (`TabSet`, the owner's words of 2026-11-29): Home, Feed,
/// Receipts and Notifications, or To reply, Pinned, Snoozed and the Inbox page, one behind the other as on a drum, the
/// screening capsule at the right of both. A swipe up or down that starts on the tabs turns the drum (`TabSwipe`): the
/// set showing follows the finger and fades, the other comes in after it from the opposite side, and let go past 24
/// points or flicked, the other stays, with a light tap on the finger; else it springs back. A tap opens a page, which
/// is lit (and named when the row fits it) while its set shows. With a mail open the drum holds only the tab it was
/// opened from, as the back, and doesn't turn. To reply, Pinned and Snoozed carry the server's counts as small badges
/// (`CountBadge`, `RailCount`), but for the one lit, where white on white wouldn't read; while they show and a tab
/// behind them has mail not seen yet, one small dot sits over the tabs' top edge, over their middle (`SetNewsDot`).
/// VoiceOver offers the turn as each tab's action ("Show To reply, Pinned, Snoozed and Inbox").
extension TopBar {
    /// The row's items: on the iPhone's row of tabs the drum's (`setItems`), else the Mac's (`items`).
    var rowItems: [Item] {
        tabSet == nil
            ? TopBar.items(place: place, reading: reading, compact: compact, tasks: tasks)
            : TopBar.setItems(place: place, reading: reading, tasks: tasks)
    }

    /// The iPhone's row of tabs: the drum, a gap and the screening capsule; with a mail open from a tab, the drum with
    /// only that tab, as the back, a gap and the mail's five buttons; from Screening, as on the Mac. Elsewhere (search,
    /// Settings), the compact row's own items.
    static func setItems(place: Place, reading: Bool, tasks: Bool = false) -> [Item] {
        if place == .screening {
            guard reading else { return [.drum, .gap, .screening] }
            return [.screening, .gap] + BarAction.screeningActions.map(Item.action)
        }
        guard TabSet.holding(place) != nil else {
            return items(place: place, reading: reading, compact: true, tasks: tasks)
        }
        return reading ? [.drum, .gap] + BarAction.mailActions.map(Item.action) : [.drum, .gap, .screening]
    }

    /// What `set` holds on the drum: its tabs; with a mail open, only the tab it was opened from, if it is this set's.
    static func drumItems(_ set: TabSet, place: Place, reading: Bool, tasks: Bool = false) -> [Item] {
        let items = set.places(tasks: tasks).map(item(for:))
        return reading ? items.filter { $0 == item(for: place) } : items
    }

    /// What is drawn of `set` on the drum: what it holds while it is in `front` or the drum is `turning`; nothing for the
    /// set behind at rest (`setsDrum`).
    static func drawnItems(
        _ set: TabSet, front: TabSet, turning: Bool, place: Place, reading: Bool, tasks: Bool = false
    ) -> [Item] {
        set == front || turning ? drumItems(set, place: place, reading: reading, tasks: tasks) : []
    }

    /// A page as a tab: one of the mail stack's, or one of the second set's.
    static func item(for place: Place) -> Item {
        place.tab.map(Item.tab) ?? .page(place)
    }

    /// The set in front: the one showing; with a mail open, the one holding the page it was opened from.
    var front: TabSet {
        let shown = showing ?? tabSet ?? .tabs
        guard reading, let holding = TabSet.holding(place) else { return shown }
        return holding
    }

    /// Whether the row fits with `set` on the drum and its chosen tab named (`BarFit`).
    func fits(_ items: [Item], set: TabSet, room: CGFloat) -> Bool {
        let row = items.flatMap {
            $0 == .drum ? TopBar.drumItems(set, place: place, reading: reading, tasks: tasks) : [$0]
        }
        return BarFit.fits(row, room: room, title: { title(of: $0, names: true) })
    }

    /// Whether the dot for mail not seen behind the second set shows: the second set in front, no mail open, and a tab
    /// of the first with a dot (`TabNews`).
    static func showsSetNews(front: TabSet, reading: Bool, dots: Set<Tab>) -> Bool {
        front == .pages && !reading && !dots.isEmpty
    }

    // MARK: The drum

    /// The two sets, one behind the other, each where the drum puts it (`TabDrum`); a swipe on them turns it. The set
    /// behind is drawn only while the drum moves, out of reach, and not at all at rest: in the simulator the
    /// accessibility tree lists what a glass container draws even when it is hidden from accessibility (2026-11-29), so
    /// a set kept there faded out would still be found.
    func setsDrum(names: [TabSet: Bool]) -> some View {
        let front = front
        let news = TopBar.showsSetNews(front: front, reading: reading, dots: dots)
        return ZStack(alignment: .leading) {
            ForEach(TabSet.allCases, id: \.self) { set in
                let look = set == front ? drum.shown(pull: pull.travel) : drum.other(pull: pull.travel)
                // Each set its own glass, faded from outside it: a container draws the glass inside it itself, and a
                // fade on a capsule within one doesn't reach its glass (seen in the simulator, 2026-11-29).
                GlassEffectContainer(spacing: ControlSize.spacing) {
                    HStack(spacing: ControlSize.spacing) {
                        let drawn = TopBar.drawnItems(
                            set, front: front, turning: turning, place: place, reading: reading, tasks: tasks)
                        ForEach(drawn) { item in
                            Group {
                                switch item {
                                case .tab(let tab): slot(tab, names: names[set] ?? true, behind: set != front)
                                case .page(let page): pageSlot(page, names: names[set] ?? true, behind: set != front)
                                default: EmptyView()
                                }
                            }
                            .accessibilityFocused($focusedTab, equals: item)
                            // Over the gap after the second tab, the middle of the four, so it is no one tab's.
                            .overlay(alignment: .topTrailing) {
                                if news, set == front, drawn.dropFirst().first == item {
                                    SetNewsDot().transition(.scale.combined(with: .opacity))
                                }
                            }
                        }
                    }
                }
                .scaleEffect(look.scale)
                .offset(y: look.offset)
                .opacity(look.opacity)
                .allowsHitTesting(set == front)
                .accessibilityHidden(set != front)
            }
        }
        .animation(Motion.reveal, value: news)
        .contentShape(Rectangle())
        .highPriorityGesture(swipe, including: reading ? .subviews : .all)
        .onChange(of: pull) { _, pull in
            if pull == .idle { rest() }
        }
    }

    /// The swipe on the tabs: up or down, as far as the drum goes, a sideways one doing nothing (`TabSwipe`).
    private var swipe: some Gesture {
        DragGesture(minimumDistance: TabSwipe.start)
            .updating($pull) { value, pull, _ in
                pull = pull.moved(value.translation.width, value.translation.height)
            }
            .onChanged { value in
                var drag = drag?.start == value.startLocation ? drag! : TabSwipe.Drag(start: value.startLocation)
                drag.pull = drag.pull.moved(value.translation.width, value.translation.height)
                self.drag = drag
                if let travel = drag.pull.travel {
                    drum.lean(travel)
                    if !turning { turning = true }
                }
            }
            .onEnded { value in
                guard drag?.start == value.startLocation, drag?.pull.travel != nil else { return }
                drag = nil
                guard TabSwipe.turn(travel: value.translation.height, speed: value.velocity.height) != nil else {
                    return
                }
                let set = front.other
                withAnimation(Motion.move) {
                    drum.turned()
                    showing = set
                }
                swipes += 1
                turn()
            }
    }

    /// Once the drum has settled after a drag, stops drawing the set behind, unless the drum moved again meanwhile.
    func rest() {
        movements += 1
        let movement = movements
        Task { @MainActor in
            try? await Task.sleep(for: TabDrum.settling)
            if movements == movement, pull == .idle { turning = false }
        }
    }

    /// The set to show changed from outside (the page changed, VoiceOver's action): the drum turns to it as a swipe
    /// turns it, the set behind drawn first where it waits, then brought round (the review of 0.1.9: it grew in where it
    /// belonged). The first time it is only taken as it is.
    func follow(_ set: TabSet?) {
        guard let set else { return }
        guard let showing else {
            self.showing = set
            return
        }
        guard set != showing else { return }
        var still = Transaction()
        still.disablesAnimations = true
        withTransaction(still) { turning = true }
        Task { @MainActor in
            withAnimation(Motion.move) {
                drum.turned()
                self.showing = set
            }
            rest()
        }
    }

    /// VoiceOver's action on a tab: the other set (`turn`), VoiceOver's focus on its first tab, as the one it was on
    /// goes behind and out of reach (the review of 0.1.9), and then its tabs' names said. The focus moves first and the
    /// names wait their turn (`TabSet.announcement`), so moving it doesn't cut them off (the review of 0.1.10).
    func turnByVoiceOver() {
        let next = front.other
        turn()
        let first = TopBar.drumItems(next, place: place, reading: reading, tasks: tasks).first
        Task { @MainActor in
            // Once the turn has drawn it.
            try? await Task.sleep(for: .milliseconds(100))
            focusedTab = first
            try? await Task.sleep(for: .milliseconds(100))
            AccessibilityNotification.Announcement(next.announcement(tasks: tasks)).post()
        }
    }

    // MARK: The second set's tabs

    /// To reply, Pinned, Snoozed or the Inbox page as a tab: lit while its page shows; with a mail open from it, the
    /// back to it, only its icon turning to the arrow, as a chosen tab does. Its count from the server, if it has one.
    @ViewBuilder func pageSlot(_ page: Place, names: Bool, behind: Bool = false) -> some View {
        if reading, page == place {
            Button(action: back) {
                capsule(.page(page), icon: .back, title: title(of: .page(page), names: names), tinted: true)
            }
            .buttonStyle(PlainControlStyle())
            .keyboardShortcut(.cancelAction)
            .accessibilityLabel("Back to \(page.title)")
        } else {
            let selected = page == place
            let count = RailCount.count(page, in: counts)
            Button {
                withAnimation(Motion.move) { place = page }
            } label: {
                capsule(
                    .page(page), icon: page.icon, title: title(of: .page(page), names: names), tinted: false,
                    lit: selected, badge: TopBar.badge(page, place: place, counts: counts))
            }
            .buttonStyle(PlainControlStyle())
            .accessibilityLabel(page.title)
            .accessibilityValue(count > 0 ? "\(count)" : "")
            .accessibilityAddTraits(selected ? .isSelected : [])
            .modifier(TurnAction(from: .pages, tasks: tasks, turn: turnByVoiceOver))
            .modifier(Behind(behind))
        }
    }
}

extension TopBar {
    /// A second-set tab's badge: its count from the server (`RailCount`), none for none and none on the tab lit, where
    /// the badge's white on the lit white wouldn't read (the list shows what it holds).
    static func badge(_ page: Place, place: Place, counts: Counts?) -> String? {
        page == place ? nil : RailCount.words(RailCount.count(page, in: counts))
    }
}

/// VoiceOver's custom action on a tab of the iPhone's row, turning to the other set ("Show Home, Feed, Receipts and
/// Notifications"); nothing for a tab that is in no set (`from` nil, the Mac's).
struct TurnAction: ViewModifier {
    let from: TabSet?
    /// Whether the first set holds Tasks (`TopBar.tasks`).
    var tasks = false
    let turn: () -> Void

    func body(content: Content) -> some View {
        if let from {
            content.accessibilityAction(named: Text(verbatim: from.other.showWords(tasks: tasks)), turn)
        } else {
            content
        }
    }
}

/// A tab's dot for mail not seen yet (`TabNews`): 8 points of the danger colour, ringed in white so it reads on the
/// glass over the sky and the hills alike, just past its icon's top right corner, as iOS badges an app.
struct NewDot: View {
    static let side: CGFloat = 8

    var body: some View {
        Circle()
            .fill(UsualColor.danger)
            .frame(width: Self.side, height: Self.side)
            .overlay(Circle().strokeBorder(.white, lineWidth: 1.5).padding(-1.5))
            .offset(x: 3, y: -2)
            .accessibilityHidden(true)
    }
}

/// The quiet dot over the iPhone's tabs while the second set shows and a tab of the first has a dot (`NewDot`): its
/// colour and ring, smaller, just above the tabs' top edge over the gap in their middle (after the second tab, from
/// whose top right corner it is placed), so it is no one tab's and says a swipe is worth it.
struct SetNewsDot: View {
    static let side: CGFloat = 6

    var body: some View {
        Circle()
            .fill(UsualColor.danger)
            .frame(width: Self.side, height: Self.side)
            .overlay(Circle().strokeBorder(.white, lineWidth: 1).padding(-1))
            .offset(x: ControlSize.spacing / 2 + Self.side / 2, y: -(Self.side + 3))
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

/// To reply's, Pinned's or Snoozed's count on its tab in the iPhone's second set (`RailCount.words`), in the Mac rail's
/// badge's look (`RailBadge`): a tiny white capsule, 14 high, the number in 9 points in the secondary grey, with a faint
/// shadow, over its icon's top right corner and inside its capsule. Read out by the tab, not by itself.
struct CountBadge: View {
    let words: String

    var body: some View {
        Text(verbatim: words)
            .font(Theme.sans(9, weight: .semibold))
            .foregroundStyle(Theme.secondary)
            .fixedSize()
            .contentTransition(.numericText())
            .padding(.horizontal, 3.5)
            .frame(minWidth: 14, minHeight: 14)
            .background(Color.white.opacity(0.9), in: Capsule())
            .shadow(color: .black.opacity(0.12), radius: 1.5, y: 0.5)
            .offset(x: 6, y: -6)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

/// A tab of the set behind on the iPhone's drum, drawn while a swipe turns it: out of reach and dimmed, so not pressed
/// mid-turn; hidden from accessibility too, though the simulator's tree still lists glass content (`setsDrum`).
struct Behind: ViewModifier {
    let behind: Bool

    init(_ behind: Bool) {
        self.behind = behind
    }

    func body(content: Content) -> some View {
        content
            .disabled(behind)
            .accessibilityHidden(behind)
    }
}
