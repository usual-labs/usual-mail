import CoreGraphics
import Foundation
import Testing
import UsualMailKit

@testable import UsualMailUI

/// Tasks in the apps (the owner's request of 2026-12-05; docs/contract.md, "Tasks"; core's `tasks.ts`, ported): which
/// tasks are open and in which section on the person's date, the order within a section, the Updates and Tasks rows from
/// the two lists (a group's newest thread deciding), the rows' words, Updates on a server with and without Tasks, the
/// menus' choices and the undo strip's words, the tab dots, and the iPhone's row with five tabs.
@MainActor
struct TasksTests {
    /// Monday 16 Nov 2026, the sample's day.
    let monday = CalendarDay("2026-11-16")!
    let now = Date(timeIntervalSince1970: 1_800_000_000)

    private func thread(
        _ id: String, category: UsualMailKit.Category = .notification, hoursAgo: Double = 1, group: String? = nil,
        task: MailTask? = nil, unread: Bool = false
    ) -> MailThread {
        MailThread(
            id: id, inboxId: "inb_personal", subject: id, lastMessageAt: now.addingTimeInterval(-hoursAgo * 3600),
            unread: unread, category: category,
            event: category == .notification ? NotificationEvent(status: "Update", group: group) : nil, task: task)
    }

    private func todo(_ date: String? = nil, time: String? = nil) -> MailTask {
        MailTask(kind: .todo, action: "Give consent", due: date.map { TaskDue(date: $0, time: time) }, source: .ai)
    }

    private func appointment(_ date: String, time: String? = nil, end: String? = nil) -> MailTask {
        MailTask(
            kind: .appointment, action: "Check-up", due: TaskDue(date: date, time: time, endTime: end), source: .ai)
    }

    // MARK: Open and sections

    @Test func eachTaskIsInItsSectionOnThePersonsDate() {
        #expect(TaskRules.section(todo("2026-11-15"), today: monday) == .overdue)
        #expect(TaskRules.section(todo("2026-11-16"), today: monday) == .today)
        #expect(TaskRules.section(todo("2026-11-17"), today: monday) == .tomorrow)
        #expect(TaskRules.section(todo("2026-11-18"), today: monday) == .thisWeek)
        #expect(TaskRules.section(todo("2026-11-22"), today: monday) == .thisWeek)
        #expect(TaskRules.section(todo("2026-11-23"), today: monday) == .later)
        #expect(TaskRules.section(todo(), today: monday) == .noDate)
        // A date that isn't one reads as none.
        #expect(TaskRules.section(todo("23 November"), today: monday) == .noDate)
        // A request past its date is overdue too; an appointment whose day has passed isn't open at all.
        let request = MailTask(kind: .request, due: TaskDue(date: "2026-11-10"), source: .ai)
        #expect(TaskRules.section(request, today: monday) == .overdue)
        #expect(TaskRules.section(appointment("2026-11-15"), today: monday) == nil)
        #expect(!TaskRules.isOpen(appointment("2026-11-15"), today: monday))
        #expect(TaskRules.section(appointment("2026-11-16", time: "09:40"), today: monday) == .today)
        #expect(TaskSection.allCases.map(\.title) == ["Overdue", "Today", "Tomorrow", "This week", "Later", "No date"])
    }

    @Test func withinASectionByDateThenTimeAllDayFirstThenNewestMail() {
        let threads = [
            thread("thursday_afternoon", task: todo("2026-11-19", time: "14:00")),
            thread("thursday_all_day", hoursAgo: 5, task: todo("2026-11-19")),
            thread("wednesday", task: todo("2026-11-18", time: "18:00")),
            thread("thursday_all_day_newer", hoursAgo: 2, task: todo("2026-11-19")),
            thread("thursday_morning", task: todo("2026-11-19", time: "09:00")),
        ]
        #expect(
            threads.sorted(by: TaskRules.comesFirst).map(\.id) == [
                "wednesday", "thursday_all_day_newer", "thursday_all_day", "thursday_morning", "thursday_afternoon",
            ])
        // A dated task before an undated one, as core orders them (they never share a section: no date is its own).
        let withDate = thread("with_date", hoursAgo: 9, task: todo("2026-11-30"))
        let withoutDate = thread("without_date", hoursAgo: 1, task: todo())
        #expect(TaskRules.comesFirst(withDate, withoutDate) && !TaskRules.comesFirst(withoutDate, withDate))
        // With no date, newest mail first.
        let undated = [thread("old", hoursAgo: 9, task: todo()), thread("new", hoursAgo: 1, task: todo())]
        #expect(undated.sorted(by: TaskRules.comesFirst).map(\.id) == ["new", "old"])
        // One snoozed that has come back arrived again then, as in Home (the review of 2026-12-05): first, though its
        // mail is the oldest; and on a day, ahead of an older arrival.
        var cameBack = thread("came_back", hoursAgo: 30, task: todo())
        cameBack.comeBackAt = now.addingTimeInterval(-1_800)
        #expect(([cameBack] + undated).sorted(by: TaskRules.comesFirst).map(\.id) == ["came_back", "new", "old"])
        var dated = cameBack
        dated.task = todo("2026-11-19")
        #expect(TaskRules.comesFirst(dated, thread("thursday", hoursAgo: 1, task: todo("2026-11-19"))))
    }

    // MARK: The two tabs' rows

    @Test func aNotificationWithAnOpenTaskShowsOnlyInTasks() {
        let consent = thread("consent", hoursAgo: 1, task: todo("2026-11-18"))
        let parcel = thread("parcel", hoursAgo: 2)
        let past = thread("dentist_last_week", hoursAgo: 3, task: appointment("2026-11-10"))
        var request = thread("request", category: .conversation, hoursAgo: 4, task: todo())
        request.task?.kind = .request
        let rows = TabRows(updates: [consent, parcel, past], tasks: [consent, past, request], today: monday)
        // Updates by arrival without what Tasks takes; the past appointment back at its arrival time.
        #expect(rows.updates.map(\.shown.id) == ["parcel", "dentist_last_week"])
        // Tasks by section: this week's to-do, then the conversation's request with no date. The past one isn't open.
        #expect(rows.tasks.map(\.shown.id) == ["consent", "request"])
        #expect(rows.tasks.map(\.section) == [.thisWeek, .noDate])
        // A conversation isn't taken from Home: only notifications are.
        #expect(TaskRules.isTaken(consent, today: monday) && !TaskRules.isTaken(request, today: monday))
        #expect(!TaskRules.isTaken(past, today: monday) && !TaskRules.isTaken(parcel, today: monday))
    }

    @Test func aGroupWithAnyOpenTaskIsATasksRowItsLatestArrivalWithOneCarryingIt() {
        // The group rule of 29b37f6 (core's `tabRows` and `TabRow.carrier`). A check-up confirmed, then moved, both with
        // a task: the move, the latest arrival with an open task, carries the row; none in Updates.
        let confirmed = thread(
            "confirmed", hoursAgo: 30, group: "checkup", task: appointment("2026-11-20", time: "12:00"))
        let moved = thread("moved", hoursAgo: 2, group: "checkup", task: appointment("2026-11-23", time: "09:40"))
        // A booking with a task, then a mail without one (on a cancellation the server ends the older task; the copy
        // shows what it holds): still a Tasks row, the booking carrying it and the newer mail shown; out of Updates.
        let booked = thread("booked", hoursAgo: 40, group: "table", task: appointment("2026-11-21", time: "19:00"))
        let cancelled = thread("cancelled", hoursAgo: 1, group: "table")
        let rows = TabRows(
            updates: [confirmed, moved, booked, cancelled], tasks: [confirmed, moved, booked], today: monday)
        #expect(rows.tasks.map(\.threadIDs) == [["cancelled", "booked"], ["moved", "confirmed"]])
        #expect(
            rows.tasks.map(\.carrier.id) == ["booked", "moved"] && rows.tasks.map(\.shown.id) == ["cancelled", "moved"])
        // Each row's section and place are its carrier's: the booking on Saturday this week, the move next Monday.
        #expect(rows.tasks.map(\.section) == [.thisWeek, .later])
        #expect(rows.updates.isEmpty)
        // A thread in both lists counts once.
        #expect(rows.tasks.flatMap(\.threadIDs).count == Set(rows.tasks.flatMap(\.threadIDs)).count)
        // A group with no open task is an Updates row: a newer past appointment and an older mail without a task.
        let past = thread("past", hoursAgo: 3, group: "dentist", task: appointment("2026-11-10"))
        let note = thread("note", hoursAgo: 50, group: "dentist")
        let quiet = TabRows(updates: [past, note], tasks: [past], today: monday)
        #expect(quiet.tasks.isEmpty && quiet.updates.map(\.threadIDs) == [["past", "note"]])
        // An older open to-do under that newer past appointment carries the row, tomorrow's.
        let older = thread("older", hoursAgo: 60, group: "dentist", task: todo("2026-11-17"))
        let carried = TabRows(updates: [past, older], tasks: [past, older], today: monday)
        #expect(carried.tasks.first?.carrier.id == "older" && carried.tasks.first?.shown.id == "past")
        #expect(carried.tasks.first?.section == .tomorrow && carried.updates.isEmpty)
    }

    @Test func theTasksRowsAreBySectionThenByDate() {
        let rows = TabRows(
            updates: [],
            tasks: [
                thread("no_date", hoursAgo: 1, task: todo()),
                thread("later", task: todo("2026-12-01")),
                thread("overdue_old", task: todo("2026-11-10")),
                thread("today", task: todo("2026-11-16", time: "14:30")),
                thread("overdue_recent", task: todo("2026-11-14")),
                thread("tomorrow", task: todo("2026-11-17")),
            ], today: monday)
        // Overdue oldest first, as every dated section.
        #expect(
            rows.tasks.map(\.shown.id) == ["overdue_old", "overdue_recent", "today", "tomorrow", "later", "no_date"])
    }

    // MARK: Words

    @Test func aTasksRowSaysWhatToDoAndWhen() {
        let inbox: Inbox? = nil
        let row = TaskWords(
            thread("a", task: todo("2026-11-17", time: "09:30")), inbox: inbox, today: monday, twelveHour: false)
        #expect(row.title == "Give consent · tomorrow, 09:30")
        let window = TaskWords(
            thread("b", task: appointment("2026-11-19", time: "09:40", end: "10:10")), inbox: inbox, today: monday,
            twelveHour: false)
        #expect(window.title == "Check-up · Thu, 09:40–10:10")
        #expect(
            TaskWords(thread("c", task: todo()), inbox: inbox, today: monday, twelveHour: false).title == "Give consent"
        )
        // No action: the summary, the subject under it with the sender; else the subject.
        var summed = thread("d", task: MailTask(kind: .todo, source: .person))
        summed.summary = "Asks you to sign the lease by Friday."
        summed.sender = "landlord@harbor.example"
        let words = TaskWords(summed, inbox: inbox, today: monday, twelveHour: false)
        #expect(words.title == "Asks you to sign the lease by Friday.")
        #expect(!words.subtitle.contains("sign the lease"))
        #expect(
            TaskWords(
                thread("Lease", task: MailTask(kind: .todo, source: .person)), inbox: inbox, today: monday,
                twelveHour: false
            ).title == "Lease")
        // On the iPhone the mail's time stays off a Tasks row, as off an event's: the title says when it's due. On the
        // Mac it shows under the pointer, as on every row; Home's rows keep it on the iPhone.
        #expect(!HomeItem.showsTime(words: row, pointer: false) && HomeItem.showsTime(words: row, pointer: true))
        #expect(HomeItem.showsTime(words: nil, pointer: false))
    }

    @Test func theUndoStripAndTheMenusSayTheTasksChoices() {
        #expect(ActionWords.done(.task()) == "Added to Tasks.")
        #expect(ActionWords.done(.notTask) == "Not a task.")
        let plain = thread("plain", category: .conversation)
        let tasked = thread("tasked", task: todo())
        func acts(_ items: [RowMenu.Item]) -> [ActionInput] {
            items.compactMap { if case .act(_, let input, _) = $0 { input } else { nil } }
        }
        #expect(acts(RowMenu.items(for: plain, now: now, tasks: true)).contains(.task()))
        #expect(!acts(RowMenu.items(for: plain, now: now, tasks: true)).contains(.notTask))
        #expect(acts(RowMenu.items(for: tasked, now: now, tasks: true)).contains(.notTask))
        // A server without Tasks: neither.
        let older = acts(RowMenu.items(for: plain, now: now))
        #expect(!older.contains(.task()) && !older.contains(.notTask))
        #expect(RowMenu.items(for: plain, now: now, tasks: true).contains(.act("Add to Tasks", .task())))
    }

    // MARK: Updates beside Tasks

    @Test func updatesLeaveOutWhatTasksTakesOnlyOnAServerWithTasks() async throws {
        // The sample's five tasks (core's, since the `tasks` branch): Riverside Energy's meter reading, due Saturday;
        // the walking boots to pick up from the locker tomorrow (their parcel's group); Harbor & Pine's renewal, a
        // conversation's request due Friday; and the check-up group, whose newest mail (moved) is an appointment next
        // Monday.
        let store = try await MailStore.sample()
        let berlin = try #require(TimeZone(identifier: "Europe/Berlin"))
        let today = CalendarDay(store.now, in: berlin)
        let older = NotificationSections(store.lists, inbox: nil, today: today, now: store.now, timeZone: berlin)
        #expect(older.all.map(\.id).contains("thr_25"))
        let withTasks = NotificationSections(
            store.lists, inbox: nil, today: today, now: store.now, timeZone: berlin, tasks: true)
        #expect(!withTasks.all.map(\.id).contains("thr_25") && !withTasks.all.map(\.id).contains("thr_20"))
        // The rest still by arrival: the code, the parcel out for delivery, the order shipped.
        #expect(withTasks.rows.map(\.shown.id) == ["thr_15", "thr_19", "thr_11"])
        let tasks = TaskSections(store.lists, inbox: nil, today: today, now: store.now)
        #expect(tasks.parts.map(\.section) == [.overdue, .tomorrow, .thisWeek, .later])
        #expect(
            tasks.rows.map(\.threadIDs) == [
                ["thr_22"], ["thr_21", "thr_24", "thr_23"], ["thr_1"], ["thr_25", "thr_20"],
            ])
        // The request stays in Home too: only notifications are taken. Kestrel's invoice is no task any more.
        #expect(TaskRules.isTaken(try #require(store.lists.thread(id: "thr_25")), today: today))
        #expect(TaskRules.isTaken(try #require(store.lists.thread(id: "thr_22")), today: today))
        #expect(!TaskRules.isTaken(try #require(store.lists.thread(id: "thr_1")), today: today))
        #expect(store.lists.thread(id: "thr_6")?.task == nil)
        // The tab's dot counts the same threads.
        #expect(
            TabNews.threads(on: .tasks, in: store.lists, inbox: nil, now: store.now, tasks: true).map(\.id)
                == ["thr_22", "thr_21", "thr_24", "thr_23", "thr_1", "thr_25", "thr_20"])
        #expect(TabNews.threads(on: .tasks, in: store.lists, inbox: nil, now: store.now).isEmpty)
        #expect(TasksView.emptyWords == "Nothing to do.")
    }

    // MARK: The iPhone's row

    @Test func fiveTabsLeaveRoomToNameOnlyShortTabsOnTheWidestPhones() {
        // Geist at 14 points as CoreText measures it; the row has 343 points on a 375-point screen, 361 on a 393 and
        // 370 on a 402.
        let geist: [String: CGFloat] = [
            "Home": 38, "Tasks": 37, "Updates": 54, "Feed": 32, "Receipts": 57, "1": 6, "12": 12,
        ]
        let items = TopBar.items(place: .tab(.home), reading: false, compact: true, tasks: true)
        #expect(items.count == 7)
        func fits(_ chosen: Tab, count: String?, room: CGFloat) -> Bool {
            BarFit.fits(
                items, room: room,
                title: { $0 == .tab(chosen) ? chosen.title : $0 == .screening ? count : nil },
                words: { geist[$0] ?? 0 }, measures: ControlSize.phone)
        }
        // Feed named needs 358 with Screening empty, Tasks 363, Home 364, Updates 380 and Receipts 383.
        #expect(fits(.reads, count: nil, room: 361) && !fits(.reads, count: "1", room: 361))
        #expect(fits(.tasks, count: "1", room: 370) && !fits(.tasks, count: nil, room: 361))
        #expect(fits(.home, count: "1", room: 370) && !fits(.home, count: "12", room: 370))
        #expect(!fits(.notifications, count: nil, room: 370) && !fits(.receipts, count: nil, room: 370))
        // Every tab fits as an icon.
        #expect(BarFit.fits(items, room: 343, title: { _ in nil }, words: { _ in 0 }, measures: ControlSize.phone))
    }
}
