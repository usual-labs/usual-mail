import Foundation

/// A list split by what has been seen, where seen is the read state, as everywhere in the apps (the owner's words of
/// 2026-11-29: "first we will bring everything which is not read, sorted by date, and then … all the stuff which are
/// read, but sorted by date"): the unread threads first, then the read ones, each in the order the list gave them, so a
/// list sorted newest first stays newest first within each part. Home's New and Seen, Receipts' New and Seen and the
/// Feed's posts above and under its marker are split this way.
public struct ReadSplit: Equatable, Sendable {
    /// Unread, in the list's order.
    public var new: [MailThread]
    /// Read, in the list's order.
    public var seen: [MailThread]

    public init(_ threads: [MailThread]) {
        new = threads.filter(\.unread)
        seen = threads.filter { !$0.unread }
    }

    public init(new: [MailThread], seen: [MailThread]) {
        self.new = new
        self.seen = seen
    }

    public var isEmpty: Bool { new.isEmpty && seen.isEmpty }

    /// Every thread, the new ones first.
    public var all: [MailThread] { new + seen }
}
