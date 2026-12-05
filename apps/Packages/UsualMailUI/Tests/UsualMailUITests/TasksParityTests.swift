import Foundation
import Testing
import UsualMailKit

@testable import UsualMailUI

/// The Swift port of core's Tasks rules checked against core itself (the final review of 2026-12-05): 210 seeded cases,
/// with 8 named ones for the group rule of 29b37f6 (a group with any open task a Tasks row, its carrier's task shown),
/// that `apps/scripts/tasks-parity.ts` ran through core's `tabRows`, `taskSection`, `takenByTasks` and `threadArrival`
/// (`Resources/tasks-parity.json`), with notification groups, codes, conversations and invoices, every task kind,
/// snoozed threads that came back, equal times, Berlin's daylight saving days, a year's end and a leap day. Run the
/// script again after changing either side (apps-tests.md).
struct TasksParityTests {
    private struct Fixture: Decodable {
        let cases: [Case]
    }

    private struct Case: Decodable {
        let today: String
        let threads: [Thread]
        let updates: [String]
        let tasks: [String]
        let expected: Expected
    }

    private struct Thread: Decodable {
        let id: String
        let inboxId: String
        let category: String
        let lastMessageAt: String
        let comeBackAt: String?
        let event: Event?
        /// What core's rules read of a task: its kind and when.
        let task: Task?

        struct Event: Decodable {
            let group: String?
        }

        struct Task: Decodable {
            let kind: TaskKind
            let due: TaskDue?
        }
    }

    private struct Expected: Decodable {
        let updates: [[String]]
        let tasks: [Row]
        let sections: [String: String?]
        let taken: [String: Bool]
        let arrival: [String: Double]
    }

    private struct Row: Decodable, Equatable {
        let threads: [String]
        let section: String
        /// The thread whose task the row shows and is placed by (core's `TabRow.carrier`).
        let carrier: String
    }

    /// Read beside this file, not as the test target's resource: a test target with resources of its own makes
    /// `Bundle.module` the test bundle in every test, and the app's own resources (the licence) are looked up there.
    private func fixture() throws -> Fixture {
        let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .appendingPathComponent("Resources/tasks-parity.json")
        return try JSONDecoder().decode(Fixture.self, from: Data(contentsOf: url))
    }

    private func date(_ text: String) throws -> Date {
        try Date(text, strategy: .iso8601)
    }

    private func thread(_ item: Thread) throws -> MailThread {
        MailThread(
            id: item.id, inboxId: item.inboxId, subject: item.id, lastMessageAt: try date(item.lastMessageAt),
            category: UsualMailKit.Category(rawValue: item.category), comeBackAt: try item.comeBackAt.map(date),
            event: item.event.map { NotificationEvent(group: $0.group) },
            task: item.task.map { MailTask(kind: $0.kind, due: $0.due, source: .ai) })
    }

    /// Core's names for the sections.
    private func name(_ section: TaskSection?) -> String? {
        switch section {
        case .overdue: "overdue"
        case .today: "today"
        case .tomorrow: "tomorrow"
        case .thisWeek: "this_week"
        case .later: "later"
        case .noDate: "no_date"
        case nil: nil
        }
    }

    @Test func thePortAnswersAsCoreDoes() throws {
        let cases = try fixture().cases
        // 8 named cases (a group with more than one open task, a snoozed older thread back) and 210 seeded ones.
        #expect(cases.count == 218)
        var differences: [String] = []
        for item in cases {
            let today = try #require(CalendarDay(item.today))
            let threads = try Dictionary(uniqueKeysWithValues: item.threads.map { ($0.id, try thread($0)) })
            let rows = TabRows(
                updates: item.updates.compactMap { threads[$0] }, tasks: item.tasks.compactMap { threads[$0] },
                today: today)
            let updates = rows.updates.map(\.threadIDs)
            let tasks = rows.tasks.map {
                Row(threads: $0.threadIDs, section: name($0.section) ?? "", carrier: $0.carrier.id)
            }
            if updates != item.expected.updates { differences.append("\(item.today) updates \(updates)") }
            if tasks != item.expected.tasks { differences.append("\(item.today) tasks \(tasks)") }
            for (id, thread) in threads {
                if let task = thread.task,
                    name(TaskRules.section(task, today: today)) != item.expected.sections[id] ?? nil
                {
                    differences.append("\(item.today) \(id) section")
                }
                if TaskRules.isTaken(thread, today: today) != item.expected.taken[id] {
                    differences.append("\(item.today) \(id) taken")
                }
                if (thread.arrival.timeIntervalSince1970 * 1000).rounded() != item.expected.arrival[id] {
                    differences.append("\(item.today) \(id) arrival")
                }
            }
        }
        #expect(differences.isEmpty, "\(differences.prefix(10))")
    }
}
