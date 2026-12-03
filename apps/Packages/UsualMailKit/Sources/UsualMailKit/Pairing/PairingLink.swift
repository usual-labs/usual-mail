import Foundation

/// A pairing link, `usualmail://pair?server=<address>&code=<code>`, each value percent-encoded and nothing else in it:
/// the dashboard shows one beside each new pairing code for an app, with a QR code of it, so the iPhone's camera opens
/// it, and on a Mac a click does. It only fills in the "Connect to your server" step, in pairing-code mode: nothing is
/// sent until the person presses Connect, and the code is put nowhere but in that step's field.
///
/// Read strictly: the scheme `usualmail` and the host `pair` (either case), no user, port, path or fragment, and
/// exactly the two items, once each. The server is an `http` or `https` address, with no space or control in it, that
/// the rules for an address typed into the app accept (`ServerAddress`); the code is trimmed as the pairing step trims
/// what is typed (the server reads its case, spaces and dashes) and holds only letters, digits, spaces and dashes.
/// Anything else isn't a pairing link.
public struct PairingLink: Hashable, Sendable {
    /// The server's address as the link gives it, trimmed: what the step's address field shows.
    public let server: String
    /// The address connected to.
    public let address: ServerAddress
    /// The pairing code, trimmed: what the step's code field shows.
    public let code: String

    public static let scheme = "usualmail"
    static let host = "pair"
    /// The most a whole link, its address and its code may be, in UTF-8 bytes. A code is nine characters
    /// ("ABCD-EFGH"); an address rarely more than a hundred.
    static let longestLink = 2048
    static let longestServer = 512
    static let longestCode = 64

    /// The link `url` holds, or nil when it isn't exactly a pairing link.
    public init?(_ url: URL) {
        guard url.absoluteString.utf8.count <= Self.longestLink,
            let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
            parts.scheme?.lowercased() == Self.scheme, parts.host?.lowercased() == Self.host,
            parts.user == nil, parts.password == nil, parts.port == nil, parts.fragment == nil,
            parts.path.isEmpty || parts.path == "/",
            let items = parts.queryItems, items.count == 2,
            let server = Self.only("server", in: items), let code = Self.only("code", in: items)
        else { return nil }
        let typed = server.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmed = code.trimmingCharacters(in: .whitespacesAndNewlines)
        guard typed.utf8.count <= Self.longestServer, Self.isWebAddress(typed),
            typed.unicodeScalars.allSatisfy({ !Self.breaks.contains($0) }),
            let address = try? ServerAddress(parsing: typed),
            !trimmed.isEmpty, trimmed.utf8.count <= Self.longestCode,
            trimmed.unicodeScalars.allSatisfy(Self.codeCharacters.contains)
        else { return nil }
        self.server = typed
        self.address = address
        self.code = trimmed
    }

    /// The value of the item named `name` when it is there exactly once.
    private static func only(_ name: String, in items: [URLQueryItem]) -> String? {
        let named = items.filter { $0.name == name }
        guard named.count == 1 else { return nil }
        return named[0].value
    }

    /// Whether `text` names its scheme and it is `http` or `https`: a link never leaves the scheme to the app's guess.
    private static func isWebAddress(_ text: String) -> Bool {
        guard let end = text.range(of: "://") else { return false }
        return ["http", "https"].contains(text[..<end.lowerBound].lowercased())
    }

    /// What no address holds, though the system's parsing may take it, escaped: a space, a line break, a control.
    private static let breaks = CharacterSet.whitespacesAndNewlines.union(.controlCharacters)

    /// What a code may hold: ASCII letters and digits, spaces and dashes.
    private static let codeCharacters = CharacterSet(
        charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 -")
}

extension PairingLink: CustomStringConvertible, CustomDebugStringConvertible {
    /// Never the code, so printing a link can't put it in a log.
    public var description: String { "Pairing link for \(address.displayName)" }
    public var debugDescription: String { description }
}

extension PairingLink {
    /// What opening a link does, by where this device is.
    public enum Outcome: Hashable, Sendable {
        /// It isn't a pairing link: a short notice, nothing else.
        case refused
        /// Not paired: the "Connect to your server" step, in pairing-code mode, filled in.
        case fill(PairingLink)
        /// Looking around with sample mail: leave it for that step, filled in.
        case leaveSample(PairingLink)
        /// Already paired with this server: a short notice; nothing changes.
        case alreadyConnected(ServerAddress)
        /// Paired with another server: ask first, Cancel the safe answer. Only on yes is this device disconnected from
        /// `from`, as "Use another server…" does, and the step shown filled in.
        case askToSwitch(PairingLink, from: ServerAddress)
    }

    /// What opening `url` does on a device paired with `paired` (nil when not), or showing the sample: a paired device
    /// never shows the sample, so pairing decides first.
    public static func outcome(of url: URL, pairedWith paired: ServerAddress?, inSample: Bool) -> Outcome {
        guard let link = PairingLink(url) else { return .refused }
        if let paired {
            return paired.isSameServer(as: link.address) ? .alreadyConnected(paired) : .askToSwitch(link, from: paired)
        }
        return inSample ? .leaveSample(link) : .fill(link)
    }
}

extension ServerAddress {
    /// Whether `other` is this server however it was written: the scheme and host in any case, a port left out or
    /// given as the scheme's own (80, 443), the same path prefix.
    public func isSameServer(as other: ServerAddress) -> Bool {
        Self.key(baseURL) == Self.key(other.baseURL)
    }

    private static func key(_ url: URL) -> String {
        let scheme = url.scheme?.lowercased() ?? ""
        let host = url.host(percentEncoded: false)?.lowercased() ?? ""
        let port = url.port ?? (scheme == "https" ? 443 : 80)
        return "\(scheme)://\(host):\(port)\(url.path(percentEncoded: true))"
    }
}
