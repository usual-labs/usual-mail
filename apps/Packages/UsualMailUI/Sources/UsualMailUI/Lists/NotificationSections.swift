import Foundation
import UsualMailKit

/// The Updates tab (the `notification` category's list; "Notifications" until the owner's word of 2026-12-05: "change
/// the notifications tab to 'Updates'") in four parts by when the newest mail of each row arrived where the person is,
/// newest first, as an inbox sorts (the owner's decision of 2026-12-05: mail with no date of its own fell under Earlier
/// and new mail was missed): **Today**, **Yesterday**, **This week** (two to six days ago, a rolling week, so no
/// locale's first weekday empties it on a Monday), **Earlier**. A newest mail dated after the person's clock (a sender's
/// clock ahead) counts as today. The date a mail is about (`event.when`) no longer places it; the row's words still say
/// it ("Arriving · Tue", `EventWords`). The tab's mail is the notifications list (`CategoryList`): let in, not done,
/// never trashed, not snoozed; since 2026-12-01 with one-time codes and sign-in links (`otp`), placed by arrival too.
/// Each part holds rows (`NotificationRow`): one per notification group and one per thread without a group; a row's
/// part and place are those of the thread it shows, the group's newest mail, so an update arriving in a group moves
/// its row to the top.
struct NotificationSections: Equatable {
    /// Each part's rows, newest mail first.
    let today: [NotificationRow]
    let yesterday: [NotificationRow]
    let thisWeek: [NotificationRow]
    let earlier: [NotificationRow]

    /// A titled part of the tab.
    struct Part: Equatable, Identifiable {
        let title: String
        let rows: [NotificationRow]
        var id: String { title }
    }

    /// Which part a row is in, by how many days before the person's today its newest mail arrived.
    enum When: CaseIterable, Equatable {
        case today, yesterday, thisWeek, earlier

        var title: String {
            switch self {
            case .today: "Today"
            case .yesterday: "Yesterday"
            case .thisWeek: "This week"
            case .earlier: "Earlier"
            }
        }

        /// A mail that arrived at `moment`, for someone in `timeZone` whose date is `today`.
        init(arrived moment: Date, today: CalendarDay, in timeZone: TimeZone) {
            switch today.days(from: CalendarDay(moment, in: timeZone)) {
            case ...0: self = .today
            case 1: self = .yesterday
            case 2...6: self = .thisWeek
            default: self = .earlier
            }
        }
    }

    /// Groups `threads` (any order) into rows and sorts them into the four parts against the person's `today`.
    init(_ threads: [MailThread], today: CalendarDay, timeZone: TimeZone = .current) {
        self.init(rows: NotificationRow.rows(threads), today: today, timeZone: timeZone)
    }

    /// Sorts `rows`, in the order of each row's newest mail, into the four parts against the person's `today`.
    init(rows: [NotificationRow], today: CalendarDay, timeZone: TimeZone = .current) {
        var parts: [When: [NotificationRow]] = [:]
        for row in rows {
            parts[When(arrived: row.shown.lastMessageAt, today: today, in: timeZone), default: []].append(row)
        }
        self.today = parts[.today] ?? []
        yesterday = parts[.yesterday] ?? []
        thisWeek = parts[.thisWeek] ?? []
        earlier = parts[.earlier] ?? []
    }

    /// The notifications the copy lists at `now`, in one inbox or all, sorted against the person's `today`. A snoozed
    /// thread is left out until it comes back (`CategoryList`), so a group whose newest mail is snoozed shows its next,
    /// counts only the threads shown, and a group whose every thread is snoozed has no row. On a server with Tasks
    /// (`tasks`), what the Tasks tab takes is left out (`TabRows`): a group whose newest mail has an open task.
    init(
        _ lists: MailLists, inbox inboxId: String?, today: CalendarDay, now: Date, timeZone: TimeZone = .current,
        tasks: Bool = false
    ) {
        let threads = CategoryList(lists, tab: .notifications, inbox: inboxId, now: now).threads
        guard tasks else {
            self.init(threads, today: today, timeZone: timeZone)
            return
        }
        let rows = TabRows(updates: threads, tasks: lists.tasks(inbox: inboxId, now: now), today: today).updates
        self.init(rows: rows, today: today, timeZone: timeZone)
    }

    /// The parts that have mail, in order; an empty part isn't shown.
    var parts: [Part] {
        zip(When.allCases, [today, yesterday, thisWeek, earlier])
            .map { Part(title: $0.title, rows: $1) }
            .filter { !$0.rows.isEmpty }
    }

    var isEmpty: Bool { rows.isEmpty }

    /// Every row, in the order shown: newest mail first.
    var rows: [NotificationRow] { today + yesterday + thisWeek + earlier }

    /// Every thread, row by row in the order shown, each row's newest first.
    var all: [MailThread] { rows.flatMap(\.threads) }
}
