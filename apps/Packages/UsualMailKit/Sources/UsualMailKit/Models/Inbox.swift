import Foundation

// Mirrors of `core/src/domain.ts`. Field names match the JSON; ids are opaque strings.

public struct Address: Codable, Hashable, Sendable {
    public var name: String?
    public var email: String

    public init(name: String? = nil, email: String) {
        self.name = name
        self.email = email
    }

    /// The name when there is one, otherwise the address.
    public var displayName: String { name.flatMap { $0.isEmpty ? nil : $0 } ?? email }
}

/// One connected mailbox. In the apps it is a profile with an icon and a position in the profile switch, and a
/// company's colour.
public struct Inbox: Codable, Hashable, Sendable, Identifiable, Versioned {
    public var id: String
    public var name: String
    public var address: String
    /// The company's colour as `#RRGGBB`.
    public var color: String
    /// Its icon in the profile switch.
    public var icon: InboxIcon
    /// Its place in the profile switch and the inbox list, from 0, no two alike and no gaps. The inbox list is ordered
    /// by it.
    public var position: Int
    public var provider: ProviderKind
    /// How it is connected, without secrets. Its kind is `provider`.
    public var connection: InboxConnection
    public var trust: TrustLevel
    /// Plain-language notes on how to handle this inbox. Markdown. People and agents read and edit it.
    public var guide: String
    /// Whether agents and chat apps may read this inbox at all.
    public var agentAccess: Bool
    /// How it sends: the addresses it may send from, the name people see and the signature. Nil from a server before
    /// 0.4.0 (`sendAddresses` gives its own address then).
    public var sending: InboxSending?
    /// What it raises alerts for. Nil from a server before 0.4.0, which raises none.
    public var alerts: InboxAlerts?
    /// `connecting` after connecting, new credentials or resuming, until the next good sync; `paused` while the
    /// person paused it, when the server reads nothing from the mailbox and writes nothing to it.
    public var status: InboxStatus
    /// Why the status is not `ok`, in words a person can act on.
    public var statusDetail: String?
    /// Why it is `needsAttention`, so the apps offer the step that fits; only with that status. Nil from a server before
    /// 0.1.2.
    public var statusReason: InboxStatusReason?
    /// How far its first sync has got while it runs, once the server has a count; nil before and once it is done. It
    /// keeps its count while the inbox needs the person, or is paused (the server stops the first sync once the batch
    /// in hand is stored, and goes on from there when it is resumed); `fetching` is what to show.
    public var firstSync: FirstSyncProgress?
    /// Moving alone is not a change: it raises no version and sends no event. The inbox list carries it.
    public var lastSyncedAt: Date?
    public var createdAt: Date
    /// Rises with every change except `lastSyncedAt` moving, maybe by more than one. Of two copies, keep the higher.
    public var version: Int

    public init(
        id: String, name: String, address: String, color: String, icon: InboxIcon = .person, position: Int = 0,
        provider: ProviderKind, connection: InboxConnection, trust: TrustLevel, guide: String = "",
        agentAccess: Bool = false, sending: InboxSending? = nil, alerts: InboxAlerts? = nil,
        status: InboxStatus = .ok, statusDetail: String? = nil,
        statusReason: InboxStatusReason? = nil, firstSync: FirstSyncProgress? = nil, lastSyncedAt: Date? = nil,
        createdAt: Date, version: Int = 1
    ) {
        self.id = id
        self.name = name
        self.address = address
        self.color = color
        self.icon = icon
        self.position = position
        self.provider = provider
        self.connection = connection
        self.trust = trust
        self.guide = guide
        self.agentAccess = agentAccess
        self.sending = sending
        self.alerts = alerts
        self.status = status
        self.statusDetail = statusDetail
        self.statusReason = statusReason
        self.firstSync = firstSync
        self.lastSyncedAt = lastSyncedAt
        self.createdAt = createdAt
        self.version = version
    }

    /// Paused by the person: the server neither syncs it nor writes to its mailbox, and answers `conflict` to sending
    /// and to fetching a file. What is done to its threads meanwhile is kept and written back once it is resumed.
    public var isPaused: Bool { status == .paused }

    /// How far its first sync has got, to show: its count while it is connecting or ok; nil before the server has
    /// one, once the first sync is done, and while it is paused or needs the person (they say that instead).
    public var fetching: FirstSyncProgress? { status == .connecting || status == .ok ? firstSync : nil }

    /// Whether its mail is still being fetched: connecting, or a first sync still running (a long one's status may
    /// already say ok).
    public var isFetching: Bool { status == .connecting || fetching != nil }

    /// Why the server refused, in words, when it refused because this inbox is paused.
    public func pausedWords(_ refusal: PausedRefusal) -> String {
        switch refusal {
        case .sending:
            "\(name) is paused, so nothing is sent from it. The draft is kept: send it once the inbox is resumed."
        case .fetchingFile:
            "\(name) is paused, so your server can't fetch this file from its mailbox until the inbox is resumed."
        }
    }
}

/// What the server won't do for a paused inbox: each answers `conflict`. (So does a sync asked for now, which this
/// app doesn't ask for.)
public enum PausedRefusal: Hashable, Sendable {
    case sending
    case fetchingFile
}

/// Something that holds a token: one of the person's apps, or an agent.
public struct Device: Codable, Hashable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var kind: DeviceKind
    /// Agents only: the inboxes this agent was given.
    public var inboxIds: [String]?
    /// Agents only: what it may do in each of `inboxIds`. Nil from a server before 0.4.0, where an agent may act in all
    /// of them.
    public var levels: [String: AgentLevel]?
    /// Set for an assistant that connected by signing in: the https address of the document it is known by.
    public var app: String?
    public var createdAt: Date
    public var lastSeenAt: Date?

    public init(
        id: String, name: String, kind: DeviceKind, inboxIds: [String]? = nil, levels: [String: AgentLevel]? = nil,
        app: String? = nil, createdAt: Date, lastSeenAt: Date? = nil
    ) {
        self.id = id
        self.name = name
        self.kind = kind
        self.inboxIds = inboxIds
        self.levels = levels
        self.app = app
        self.createdAt = createdAt
        self.lastSeenAt = lastSeenAt
    }
}

public struct ServerInfo: Codable, Hashable, Sendable {
    /// Always `usual-mail`.
    public var name: String
    public var version: String
    public var apiVersion: Int
    /// Whether Gmail can be connected by signing in with Google here. A server that leaves it out can't.
    public var googleSignIn: GoogleSignInInfo?
    /// Whether the owner has a password and whether the server can be claimed. A server that leaves it out has no
    /// password (`OwnerInfo.none`).
    public var owner: OwnerInfo?
    /// The kinds of mailbox this server connects (since 0.2.0): every kind on Node, no IMAP on Cloudflare. Nil from an
    /// older server, which takes IMAP and Gmail (`connects`).
    public var providers: [ProviderKind]?
    /// True: this server has Tasks (`MailThread.task`, the Tasks list, the `task` and `not_task` actions). Nil from an
    /// older server, which has none: the apps show Updates alone there.
    public var tasks: Bool?
    /// What this server's sending can do. Nil from a server before 0.4.0, which sends plain text at once from the
    /// inbox's own address only: the apps offer no writing there.
    public var sending: SendingInfo?
    /// True: this server raises alerts for mail that matters. Nil from one before 0.4.0: the apps show nothing of them.
    public var alerts: Bool?
    /// Whether Outlook can be connected by signing in with Microsoft here. Nil from a server that can't.
    public var microsoftSignIn: MicrosoftSignInInfo?
    /// True: this server works out who owes an answer (`MailThread.answerOwedBy`, the two lists, the `no_answer` action).
    /// Nil from one before 0.4.0: To reply shows its stack alone there.
    public var answers: Bool?
    /// True: this server's AI writes an answer when the person asks for one (docs/contract-drafting.md). Nil from one
    /// before 0.4.0: the composer doesn't offer it there. Whether the AI is set up is in its status.
    public var drafting: Bool?
    /// True: an answer may be asked for with what the person said aloud (`DraftAskInput.spoken`). Nil from a server
    /// before 0.6.0, which takes what they said as if they had typed it.
    public var spokenDrafts: Bool?
    /// True: this server's AI translates a mail when the person asks for it (docs/contract-translating.md). Nil from one
    /// before 0.5.0: the mail page doesn't offer it there. Whether the AI is set up is in its status.
    public var translating: Bool?
    /// True: this server knows a sender's mail as a whole (docs/contract-senders.md) and undoes a batch. Nil from one
    /// before 0.4.0: the apps have no sender's page there.
    public var senderMail: Bool?
    /// True: this server says how much mail a rule fits and sorts it by the rule (docs/contract-rules.md). Nil from one
    /// before 0.4.0: the apps list and change its rules, and make none.
    public var ruleMatches: Bool?
    /// What this server can do for the person's own agents (docs/contract-agents.md): what each may do in every inbox,
    /// a log of what it read and did, and signing one in. Nil from one before 0.4.0: the apps show nothing of agents
    /// there.
    public var agents: AgentsInfo?
    /// True: this server lists an inbox's receipts and invoices of a month (docs/contract-papers.md). Nil from one before
    /// 0.4.0: the apps don't offer to save them there.
    public var papers: Bool?

    public init(
        name: String, version: String, apiVersion: Int, googleSignIn: GoogleSignInInfo? = nil, owner: OwnerInfo? = nil,
        providers: [ProviderKind]? = nil, tasks: Bool? = nil, sending: SendingInfo? = nil, alerts: Bool? = nil,
        microsoftSignIn: MicrosoftSignInInfo? = nil, answers: Bool? = nil, drafting: Bool? = nil,
        spokenDrafts: Bool? = nil, translating: Bool? = nil, senderMail: Bool? = nil, ruleMatches: Bool? = nil,
        agents: AgentsInfo? = nil, papers: Bool? = nil
    ) {
        self.name = name
        self.version = version
        self.apiVersion = apiVersion
        self.googleSignIn = googleSignIn
        self.owner = owner
        self.providers = providers
        self.tasks = tasks
        self.sending = sending
        self.alerts = alerts
        self.microsoftSignIn = microsoftSignIn
        self.answers = answers
        self.drafting = drafting
        self.spokenDrafts = spokenDrafts
        self.translating = translating
        self.senderMail = senderMail
        self.ruleMatches = ruleMatches
        self.agents = agents
        self.papers = papers
    }

    /// Whether this server connects mailboxes of `kind`: listed, or any of the two a server that sends no list takes.
    public func connects(_ kind: ProviderKind) -> Bool {
        guard let providers else { return kind == .imap || kind == .gmail }
        return providers.contains(kind)
    }
}

public struct Page<Item: Codable & Sendable>: Codable, Sendable {
    public var items: [Item]
    /// Pass back as `cursor` for the next page. Absent on the last page.
    public var nextCursor: String?

    public init(items: [Item], nextCursor: String? = nil) {
        self.items = items
        self.nextCursor = nextCursor
    }
}

extension Page: Equatable where Item: Equatable {}

/// A colour given as `#RRGGBB`, as inboxes carry it. Components run from 0 to 1.
public struct RGBColor: Hashable, Sendable {
    public var red: Double
    public var green: Double
    public var blue: Double

    public init?(hex: String) {
        var digits = hex.trimmingCharacters(in: .whitespaces)
        if digits.hasPrefix("#") { digits.removeFirst() }
        guard digits.count == 6, let value = UInt32(digits, radix: 16) else { return nil }
        red = Double((value >> 16) & 0xFF) / 255
        green = Double((value >> 8) & 0xFF) / 255
        blue = Double(value & 0xFF) / 255
    }
}
