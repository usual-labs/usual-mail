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

    @Test func theMailPagesCheckMarksTheWholeGroupDoneAndUndoBringsItBack() async throws {
        // Actions kept, with their undo, as a server would take them.
        let store = try await MailStore.sample(keepsActions: true)
        func taskRows() -> [[String]] {
            TaskSections(store.lists, inbox: nil, today: monday, now: store.now).rows.map(\.threadIDs)
        }
        // The check-up moved (thr_25) and its first confirmation (thr_20): one row, opened from either mail.
        let moved = try #require(store.lists.thread(id: "thr_25"))
        let first = try #require(store.lists.thread(id: "thr_20"))
        let row = try #require(TaskRules.row(of: moved, in: store.lists, today: monday, now: store.now, tasks: true))
        #expect(row.threadIDs == ["thr_25", "thr_20"])
        #expect(
            TaskRules.row(of: first, in: store.lists, today: monday, now: store.now, tasks: true)?.threadIDs
                == row.threadIDs)
        // Its words are the move's, the latest arrival, even on the first mail's page.
        #expect(row.shown.id == "thr_25" && row.shown.task?.due?.time == "09:40")
        // Checked: both done, so no Later row comes back with the time from before the move.
        await store.perform(.done, on: row.threadIDs)
        #expect(!taskRows().contains { $0.contains("thr_20") || $0.contains("thr_25") })
        #expect(TaskRules.row(of: first, in: store.lists, today: monday, now: store.now, tasks: true) == nil)
        // Undo puts both back, as one row.
        await store.undoLastAction()
        #expect(taskRows().contains(["thr_25", "thr_20"]))
    }

    @Test func aTaskShowsOnlyWhileOpenInALiveList() async throws {
        // The index every task control follows (the row's mark, the mail page's line, check and menus).
        func index(_ store: MailStore, tasks: Bool = true) -> TaskRowIndex {
            TaskRowIndex(store.lists, today: monday, now: store.now, tasks: tasks)
        }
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
        // On a server without Tasks: nothing, so no mark, line or working check stays after a downgrade.
        #expect(index(store, tasks: false).row(of: "thr_21") == nil)
        let reading = try #require(store.lists.thread(id: "thr_22"))
        #expect(TaskRules.row(of: reading, in: store.lists, today: monday, now: store.now, tasks: false) == nil)
        #expect(TaskRules.pageChoice(for: reading, in: store.lists, today: monday, now: store.now, tasks: false) == nil)
        // Done (a mail search found): out of the copy's lists, so none; the open mail's line goes.
        #expect(TaskRules.row(of: reading, in: store.lists, today: monday, now: store.now, tasks: true) != nil)
        await store.perform(.done, on: ["thr_22"])
        #expect(TaskRules.row(of: reading, in: store.lists, today: monday, now: store.now, tasks: true) == nil)
        #expect(index(store).row(of: "thr_22") == nil)
    }

    // MARK: Every task control on the mail page follows the row (the narrow review of 2026-12-05)

    @Test func theBarsArchiveOnAMailInATasksRowActsOnTheRow() async throws {
        let store = try await MailStore.sample(keepsActions: true)
        func together(_ action: ActionInput, _ id: String, tasks: Bool = true) -> [String] {
            TaskRules.together(action, on: id, in: store.lists, today: monday, now: store.now, tasks: tasks)
        }
        // The check-up opened from Tasks: Archive and "Not a task" on both its mails; anything else on the one.
        #expect(together(.done, "thr_25") == ["thr_25", "thr_20"])
        #expect(together(.done, "thr_20") == ["thr_25", "thr_20"])
        #expect(together(.notTask, "thr_20") == ["thr_25", "thr_20"])
        #expect(together(.trash, "thr_25") == ["thr_25"] && together(.read, "thr_25") == ["thr_25"])
        // Out of a Tasks row, or without Tasks: the mail alone.
        #expect(together(.done, "thr_19") == ["thr_19"])
        #expect(together(.done, "thr_25", tasks: false) == ["thr_25"])
        // Archived from the bar: no Later row at 12:00 comes back; Undo brings both.
        await store.perform(.done, on: together(.done, "thr_25"))
        #expect(TaskRowIndex(store.lists, today: monday, now: store.now, tasks: true).row(of: "thr_20") == nil)
        await store.undoLastAction()
        #expect(
            TaskRowIndex(store.lists, today: monday, now: store.now, tasks: true).row(of: "thr_20")?.threadIDs
                == ["thr_25", "thr_20"])
    }

    @Test func aMailInARowsGroupWithoutATaskOfItsOwnOffersNotATask() async throws {
        let store = try await MailStore.sample()
        // thr_23, the boots' first mail: no task of its own, but in the boots' row, so its page shows the line, its
        // rows the mark, and its menu "Not a task" for the whole row.
        let first = try #require(store.lists.thread(id: "thr_23"))
        #expect(first.task == nil)
        let index = TaskRowIndex(store.lists, today: monday, now: store.now, tasks: true)
        #expect(index.row(of: "thr_23")?.threadIDs == ["thr_21", "thr_24", "thr_23"])
        #expect(
            TaskRules.pageChoice(for: first, in: store.lists, today: monday, now: store.now, tasks: true) == .notTask)
        #expect(
            TaskRules.together(.notTask, on: "thr_23", in: store.lists, today: monday, now: store.now, tasks: true)
                == ["thr_21", "thr_24", "thr_23"])
        // Its check says how many it archives.
        #expect(TaskCheck.hint(count: 3) == "Archives these 3 mails and takes them off Tasks.")
        #expect(TaskCheck.hint(count: 1) == "Archives it and takes it off Tasks.")
    }

    @Test func notATaskOnTheRowTakesItAllOffAndAnOlderTaskLeftAloneShowsNowhere() async throws {
        let store = try await MailStore.sample(keepsActions: true)
        func index() -> TaskRowIndex { TaskRowIndex(store.lists, today: monday, now: store.now, tasks: true) }
        // "Not a task" from thr_20's page acts on the row: neither keeps its task, so neither a line nor a mark.
        await store.perform(
            .notTask,
            on: TaskRules.together(.notTask, on: "thr_20", in: store.lists, today: monday, now: store.now, tasks: true))
        #expect(store.lists.thread(id: "thr_20")?.task == nil && store.lists.thread(id: "thr_25")?.task == nil)
        #expect(index().row(of: "thr_20") == nil)
        await store.undoLastAction()
        #expect(index().row(of: "thr_20") != nil)
        // "Not a task" on the move alone (another device, an agent): thr_20 keeps an open task, but its group's latest
        // arrival has none, so it is in no Tasks row: no mark on its rows, no line on its page, and its menu doesn't
        // offer "Not a task" for a task that doesn't show.
        await store.perform(.notTask, on: ["thr_25"])
        let first = try #require(store.lists.thread(id: "thr_20"))
        #expect(first.task != nil && index().row(of: "thr_20") == nil)
        #expect(TaskRules.pageChoice(for: first, in: store.lists, today: monday, now: store.now, tasks: true) == nil)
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
