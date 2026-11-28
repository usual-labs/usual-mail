import Foundation

/// The newest one-time code, for the code pill (`core/src/codes.ts`; the owner's request of 2026-11-28: "whenever I'm
/// getting an OTP, I can quickly open the application, see that code on top and do my job"). The server finds it in
/// the mail by fixed rules, never by a model, so it is always one the mail holds word for word. Only a person's devices
/// get it, from `GET /v1/codes/recent` and `code.changed`. Never logged, and never put in an error's words.
public struct RecentCode: Codable, Hashable, Sendable {
    /// The code as the mail has it: "482913", "482 913", "X7K-P2M".
    public var code: String
    /// What it is for: its sender's name, one line, at most 32 characters.
    public var name: String
    public var threadId: String
    public var inboxId: String
    /// When its mail arrived, by the server's clock.
    public var receivedAt: Date

    public init(code: String, name: String, threadId: String, inboxId: String, receivedAt: Date) {
        self.code = code
        self.name = name
        self.threadId = threadId
        self.inboxId = inboxId
        self.receivedAt = receivedAt
    }

    /// How long after its mail arrived a code is shown (`RECENT_CODE_MS`).
    public static let shownFor: TimeInterval = 5 * 60

    /// When it stops being shown, and its copy on the pasteboard ends.
    public var endsAt: Date { receivedAt.addingTimeInterval(Self.shownFor) }

    /// Whether it is still shown at `now`.
    public func isShown(at now: Date) -> Bool { now < endsAt }
}

/// `GET /v1/codes/recent`'s answer.
struct RecentCodeAnswer: Codable, Sendable {
    var code: RecentCode?
}
