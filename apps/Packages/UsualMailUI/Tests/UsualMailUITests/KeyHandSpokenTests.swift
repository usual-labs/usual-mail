import Testing

@testable import UsualMailKit
@testable import UsualMailUI

/// The keys while a reply is said aloud (`KeyHand`): its card has them, and of the rest only those that move through the
/// mail behind it do anything.
@MainActor
struct KeyHandSpokenTests: KeyHandTesting {
    /// A window on an open mail.
    private func reading() async throws -> (KeyHandWindow, SpokenReplies, OwnDefaults) {
        let window = try await window()
        window.nav.open("thr_1")
        window.store.serverInfo = ServerInfo(name: "usual-mail", version: "0.6.0", apiVersion: 1, drafting: true)
        let own = try OwnDefaults()
        let spoken = SpokenReplies(desk: ComposeDesk(), defaults: own.defaults, hasVoiceOver: { false })
        window.spoken = spoken
        return (window, spoken, own)
    }

    private func ask(
        _ spoken: SpokenReplies, in window: KeyHandWindow, by listener: HeardListener = HeardListener()
    ) async throws {
        spoken.ask(.reply(threadId: "thr_1"), in: window.store, by: listener) { _ in }
        let speaking = try #require(spoken.reply?.speaking)
        try await waitUntil("it listens") { speaking.phase == .listening }
    }

    @Test func returnHasItWritten() async throws {
        let listener = HeardListener()
        let (window, spoken, own) = try await reading()
        defer { withExtendedLifetime(own) {} }
        try await ask(spoken, in: window, by: listener)
        listener.hears(.settled("Friday works"))
        try await waitUntil("it has the words") { spoken.reply?.speaking.hasWords == true }
        // Held down since the key that opened the mail, it does nothing.
        #expect(window.press(PressedKey(key: .return, repeats: true)) == [true])
        #expect(spoken.reply?.speaking.phase == .listening)
        #expect(window.press(PressedKey(key: .return)) == [true])
        try await waitUntil("its composer opens") { spoken.reply == nil }
        #expect(window.composed.isEmpty && window.nav.reading == "thr_1")
    }

    @Test func spaceStopsAndGoesOn() async throws {
        let (window, spoken, own) = try await reading()
        defer { withExtendedLifetime(own) {} }
        try await ask(spoken, in: window)
        window.press(PressedKey(key: .space))
        #expect(spoken.reply?.speaking.phase == .paused(.asked))
        window.press(PressedKey(key: .space, repeats: true))
        #expect(spoken.reply?.speaking.phase == .paused(.asked) && window.scrolled.isEmpty)
        window.press(PressedKey(key: .space))
        #expect(spoken.reply?.speaking.isOn == true)
        spoken.close()
    }

    @Test func escapePutsItAwayAndLeavesTheMailOpen() async throws {
        let (window, spoken, own) = try await reading()
        defer { withExtendedLifetime(own) {} }
        try await ask(spoken, in: window)
        #expect(window.press(PressedKey(key: .escape)) == [true])
        #expect(spoken.reply == nil && window.nav.reading == "thr_1")
        // The next one is the window's own, which leaves the mail.
        #expect(window.press(PressedKey(key: .escape)) == [false])
    }

    /// A letter meant for nobody never archives the mail that is being answered.
    @Test func noOtherKeyDoesAnything() async throws {
        let (window, spoken, own) = try await reading()
        defer { withExtendedLifetime(own) {} }
        try await ask(spoken, in: window)
        #expect(window.type("esrzgc/?"))
        #expect(window.done.isEmpty && window.composed.isEmpty && window.searches == 0 && window.desk.panel == nil)
        #expect(window.nav.reading == "thr_1" && spoken.reply != nil)
        // The mail behind the card can be scrolled, and another be looked at.
        #expect(window.press(PressedKey(key: .down)) == [true])
        #expect(window.scrolled.count == 1)
        #expect(window.type("j"))
        #expect(window.nav.reading == "thr_2" && spoken.reply?.target.threadId == "thr_1")
        spoken.close()
        #expect(window.type("e"))
        #expect(window.done.map(\.on) == ["thr_2"])
    }
}
