import Foundation
import Testing

@testable import UsualMailKit

/// The newest sign-in link for the link pill (`core/src/codes.ts`; the owner's words of 2026-12-01: "give them a pill
/// like codes instead of codes put the button with link there so user can click on it quick"): delivered as the code
/// is, shown while it is newer than the code, for five minutes, and never one this app wouldn't open, whatever the
/// server said.
@MainActor
struct RecentLinkTests {
    let sample = SampleData.bundled

    func link(
        _ url: String = "https://lumen.example/login?t=Zk3q", domain: String = "lumen.example", ago: TimeInterval = 30
    )
        -> RecentLink
    {
        RecentLink(
            url: url, host: URLComponents(string: url)?.host ?? "", kind: .signIn, direct: true, letIn: true,
            name: "Lumen Bank",
            domain: domain, threadId: "thr_15", inboxId: "inb_northwind",
            receivedAt: sample.now.addingTimeInterval(-ago))
    }

    func code(ago: TimeInterval = 60) -> RecentCode {
        RecentCode(
            code: "482 913", name: "", domain: "quillpad.example", threadId: "thr_15", inboxId: "inb_northwind",
            receivedAt: sample.now.addingTimeInterval(-ago))
    }

    @Test func theEventAndTheRouteCarryTheLinkAndAnOlderServerLeavesItOut() async throws {
        let event = try MailJSON.decoder().decode(
            MailEvent.self,
            from: Data(
                #"""
                {"type":"code.changed","code":null,"link":{"url":"https://lumen.example/login?t=Zk3q",
                 "host":"lumen.example","kind":"sign_in","direct":true,"letIn":true,"name":"Lumen Bank","domain":"lumen.example",
                 "threadId":"thr_15","inboxId":"inb_northwind","receivedAt":"2026-11-16T09:29:30Z"},
                 "now":"2026-11-16T09:30:00Z"}
                """#.utf8))
        #expect(event == .codeChanged(nil, link: link(), now: sample.now))
        #expect(try MailJSON.decoder().decode(MailEvent.self, from: MailJSON.encoder().encode(event)) == event)
        // As a server before 2026-12-01 sends it: no link.
        let older = try MailJSON.decoder().decode(
            MailEvent.self, from: Data(#"{"type":"code.changed","code":null,"now":"2026-11-16T09:30:00Z"}"#.utf8))
        #expect(older == .codeChanged(nil, link: nil, now: sample.now))

        let served = RecentCodeAnswer(code: code(), link: link(), now: sample.now)
        let transport = StubTransport { _ in .json(served) }
        let answer = try await APIClient(server: testServer, token: "tok_1", transport: transport).recentCode()
        #expect(answer.code == code() && answer.link == link() && answer.now == sample.now)
    }

    @Test func aLinkThisAppCantReadLosesOnlyTheLinkNeverTheCode() async throws {
        // A link with no kind, as a server could send by mistake: the event and the answer keep their code (the
        // re-check of 2026-12-01: the whole event and the whole answer were dropped).
        let badLink =
            #"{"url":"https://lumen.example/login","host":"lumen.example","name":"","domain":"lumen.example"}"#
        let event = try MailJSON.decoder().decode(
            MailEvent.self,
            from: Data(
                #"""
                {"type":"code.changed","code":{"code":"482 913","name":"","domain":"quillpad.example",
                 "threadId":"thr_15","inboxId":"inb_northwind","receivedAt":"2026-11-16T09:28:00Z"},
                 "link":\#(badLink),"now":"2026-11-16T09:30:00Z"}
                """#.utf8))
        #expect(event == .codeChanged(sample.recentCode, link: nil, now: sample.now))
        let answer = #"""
            {"code":{"code":"482 913","name":"","domain":"quillpad.example","threadId":"thr_15",
             "inboxId":"inb_northwind","receivedAt":"2026-11-16T09:28:00Z"},"link":\#(badLink),
             "now":"2026-11-16T09:30:00Z"}
            """#
        let transport = StubTransport { _ in .raw(answer) }
        let got = try await APIClient(server: testServer, token: "tok_1", transport: transport).recentCode()
        #expect(got.code == sample.recentCode && got.link == nil && got.now == sample.now)
    }

    @Test func onlyALinkThisAppWouldOpenWhateverTheServerSaid() {
        #expect(link().opens?.absoluteString == "https://lumen.example/login?t=Zk3q")
        #expect(link("https://accounts.lumen.example/magic").opens != nil)
        for url in [
            "http://lumen.example/login", "https://user:pw@lumen.example/login", "https://user@lumen.example/login",
            "https://:pw@lumen.example/login", "https://lumen.example./login", "https://evil.example%2F.lumen.example/",
            "https://evil%2Eexample.lumen.example/",
            "https://lumen.example:8443/login", "https://lumen.example.evil.example/login",
            "https://xlumen.example/login",
            "https://evil.example/lumen.example", "javascript:alert(1)", "lumen.example/login", "",
        ] {
            #expect(link(url).opens == nil, "\(url)")
        }
        #expect(link(domain: "").opens == nil)
        // An empty domain never matches a host ending in a dot ("lumen.example.".hasSuffix(".")): the review of 2026-12-01.
        #expect(link("https://lumen.example./login", domain: "").opens == nil)
        // Nor an empty host, which `URLComponents` gives `https:///login` and which an empty domain would equal (the
        // re-check of 2026-12-01: the domain's own check isn't belt and braces).
        #expect(link("https:///login", domain: "").opens == nil)
        // A final dot is refused even when the domain the server sent ends in one too.
        #expect(link("https://a.lumen.example./login", domain: "lumen.example.").opens == nil)
    }

    @Test func itsKindAndWhetherItsSenderIsLetInDecodeAndAStrangeKindShowsNothing() throws {
        let decoded = try MailJSON.decoder().decode(
            RecentLink.self,
            from: Data(
                #"""
                {"url":"https://lumen.example/c?t=1","host":"lumen.example","kind":"confirm","letIn":false,"name":"",
                 "domain":"lumen.example","threadId":"thr_15","inboxId":"inb_northwind","receivedAt":"2026-11-16T09:29:30Z"}
                """#.utf8))
        #expect(decoded.kind == .confirm && !decoded.letIn && decoded.opens != nil)
        // Without `direct` (a server before the second re-check of 2026-12-01): doubted, so it opens only through its mail.
        #expect(!decoded.direct)
        // Without `letIn` (never sent so, but safest so): a stranger.
        let bare = try MailJSON.decoder().decode(
            RecentLink.self,
            from: Data(
                #"""
                {"url":"https://lumen.example/c?t=1","host":"lumen.example","kind":"sign_in","name":"Lumen",
                 "domain":"lumen.example","threadId":"thr_15","inboxId":"inb_northwind","receivedAt":"2026-11-16T09:29:30Z"}
                """#.utf8))
        #expect(!bare.letIn)
        var strange = link()
        strange.kind = .unknown("approve")
        #expect(strange.opens == nil, "a kind this app doesn't know is no link")
    }

    @Test func thePillShowsTheNewerAndTheCodeWhenTheyCameAtOnce() {
        #expect(RecentPill(code: code(ago: 60), link: link(ago: 30)) == .link(link(ago: 30)))
        #expect(RecentPill(code: code(ago: 10), link: link(ago: 30)) == .code(code(ago: 10)))
        #expect(RecentPill(code: code(ago: 30), link: link(ago: 30)) == .code(code(ago: 30)))
        #expect(RecentPill(code: nil, link: link()) == .link(link()))
        #expect(RecentPill(code: nil, link: nil) == nil)
        // A link it wouldn't open is no link: the older code shows.
        #expect(RecentPill(code: code(), link: link("http://lumen.example/login")) == .code(code()))
    }

    @Test func aRefreshShowsTheServersLinkWhenItIsNewer() async throws {
        let server = SampleServer()
        server.state.withLock {
            $0.recentCode = code(ago: 60)
            $0.recentLink = link(ago: 30)
        }
        let store = try await makeStore(server)
        await store.refresh()
        try await waitUntil("the link shows") { store.recentLink == link(ago: 30) }
        #expect(store.recentCode == nil, "the older code gives way")
        #expect(store.recentPill == .link(link(ago: 30)))
        #expect(store.recentCodeEnd == link(ago: 30).endsAt)
    }

    @Test func anEventShowsItAndItEndsFiveMinutesAfterItsMailArrived() async throws {
        let store = try await makeStore(SampleServer())
        // The code came before the link, so the link shows; both end within a second.
        await store.receive(
            .codeChanged(
                code(ago: RecentCode.shownFor - 0.1), link: link(ago: RecentCode.shownFor - 0.3), now: sample.now))
        #expect(store.recentLink != nil && store.recentCode == nil)
        try await waitUntil("the link ends") { store.recentLink == nil && store.recentCodeEnd == nil }
        // A newer code takes its place at once.
        await store.receive(.codeChanged(code(ago: 5), link: link(ago: 30), now: sample.now))
        #expect(store.recentCode == code(ago: 5) && store.recentLink == nil)
        // A link it wouldn't open never shows, even alone.
        await store.receive(.codeChanged(nil, link: link("http://lumen.example/x"), now: sample.now))
        #expect(store.recentPill == nil)
    }

    @Test func theSampleHasNoLinkUnlessGivenOne() async throws {
        #expect(sample.recentLink == nil)
        var data = sample
        data.recentLink = link(ago: 10)
        let store = try await MailStore.sample(data)
        #expect(store.recentPill == .link(link(ago: 10)) && store.recentCode == nil)
    }

}
