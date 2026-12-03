import Foundation
import Observation

/// What became of connecting a new inbox.
public enum ConnectAnswer: Hashable, Sendable {
    /// The provider took the credentials and the server keeps the inbox: `connecting` until its first good sync.
    case connected(Inbox)
    /// Nothing was kept. The provider's words when it refused, the server's otherwise, or why it couldn't be asked; no
    /// secret that was typed is in them.
    case refused(String)
}

extension MailStore {
    /// Connects a new inbox (`POST /v1/inboxes`, person only). The server checks the credentials with the provider
    /// before it keeps anything. The inbox it answers with goes into the copy at once, so it is listed; its mail follows
    /// through events. The answer is for the form to show, so no problem is raised; a refused token still signs out.
    /// `secrets` (what was typed) are kept out of the words.
    public func connectInbox(_ input: ConnectInboxInput, secrets: [String]) async -> ConnectAnswer {
        do {
            let inbox = try await client.connectInbox(input)
            await write(RefreshKeep(inboxes: [inbox.id])) { try $0.upsert(inboxes: [inbox]) }
            await reloadLists()
            return .connected(inbox)
        } catch {
            if let apiError = error as? APIError {
                if apiError.code == .unauthorized { onUnauthorized?() }
                if apiError.isOffline { connection = .offline(apiError.message) }
            }
            let words = (error as? APIError)?.message ?? ImapConnect.Words.notConnected
            return .refused(Self.withoutSecrets(words, secrets))
        }
    }
}

/// The form for connecting a mailbox by IMAP, with SMTP for sending (`ImapCredentials` in core), as the first run's
/// connect step and the add sheet show it where the server takes IMAP (`ServerInfo.connects(.imap)`). The person types
/// the mailbox's address, its password (an app password), and the IMAP and SMTP servers; the rest have defaults: ports
/// 993 and 465 with TLS from the start, the address as the IMAP user name, the IMAP login for SMTP, the Sent folder
/// found by the server. The inbox is named by its address in the slate hat's colour, as a Gmail inbox signed in with
/// Google is.
///
/// The passwords stay in their fields until they are sent, then leave them, whatever the answer: nothing here keeps
/// them, and the server's words are shown without them.
@MainActor
@Observable
public final class ImapConnect {
    /// Where connecting stands.
    public enum State: Hashable, Sendable {
        case editing
        case busy
        /// Not connected, in words: what is missing or wrong in the form, or the server's refusal.
        case refused(String)
        /// Connected; the form is empty again, for another mailbox.
        case connected(Inbox)
    }

    /// The mailbox's own address; the inbox is named by it.
    public var address = ""
    /// The IMAP password, often an app password. Sent once, then emptied.
    public var password = ""
    public var imapHost = ""
    public var imapPort = ImapConnect.imapPortDefault
    public var imapSecure = true
    /// Left empty: the address.
    public var imapUser = ""
    public var smtpHost = ""
    public var smtpPort = ImapConnect.smtpPortDefault
    public var smtpSecure = true
    /// Left empty: the IMAP user name.
    public var smtpUser = ""
    /// Left empty: the IMAP password. Sent once, then emptied.
    public var smtpPassword = ""
    /// Left empty: the server looks for it.
    public var sentFolder = ""

    public private(set) var state = State.editing

    @ObservationIgnored private let store: MailStore

    public init(store: MailStore) {
        self.store = store
    }

    public static let imapPortDefault = "993"
    public static let smtpPortDefault = "465"
    /// The slate hat's colour, which the server gives a Gmail inbox signed in with Google when it is given none.
    public static let color = "#5A697C"

    /// Whatever the form needs is typed (the address, the password and both servers) and nothing is on its way. Whether
    /// it is right is said on connecting.
    public var canConnect: Bool {
        state != .busy && [address, imapHost, smtpHost].allSatisfy { !Self.trimmed($0).isEmpty } && !password.isEmpty
    }

    /// What is missing or wrong, in words, first thing first; nil when the form can be sent.
    public var problem: String? {
        let address = Self.trimmed(address)
        if address.isEmpty { return Words.typeAddress }
        if !Self.looksLikeAddress(address) { return Words.notAnAddress }
        if password.isEmpty { return Words.typePassword }
        if Self.trimmed(imapHost).isEmpty { return Words.typeImapHost }
        if Self.port(imapPort) == nil { return Words.imapPort }
        if Self.trimmed(smtpHost).isEmpty { return Words.typeSmtpHost }
        if Self.port(smtpPort) == nil { return Words.smtpPort }
        if !Self.isSentFolder(Self.trimmed(sentFolder)) { return Words.sentFolder }
        return nil
    }

    /// What connecting sends, or nil while `problem` says why not.
    public var input: ConnectInboxInput? {
        guard problem == nil, let imapPort = Self.port(imapPort), let smtpPort = Self.port(smtpPort) else { return nil }
        let address = Self.trimmed(address)
        let user = Self.trimmed(imapUser).isEmpty ? address : Self.trimmed(imapUser)
        let smtpUser = Self.trimmed(smtpUser).isEmpty ? user : Self.trimmed(smtpUser)
        let sentFolder = Self.trimmed(sentFolder)
        let credentials = ImapCredentials(
            imap: .init(
                host: Self.trimmed(imapHost), port: imapPort, secure: imapSecure, user: user, password: password),
            smtp: .init(
                host: Self.trimmed(smtpHost), port: smtpPort, secure: smtpSecure, user: smtpUser,
                password: smtpPassword.isEmpty ? password : smtpPassword),
            // Only when it isn't the login, as core asks.
            address: user.lowercased() == address.lowercased() ? nil : address,
            sentFolder: sentFolder.isEmpty ? nil : sentFolder)
        guard let json = try? InboxCredentials.imap(credentials).json else { return nil }
        return ConnectInboxInput(name: address, color: Self.color, provider: .imap, credentials: json)
    }

    /// Sends the form: says what is missing or wrong without asking, else empties the password fields and asks the
    /// server, which checks the mailbox before it keeps anything. Once connected the form is empty again.
    public func connect() async {
        guard canConnect else { return }
        if let problem {
            state = .refused(problem)
            return
        }
        guard let input else {
            state = .refused(Words.notConnected)
            return
        }
        let secrets = [password, smtpPassword].filter { !$0.isEmpty }
        password = ""
        smtpPassword = ""
        state = .busy
        switch await store.connectInbox(input, secrets: secrets) {
        case .connected(let inbox):
            clear()
            state = .connected(inbox)
        case .refused(let words):
            state = .refused(words.isEmpty ? Words.notConnected : words)
        }
    }

    /// Empties every field and sets the defaults again.
    private func clear() {
        address = ""
        password = ""
        imapHost = ""
        imapPort = Self.imapPortDefault
        imapSecure = true
        imapUser = ""
        smtpHost = ""
        smtpPort = Self.smtpPortDefault
        smtpSecure = true
        smtpUser = ""
        smtpPassword = ""
        sentFolder = ""
    }

    private static func trimmed(_ value: String) -> String {
        value.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Something, an @, then something, with no space: the dashboard's test.
    static func looksLikeAddress(_ value: String) -> Bool {
        let parts = value.split(separator: "@", omittingEmptySubsequences: false)
        return parts.count == 2 && parts.allSatisfy { !$0.isEmpty }
            && !value.contains { $0.isWhitespace }
    }

    /// A port: one to five digits, from 1 to 65535.
    static func port(_ value: String) -> Int? {
        let value = trimmed(value)
        guard (1...5).contains(value.count), value.allSatisfy(\.isASCIIDigit), let port = Int(value),
            (1...65535).contains(port)
        else { return nil }
        return port
    }

    /// A Sent folder's name as the server takes it: empty, or at most 1,000 characters with no control character, and
    /// never the inbox itself (the dashboard's rule; the server checks the mailbox lists it).
    static func isSentFolder(_ value: String) -> Bool {
        value.isEmpty
            || (value.count <= 1000 && !value.unicodeScalars.contains { $0.value < 0x20 || $0.value == 0x7F }
                && value.uppercased() != "INBOX")
    }

    /// The form's words, for the owner's review; those the dashboard has too are its own.
    public enum Words {
        public static let typeAddress = "Type the mailbox's email address."
        public static let notAnAddress = "This doesn't look like an email address."
        public static let typePassword = "Type the password."
        public static let typeImapHost = "Type the IMAP server's name."
        public static let imapPort = "The IMAP port is a number from 1 to 65535."
        public static let typeSmtpHost = "Type the SMTP server's name."
        public static let smtpPort = "The SMTP port is a number from 1 to 65535."
        public static let sentFolder =
            "Type the Sent folder's name as your mail server lists it, for example \"Sent Items\", or leave it empty."
        /// A refusal with no words of its own.
        public static let notConnected = "The mailbox wasn't connected. Try again."
    }
}

extension Character {
    /// 0 to 9, and nothing else a script calls a digit.
    fileprivate var isASCIIDigit: Bool { isASCII && isNumber }
}
