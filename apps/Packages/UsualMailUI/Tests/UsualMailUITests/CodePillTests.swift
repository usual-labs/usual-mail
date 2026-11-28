import Foundation
import Testing
import UsualMailKit

@testable import UsualMailUI

/// The code pill (`CodePill`): what VoiceOver says, and its "Open the mail" from wherever the window is.
@MainActor
struct CodePillTests {
    let code = RecentCode(
        code: "482 913", name: "Quillpad", threadId: "thr_15", inboxId: "inb_northwind",
        receivedAt: SampleData.bundled.now)

    @Test func voiceOverSaysWhatItIsForAndTheCodeACharacterAtATime() {
        #expect(CodePillWords.spoken(code) == "Quillpad code: 4 8 2 9 1 3")
        var letters = code
        letters.code = "X7K-P2M"
        #expect(CodePillWords.spoken(letters) == "Quillpad code: X 7 K P 2 M")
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
