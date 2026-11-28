import Foundation

/// The newest one-time code, for the code pill (`core/src/codes.ts`; the owner's request of 2026-11-28: "whenever I'm
/// getting an OTP, I can quickly open the application, see that code on top and do my job"). The server finds it in
/// the mail by fixed rules, never by a model, so it is always one the mail holds word for word. Only a person's devices
/// get it, from `GET /v1/codes/recent` and `code.changed`. Never logged, and never put in an error's words.
public struct RecentCode: Codable, Hashable, Sendable {
    /// The code as the mail has it: "482913", "482 913", "X7K-P2M".
    public var code: String
    /// The sender's display name, one line, at most 32 characters; empty when there is none or it only repeats the
    /// domain. Not verified: the sender writes it, so it is always shown with `domain`.
    public var name: String
    /// The registrable domain the mail came from ("lumen.example"), at most 40 characters.
    public var domain: String
    public var threadId: String
    public var inboxId: String
    /// When its mail arrived, by the server's clock.
    public var receivedAt: Date

    public init(code: String, name: String, domain: String, threadId: String, inboxId: String, receivedAt: Date) {
        self.code = code
        self.name = name
        self.domain = domain
        self.threadId = threadId
        self.inboxId = inboxId
        self.receivedAt = receivedAt
    }

    /// How long after its mail arrived a code is shown (`RECENT_CODE_MS`).
    public static let shownFor: TimeInterval = 5 * 60

    /// When it stops being shown, by the server's clock.
    public var endsAt: Date { receivedAt.addingTimeInterval(Self.shownFor) }

    /// Who it is from, as the pill says it: "Lumen Bank · lumen.example", or the domain alone.
    public var from: String { name.isEmpty ? domain : "\(name) · \(domain)" }
}

/// `GET /v1/codes/recent`'s answer, with the server's time as it answered.
struct RecentCodeAnswer: Codable, Sendable {
    var code: RecentCode?
    var now: Date?
}
