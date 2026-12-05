import Foundation
import UsualMailKit

/// The Updates tab (the `notification` category's list; "Notifications" until the owner's word of 2026-12-05: "change
/// the notifications tab to 'Updates'") in four parts by when each row arrived where the person is, latest first, as an
/// inbox sorts (the owner's decision of 2026-12-05: mail with no date of its own fell under Earlier and new mail was
/// missed): **Today**, **Yesterday**, **Previous 7 days** (two to seven days ago, a rolling week, so no locale's first
/// weekday empties it on a Monday; "This week" until the review of 2026-12-05, as it isn't the calendar's week),
/// **Earlier**. A row arrived when its newest mail did, or when it came back from a snooze if that was later
/// (`MailThread.arrival`, as Home sorts; the category list sorts by the newest mail alone). One dated after the person's
/// clock (a sender's clock ahead) counts as today. Each row says when it arrived (`arrivalWords`). The date a mail is about (`event.when`) no longer places it; the row's words still say
/// it ("Arriving · Tue", `EventWords`). The tab's mail is the notifications list (`CategoryList`): let in, not done,
/// never trashed, not snoozed; since 2026-12-01 with one-time codes and sign-in links (`otp`), placed by arrival too.
/// Each part holds rows (`NotificationRow`): one per notification group and one per thread without a group; a row's
/// part and place are those of the thread it shows, the group's latest arrival, so an update arriving in a group moves
/// its row to the top.
struct NotificationSections: Equatable {
    /// Each part's rows, latest arrival first.
    let today: [NotificationRow]
    let yesterday: [NotificationRow]
    let previousWeek: [NotificationRow]
    let earlier: [NotificationRow]

    /// A titled part of the tab.
    struct Part: Equatable, Identifiable {
        let title: String
        let rows: [NotificationRow]
        var id: String { title }
    }

    /// Which part a row is in, by how many days before the person's today it arrived.
    enum When: CaseIterable, Equatable {
        case today, yesterday, previousWeek, earlier

        var title: String {
            switch self {
            case .today: "Today"
            case .yesterday: "Yesterday"
            case .previousWeek: "Previous 7 days"
            case .earlier: "Earlier"
            }
        }

        /// A mail that arrived at `moment`, for someone in `timeZone` whose date is `today`.
        init(arrived moment: Date, today: CalendarDay, in timeZone: TimeZone) {
            switch today.days(from: CalendarDay(moment, in: timeZone)) {
            case ...0: self = .today
            case 1: self = .yesterday
            case 2...7: self = .previousWeek
            default: self = .earlier
            }
        }
    }

    /// When a row's thread arrived (`MailThread.arrival`), in the time's place at the row's right on the Mac and the
    /// iPhone (the review of 2026-12-05): its time today ("14:30", "2:30 pm"), "Yesterday", the weekday two to six days
    /// ago ("Tue"), else the day and month ("19 Nov"), a week ago included, whose weekday would be today's. Read where
    /// the person is, so a mail at 23:30 on a day of 25 hours says 23:30. The row's own words still say when the event
    /// matters ("Arriving · Tue"); this is when the mail came.
    static func arrivalWords(_ moment: Date, today: CalendarDay, in timeZone: TimeZone, twelveHour: Bool) -> String {
        let day = CalendarDay(moment, in: timeZone)
        switch today.days(from: day) {
        case ...0: return ClockTime(moment, in: timeZone).words(twelveHour: twelveHour)
        case 1: return "Yesterday"
        case 2...6: return day.weekday
        default: return day.dayMonth
        }
    }

    /// Groups `threads` (any order) into rows and sorts them into the four parts against the person's `today`.
    init(_ threads: [MailThread], today: CalendarDay, timeZone: TimeZone = .current) {
        self.init(rows: NotificationRow.rows(threads), today: today, timeZone: timeZone)
    }

    /// Sorts `rows`, in the order of each row's arrival, into the four parts against the person's `today`.
    init(rows: [NotificationRow], today: CalendarDay, timeZone: TimeZone = .current) {
        var parts: [When: [NotificationRow]] = [:]
        for row in rows {
            parts[When(arrived: row.shown.arrival, today: today, in: timeZone), default: []].append(row)
        }
        self.today = parts[.today] ?? []
        yesterday = parts[.yesterday] ?? []
        previousWeek = parts[.previousWeek] ?? []
        earlier = parts[.earlier] ?? []
    }

    /// The notifications the copy lists at `now`, in one inbox or all, sorted against the person's `today`. A snoozed
    /// thread is left out until it comes back (`CategoryList`), then arrives again at its come-back time; a group whose
    /// newest mail is snoozed shows its next, counts only the threads shown, and a group whose every thread is snoozed
    /// has no row. On a server with Tasks (`tasks`), what the Tasks tab takes is left out (`TabRows`): a group whose
    /// latest arrival has an open task.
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
        zip(When.allCases, [today, yesterday, previousWeek, earlier])
            .map { Part(title: $0.title, rows: $1) }
            .filter { !$0.rows.isEmpty }
    }

    var isEmpty: Bool { rows.isEmpty }

    /// Every row, in the order shown: latest arrival first.
    var rows: [NotificationRow] { today + yesterday + previousWeek + earlier }

    /// Every thread, row by row in the order shown, each row's newest first.
    var all: [MailThread] { rows.flatMap(\.threads) }
}
