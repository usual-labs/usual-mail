import AppKit
import Foundation
import SwiftUI
import Testing
import UsualMailKit

@testable import UsualMailUI

/// The onboarding release's first-run additions (0.2.0): the AI key step's words for each service the server takes,
/// the connect step and the add sheet offering another mailbox by IMAP, and the set-up code when claiming a server
/// from another computer. Then both laid out for real in the app's fonts, in an offscreen window that is never shown,
/// at the default window and the smallest: the key step with its service rows and the server's words, and the IMAP
/// form, each keeping the first run's margin.
@MainActor
struct ConnectStepTests {
    @Test func theKeyStepNamesTheChosenService() {
        let services: [(AiConnection, String)] = [
            (.gateway(.vercel), "Vercel's AI Gateway"), (.gateway(.openrouter), "OpenRouter"),
            (.direct(.openai), "OpenAI"), (.direct(.anthropic), "Anthropic"),
        ]
        for (connection, name) in services {
            let service = AiServiceChoice(connection: connection, name: name, about: "", keyUrl: "https://x.example")
            #expect(AiKeyStep.label(service) == "\(name) key")
            #expect(AiKeyStep.getKey(service) == "Get a key from \(name)")
        }
        // The step's words name no service, since the person picks one below them.
        for name in ["Vercel", "OpenRouter", "OpenAI", "Anthropic"] {
            #expect(!AiKeyStep.words.contains(name))
        }
        #expect(
            AiKeyStep.words
                == "Usual Mail sorts every message and writes a line on what it says, using your own key for an AI "
                + "service. You pay the service for what you use, nothing more. The key stays on your server; no app "
                + "or device sees it again.")
    }

    @Test func theConnectStepsWords() {
        #expect(GmailStep.title == "Connect your Gmail" && GmailStep.mailTitle == "Connect your mail")
        #expect(
            ImapForm.lead
                == "Use the details your mail provider gives for other mail apps. The password stays on your server; "
                + "no app or device sees it again.")
        #expect(ImapForm.connected == "Connected. Your mail is on its way.")
        #expect(ImapForm.passwordNote == "An app password, if your mail provider offers them.")
        // The dashboard's words where it has them, so the two say the same.
        #expect(ImapForm.imapTLS == "Use TLS from the start (usually port 993)")
        #expect(ImapForm.smtpTLS == "Use TLS from the start (usually port 465; leave off for 587)")
        #expect(InboxWords.nameSentFolder == "Open its connection details on the dashboard")
        #expect(
            ServerStep.setupCodeHelp
                == "Your server printed it in its log, with a set-up link; on Cloudflare it is the set-up code the "
                + "set-up script printed, or the owner's code in Data Studio.")
        // In the plain voice of the rest: no dashes, nothing that says "error".
        let words = [
            ImapForm.lead, ImapForm.passwordNote, ImapForm.imapTLS, ImapForm.smtpTLS, ImapForm.more,
            ImapForm.sentFolderNote, ImapForm.connected, AiKeyStep.words, AiKeyStep.noService,
            InboxWords.nameSentFolder, ServerStep.setupCodeHelp, MailboxChoice.title(.imap), HistoryStep.words,
        ]
        for line in words {
            #expect(!line.contains("—") && !line.contains("–") && !line.lowercased().contains("error"), "\(line)")
        }
    }

    // MARK: Laid out

    /// The default window's content, and the smallest's (as `GoogleSetupLayoutTests` measures them).
    nonisolated static let large = CGSize(width: 1512, height: 950)
    nonisolated static let small = CGSize(width: 820, height: 560)

    @Test(arguments: [ConnectStepTests.large, ConnectStepTests.small])
    func theKeyStepKeepsItsMarginWithItsServicesAndWords(window: CGSize) async throws {
        let server = KeyServer()
        let session = AppSession(
            credentials: MemoryCredentialStore(), transport: server, databaseDirectory: nil, deviceName: "Test",
            listens: false)
        let store = MailStore(
            client: APIClient(
                server: try ServerAddress(parsing: "http://127.0.0.1:8484"), token: "tok", transport: server),
            local: try LocalStore())
        let seen = try await show(AiKeyStep(session: session) {}.environment(store), in: window, waitFor: .disclosure)
        try seen.expectMargins(in: window)
        if window == Self.large {
            // The three services of a server before 0.2.0, the key and the server's words, all whole.
            #expect(seen.fits == [true], "\(seen.marks)")
            let disclosure = try #require(seen.marks[.disclosure])
            #expect(seen.card.insetBy(dx: -0.5, dy: -0.5).contains(disclosure))
        }
    }

    @Test(arguments: [ConnectStepTests.large, ConnectStepTests.small])
    func theIMAPFormKeepsItsMarginAndConnectInView(window: CGSize) async throws {
        let store = MailStore(
            client: APIClient(
                server: try ServerAddress(parsing: "http://127.0.0.1:8484"), token: "tok", transport: KeyServer()),
            local: try LocalStore())
        let form = ImapConnect(store: store)
        let card = VStack(alignment: .leading, spacing: 16) {
            StepTitle(GmailStep.mailTitle)
            MailboxKindChoice(kinds: [.gmail, .imap], chosen: .imap) { _ in }
            StepText(ImapForm.lead)
            ImapForm(model: form)
            // The step's foot.
            Color.gray.frame(height: 36)
        }
        .onboardingCard()
        let seen = try await show(card, in: window, waitFor: .connectButton)
        try seen.expectMargins(in: window)
        let connect = try #require(seen.marks[.connectButton])
        let viewport = try #require(seen.marks[.viewport])
        // Connect is in the card, below the fields that scroll, never under them.
        #expect(seen.card.insetBy(dx: -0.5, dy: -0.5).contains(connect), "\(connect) in \(seen.card)")
        #expect(connect.minY >= viewport.maxY - 0.5, "\(connect) under \(viewport)")
        #expect(seen.fits == [window == Self.large], "\(window)")
        if window == Self.small {
            #expect(viewport.height >= 120 - 0.5, "the fields keep a useful height: \(viewport)")
        }
    }

    /// Hosts `view` in the first run's frame in an offscreen window of `size` and waits until `mark` is laid out.
    private func show(_ view: some View, in size: CGSize, waitFor mark: LayoutMark) async throws -> Seen {
        #expect(Theme.registerFonts().isEmpty)
        let seen = Seen()
        let root = OnboardingFrame { view }
            .overlayPreferenceValue(LayoutMarks.self) { marks in
                GeometryReader { proxy in
                    let frames = marks.mapValues { proxy[$0] }
                    Color.clear
                        .onAppear { seen.marks = frames }
                        .onChange(of: frames) { _, now in seen.marks = now }
                }
            }
            .onPreferenceChange(FittedScrollFits.self) { fits in
                MainActor.assumeIsolated { seen.fits = fits }
            }
        let host = NSHostingView(rootView: root)
        host.sizingOptions = []
        let window = NSWindow(
            contentRect: NSRect(origin: .zero, size: size), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = host
        window.setContentSize(size)
        defer { window.contentView = nil }
        try await waitUntil("\(mark) is laid out") {
            host.layoutSubtreeIfNeeded()
            return seen.marks[mark] != nil && seen.marks[.card] != nil && !seen.fits.isEmpty
        }
        // What comes in comes with the step's animation (the server's words reveal over 0.4 s, and the layout moves
        // with it): read where everything ended up once nothing has moved for a while.
        var last: [LayoutMark: CGRect] = [:]
        var still = 0
        let start = ContinuousClock.now
        while still < 4, ContinuousClock.now - start < .seconds(5) {
            try await Task.sleep(for: .milliseconds(50))
            host.layoutSubtreeIfNeeded()
            still = seen.marks == last ? still + 1 : 0
            last = seen.marks
        }
        #expect(still >= 4, "the layout kept moving")
        return seen
    }
}

/// What the layout came to, in the window's coordinates.
@MainActor
private final class Seen {
    var marks: [LayoutMark: CGRect] = [:]
    var fits: [Bool] = []

    var card: CGRect { marks[.card] ?? .zero }

    /// The card keeps at least the first run's margin from each edge of a window of `size`.
    func expectMargins(in size: CGSize) throws {
        let card = try #require(marks[.card])
        let margin: CGFloat = 24 - 0.5
        #expect(card.minX >= margin && card.minY >= margin, "\(card) in \(size)")
        #expect(card.maxX <= size.width - margin && card.maxY <= size.height - margin, "\(card) in \(size)")
    }
}

/// A server that answers the AI's disclosure at core's length (Vercel's, with its models and cost); nothing else.
private struct KeyServer: HTTPTransport {
    static let disclosure = #"""
        {"service":"Vercel's AI Gateway","destination":"Saving this key sends the mail of every inbox connected to this server, now and later, out of your server to Vercel's AI Gateway, which passes it on to the company that runs each model (categorize: google/gemini-3.5-flash-lite-decision; summarize: anthropic/claude-haiku-5.5).","terms":"Vercel's AI Gateway's own terms then apply to what it receives.","cost":"With the models the server chooses, sorting and summarizing 1,000 messages costs roughly 20 to 50 US cents on your Vercel's AI Gateway account, at the prices of December 2026. Your account there shows what it really costs.","lead":"For each thread the AI processes, the server sends:","sent":[{"label":"To categorize it","words":"the subject; the sender's name and address, the mailing list's id and whether it was sent by a machine; and the newest message's text."},{"label":"Never","words":"attachments or their names, HTML, remote pictures."}],"history":"It processes new mail as it arrives, then every thread of each inbox's synced mail that isn't done, newest first."}
        """#

    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let found = request.url?.path == "/v1/ai/disclosure"
        let body = found ? Self.disclosure : #"{"error":{"code":"not_found","message":"No such route"}}"#
        let response = HTTPURLResponse(
            url: request.url!, statusCode: found ? 200 : 404, httpVersion: nil, headerFields: nil)!
        return (Data(body.utf8), response)
    }

    func stream(for request: URLRequest) async throws -> (HTTPURLResponse, AsyncThrowingStream<Data, any Error>) {
        throw URLError(.unsupportedURL)
    }
}
