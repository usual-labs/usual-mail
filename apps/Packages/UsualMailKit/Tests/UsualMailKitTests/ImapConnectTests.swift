import Foundation
import Testing

@testable import UsualMailKit

/// Connecting another mailbox by IMAP from the apps (since 0.2.0): which servers take it, the form's checks before
/// anything is sent, exactly what is sent, the passwords leaving their fields, and the server's words on a refusal.
@MainActor
struct ImapConnectTests {
    private func store(_ server: SampleServer) async -> MailStore {
        let now = SampleData.bundled.now
        let store = MailStore(client: server.client(), local: try! LocalStore(), clock: { now })
        await store.refresh()
        return store
    }

    /// The form with what it needs and nothing more.
    private func filled(_ form: ImapConnect) {
        form.address = " me@mail.example "
        form.password = "not-a-real-password"
        form.imapHost = "imap.mail.example"
        form.smtpHost = "smtp.mail.example"
    }

    @Test func theServerSaysWhichKindsOfMailboxItConnects() throws {
        func info(_ providers: String?) throws -> ServerInfo {
            let list = providers.map { #","providers":\#($0)"# } ?? ""
            return try MailJSON.decoder().decode(
                ServerInfo.self, from: Data(#"{"name":"usual-mail","version":"0.2.0","apiVersion":1\#(list)}"#.utf8))
        }
        // Cloudflare: Gmail alone.
        let cloudflare = try info(#"["gmail"]"#)
        #expect(cloudflare.providers == [.gmail])
        #expect(cloudflare.connects(.gmail) && !cloudflare.connects(.imap))
        // Node: both.
        let node = try info(#"["imap","gmail"]"#)
        #expect(node.connects(.gmail) && node.connects(.imap))
        // A server before 0.2.0 sends no list and takes both.
        let older = try info(nil)
        #expect(older.providers == nil && older.connects(.gmail) && older.connects(.imap))
        // A kind this app doesn't know is kept, and is neither.
        let later = try info(#"["gmail","exchange"]"#)
        #expect(later.providers == [.gmail, .unknown("exchange")] && !later.connects(.imap))
        #expect(try encodedJSON(later)["providers"] == json(#"["gmail","exchange"]"#))
    }

    @Test func whatIsMissingOrWrongIsSaidBeforeAnythingIsSent() async {
        let server = SampleServer()
        let form = ImapConnect(store: await store(server))
        #expect(!form.canConnect)
        filled(form)
        #expect(form.canConnect && form.problem == nil)

        func says(_ words: String, _ change: (ImapConnect) -> Void) {
            filled(form)
            form.imapPort = ImapConnect.imapPortDefault
            form.smtpPort = ImapConnect.smtpPortDefault
            form.sentFolder = ""
            change(form)
            #expect(form.problem == words)
            #expect(form.input == nil)
        }
        says(ImapConnect.Words.notAnAddress) { $0.address = "me" }
        says(ImapConnect.Words.notAnAddress) { $0.address = "me@mail@example" }
        says(ImapConnect.Words.notAnAddress) { $0.address = "me @mail.example" }
        for port in ["0", "65536", "99999", "abc", "9 9", "", "123456", "٩٩٣"] {
            says(ImapConnect.Words.imapPort) { $0.imapPort = port }
            says(ImapConnect.Words.smtpPort) { $0.smtpPort = port }
        }
        says(ImapConnect.Words.sentFolder) { $0.sentFolder = "INBOX" }
        says(ImapConnect.Words.sentFolder) { $0.sentFolder = "inbox" }
        says(ImapConnect.Words.sentFolder) { $0.sentFolder = "Sent\u{7}" }
        says(ImapConnect.Words.sentFolder) { $0.sentFolder = String(repeating: "s", count: 1001) }
        says(ImapConnect.Words.typePassword) { $0.password = "" }
        says(ImapConnect.Words.typeImapHost) { $0.imapHost = "  " }
        says(ImapConnect.Words.typeSmtpHost) { $0.smtpHost = "" }

        // Pressed with a problem: said, nothing sent.
        filled(form)
        form.imapPort = "993x"
        await form.connect()
        #expect(form.state == .refused(ImapConnect.Words.imapPort))
        #expect(!server.requests.contains { $0.httpMethod == "POST" && $0.url?.path == "/v1/inboxes" })
        #expect(form.password == "not-a-real-password", "nothing was sent, so the password stays to fix the rest")
    }

    @Test func theFormSendsCoresCredentialsAndTheInboxIsListedAtOnce() async throws {
        let server = SampleServer()
        let store = await store(server)
        let form = ImapConnect(store: store)
        filled(form)
        await form.connect()

        let sent = try #require(server.requests.last { $0.httpMethod == "POST" && $0.url?.path == "/v1/inboxes" })
        // Named by its address in the slate hat's colour, as a Gmail inbox signed in with Google is; the address is the
        // login, so it isn't sent again; SMTP logs in as IMAP does; the server finds the Sent folder.
        #expect(
            sent.jsonBody
                == json(
                    #"""
                    {"name":"me@mail.example","color":"#5A697C","provider":"imap","credentials":{
                    "imap":{"host":"imap.mail.example","port":993,"secure":true,"user":"me@mail.example","password":"not-a-real-password"},
                    "smtp":{"host":"smtp.mail.example","port":465,"secure":true,"user":"me@mail.example","password":"not-a-real-password"}}}
                    """#))
        guard case .connected(let inbox) = form.state else {
            Issue.record("Expected it connected, not \(form.state)")
            return
        }
        #expect(inbox.provider == .imap && inbox.status == .connecting)
        #expect(store.lists.inboxes.contains { $0.id == inbox.id })
        // The form is empty again, for another mailbox.
        #expect(form.address.isEmpty && form.password.isEmpty && form.imapHost.isEmpty && form.smtpHost.isEmpty)
        #expect(form.imapPort == "993" && form.smtpPort == "465" && form.imapSecure && form.smtpSecure)
        #expect(!form.canConnect)
    }

    @Test func moreSettingsGoAsTyped() async throws {
        let server = SampleServer()
        let form = ImapConnect(store: await store(server))
        filled(form)
        form.imapPort = " 143 "
        form.imapSecure = false
        form.imapUser = "me"
        form.smtpPort = "587"
        form.smtpSecure = false
        form.smtpUser = "relay"
        form.smtpPassword = "another-password"
        form.sentFolder = " Sent Items "
        await form.connect()
        let sent = try #require(server.connected)
        #expect(
            sent
                == json(
                    #"""
                    {"imap":{"host":"imap.mail.example","port":143,"secure":false,"user":"me","password":"not-a-real-password"},
                    "smtp":{"host":"smtp.mail.example","port":587,"secure":false,"user":"relay","password":"another-password"},
                    "address":"me@mail.example","sentFolder":"Sent Items"}
                    """#))
        guard case .connected(let inbox) = form.state else {
            Issue.record("Expected it connected")
            return
        }
        // The address the login doesn't give, and the Sent folder named, as the server keeps them.
        #expect(inbox.address == "me@mail.example")
        guard case .imap(_, _, _, let sentFolder, _) = inbox.connection else {
            Issue.record("An IMAP inbox")
            return
        }
        #expect(sentFolder == "Sent Items")
    }

    @Test func aRefusalIsTheServersWordsWithoutThePasswordsWhichLeftTheirFields() async {
        let server = SampleServer()
        server.state.withLock { $0.credentialsRefusal = "no such user, password not-a-real-password" }
        let store = await store(server)
        let form = ImapConnect(store: store)
        filled(form)
        form.smtpPassword = "another-password"
        await form.connect()
        #expect(form.state == .refused("The mailbox refused the login: no such user, password •••"))
        // The passwords went with the request and aren't kept; the rest stays to be put right.
        #expect(form.password.isEmpty && form.smtpPassword.isEmpty)
        #expect(form.address == " me@mail.example " && form.imapHost == "imap.mail.example")
        #expect(!form.canConnect, "the password is typed again")
        #expect(store.problem == nil, "the form says it")
        #expect(store.lists.inboxes.count == SampleData.bundled.inboxes.count)
    }

    @Test func aServerThatCantBeReachedIsSaidSo() async {
        let transport = StubTransport { request in
            if request.httpMethod == "POST" { throw URLError(.cannotConnectToHost) }
            return .error("not_found", "No route", status: 404)
        }
        let store = MailStore(
            client: APIClient(server: testServer, token: "tok_secret", transport: transport), local: try! LocalStore())
        let form = ImapConnect(store: store)
        filled(form)
        await form.connect()
        #expect(form.state == .refused("Can't reach your server. Nothing answered at its address."))
    }

    @Test func theSentFolderTheServerFoundIsKeptAsCoreWritesIt() throws {
        func connection(_ extra: String) throws -> InboxConnection {
            try MailJSON.decoder().decode(
                InboxConnection.self,
                from: Data(
                    #"{"kind":"imap","imap":{"host":"imap.mail.example","port":993,"secure":true,"user":"me"},"smtp":{"host":"smtp.mail.example","port":465,"secure":true,"user":"me"},"saveSent":true\#(extra)}"#
                        .utf8))
        }
        let found = try connection(#","sentFolder":"INBOX.Sent","sentFound":"INBOX.Sent""#)
        guard case .imap(_, _, _, let named, let read) = found else {
            Issue.record("IMAP")
            return
        }
        #expect(named == "INBOX.Sent" && read == .found("INBOX.Sent") && !found.lacksSentFolder)
        let none = try connection(#","sentFound":null"#)
        #expect(none.lacksSentFolder)
        let notLooked = try connection("")
        #expect(!notLooked.lacksSentFolder)
        // Written back as it came: `null` stays null, absent stays absent.
        #expect(try encodedJSON(none)["sentFound"] == .null)
        #expect(try encodedJSON(notLooked)["sentFound"] == nil)
        #expect(try encodedJSON(found)["sentFolder"] == json(#""INBOX.Sent""#))
        #expect(!InboxConnection.gmail(clientId: "x").lacksSentFolder)
    }

    @Test func theWordsOnAMissingSentFolderAreCoresWordForWord() throws {
        let domain = SampleFreshnessTests.coreSample
            .deletingLastPathComponent()  // fixtures
            .deletingLastPathComponent()  // core
            .appending(path: "src/domain.ts")
        let source = try String(contentsOf: domain, encoding: .utf8)
        #expect(source.contains(#""\#(InboxConnection.noSentFolderWords)""#))
    }
}
