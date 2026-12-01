import Foundation

/// The newest one-time code, for the code pill (`core/src/codes.ts`; the owner's request of 2026-11-28: "whenever I'm
/// getting an OTP, I can quickly open the application, see that code on top and do my job"). The server finds it in
/// the mail by fixed rules, never by a model, so it is always one the mail holds word for word. Only a person's devices
/// get it, from `GET /v1/codes/recent` and `code.changed`. Never logged, and never put in an error's words.
public struct RecentCode: Codable, Hashable, Sendable {
    /// The code as the mail has it: "482913", "482 913", "X7K-P2M".
    public var code: String
    /// Whether the person let the sender in. A stranger's code shows its domain alone, whatever name the server sent,
    /// as a stranger's link does (the re-check of 2026-12-01). Missing (a server before then), it counts as a stranger.
    public var letIn: Bool
    /// The sender's display name, one line, at most 32 characters; empty when there is none, it only repeats the
    /// domain, or the sender isn't let in. Not verified: the sender writes it, so it is always shown with `domain`.
    public var name: String
    /// The registrable domain the mail came from ("lumen.example"), at most 40 characters.
    public var domain: String
    public var threadId: String
    public var inboxId: String
    /// When its mail arrived, by the server's clock.
    public var receivedAt: Date

    public init(
        code: String, letIn: Bool = false, name: String, domain: String, threadId: String, inboxId: String,
        receivedAt: Date
    ) {
        self.code = code
        self.letIn = letIn
        self.name = name
        self.domain = domain
        self.threadId = threadId
        self.inboxId = inboxId
        self.receivedAt = receivedAt
    }

    private enum Keys: String, CodingKey {
        case code, letIn, name, domain, threadId, inboxId, receivedAt
    }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        code = try c.decode(String.self, forKey: .code)
        letIn = try c.decodeIfPresent(Bool.self, forKey: .letIn) ?? false
        name = try c.decode(String.self, forKey: .name)
        domain = try c.decode(String.self, forKey: .domain)
        threadId = try c.decode(String.self, forKey: .threadId)
        inboxId = try c.decode(String.self, forKey: .inboxId)
        receivedAt = try c.decode(Date.self, forKey: .receivedAt)
    }

    /// How long after its mail arrived a code is shown (`RECENT_CODE_MS`).
    public static let shownFor: TimeInterval = 5 * 60

    /// When it stops being shown, by the server's clock.
    public var endsAt: Date { receivedAt.addingTimeInterval(Self.shownFor) }

    /// The sender's name as the pill shows it: only for a sender let in, and when there is one.
    public var shownName: String? { letIn && !name.isEmpty ? name : nil }

    /// Who it is from, as the pill says it: "Lumen Bank · lumen.example", or the domain alone.
    public var from: String { shownName.map { "\($0) · \(domain)" } ?? domain }
}

/// `GET /v1/codes/recent`'s answer, with the server's time as it answered; `link` since 2026-12-01 (an older server
/// leaves it out). A link this app can't read is no link, and the code stays (the re-check of 2026-12-01).
struct RecentCodeAnswer: Codable, Sendable {
    var code: RecentCode?
    var link: RecentLink?
    var now: Date?

    init(code: RecentCode?, link: RecentLink? = nil, now: Date?) {
        self.code = code
        self.link = link
        self.now = now
    }

    private enum Keys: String, CodingKey {
        case code, link, now
    }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        code = try c.decodeIfPresent(RecentCode.self, forKey: .code)
        link = (try? c.decodeIfPresent(RecentLink.self, forKey: .link)) ?? nil
        now = try c.decodeIfPresent(Date.self, forKey: .now)
    }
}

/// The newest sign-in link, for the link pill (`core/src/codes.ts`; the owner's words of 2026-12-01: "give them a pill
/// like codes instead of codes put the button with link there so user can click on it quick"). The server finds it by
/// fixed rules in mail sorted as a one-time code, only an `https` link to the sender's proved domain or under it, next to
/// words that sign in or confirm. A secret like a code: held in memory only, never logged, never fetched; a tap opens it
/// in the browser.
public struct RecentLink: Codable, Hashable, Sendable {
    /// The link as the server's URL parser wrote it.
    public var url: String
    /// Its host as the server shortened it ("accounts.lumen.example"), at most 40 characters, cut in the middle. The pill
    /// shows the host of the link it opens instead (`opens`).
    public var host: String
    /// What its own words say it does: sign in, or confirm an address or an account. A kind this app doesn't know is
    /// no link (`opens`).
    public var kind: RecentLinkKind
    /// Whether nothing doubts it: no words of an approval, an attempt, another device or an account action in its mail
    /// or its path (core's `RecentLink.direct`, since the second re-check of 2026-12-01). Only a direct link from a
    /// sender let in opens in one tap; missing (an older server), it counts as doubted.
    public var direct: Bool
    /// Whether the person let the sender in. A stranger's link has no name, and a tap on its pill opens the mail, as the
    /// owner chose, rather than the link (`LinkPillWords.tapOpensLink`). Missing, it counts as a stranger.
    public var letIn: Bool
    /// The sender's display name, as `RecentCode.name`: not verified, so always shown with the host; "" for a sender
    /// not let in.
    public var name: String
    /// The sender's registrable domain, which the provider's checker proved.
    public var domain: String
    public var threadId: String
    public var inboxId: String
    /// When its mail arrived, by the server's clock.
    public var receivedAt: Date

    public init(
        url: String, host: String, kind: RecentLinkKind, direct: Bool = false, letIn: Bool, name: String,
        domain: String,
        threadId: String, inboxId: String, receivedAt: Date
    ) {
        self.url = url
        self.host = host
        self.kind = kind
        self.direct = direct
        self.letIn = letIn
        self.name = name
        self.domain = domain
        self.threadId = threadId
        self.inboxId = inboxId
        self.receivedAt = receivedAt
    }

    private enum Keys: String, CodingKey {
        case url, host, kind, direct, letIn, name, domain, threadId, inboxId, receivedAt
    }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        url = try c.decode(String.self, forKey: .url)
        host = try c.decode(String.self, forKey: .host)
        kind = try c.decode(RecentLinkKind.self, forKey: .kind)
        direct = try c.decodeIfPresent(Bool.self, forKey: .direct) ?? false
        letIn = try c.decodeIfPresent(Bool.self, forKey: .letIn) ?? false
        name = try c.decode(String.self, forKey: .name)
        domain = try c.decode(String.self, forKey: .domain)
        threadId = try c.decode(String.self, forKey: .threadId)
        inboxId = try c.decode(String.self, forKey: .inboxId)
        receivedAt = try c.decode(Date.self, forKey: .receivedAt)
    }

    /// When it stops being shown, by the server's clock: as long as a code (`RecentCode.shownFor`).
    public var endsAt: Date { receivedAt.addingTimeInterval(RecentCode.shownFor) }

    /// The link to open, only when this app would open it whatever the server said: a kind it knows, `https`, no user
    /// name, password or port, no `%` in its host (`URLComponents` decodes `%2F` there, which would hide another
    /// site) and no final dot, its host `domain` or under it. Nil otherwise, and then the pill isn't shown. On Darwin
    /// `URLComponents` re-encodes a few characters of the path and query (`|`, `{`, `^`); the host is never changed.
    /// The password check is belt and braces (`:pw@` reads as an empty user, which the user check refuses). The empty
    /// domain's isn't: `https:///login` has an empty host, which an empty domain would equal (the re-check of
    /// 2026-12-01).
    public var opens: URL? {
        guard kind.isKnown, !domain.isEmpty, let parts = URLComponents(string: url),
            parts.scheme?.lowercased() == "https", parts.user == nil, parts.password == nil, parts.port == nil,
            let encoded = parts.percentEncodedHost, !encoded.contains("%"), !encoded.hasSuffix("."),
            let host = parts.host?.lowercased(), let url = parts.url
        else { return nil }
        let domain = domain.lowercased()
        return host == domain || host.hasSuffix("." + domain) ? url : nil
    }
}

/// What a sign-in link's own words say it does (`RecentLink.kind` in core).
public enum RecentLinkKind: OpenEnum {
    case signIn
    case confirm
    case unknown(String)

    public static let known: [RecentLinkKind] = [.signIn, .confirm]

    public var rawValue: String {
        switch self {
        case .signIn: "sign_in"
        case .confirm: "confirm"
        case .unknown(let raw): raw
        }
    }
}

/// What the pill shows: the newer of the newest code and the newest sign-in link, the code when they came at once.
public enum RecentPill: Hashable, Sendable {
    case code(RecentCode)
    case link(RecentLink)

    /// The newer of `code` and `link`, the code when they arrived at once; nil with neither. A link this app wouldn't
    /// open (`RecentLink.opens`) counts as none.
    public init?(code: RecentCode?, link: RecentLink?) {
        let link = link.flatMap { $0.opens == nil ? nil : $0 }
        switch (code, link) {
        case (nil, nil): return nil
        case (let code?, nil): self = .code(code)
        case (nil, let link?): self = .link(link)
        case (let code?, let link?): self = link.receivedAt > code.receivedAt ? .link(link) : .code(code)
        }
    }

    public var receivedAt: Date {
        switch self {
        case .code(let code): code.receivedAt
        case .link(let link): link.receivedAt
        }
    }

    /// When it stops being shown, by the server's clock.
    public var endsAt: Date { receivedAt.addingTimeInterval(RecentCode.shownFor) }
}
