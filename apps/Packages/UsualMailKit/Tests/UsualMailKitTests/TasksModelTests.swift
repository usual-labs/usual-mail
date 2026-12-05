import Foundation
import Testing

@testable import UsualMailKit

/// Tasks in the Kit (docs/contract.md, "Tasks"; the owner's request of 2026-12-05): a thread's task, the counts and the
/// server's word for it, "Add to Tasks" and "Not a task" as shown before the server answers and as undo puts them back,
/// the Tasks list from the copy, and a refresh that reads the server's Tasks list when there is one.
@MainActor
struct TasksModelTests {
    private func thread(_ json: String) throws -> MailThread {
        try MailJSON.decoder().decode(MailThread.self, from: Data(json.utf8))
    }

    private let base =
        #""id":"thr_1","inboxId":"inb_1","subject":"s","snippet":"","participants":[],"lastMessageAt":"2026-11-16T08:52:00Z","messageCount":1,"unread":true,"hasAttachments":false,"category":"notification","categorizedBy":null,"screened":false,"done":false,"stack":null,"comeBackAt":null,"trashed":false,"version":3"#

    @Test func aThreadsTaskDecodesAsTheServerSendsIt() throws {
        let task = try thread(
            "{\(base),\"task\":{\"kind\":\"appointment\",\"action\":\"Check-up with Dr. Moor\",\"due\":{\"date\":\"2026-11-23\",\"time\":\"09:40\",\"endTime\":null},\"source\":\"ai\"}}"
        ).task
        #expect(
            task
                == MailTask(
                    kind: .appointment, action: "Check-up with Dr. Moor",
                    due: TaskDue(date: "2026-11-23", time: "09:40"),
                    source: .ai))
        // A person's task without words or a date; a kind and a source a newer server sends are kept.
        let bare = try thread(
            "{\(base),\"task\":{\"kind\":\"chore\",\"action\":null,\"due\":null,\"source\":\"calendar\"}}"
        ).task
        #expect(bare == MailTask(kind: .unknown("chore"), action: nil, due: nil, source: .unknown("calendar")))
        #expect(bare?.kind.isKnown == false && bare?.source.isKnown == false)
        // None from an older server, and none after "Not a task".
        #expect(try thread("{\(base)}").task == nil)
    }

    @Test func aTaskEncodesBackAndIsLeftOutWhenThereIsNone() throws {
        var withTask = try thread("{\(base)}")
        withTask.task = MailTask(kind: .todo, action: "Give consent", due: TaskDue(date: "2026-11-20"), source: .person)
        let again = try MailJSON.decoder().decode(MailThread.self, from: try MailJSON.encoder().encode(withTask))
        #expect(again.task == withTask.task)
        let none = String(decoding: try MailJSON.encoder().encode(try thread("{\(base)}")), as: UTF8.self)
        #expect(!none.contains("\"task\""))
    }

    @Test func theCountsAndTheServerSayWhetherThereAreTasks() throws {
        let counts = try MailJSON.decoder().decode(
            ThreadCounts.self,
            from: Data(
                #"{"home":1,"unread":0,"categories":{},"stacks":{},"waiting":0,"screened":0,"tasks":4}"#.utf8))
        #expect(counts.tasks == 4)
        let older = try MailJSON.decoder().decode(
            ThreadCounts.self,
            from: Data(#"{"home":1,"unread":0,"categories":{},"stacks":{},"waiting":0,"screened":0}"#.utf8))
        #expect(older.tasks == nil)
        #expect(counts.subtracting(ThreadCounts(tasks: 1)).tasks == 3)
        #expect(counts.subtracting(ThreadCounts()).tasks == 4)
        #expect(older.subtracting(ThreadCounts(tasks: 1)).tasks == nil)
        // Core's sample counts its four open tasks: three in the personal inbox, Harbor & Pine's in Northwind's. Since
        // the server gives a notification group's AI task to its newest thread only, the check-up's first confirmation
        // (thr_20) has none of its own.
        let sample = SampleData.bundled.counts
        #expect(sample.all.tasks == 4)
        let byInbox = Dictionary(uniqueKeysWithValues: sample.inboxes.map { ($0.inboxId, $0.counts.tasks) })
        #expect(byInbox == ["inb_northwind": 1, "inb_harbor": 0, "inb_personal": 3])
        let info = try MailJSON.decoder().decode(
            ServerInfo.self, from: Data(#"{"name":"usual-mail","version":"0.3.0","apiVersion":1,"tasks":true}"#.utf8))
        #expect(info.tasks == true)
        let before = try MailJSON.decoder().decode(
            ServerInfo.self, from: Data(#"{"name":"usual-mail","version":"0.2.0","apiVersion":1}"#.utf8))
        #expect(before.tasks == nil)
    }

    @Test func addToTasksAndNotATaskAsShownBeforeTheServerAnswers() throws {
        var done = try thread("{\(base)}")
        done.done = true
        // Added without details: the person's to-do with no words and no date, and no longer done.
        let added = done.applying(.task())
        #expect(added.task == MailTask(kind: .todo, source: .person) && !added.done)
        // Added over the AI's reading: its kind, words and date kept, the person's now.
        var read = try thread("{\(base)}")
        read.task = MailTask(kind: .appointment, action: "Check-up", due: TaskDue(date: "2026-11-23"), source: .ai)
        #expect(
            read.applying(.task()).task
                == MailTask(kind: .appointment, action: "Check-up", due: TaskDue(date: "2026-11-23"), source: .person))
        // Details given win over the AI's.
        let given = read.applying(.task(TaskInput(kind: .todo, action: "Call the dentist")))
        #expect(
            given.task
                == MailTask(kind: .todo, action: "Call the dentist", due: TaskDue(date: "2026-11-23"), source: .person))
        // An explicit null date takes the AI's date away; a date given replaces it.
        #expect(read.applying(.task(TaskInput(due: .some(nil)))).task?.due == nil)
        #expect(
            read.applying(.task(TaskInput(due: TaskDue(date: "2026-11-30")))).task?.due == TaskDue(date: "2026-11-30"))
        // Not a task: none, and nothing else changes.
        let notOne = read.applying(.notTask)
        #expect(notOne.task == nil && notOne.placement.done == read.done && notOne.category == read.category)
        // Undo puts the task back with the rest of the placement.
        var undone = notOne
        undone.placement = read.placement
        #expect(undone.task == read.task)
    }

    @Test func theTasksListComesFromTheCopy() throws {
        let now = try Date("2026-11-16T09:30:00Z", strategy: .iso8601)
        func make(_ id: String, inbox: String = "inb_1", hoursAgo: Double, task: Bool = true) -> MailThread {
            MailThread(
                id: id, inboxId: inbox, subject: id, lastMessageAt: now.addingTimeInterval(-hoursAgo * 3600),
                category: .notification, task: task ? MailTask(kind: .todo, source: .ai) : nil)
        }
        var waiting = make("waiting", hoursAgo: 1)
        waiting.comeBackAt = now.addingTimeInterval(3600)
        var cameBack = make("came_back", hoursAgo: 5)
        cameBack.comeBackAt = now.addingTimeInterval(-60)
        var stacked = make("stacked", hoursAgo: 3)
        stacked.stack = .replyLater
        var request = make("request", hoursAgo: 2)
        request.category = .conversation
        let lists = MailLists(categories: [
            .notification: [
                make("old", hoursAgo: 10), waiting, cameBack, stacked, make("none", hoursAgo: 0, task: false),
            ],
            .conversation: [request, make("elsewhere", inbox: "inb_2", hoursAgo: 4)],
        ])
        // Newest mail first; waiting ones and threads without a task left out, stacked and returned ones kept.
        #expect(lists.tasks(inbox: nil, now: now).map(\.id) == ["request", "stacked", "elsewhere", "came_back", "old"])
        #expect(lists.tasks(inbox: "inb_2", now: now).map(\.id) == ["elsewhere"])
        // Once its time has come, the waiting one is back.
        #expect(lists.tasks(inbox: nil, now: now.addingTimeInterval(7200)).map(\.id).contains("waiting"))
    }

    @Test func aStoreKnowsItsServerHasTasks() async throws {
        let store = try await makeStore(SampleServer())
        store.counts = Counts(all: ThreadCounts(), inboxes: [], version: 1)
        #expect(!store.hasTasks)
        store.counts = Counts(all: ThreadCounts(tasks: 0), inboxes: [], version: 2)
        #expect(store.hasTasks)
        store.counts = nil
        store.serverInfo = ServerInfo(name: "usual-mail", version: "0.3.0", apiVersion: 1, tasks: true)
        #expect(store.hasTasks)
    }

    @Test func aRefreshReadsTheServersTasksListWhenItHasOne() async throws {
        var data = SampleData.bundled
        data.counts.all.tasks = 1
        // A task on a thread in no category list this sample serves: only the Tasks list brings it.
        var task = data.threads[0]
        task.id = "thr_task_only"
        task.category = .unknown("chore")
        task.task = MailTask(kind: .todo, action: "Sign the form", source: .person)
        data.threads.append(task)
        let server = SampleServer(data)
        let store = try await makeStore(server)
        await store.refresh()
        #expect(store.lists.tasks(inbox: nil, now: data.now).map(\.id).contains("thr_task_only"))
        #expect(server.requests.contains { $0.url?.path == "/v1/tasks" })
        // A server without Tasks answers `not_found`; the refresh goes on without it (every other refresh here).
        let older = SampleServer()
        let plain = try await makeStore(older)
        await plain.refresh()
        #expect(plain.problem == nil)
        #expect(!plain.lists.threads(in: .notification, inbox: nil).isEmpty)
    }
}
