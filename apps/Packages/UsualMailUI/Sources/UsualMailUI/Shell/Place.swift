import UsualMailKit

/// The tabs across the top: Home, the default, then Tasks (on a server with Tasks; the owner's request of 2026-12-05),
/// Updates, Feed and Receipts, the last three listing their categories, in that order since Tasks came (the
/// coordinator's suggestion: what needs doing first). The person's own lists (To reply, Pinned, Snoozed) are the rail's,
/// not tabs (owner's request of 2026-11-19).
public enum Tab: String, CaseIterable, Hashable, Sendable {
    case home
    case tasks
    case notifications
    case reads
    case receipts

    /// The tabs a server shows: every one with Tasks, every one but Tasks on an older server (`MailStore.hasTasks`).
    static func shown(tasks: Bool) -> [Tab] {
        tasks ? allCases : allCases.filter { $0 != .tasks }
    }

    var title: String {
        switch self {
        case .home: "Home"
        case .tasks: "Tasks"
        // The design's name (Figma frame "MacBook Pro 14" - 2"). The raw value and launch option stay `reads`.
        case .reads: "Feed"
        case .receipts: "Receipts"
        // "Notifications" until the owner's word of 2026-12-05: "change the notifications tab to 'Updates'". The raw
        // value, the launch option, the category (`notification`) and the Gmail label stay as they were.
        case .notifications: "Updates"
        }
    }

    /// The categories a tab lists, for the tabs that list categories. Updates lists one-time codes and sign-in
    /// links too (the owner's answer of 2026-12-01: "show the notification tab"), which no tab listed before.
    var categories: [UsualMailKit.Category] {
        switch self {
        case .reads: [.newsletter]
        case .receipts: [.invoice, .receipt]
        case .notifications: [.notification, .otp]
        case .home, .tasks: []
        }
    }

    var icon: Icon {
        switch self {
        case .home: .home
        case .tasks: .tasks
        case .reads: .reads
        case .receipts: .receipts
        case .notifications: .notifications
        }
    }
}

/// What the card shows: a tab, one of the places on the rail (search, the person's own lists, the classic inbox,
/// settings), or the screening queue. Choosing one is the only choice: a rail place shows no tab chosen, and a tab
/// lights no rail button. Each belongs to a stack (`destination`); the tabs show only in the mail stack's.
public enum Place: Hashable, Sendable {
    case tab(Tab)
    case toReply
    case pinned
    case snoozed
    case screening
    case search
    case inbox
    case settings

    /// The tab whose page this is, if a tab's: the one the top bar shows chosen.
    var tab: Tab? {
        if case .tab(let tab) = self { tab } else { nil }
    }

    var title: String {
        switch self {
        case .tab(let tab): tab.title
        case .toReply: "To reply"
        case .pinned: "Pinned"
        case .snoozed: "Snoozed"
        case .screening: "Screening"
        case .search: "Search"
        case .inbox: "Inbox"
        case .settings: "Settings"
        }
    }

    var icon: Icon {
        switch self {
        case .tab(let tab): tab.icon
        case .toReply: .toReply
        case .pinned: .pinned
        case .snoozed: .snoozed
        case .screening: .screening
        case .search: .search
        case .inbox: .inbox
        case .settings: .settings
        }
    }
}
