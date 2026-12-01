import Foundation
import Testing
import UsualMailKit

@testable import UsualMailUI

/// The link pill (the owner's words of 2026-12-01: "give them a pill like codes instead of codes put the button with
/// link there so user can click on it quick"): what it says and where it goes, and the sample's link for screenshots.
@MainActor
struct LinkPillTests {
    let sample = SampleData.bundled

    func link(
        name: String = "Lumen Bank", host: String = "accounts.lumen.example", kind: RecentLinkKind = .signIn,
        letIn: Bool = true, direct: Bool = true
    ) -> RecentLink {
        RecentLink(
            url: "https://\(host)/login?t=1", host: host, kind: kind, direct: direct, letIn: letIn, name: name,
            domain: "lumen.example",
            threadId: "thr_15", inboxId: "inb_northwind", receivedAt: sample.now.addingTimeInterval(-30))
    }

    @Test func itSaysWhoItIsFromAndWhereItGoes() {
        #expect(LinkPillWords.title(link(), opensLink: true) == "Sign in")
        #expect(LinkPillWords.title(link(kind: .confirm), opensLink: true) == "Confirm")
        #expect(LinkPillWords.symbol(opensLink: true) == "arrow.up.right")
        #expect(LinkPillWords.from(link(), opensLink: true) == "Lumen Bank · accounts.lumen.example")
        #expect(LinkPillWords.from(link(name: ""), opensLink: true) == "accounts.lumen.example")
        #expect(LinkPillWords.hint(opensLink: true) == "Opens the link in your browser.")
        #expect(LinkPillWords.spoken(link()) == "Sign-in link from Lumen Bank, to accounts.lumen.example")
        #expect(LinkPillWords.spoken(link(name: "")) == "Sign-in link to accounts.lumen.example")
        #expect(
            LinkPillWords.spoken(link(kind: .confirm)) == "Confirmation link from Lumen Bank, to accounts.lumen.example"
        )
    }

    @Test func aStrangersNameIsNeverShownOnlyTheHost() {
        // The server sends none for a sender not let in; whatever it sent, the pill shows the host alone.
        #expect(LinkPillWords.from(link(letIn: false), opensLink: true) == "accounts.lumen.example")
        #expect(LinkPillWords.from(link(letIn: false), opensLink: false) == "Sign-in link · accounts.lumen.example")
        #expect(LinkPillWords.spoken(link(letIn: false)) == "Sign-in link to accounts.lumen.example")
    }

    @Test func aStrangersLinkOpensTheMailFirstAsTheOwnerChose() {
        // The owner's choice of 2026-12-01, "Open the mail first": shipped, not just possible.
        #expect(LinkPillWords.strangersOpenTheLink == false)
        #expect(!LinkPillWords.tapOpensLink(link(letIn: false)))
        #expect(LinkPillWords.tapOpensLink(link()), "a sender let in: one tap opens the link")
    }

    @Test func aPillThatOpensTheMailSaysSo() {
        // What it is, small, then what the tap does: the mail, not the site, and no arrow out of the app.
        let stranger = link(letIn: false)
        #expect(LinkPillWords.title(stranger, opensLink: false) == "Open the mail")
        #expect(LinkPillWords.title(link(kind: .confirm, letIn: false), opensLink: false) == "Open the mail")
        #expect(LinkPillWords.symbol(opensLink: false) == "envelope")
        #expect(LinkPillWords.from(stranger, opensLink: false) == "Sign-in link · accounts.lumen.example")
        #expect(
            LinkPillWords.from(link(kind: .confirm, letIn: false), opensLink: false)
                == "Confirmation link · accounts.lumen.example")
        #expect(LinkPillWords.hint(opensLink: false) == "Opens the mail, with the link in it.")
        // A sender let in whose tap opens the mail all the same (never today) keeps its name.
        #expect(LinkPillWords.from(link(), opensLink: false) == "Lumen Bank · accounts.lumen.example")
    }

    @Test func onTheIPhoneItsTwoNarrowLinesSayItShorter() {
        // Seen on the simulator (2026-12-01): "Open the mail" ran out of the pill, and "Sign-in link" was squeezed to
        // nothing before the host. The iPhone's pill: the host alone over "Open mail"; the Mac's one line has room.
        let stranger = link(letIn: false)
        #expect(LinkPillWords.title(stranger, opensLink: false, compact: true) == "Open mail")
        #expect(LinkPillWords.title(stranger, opensLink: false, compact: false) == "Open the mail")
        #expect(LinkPillWords.title(stranger, opensLink: true, compact: true) == "Sign in")
        #expect(LinkPillWords.lead(stranger, opensLink: false, compact: true) == nil)
        #expect(LinkPillWords.lead(stranger, opensLink: false, compact: false) == "Sign-in link")
        #expect(LinkPillWords.lead(link(), opensLink: true, compact: true) == "Lumen Bank")
    }

    @Test func aDoubtedLinkOpensOnlyThroughItsMailEvenFromASenderLetIn() {
        // The coordinator's call of 2026-12-01, extending the owner's "Open the mail first": a link the server doubts
        // (words of an approval in its mail, or in its path) opens as a stranger's does, and can't be copied.
        let doubted = link(direct: false)
        #expect(!LinkPillWords.tapOpensLink(doubted))
        #expect(!LinkPillWords.tapOpensLink(doubted, strangersOpenTheLink: true))
        #expect(LinkPillWords.menu(for: doubted) == [.openMail])
        #expect(LinkPillWords.title(doubted, opensLink: false) == "Open the mail")
        #expect(LinkPillWords.from(doubted, opensLink: false) == "Lumen Bank · accounts.lumen.example")
        #expect(!LinkPillWords.copies(doubted) && LinkPillWords.copies(link(letIn: false)))
    }

    @Test func theMenuLeadsWithWhatATapDoes() {
        #expect(LinkPillWords.menu(for: link()) == [.openLink, .copyLink, .openMail])
        // A stranger's link opens only from its mail, as the owner chose: no Open Link (the re-check of 2026-12-01).
        #expect(LinkPillWords.menu(for: link(letIn: false)) == [.openMail, .copyLink])
        #expect(LinkPillWords.menu(for: link(letIn: false, direct: false)) == [.openMail])
        #expect(
            LinkPillWords.menu(for: link()).map(LinkPillWords.menuTitle) == [
                "Open Link", "Copy Link", "Open the Mail",
            ])
    }

    @Test func theHostShownIsTheOneOpenedNotTheServersWord() {
        var told = link()
        told.host = "lumen.example"
        #expect(LinkPillWords.host(told) == "accounts.lumen.example")
    }

    @Test func aTapOpensTheLinkOrForAStrangerAsTheOwnerChooses() {
        #expect(LinkPillWords.tapOpensLink(link(), strangersOpenTheLink: false))
        #expect(LinkPillWords.tapOpensLink(link(letIn: false), strangersOpenTheLink: true))
        #expect(!LinkPillWords.tapOpensLink(link(letIn: false), strangersOpenTheLink: false))
    }

    @Test func itOpensOnlyWhatTheAppWouldOpen() {
        #expect(link().opens?.absoluteString == "https://accounts.lumen.example/login?t=1")
        var other = link()
        other.url = "https://evil.example/login"
        #expect(other.opens == nil)
        #expect(RecentPill(code: nil, link: other) == nil, "so no pill shows")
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
