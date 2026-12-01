import Foundation
import Testing
import UsualMailKit

@testable import UsualMailUI

/// The code pill (`CodePill`): what VoiceOver says, how long a copy lasts and the Mac clearing it, and its "Open the
/// mail" from wherever the window is.
@MainActor
struct CodePillTests {
    let code = RecentCode(
        code: "482 913", letIn: true, name: "Lumen Bank", domain: "lumen.example", threadId: "thr_15",
        inboxId: "inb_northwind", receivedAt: SampleData.bundled.now)

    @Test func voiceOverSaysWhoItIsFromAndTheCodeACharacterAtATime() {
        #expect(CodePillWords.spoken(code) == "Code from Lumen Bank, lumen.example: 4 8 2 9 1 3")
        var letters = code
        letters.code = "X7K-P2M"
        letters.name = ""
        #expect(CodePillWords.spoken(letters) == "Code from lumen.example: X 7 K P 2 M")
    }

    @Test func aStrangersCodeSaysItsDomainAloneAsTheLinkPillDoes() {
        // The re-check of 2026-12-01: a sender not let in writes its name as it likes.
        var stranger = code
        stranger.letIn = false
        #expect(CodePillWords.spoken(stranger) == "Code from lumen.example: 4 8 2 9 1 3")
        #expect(CodePillWords.name(stranger) == nil && CodePillWords.name(code) == "Lumen Bank")
    }

    @Test func theMacClearsASecretAtItsEndUnlessSomethingElseWasCopied() async {
        // A copied code, or before "Always open the mail" a link (the review of 2026-12-01).
        let now = SampleData.bundled.now
        var cleared = 0
        await Pasteboard.clearAtEnd(written: 7, end: now, now: now, sleep: { _ in }, changeCount: { 7 }) {
            cleared += 1
        }
        #expect(cleared == 1)
        await Pasteboard.clearAtEnd(written: 7, end: now, now: now, sleep: { _ in }, changeCount: { 8 }) {
            cleared += 1
        }
        #expect(cleared == 1, "something copied since stays")
        var waited: Duration?
        await Pasteboard.clearAtEnd(
            written: 1, end: now.addingTimeInterval(90), now: now, sleep: { waited = $0 },
            changeCount: { 1 }
        ) {}
        #expect(waited == .seconds(90))
    }

    @Test func aCopyLastsUntilThePillEndsAndAtLeastTwoMinutes() {
        let now = SampleData.bundled.now
        // A tap five seconds before the end still leaves two minutes to paste.
        #expect(CodePillWords.copyEnd(ends: now.addingTimeInterval(5), now: now) == now.addingTimeInterval(120))
        #expect(CodePillWords.copyEnd(ends: now.addingTimeInterval(200), now: now) == now.addingTimeInterval(200))
    }

    @Test func openingTheMailFromAListOpensItThere() {
        var nav = Navigation(place: .tab(.receipts))
        nav.openCode("thr_15")
        #expect(nav.place == .tab(.receipts) && nav.reading == "thr_15")
    }

    @Test func openingTheMailFromSettingsGoesToTheMailStack() {
        var nav = Navigation(place: .settings)
        nav.openCode("thr_15")
        #expect(nav.destination == .mail && nav.reading == "thr_15")
    }

    @Test func openingTheMailFromSearchOpensItInSearch() {
        var nav = Navigation(place: .settings)
        nav.openSearch()
        nav.openCode("thr_15")
        #expect(nav.search != nil && nav.reading == "thr_15")
    }

    @Test func theSampleModeShowsTheSamplesCodeAndTheTourNone() async throws {
        let store = try await MailStore.sample()
        #expect(store.recentCode?.code == "482 913")
        #expect(SampleData.tour.recentCode == nil)
    }
}
