import SwiftUI
import UsualMailKit

/// The iPhone's two sets of tabs in the row at the card's foot (the owner's words of 2026-11-29: "I want user to be able
/// to have two set of bottom tabs. currently we have Home, feed etc. I want a second set which has 'to reply' 'Pinned'
/// 'Snoozed' and 'Inbox' there. they appear as user swipe on a tab item"): the mail stack's four tabs, or the switcher
/// menu's four pages, each with the screening capsule at its right. A swipe up or down on the tabs turns from one to
/// the other (`TabSwipe`); a tap opens a page. Here rather than in the iPhone's window, so the Mac's test run tests it.
enum TabSet: CaseIterable, Hashable, Sendable {
    /// Home, Feed, Receipts and Notifications.
    case tabs
    /// To reply, Pinned, Snoozed and the Inbox page, as the switcher's menu lists them (`PhoneSwitch.pages`).
    case pages

    /// Its pages, in the row's order.
    var places: [Place] {
        switch self {
        case .tabs: Tab.allCases.map(Place.tab)
        case .pages: PhoneSwitch.pages
        }
    }

    /// The other set.
    var other: TabSet { self == .tabs ? .pages : .tabs }

    /// The set with `place` among its tabs; nil for Screening (its capsule is in both), search and Settings.
    static func holding(_ place: Place) -> TabSet? {
        allCases.first { $0.places.contains(place) }
    }

    /// What VoiceOver says when the set comes round: its tabs' names, "To reply, Pinned, Snoozed, Inbox".
    var names: String {
        places.map(\.title).joined(separator: ", ")
    }

    /// `names` as an announcement that waits until VoiceOver has said what it is saying (the newly focused tab), rather
    /// than cutting it off or being cut off by it.
    var announcement: AttributedString {
        var words = AttributedString(names)
        words.accessibilitySpeechAnnouncementPriority = .low
        return words
    }

    /// VoiceOver's custom action on a tab that shows this set: "Show To reply, Pinned, Snoozed and Inbox".
    var showWords: String {
        let names = places.map(\.title)
        return "Show " + names.dropLast().joined(separator: ", ") + " and " + (names.last ?? "")
    }

    /// Whether the row of tabs shows for `nav`: on the mail stack and on To reply, Pinned, Snoozed and the Inbox page,
    /// with a mail open from them too; not under search or on Settings, which have rows of their own.
    static func showsRow(_ nav: Navigation) -> Bool {
        nav.place != .search && nav.stackPlace != .settings
    }

    /// The page the row of tabs is drawn for: the stack's own, or on Settings the mail stack's, as the row blurs out
    /// as it was left.
    static func rowPlace(_ nav: Navigation) -> Place {
        nav.stackPlace == .settings ? nav.mailPlace : nav.stackPlace
    }
}

/// Which set the row shows. A swipe turns to the other set and nothing else; the page changing any other way (a tab
/// tapped, a page chosen in the switcher's menu, a profile chosen) shows the set holding it, and a page in neither
/// (Screening, Settings) leaves the set as it was. A mail opened and closed, and search over the stack, change no
/// page, so the set stays. The app opens on the set holding its first page.
struct TabSets: Equatable, Sendable {
    /// The stack's page the set was last kept for.
    private(set) var page: Place
    /// The set showing on `page`.
    private var chosen: TabSet

    init(opening nav: Navigation) {
        page = nav.stackPlace
        chosen = TabSet.holding(nav.stackPlace) ?? .tabs
    }

    /// The set showing for `nav`: the one kept, unless the page has moved since to one in a set. Worked out from `nav`
    /// at once, so the row is drawn for a new page in the same moment the page changes (`follow` keeps it).
    func shown(on nav: Navigation) -> TabSet {
        guard nav.stackPlace != page, let set = TabSet.holding(nav.stackPlace) else { return chosen }
        return set
    }

    /// Keeps what shows for `nav` (`shown(on:)`), as the window moves.
    mutating func follow(_ nav: Navigation) {
        chosen = shown(on: nav)
        page = nav.stackPlace
    }

    /// A swipe on the tabs, or VoiceOver's action: the other set, on the page showing.
    mutating func turn(on nav: Navigation) {
        follow(nav)
        chosen = chosen.other
    }
}
