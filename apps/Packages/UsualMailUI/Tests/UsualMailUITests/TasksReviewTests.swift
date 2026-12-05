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
        let row = try #require(TaskRules.row(of: moved, in: store.lists, today: monday, now: store.now))
        #expect(row.threadIDs == ["thr_25", "thr_20"])
        #expect(TaskRules.row(of: first, in: store.lists, today: monday, now: store.now)?.threadIDs == row.threadIDs)
        // Its words are the move's, the latest arrival, even on the first mail's page.
        #expect(row.shown.id == "thr_25" && row.shown.task?.due?.time == "09:40")
        // Checked: both done, so no Later row comes back with the time from before the move.
        await store.perform(.done, on: row.threadIDs)
        #expect(!taskRows().contains { $0.contains("thr_20") || $0.contains("thr_25") })
        #expect(TaskRules.row(of: first, in: store.lists, today: monday, now: store.now) == nil)
        // Undo puts both back, as one row.
        await store.undoLastAction()
        #expect(taskRows().contains(["thr_25", "thr_20"]))
    }

    @Test func aTaskShowsOnlyWhileOpenInALiveList() async throws {
        let store = try await MailStore.sample(keepsActions: true)
        var boots = try #require(store.lists.thread(id: "thr_21"))
        #expect(TaskRules.isLive(boots, today: monday, now: store.now))
        #expect(TaskRules.row(of: boots, in: store.lists, today: monday, now: store.now) != nil)
        // Done (a mail search found): no mark, and no task line, whose check would do nothing.
        var done = boots
        done.done = true
        #expect(!TaskRules.isLive(done, today: monday, now: store.now))
        // Snoozed and waiting: none until it comes back.
        var snoozed = boots
        snoozed.comeBackAt = store.now.addingTimeInterval(3_600)
        #expect(!TaskRules.isLive(snoozed, today: monday, now: store.now))
        #expect(TaskRules.isLive(snoozed, today: monday, now: store.now.addingTimeInterval(7_200)))
        // Screened, or a past appointment: none.
        var screened = boots
        screened.screened = true
        #expect(!TaskRules.isLive(screened, today: monday, now: store.now))
        boots.task = pastAppointment
        #expect(!TaskRules.isLive(boots, today: monday, now: store.now))
        // On the mail page, the copy decides: the meter reading's mail open, then done, the line goes.
        let reading = try #require(store.lists.thread(id: "thr_22"))
        #expect(TaskRules.row(of: reading, in: store.lists, today: monday, now: store.now) != nil)
        await store.perform(.done, on: ["thr_22"])
        #expect(TaskRules.row(of: reading, in: store.lists, today: monday, now: store.now) == nil)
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
