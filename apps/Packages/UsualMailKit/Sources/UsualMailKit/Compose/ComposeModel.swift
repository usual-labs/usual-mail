import Foundation
import Observation

/// A mail being written: what the composer shows and changes. It saves itself to the server about a second after each
/// change, so it is there on every device and survives this one; puts files on the draft as they are picked; and sends.
/// The server adds the signature, the quoted or forwarded mail and the HTML as it sends (docs/contract-sending.md).
@MainActor
@Observable
public final class ComposeModel: Identifiable {
    public enum Phase: Hashable, Sendable {
        /// Finding the mail it answers, or the draft.
        case loading
        case writing
        /// A mail that waits for its time: shown, and changed only once it is taken back.
        case planned(Date)
        case sending
        /// Sent, kept or thrown away: the composer closes.
        case finished
        /// Its draft is open in another composer, for this target: that one is to be shown instead.
        case elsewhere(ComposeTarget)
        /// Nothing to write here, and why.
        case gone(String)
    }

    /// What kind of mail it is, whichever way it was opened.
    public enum Kind: Hashable, Sendable {
        case new, reply, forward
    }

    /// Whether the server has what is written.
    public enum Saved: Hashable, Sendable {
        /// Nothing worth keeping yet.
        case nothing
        case saving
        case saved
        case failed(String)
    }

    public let target: ComposeTarget
    public internal(set) var phase = Phase.loading
    public internal(set) var kind: Kind
    public internal(set) var saved = Saved.nothing
    /// What stands in the way, in words: a word that isn't an address, a file too large, the server's refusal. Gone
    /// with the next change.
    public internal(set) var problem: String?
    /// Why this mail didn't go out the last time, for a failed one opened again.
    public internal(set) var failure: String?
    /// What to know of this mail as long as it is open: that it became a draft of its own, and why.
    public internal(set) var note: String?
    /// The mail it answers or passes on. Nil for a new mail, and when this device doesn't hold it.
    public internal(set) var original: Message?
    /// The conversation it answers, as it was when the composer opened.
    public internal(set) var conversation: ThreadDetail?
    /// When it was to go out, for one taken back to change it.
    public internal(set) var wasPlanned: Date?

    /// The company it is from. Nil until the person says which (a new mail written from "All inboxes").
    public internal(set) var inboxId: String?
    /// The address it goes out from, one of the inbox's.
    public internal(set) var from: String?
    public var to: [Address] = [] { didSet { if to != oldValue { changed() } } }
    public var cc: [Address] = [] { didSet { if cc != oldValue { changed() } } }
    public var bcc: [Address] = [] { didSet { if bcc != oldValue { changed() } } }
    /// What is being typed into each field and isn't an address yet.
    public var typed: [Field: String] = [:]
    public var subject = "" { didSet { if subject != oldValue { changed() } } }
    /// The person's own words, plain text.
    public var body = "" {
        didSet {
            guard body != oldValue else { return }
            if body.isEmpty { drafting.spoken = false }
            changed()
        }
    }
    /// Whether the answered mail goes along under a reply.
    public var quote = true { didSet { if quote != oldValue { changed() } } }
    /// The draft's files as the server has them.
    var serverFiles: [DraftFile] = []
    /// Files on their way to it, or that didn't get there.
    var pendingFiles: [ComposeFile] = []
    /// People matching what is typed.
    public internal(set) var suggestions: [Person] = []
    /// The answer the AI wrote here, if it was asked (`ComposeModel+Drafting`).
    public internal(set) var drafting = Drafting()

    public enum Field: Hashable, Sendable, CaseIterable {
        case to, cc, bcc
    }

    struct UnansweredSend {
        /// When the server lets it go, by this device's clock. Nil for one planned for later.
        var heldUntil: Date?
    }

    @ObservationIgnored public let store: MailStore
    /// The draft on the server, once there is one, and its newest version seen here.
    public internal(set) var draftId: String?
    @ObservationIgnored var version = 0
    /// What the server may have of the draft that is this composer's own doing: the words it loaded or saved, and those
    /// of saves whose answer never came.
    @ObservationIgnored var known: [DraftInput] = []
    /// Saves of a new draft whose answer never came: the server may have made it all the same.
    @ObservationIgnored var unheard: [DraftInput] = []
    /// The Send that got no answer: the mail may be on its way.
    @ObservationIgnored var unansweredSend: UnansweredSend?
    @ObservationIgnored var threadId: String?
    @ObservationIgnored var inReplyToMessageId: String?
    @ObservationIgnored var forwardOf: String?
    /// The mail as the composer opened it; nothing is kept while it still says this.
    @ObservationIgnored var blank: DraftInput?
    /// Whether this composer made the draft, so an empty one goes with it.
    @ObservationIgnored var madeDraft = false
    /// Rises with every change; the server has the mail as it was at `savedRevision`.
    @ObservationIgnored var revision = 0
    @ObservationIgnored var savedRevision = 0
    /// While the fields are being filled, which is no change of the person's.
    @ObservationIgnored var filling = false
    /// A copy the server had newer while something of this one was on its way (`ComposeModel+Following`).
    @ObservationIgnored var newer: Draft?
    /// When somebody else's words last took the place of what stood here, and what to say of it.
    @ObservationIgnored var replaced: (at: Date, words: String)?
    /// When this mail came up in a reply session, or the AI's answer in it by itself.
    @ObservationIgnored var cameUp: Date?
    @ObservationIgnored var saveTimer: Task<Void, Never>?
    @ObservationIgnored var saving: Task<Bool, Never>?
    @ObservationIgnored var sending: Task<Bool, Never>?
    /// Closing it, or throwing it away.
    @ObservationIgnored var leaving: Task<Bool, Never>?
    @ObservationIgnored var isThrownAway = false
    /// Removes the draft of an emptied mail, after it closed.
    @ObservationIgnored var clearing: Task<Void, Never>?
    @ObservationIgnored var waitingFiles: [(id: String, file: NewFile)] = []
    /// The file being read off this device, and the way to stop that.
    @ObservationIgnored var reading: (id: String, file: NewFile, stop: () -> Void)?
    @ObservationIgnored var uploading: Task<Void, Never>?
    @ObservationIgnored var lookup: Task<Void, Never>?
    @ObservationIgnored var opening: Task<Void, Never>?
    @ObservationIgnored var asking: Task<Void, Never>?
    /// What the person said aloud before it opened (`say`).
    @ObservationIgnored var said: Said?
    /// Whether the AI's words are worth keeping before the person has changed them. Not in a reply session, which has
    /// them written before the person has seen the mail.
    @ObservationIgnored var keepsUnchangedAnswer = true
    /// How long after the last change it saves; the tests' own.
    @ObservationIgnored var saveDelay: Duration = .seconds(1)

    public init(_ target: ComposeTarget, store: MailStore, said: Said? = nil) {
        self.target = target
        self.store = store
        self.said = said
        kind =
            switch target.kind {
            case .new, .draft: .new
            case .reply, .replyAll: .reply
            case .forward: .forward
            }
    }

    // MARK: Who it is from

    public var inbox: Inbox? { inboxId.flatMap(store.lists.inbox(id:)) }

    /// The address it goes out from, with the name people see.
    public var sender: SendAddress? {
        guard let own = inbox?.sendAddresses else { return nil }
        return own.first { $0.email == from?.lowercased() } ?? own.first
    }

    /// The inboxes it could go out from. A reply goes out from the address the mail came to, and only from there; a
    /// forward from the inbox that holds the mail.
    public var inboxChoices: [Inbox] {
        switch kind {
        case .new: store.lists.inboxes
        case .reply: []
        case .forward: inbox.map { [$0] } ?? []
        }
    }

    /// Whether there is anything to choose.
    public var mayChooseSender: Bool {
        inboxChoices.map(\.sendAddresses.count).reduce(0, +) > 1
    }

    /// Writes from another inbox, or another address of one. A new mail's draft moves to the other inbox with its
    /// files.
    public func choose(_ inbox: Inbox, address: SendAddress? = nil) {
        guard inboxChoices.contains(where: { $0.id == inbox.id }) else { return }
        let first = inboxId == nil
        inboxId = inbox.id
        from = (address ?? inbox.sendAddresses[0]).email
        if first { blank = input() }
        changed()
    }

    // MARK: Whom it goes to

    public func people(in field: Field) -> [Address] {
        switch field {
        case .to: to
        case .cc: cc
        case .bcc: bcc
        }
    }

    public func setPeople(_ people: [Address], in field: Field) {
        switch field {
        case .to: to = people
        case .cc: cc = people
        case .bcc: bcc = people
        }
    }

    /// Everyone it goes to.
    public var recipients: [Address] { to + cc + bcc }

    /// Whether someone's address shows beside their name. A mail may ask for its answers at another address than it came
    /// from, under its sender's name, and a name may itself be written like somebody else's address.
    public func showsAddress(of person: Address) -> Bool {
        let email = person.email.lowercased()
        if let name = person.name, name.contains("@"), name.lowercased() != email { return true }
        guard let original, original.replyTo?.contains(where: { $0.email.lowercased() == email }) == true else {
            return false
        }
        return !([original.from] + original.to + original.cc).contains { $0.email.lowercased() == email }
    }

    /// Adds someone, unless they are in that field already, and clears what was typed.
    public func add(_ person: Address, to field: Field) {
        typed[field] = nil
        suggestions = []
        let people = people(in: field)
        guard !people.contains(where: { $0.email.lowercased() == person.email.lowercased() }) else { return }
        setPeople(people + [person], in: field)
    }

    public func remove(_ person: Address, from field: Field) {
        setPeople(people(in: field).filter { $0 != person }, in: field)
    }

    /// Turns what is typed into people: as a comma, a space after a whole address, Return or leaving the field does.
    /// What isn't an address stays typed. False when something did.
    @discardableResult
    public func takeTyped(in field: Field) -> Bool {
        let read = Address.parseList(typed[field] ?? "")
        for address in read.addresses { add(address, to: field) }
        typed[field] = read.invalid.isEmpty ? nil : read.invalid.joined(separator: ", ")
        return read.invalid.isEmpty
    }

    /// Looks up people for what is typed, a moment after the last key. Until they are found, those found before stay as
    /// long as they fit what is typed now, so nobody else is ever offered for it.
    public func suggest(for text: String) {
        lookup?.cancel()
        let text = text.trimmingCharacters(in: .whitespacesAndNewlines)
        suggestions = text.isEmpty ? [] : suggestions.filter { $0.begins(with: text) }
        guard !text.isEmpty else { return }
        lookup = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(120))
            guard !Task.isCancelled, let self else { return }
            let found = await store.people(matching: text, inboxId: inboxId)
            guard !Task.isCancelled else { return }
            let already = Set(recipients.map { $0.email.lowercased() })
            // The server reads an address as words, so "anna@quay" finds anna.boss@quay.example too: not who is meant.
            suggestions = found.filter {
                !already.contains($0.email.lowercased()) && (!text.contains("@") || $0.begins(with: text))
            }
        }
    }

    public func clearSuggestions() {
        lookup?.cancel()
        suggestions = []
    }

    /// Whether the mail it answers went to others too, whom this answer leaves out.
    public var leavesOthersOut: Bool { !others.isEmpty }

    /// Adds them, as Reply all does.
    public func answerEveryone() {
        cc += others
    }

    private var others: [Address] {
        guard kind == .reply, let original else { return [] }
        let everyone = DraftInput.reply(to: original, in: inbox, all: true)
        let already = Set(recipients.map { $0.email.lowercased() })
        return (everyone.to + (everyone.cc ?? [])).filter { !already.contains($0.email.lowercased()) }
    }

    // MARK: Changes

    /// Notes a change and saves it a moment later.
    func changed() {
        guard !filling else { return }
        revision += 1
        problem = nil
        guard phase == .writing else { return }
        saveTimer?.cancel()
        saveTimer = Task { [weak self, saveDelay] in
            try? await Task.sleep(for: saveDelay)
            guard !Task.isCancelled else { return }
            await self?.save()
        }
    }

    /// Fills the fields without that being a change.
    func fill(_ fields: () -> Void) {
        filling = true
        fields()
        filling = false
    }

    /// The mail as it is written now. Nil until it has an inbox.
    func input() -> DraftInput? {
        guard let inboxId else { return nil }
        return DraftInput(
            id: draftId, inboxId: inboxId, threadId: threadId, inReplyToMessageId: inReplyToMessageId, from: from,
            to: to, cc: cc, bcc: bcc, subject: subject, body: body, quote: kind == .reply ? quote : nil,
            forwardOf: forwardOf)
    }

    /// Whether there is anything worth keeping: the person's words, files, people or subject. What the composer filled
    /// in itself, and which company writes, is none.
    public var hasContent: Bool {
        guard serverFiles.allSatisfy({ $0.forwarded == true }), !isAddingFiles else { return true }
        guard let blank else { return !recipients.isEmpty || !subject.isEmpty || !body.isEmpty || forwardOf != nil }
        return Set(to) != Set(blank.to) || Set(cc) != Set(blank.cc ?? []) || Set(bcc) != Set(blank.bcc ?? [])
            || subject != blank.subject || (body != blank.body && (keepsUnchangedAnswer || !isAsDrafted))
    }
}
