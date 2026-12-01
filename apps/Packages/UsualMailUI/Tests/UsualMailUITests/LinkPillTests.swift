import Foundation
import Testing
import UsualMailKit

@testable import UsualMailUI

/// The link pill (the owner's words of 2026-12-01: "give them a pill like codes instead of codes put the button with
/// link there so user can click on it quick"): what it says and where it goes, and the sample's link for screenshots.
@MainActor
struct LinkPillTests {
    let sample = SampleData.bundled

    func link(name: String = "Lumen Bank", host: String = "accounts.lumen.example") -> RecentLink {
        RecentLink(
            url: "https://\(host)/login?t=1", host: host, name: name, domain: "lumen.example", threadId: "thr_15",
            inboxId: "inb_northwind", receivedAt: sample.now.addingTimeInterval(-30))
    }

    @Test func itSaysWhoItIsFromAndWhereItGoes() {
        #expect(LinkPillWords.title == "Sign in")
        #expect(LinkPillWords.from(link()) == "Lumen Bank · accounts.lumen.example")
        #expect(LinkPillWords.from(link(name: "")) == "accounts.lumen.example")
        #expect(LinkPillWords.spoken(link()) == "Sign-in link from Lumen Bank, to accounts.lumen.example")
        #expect(LinkPillWords.spoken(link(name: "")) == "Sign-in link to accounts.lumen.example")
    }

    @Test func itOpensOnlyWhatTheAppWouldOpen() {
        #expect(link().opens?.absoluteString == "https://accounts.lumen.example/login?t=1")
        var other = link()
        other.url = "https://evil.example/login"
        #expect(other.opens == nil)
        #expect(RecentPill(code: nil, link: other) == nil, "so no pill shows")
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
