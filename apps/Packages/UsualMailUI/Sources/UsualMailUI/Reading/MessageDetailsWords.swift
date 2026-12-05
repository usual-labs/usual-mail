import Foundation
import UsualMailKit

/// A message's details, as the mail page's accordion under a sender line lists them (the owner's request of
/// 2026-12-05: "to which email it has been sent", the other Cc's, "and stuff like that"): who wrote it, who it went
/// to, when, which of the person's inboxes it came to, and its mailing list. Only what `Message` carries; Reply-To isn't
/// in the contract.
enum MessageDetailsWords {
    /// What a line of the details is about, in the order they show.
    enum Field: String, CaseIterable, Sendable {
        case from, to, cc, bcc, date, inbox, list

        /// The line's label.
        var title: String {
            switch self {
            case .from: "From"
            case .to: "To"
            case .cc: "Cc"
            case .bcc: "Bcc"
            case .date: "Date"
            case .inbox: "Inbox"
            case .list: "List"
            }
        }
    }

    /// One address in the details: its name when it has one of its own, the address, and whether it is the person's.
    struct Person: Hashable, Sendable {
        /// Nil when the address has no name, or its name is only the address again.
        let name: String?
        let email: String
        /// The address of one of the person's connected inboxes (or, on From, mail the inbox sent): shown as "you".
        let isYou: Bool

        init(_ address: Address, ownAddresses: [String], sentByInbox: Bool = false) {
            let name = address.name?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            self.name = name.isEmpty || name.caseInsensitiveCompare(address.email) == .orderedSame ? nil : name
            email = address.email
            isYou = sentByInbox || MessageDetailsWords.isOwn(address.email, among: ownAddresses)
        }

        /// What VoiceOver says: "Maya Kim, maya@studio.example, you".
        var spoken: String {
            ([name, email].compactMap { $0 } + (isYou ? ["you"] : [])).joined(separator: ", ")
        }
    }

    /// A line of the details: its people, or its words.
    struct Row: Identifiable, Hashable, Sendable {
        let field: Field
        var people: [Person] = []
        var words: String? = nil

        var id: Field { field }
    }

    /// How many people a long line shows before "and N more".
    static let fewShown = 3

    /// The lines for `message`, from the inbox it came to (`inbox`, ignored unless it is the message's): From; To, Cc and
    /// Bcc when they name anyone (Bcc only shows on the inbox's own sent mail, as received mail doesn't carry it), each
    /// address of one of the person's inboxes (`ownAddresses`, the message's inbox's alone when not given; exactly as
    /// written, no plus or dot aliases) tagged "you" (the review of 2026-12-05); the date and time where the person is;
    /// the inbox's name and address; and the mailing list's id when it has one.
    static func rows(
        for message: Message, inbox: Inbox?, ownAddresses: [String]? = nil, locale: Locale = .current,
        timeZone: TimeZone = .current
    ) -> [Row] {
        let own = inbox?.id == message.inboxId ? inbox : nil
        let mine = ownAddresses ?? [own?.address].compactMap { $0 }
        let people = { (addresses: [Address]) in addresses.map { Person($0, ownAddresses: mine) } }
        var rows = [
            Row(
                field: .from,
                people: [Person(message.from, ownAddresses: [], sentByInbox: message.outgoing)])
        ]
        for (field, addresses) in [(Field.to, message.to), (.cc, message.cc), (.bcc, message.bcc)]
        where !addresses.isEmpty {
            rows.append(Row(field: field, people: people(addresses)))
        }
        rows.append(Row(field: .date, words: date(message.date, locale: locale, timeZone: timeZone)))
        if let own { rows.append(Row(field: .inbox, words: inboxWords(own))) }
        if let list = message.listId?.trimmingCharacters(in: .whitespaces), !list.isEmpty {
            rows.append(Row(field: .list, words: list))
        }
        return rows
    }

    /// Of `count` people, how many show and how many wait behind "and N more": all of them once `all` (the person
    /// opened the rest) or while they are at most one more than `fewShown`, since "and 1 more" would take a line too;
    /// otherwise the first `fewShown`.
    static func split(_ count: Int, all: Bool, few: Int = fewShown) -> (shown: Int, hidden: Int) {
        guard !all, count > few + 1 else { return (count, 0) }
        return (few, count - few)
    }

    /// The button that opens the rest of a long line.
    static func more(_ hidden: Int) -> String {
        "and \(hidden) more"
    }

    /// The full date and time, where the person is: "Tuesday, 24 November 2026 at 09:41".
    static func date(_ date: Date, locale: Locale = .current, timeZone: TimeZone = .current) -> String {
        date.formatted(Date.FormatStyle(date: .complete, time: .shortened, locale: locale, timeZone: timeZone))
    }

    /// Which of the person's inboxes it came to: "Personal · me@home.example", or the address alone when the inbox's
    /// name is empty or only the address again.
    static func inboxWords(_ inbox: Inbox) -> String {
        let name = inbox.name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty, name.caseInsensitiveCompare(inbox.address) != .orderedSame else { return inbox.address }
        return "\(name) · \(inbox.address)"
    }

    /// Whether `email` is one of `own`, the person's inboxes' addresses, ignoring case and spaces around them.
    static func isOwn(_ email: String, among own: [String]) -> Bool {
        let address = email.trimmingCharacters(in: .whitespaces)
        return own.contains { mine in
            let mine = mine.trimmingCharacters(in: .whitespaces)
            return !mine.isEmpty && address.caseInsensitiveCompare(mine) == .orderedSame
        }
    }
}
