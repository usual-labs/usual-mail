import Foundation
import Testing
import UsualMailKit

@testable import UsualMailUI

/// The link pill (the owner's words of 2026-12-01: "give them a pill like codes instead of codes put the button with
/// link there so user can click on it quick"; and their "Always open the mail" of the same day): what it says, that a
/// tap opens the mail, never the link, and the sample's link for screenshots.
@MainActor
struct LinkPillTests {
    let sample = SampleData.bundled

    func link(
        name: String = "Lumen Bank", host: String = "accounts.lumen.example", kind: RecentLinkKind = .signIn,
        letIn: Bool = true
    ) -> RecentLink {
        RecentLink(
            host: host, kind: kind, letIn: letIn, name: name, domain: "lumen.example", threadId: "thr_15",
            inboxId: "inb_northwind", receivedAt: sample.now.addingTimeInterval(-30))
    }

    @Test func itSaysWhatItIsWhoItIsFromAndWhereItGoes() {
        #expect(LinkPillWords.from(link()) == "Sign-in link from Lumen Bank · accounts.lumen.example")
        #expect(
            LinkPillWords.from(link(kind: .confirm)) == "Confirmation link from Lumen Bank · accounts.lumen.example")
        #expect(LinkPillWords.from(link(name: "")) == "Sign-in link · accounts.lumen.example")
        #expect(LinkPillWords.spoken(link()) == "Sign-in link from Lumen Bank, to accounts.lumen.example")
        #expect(LinkPillWords.spoken(link(name: "")) == "Sign-in link to accounts.lumen.example")
        #expect(
            LinkPillWords.spoken(link(kind: .confirm)) == "Confirmation link from Lumen Bank, to accounts.lumen.example"
        )
    }

    @Test func aTapOpensTheMailNeverTheLinkWhoeverSentIt() {
        // The owner's "Always open the mail" (2026-12-01): the large words say where a tap goes, with the mail's symbol,
        // for a sender let in as for a stranger (they take no link). The app has no link to open: the server sends none.
        #expect(LinkPillWords.title(compact: false) == "Open the mail")
        #expect(LinkPillWords.symbol == "envelope")
        #expect(LinkPillWords.hint == "Opens the mail, with the link in it.")
    }

    @Test func aStrangersNameIsNeverShownOnlyTheHost() {
        // The server sends none for a sender not let in; whatever it sent, the pill shows the host alone.
        #expect(LinkPillWords.from(link(letIn: false)) == "Sign-in link · accounts.lumen.example")
        #expect(LinkPillWords.from(link(letIn: false), compact: true) == "accounts.lumen.example")
        #expect(LinkPillWords.spoken(link(letIn: false)) == "Sign-in link to accounts.lumen.example")
    }

    @Test func onTheIPhoneItsTwoNarrowLinesSayItShorter() {
        // Seen on the simulator (2026-12-01): "Open the mail" ran out of the pill, "Sign-in link" or a name was squeezed
        // to nothing before the host, and even "Sign in" cut the host to "quillp…ample". The iPhone's pill: the host
        // alone over "Open mail", whoever sent it; the Mac's one line has room for all of it.
        #expect(LinkPillWords.title(compact: true) == "Open mail")
        #expect(LinkPillWords.lead(link(), compact: true) == nil)
        #expect(LinkPillWords.from(link(), compact: true) == "accounts.lumen.example")
        #expect(LinkPillWords.from(link(kind: .confirm, letIn: false), compact: true) == "accounts.lumen.example")
        #expect(LinkPillWords.lead(link(), compact: false) == "Sign-in link from Lumen Bank")
    }

    @Test func theHostShownIsTheServersAsItSentIt() {
        // The server cuts a long one in the middle, keeping its start and its domain.
        #expect(
            LinkPillWords.from(link(host: "aaaaaaaaaaaaaaaaaaa…bbbbbb.lumen.example"))
                == "Sign-in link from Lumen Bank · aaaaaaaaaaaaaaaaaaa…bbbbbb.lumen.example")
    }

    @Test func theMacClearsASecretAtItsEndUnlessSomethingElseWasCopied() async {
        var cleared = 0
        await Pasteboard.clearAtEnd(written: 7, end: sample.now, now: sample.now, sleep: { _ in }, changeCount: { 7 }) {
            cleared += 1
        }
        #expect(cleared == 1)
        await Pasteboard.clearAtEnd(written: 7, end: sample.now, now: sample.now, sleep: { _ in }, changeCount: { 8 }) {
            cleared += 1
        }
        #expect(cleared == 1, "something copied since stays")
        var waited: Duration?
        await Pasteboard.clearAtEnd(
            written: 1, end: sample.now.addingTimeInterval(90), now: sample.now, sleep: { waited = $0 },
            changeCount: { 1 }
        ) {}
        #expect(waited == .seconds(90))
    }

    @Test func theToursSampleShowsNoCodeMailInNotificationsTheFullOneDoes() async throws {
        #if DEBUG
            // Its clips and screenshots show the tab without it (the review of 2026-12-01).
            let tour = try await MailStore.sample(.tour)
            #expect(
                !CategoryList(tour.lists, tab: .notifications, inbox: nil, now: tour.now).threads.contains {
                    $0.category == .otp
                })
            let full = try await MailStore.sample()
            #expect(
                CategoryList(full.lists, tab: .notifications, inbox: nil, now: full.now).threads.contains {
                    $0.id == "thr_15"
                })
        #endif
    }

    @Test func theSampleShowsALinkWhenAsked() async throws {
        #if DEBUG
            let options = LaunchOptions { $0 == "UsualMailLink" || $0 == "UsualMailSample" ? "YES" : nil }
            let data = options.sampleData
            let shown = try #require(data.recentLink)
            #expect(shown.host == "quillpad.example" && shown.threadId == "thr_15")
            #expect(shown.receivedAt > (data.recentCode?.receivedAt ?? .distantPast), "newer than the code")
            let store = try await MailStore.sample(data)
            #expect(store.recentPill == .link(shown))
            #expect(LaunchOptions { $0 == "UsualMailSample" ? "YES" : nil }.sampleData.recentLink == nil)
        #endif
    }
}
