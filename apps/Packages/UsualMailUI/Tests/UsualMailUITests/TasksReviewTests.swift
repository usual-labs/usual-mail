import Foundation
import Testing
import UsualMailKit

@testable import UsualMailUI

/// The final apps review of 2026-12-05: the mail page's check on the whole group, a task shown only while it is open
/// in a live list, the menus' choices, Home without what Tasks takes, the Tasks tab gone with the server's Tasks, and
/// the tour's slide kept by identity.
@MainActor
struct TasksReviewTests {
    /// The sample's Monday, 16 Nov 2026.
    let monday = CalendarDay("2026-11-16")!

    private func thread(_ id: String, category: UsualMailKit.Category = .notification, task: MailTask?) -> MailThread {
        MailThread(
            id: id, inboxId: "inb_personal", subject: id, lastMessageAt: Date(timeIntervalSince1970: 1_800_000_000),
            category: category, task: task)
    }

    private func todo(_ date: String? = nil) -> MailTask {
        MailTask(kind: .todo, action: "Give consent", due: date.map { TaskDue(date: $0) }, source: .ai)
    }

    private var pastAppointment: MailTask {
        MailTask(kind: .appointment, action: "Dentist", due: TaskDue(date: "2026-11-10"), source: .ai)
    }

    // MARK: The mail page's check

    /// The Tasks row index as a window builds it, on the sample's Monday.
    private func index(_ store: MailStore, tasks: Bool = true, today: CalendarDay? = nil) -> TaskRowIndex {
        TaskRowIndex(store.lists, today: today ?? monday, now: store.now, tasks: tasks)
    }

    @Test func theMailPagesCheckMarksTheWholeGroupDoneAndUndoBringsItBack() async throws {
        // Actions kept, with their undo, as a server would take them.
        let store = try await MailStore.sample(keepsActions: true)
        func taskRows() -> [[String]] {
            TaskSections(store.lists, inbox: nil, today: monday, now: store.now).rows.map(\.threadIDs)
        }
        // The check-up moved (thr_25) and its first confirmation (thr_20): one row, opened from either mail.
        let row = try #require(index(store).row(of: "thr_25"))
        #expect(row.threadIDs == ["thr_25", "thr_20"])
        #expect(index(store).row(of: "thr_20")?.threadIDs == row.threadIDs)
        // Its words are the move's, the latest arrival, even on the first mail's page.
        #expect(row.shown.id == "thr_25" && row.shown.task?.due?.time == "09:40")
        // The check (`TaskLine`) acts on the row's threads: both done, no Later row at 12:00 comes back.
        await store.perform(.done, on: row.threadIDs)
        #expect(!taskRows().contains { $0.contains("thr_20") || $0.contains("thr_25") })
        #expect(index(store).row(of: "thr_20") == nil)
        // Undo puts both back, as one row.
        await store.undoLastAction()
        #expect(taskRows().contains(["thr_25", "thr_20"]))
    }

    @Test func aTaskShowsOnlyWhileOpenInALiveList() async throws {
        let store = try await MailStore.sample(keepsActions: true)
        #expect(index(store).row(of: "thr_21") != nil)
        // Snoozed and waiting: its group's row goes until it comes back (the group's others have no task).
        var data = SampleData.bundled
        let boots = try #require(data.threads.firstIndex { $0.id == "thr_21" })
        data.threads[boots].comeBackAt = data.now.addingTimeInterval(3_600)
        let snoozed = try await MailStore.sample(data)
        #expect(index(snoozed).row(of: "thr_21") == nil && index(snoozed).row(of: "thr_23") == nil)
        // A past appointment: none.
        var past = SampleData.bundled
        for id in ["thr_20", "thr_25"] {
            let at = try #require(past.threads.firstIndex { $0.id == id })
            past.threads[at].task = pastAppointment
        }
        #expect(index(try await MailStore.sample(past)).row(of: "thr_25") == nil)
        // On a server without Tasks: nothing, so no mark, line, working check or menu choice stays after a downgrade.
        #expect(index(store, tasks: false).row(of: "thr_21") == nil)
        let reading = try #require(store.lists.thread(id: "thr_22"))
        #expect(
            TaskRules.menuChoice(for: reading, index: index(store, tasks: false), today: monday, tasks: false) == nil)
        // Done (a mail search found): out of the copy's lists, so in no row; the open mail's line goes.
        #expect(index(store).row(of: "thr_22") != nil)
        await store.perform(.done, on: ["thr_22"])
        #expect(index(store).row(of: "thr_22") == nil)
    }

    // MARK: Every task control follows the row, but Archive is the open mail's alone (the last check of 2026-12-05)

    @Test func archiveActsOnTheOpenMailAloneAndNotATaskOnItsRow() async throws {
        let store = try await MailStore.sample(keepsActions: true)
        func together(_ action: ActionInput, _ id: String, tasks: Bool = true) -> [String] {
            TaskRules.together(action, on: id, index: index(store, tasks: tasks))
        }
        // Archive on the open mail alone, in a Tasks row or not: the boots' first mail found by search or pinned is
        // archived without the others, so the walking boots' task stays.
        #expect(together(.done, "thr_23") == ["thr_23"])
        #expect(together(.done, "thr_25") == ["thr_25"])
        #expect(together(.trash, "thr_25") == ["thr_25"] && together(.read, "thr_25") == ["thr_25"])
        // "Not a task" on the row's threads; out of a row, or without Tasks, on the mail alone.
        #expect(together(.notTask, "thr_20") == ["thr_25", "thr_20"])
        #expect(together(.notTask, "thr_19") == ["thr_19"])
        #expect(together(.notTask, "thr_25", tasks: false) == ["thr_25"])
        await store.perform(.done, on: together(.done, "thr_23"))
        #expect(store.lists.thread(id: "thr_21")?.task != nil && index(store).row(of: "thr_21") != nil)
    }

    @Test func aMailInARowsGroupWithoutATaskOfItsOwnOffersNotATask() async throws {
        let store = try await MailStore.sample()
        // thr_23, the boots' first mail: no task of its own, but in the boots' row, so its page shows the line, its
        // rows the mark, and its menus "Not a task" for the whole row.
        let first = try #require(store.lists.thread(id: "thr_23"))
        #expect(first.task == nil)
        #expect(index(store).row(of: "thr_23")?.threadIDs == ["thr_21", "thr_24", "thr_23"])
        #expect(TaskRules.menuChoice(for: first, index: index(store), today: monday, tasks: true) == .notTask)
        #expect(TaskRules.together(.notTask, on: "thr_23", index: index(store)) == ["thr_21", "thr_24", "thr_23"])
        // The row's right-click menu offers the same.
        let now = store.now
        let items = RowMenu.items(for: first, now: now, tasks: true, index: index(store))
        #expect(items.contains(.act("Not a task", .notTask)) && !items.contains(.act("Add to Tasks", .task())))
        // Its check says how many it archives.
        #expect(TaskCheck.hint(count: 3) == "Archives these 3 mails and takes them off Tasks.")
        #expect(TaskCheck.hint(count: 1) == "Archives it and takes it off Tasks.")
        #expect(TaskCheck.refusedWords(for: .done) == "Couldn't archive: one of these mails changed. Try again.")
    }

    @Test func notATaskOnTheRowTakesItAllOffAndAnOlderTaskLeftAloneCanStillBeDismissed() async throws {
        let store = try await MailStore.sample(keepsActions: true)
        // Since the server gives a group's AI task to its newest thread only, the check-up's first confirmation has no
        // task of its own, but is in the move's row: its page shows the line and offers "Not a task" for the row.
        let first = try #require(store.lists.thread(id: "thr_20"))
        #expect(first.task == nil && index(store).row(of: "thr_20")?.threadIDs == ["thr_25", "thr_20"])
        #expect(TaskRules.menuChoice(for: first, index: index(store), today: monday, tasks: true) == .notTask)
        // "Not a task" from thr_20's page acts on the row: the move's task goes, so neither a line nor a mark.
        await store.perform(.notTask, on: TaskRules.together(.notTask, on: "thr_20", index: index(store)))
        #expect(store.lists.thread(id: "thr_25")?.task == nil && index(store).row(of: "thr_20") == nil)
        await store.undoLastAction()
        #expect(index(store).row(of: "thr_20") != nil)
        // An older thread that still carries its own task (written by an older build, or by a person or an agent):
        // "Not a task" on the move alone leaves the group a Tasks row (the group rule of 29b37f6: any open task),
        // carried now by the older thread at its own time; its page shows that line, and "Not a task" acts on the row.
        var data = SampleData.bundled
        let older = try #require(data.threads.firstIndex { $0.id == "thr_20" })
        data.threads[older].task = MailTask(
            kind: .appointment, action: "Check-up with Dr. Moor", due: TaskDue(date: "2026-11-23", time: "12:00"),
            source: .person)
        let kept = try await MailStore.sample(data, keepsActions: true)
        await kept.perform(.notTask, on: ["thr_25"])
        let left = try #require(kept.lists.thread(id: "thr_20"))
        let row = try #require(index(kept).row(of: "thr_20"))
        #expect(left.task != nil && row.carrier.id == "thr_20" && row.shown.id == "thr_25")
        #expect(row.carrier.task?.due?.time == "12:00")
        #expect(TaskRules.menuChoice(for: left, index: index(kept), today: monday, tasks: true) == .notTask)
        #expect(TaskRules.together(.notTask, on: "thr_20", index: index(kept)) == ["thr_25", "thr_20"])
    }

    @Test func everyRowMenusNotATaskTakesTheWholeRowOff() async throws {
        // The final review of 2026-12-05: search "Dr. Moor", right-click the older confirmation (no task of its own; the
        // move carries it), "Not a task": it took the task off that one mail only and the row stayed. Every row menu
        // now acts through `RowMenu.targets`: Search's, the Inbox page's and the Feed's rows stand for their one
        // thread, Home's group rows for their group, and "Not a task" on a mail in a Tasks row for that row.
        let store = try await MailStore.sample(keepsActions: true)
        let confirmed = try #require(store.lists.thread(id: "thr_20"))
        let parcel = try #require(store.lists.thread(id: "thr_19"))
        func targets(_ action: ActionInput, _ thread: MailThread, _ threads: [String]) -> [String] {
            RowMenu.targets(of: action, for: thread, threads: threads, index: index(store))
        }
        #expect(targets(.notTask, confirmed, ["thr_20"]) == ["thr_25", "thr_20"])
        #expect(
            targets(.done, confirmed, ["thr_20"]) == ["thr_20"] && targets(.read, confirmed, ["thr_20"]) == ["thr_20"])
        #expect(targets(.notTask, parcel, ["thr_19"]) == ["thr_19"])
        // A group's row keeps its group for everything else.
        #expect(targets(.read, confirmed, ["thr_25", "thr_20"]) == ["thr_25", "thr_20"])
        // The older hit's menu offers it, and choosing it takes the row off: the move's task goes too.
        let items = RowMenu.items(for: confirmed, now: store.now, tasks: true, index: index(store))
        #expect(items.contains(.act("Not a task", .notTask)))
        await store.perform(.notTask, on: targets(.notTask, confirmed, ["thr_20"]))
        #expect(store.lists.thread(id: "thr_25")?.task == nil && index(store).row(of: "thr_20") == nil)
    }

    @Test func aSnoozedOrDoneMailsOwnTaskCanAlwaysBeDismissed() async throws {
        // The last check of 2026-12-05: "Not a task" had gone for a snoozed mail with an open task, and a done one
        // search found; a wrong task must be dismissable at any time, on the mail alone.
        let store = try await MailStore.sample()
        var snoozed = try #require(store.lists.thread(id: "thr_22"))
        snoozed.comeBackAt = store.now.addingTimeInterval(3_600)
        var done = snoozed
        done.comeBackAt = nil
        done.done = true
        let empty = TaskRowIndex()
        for thread in [snoozed, done] {
            #expect(TaskRules.menuChoice(for: thread, index: empty, today: monday, tasks: true) == .notTask)
            #expect(TaskRules.together(.notTask, on: thread.id, index: empty) == [thread.id])
            #expect(
                RowMenu.items(for: thread, now: store.now, tasks: true, index: empty).contains(
                    .act("Not a task", .notTask)))
        }
    }

    @Test func theIndexIsBuiltOncePerChangeOfTheCopyAndPerDay() async throws {
        let store = try await MailStore.sample(keepsActions: true)
        let cache = TaskRowIndex.Cache()
        let first = cache.index(of: store, today: monday)
        #expect(cache.index(of: store, today: monday) == first && cache.builds == 1)
        // The copy changes: built again, without the archived mail.
        await store.perform(.done, on: ["thr_22"])
        let after = cache.index(of: store, today: monday)
        #expect(cache.builds == 2 && after.row(of: "thr_22") == nil && first.row(of: "thr_22") != nil)
        // The day moves on: built again, the boots due tomorrow now due today.
        let tuesday = try #require(CalendarDay("2026-11-17"))
        #expect(after.row(of: "thr_21")?.section == .tomorrow)
        #expect(cache.index(of: store, today: tuesday).row(of: "thr_21")?.section == .today && cache.builds == 3)
    }

    // MARK: The menus

    @Test func theMenusOfferTasksOnlyWhereItChangesSomething() {
        #expect(TaskRules.choice(for: thread("plain", task: nil), today: monday) == .add)
        #expect(TaskRules.choice(for: thread("open", task: todo("2026-11-18")), today: monday) == .notTask)
        // A past appointment closed by itself: neither.
        #expect(TaskRules.choice(for: thread("past", task: pastAppointment), today: monday) == nil)
        // A screened mail never has a task on the server: neither.
        var screened = thread("screened", task: nil)
        screened.screened = true
        #expect(TaskRules.choice(for: screened, today: monday) == nil)
        // The row menu follows, on a server with Tasks.
        let now = Date(timeIntervalSince1970: 1_794_816_000)  // 16 Nov 2026, 08:00 UTC.
        func taskItems(_ thread: MailThread) -> [String] {
            RowMenu.items(for: thread, now: now, tasks: true).compactMap { item in
                if case .act(let title, _, _) = item, ["Add to Tasks", "Not a task"].contains(title) {
                    title
                } else {
                    nil
                }
            }
        }
        #expect(taskItems(thread("plain", task: nil)) == ["Add to Tasks"])
        #expect(taskItems(thread("open", task: todo())) == ["Not a task"])
        #expect(taskItems(thread("past", task: pastAppointment)).isEmpty)
        #expect(taskItems(screened).isEmpty)
    }

    // MARK: Home and the tabs

    @Test func homeLeavesOutWhatTasksTakesWhenTheSwitchIsFlipped() async throws {
        let store = try await MailStore.sample()
        let home = store.lists.home(inbox: nil)
        // Harbor & Pine's renewal, a conversation with an open request, stays in Home: only notifications are taken.
        #expect(home.contains { $0.id == "thr_1" })
        let today = HomeList(store.lists, inbox: nil, today: monday, tasks: true)
        #expect((today.new + today.seen).map(\.id) == home.map(\.id))
        // With `conversation` added to what Tasks takes (core's documented switch), it leaves Home.
        let flipped = TaskRules.leavingTaken(
            home, today: monday, tasks: true, takeFrom: [.notification, .conversation])
        #expect(!flipped.contains { $0.id == "thr_1" } && flipped.count == home.count - 1)
        // On a server without Tasks nothing is taken.
        #expect(
            TaskRules.leavingTaken(home, today: monday, tasks: false, takeFrom: [.notification, .conversation]).count
                == home.count)
    }

    @Test func theTasksTabGoneMovesTheMailStackToUpdates() {
        var nav = Navigation(place: .tab(.tasks))
        nav.tasksGone()
        #expect(nav.mailPlace == .tab(.notifications))
        // A mail being read stays open, over Updates now.
        var reading = Navigation(place: .tab(.tasks), reading: "thr_25")
        reading.tasksGone()
        #expect(reading.mailPlace == .tab(.notifications) && reading.reading == "thr_25")
        // Anywhere else stays.
        var home = Navigation(place: .tab(.reads))
        home.tasksGone()
        #expect(home.mailPlace == .tab(.reads))
    }

    // MARK: The welcome tour

    @Test func theTourKeepsItsSlideWhenTasksComesOrGoes() throws {
        let with = WhileWaitingStep.tour(tasks: true)
        let without = WhileWaitingStep.tour(tasks: false)
        let feed = try #require(with.first { $0.clip.resource.hasSuffix("-feed") }?.clip.resource)
        // The Feed's slide stays the Feed's, at its own place in each tour.
        #expect(with[WhileWaitingStep.position(of: feed, in: with)].clip.resource == feed)
        #expect(without[WhileWaitingStep.position(of: feed, in: without)].clip.resource == feed)
        #expect(WhileWaitingStep.position(of: feed, in: with) == WhileWaitingStep.position(of: feed, in: without) + 1)
        // Tasks' slide gone: the slide after it, Updates.
        let tasks = try #require(with.first { $0.clip.resource.hasSuffix("-tasks") }?.clip.resource)
        #expect(without[WhileWaitingStep.position(of: tasks, in: without)].clip.resource.hasSuffix("-updates"))
        // Nothing chosen yet: the first.
        #expect(WhileWaitingStep.position(of: nil, in: with) == 0)
    }
}
