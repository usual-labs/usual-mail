import Foundation

/// What needs doing on a thread, or when to be somewhere (`Task` in core's `tasks.ts`; docs/contract.md, "Tasks"; the
/// owner's request of 2026-12-05): a to-do or an appointment the server's AI read in a notification, a request it read
/// in a conversation, or a task a person, an agent or a rule added. A mark beside the category, not one. `MailTask` here
/// because Swift's concurrency already has a `Task`. Absent while the thread has none, after "Not a task", always while
/// it is screened, and on every server older than Tasks (`ServerInfo.tasks`).
public struct MailTask: Codable, Hashable, Sendable {
    public var kind: TaskKind
    /// What to do, a short plain line in English: an imperative for a to-do or a request ("Give consent"), a noun
    /// phrase for an appointment ("Dentist appointment"). Nil when nobody named one: show the summary, else the subject.
    /// Plain text, never HTML.
    public var action: String?
    /// A to-do's or request's deadline, an appointment's moment; nil when no date is known (the "No date" section).
    public var due: TaskDue?
    /// Who decided it is a task.
    public var source: TaskSource

    public init(kind: TaskKind, action: String? = nil, due: TaskDue? = nil, source: TaskSource) {
        self.kind = kind
        self.action = action
        self.due = due
        self.source = source
    }

    enum CodingKeys: String, CodingKey {
        case kind, action, due, source
    }

    /// Every field is written, null included, as the server writes them, so the copy's JSON matches the server's.
    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(kind, forKey: .kind)
        try container.encode(action, forKey: .action)
        try container.encode(due, forKey: .due)
        try container.encode(source, forKey: .source)
    }
}

/// `todo`: a notification asks the reader to act. `appointment`: the reader is booked to attend or do something on a
/// date. `request`: a person asks the reader to do something (not to reply: that is To reply).
public enum TaskKind: OpenEnum {
    case todo, appointment, request
    case unknown(String)

    public static let known: [TaskKind] = [.todo, .appointment, .request]

    public var rawValue: String {
        switch self {
        case .todo: "todo"
        case .appointment: "appointment"
        case .request: "request"
        case .unknown(let raw): raw
        }
    }
}

/// Who decided a thread is a task: the server's AI, a person, an outside agent, or a rule.
public enum TaskSource: OpenEnum {
    case ai, person, agent, rule
    case unknown(String)

    public static let known: [TaskSource] = [.ai, .person, .agent, .rule]

    public var rawValue: String {
        switch self {
        case .ai: "ai"
        case .person: "person"
        case .agent: "agent"
        case .rule: "rule"
        case .unknown(let raw): raw
        }
    }
}

/// When a task is due: a calendar date ("2026-11-20") with a start and an end time ("14:30") when known. The mail's own
/// local reading, never converted: compared with the person's local date as it is.
public struct TaskDue: Codable, Hashable, Sendable {
    public var date: String
    public var time: String?
    public var endTime: String?

    public init(date: String, time: String? = nil, endTime: String? = nil) {
        self.date = date
        self.time = time
        self.endTime = endTime
    }

    enum CodingKeys: String, CodingKey {
        case date, time, endTime
    }

    /// Every field is written, null included, as the server writes them; "Add to Tasks" may send them so too.
    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(date, forKey: .date)
        try container.encode(time, forKey: .time)
        try container.encode(endTime, forKey: .endTime)
    }
}

/// The details a person may give with "Add to Tasks" (`ActionInput.task`; core's `TaskInput`), each optional: what is
/// left out comes from the AI's reading of the thread, else a to-do with no words and no date. Only what is given is
/// sent; a due date goes whole, a time not given as null, which the server reads as none.
public struct TaskInput: Codable, Hashable, Sendable {
    public var kind: TaskKind?
    public var action: String?
    /// Nil leaves the date to the AI's reading; `.some(nil)` is core's explicit `"due": null`, no date whatever the AI
    /// read, kept as such both ways (the final review of 2026-12-05).
    public var due: TaskDue??

    public init(kind: TaskKind? = nil, action: String? = nil, due: TaskDue?? = nil) {
        self.kind = kind
        self.action = action
        self.due = due
    }

    enum CodingKeys: String, CodingKey {
        case kind, action, due
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        kind = try container.decodeIfPresent(TaskKind.self, forKey: .kind)
        action = try container.decodeIfPresent(String.self, forKey: .action)
        due = container.contains(.due) ? .some(try container.decodeIfPresent(TaskDue.self, forKey: .due)) : nil
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encodeIfPresent(kind, forKey: .kind)
        try container.encodeIfPresent(action, forKey: .action)
        // A given due, a date or null; nothing when left to the AI.
        if let due { try container.encode(due, forKey: .due) }
    }
}
