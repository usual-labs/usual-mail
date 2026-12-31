import AppKit
import SwiftUI
import Testing

@testable import UsualMailKit
@testable import UsualMailUI

/// Settings' "Replies" as it is laid out: the model where the server offers some, replying by voice where its AI writes
/// answers, and nothing where it does neither.
@MainActor
struct RepliesSectionTests {
    private let choices = [
        AiModelChoice(model: "openai/gpt-6.1-terra", name: "GPT-6.1 Terra"),
        AiModelChoice(model: "anthropic/claude-opus-5.6", name: "Claude Opus 5.6"),
    ]

    private func settings(offering choices: [AiModelChoice]?, problem: String? = nil) -> AiSettings {
        AiSettings(
            connection: .gateway(.vercel), credentialsSet: true,
            jobs: [
                AiJobSetting(job: .summarize, defaultModel: "anthropic/claude-haiku-5.5"),
                AiJobSetting(
                    job: .draft, defaultModel: "openai/gpt-6.1-terra", problem: problem, choices: choices),
            ])
    }

    /// The section in a window as wide as Settings' form.
    private func window(
        _ store: MailStore, _ own: OwnDefaults, listener: HeardListener = HeardListener()
    ) async throws -> ClickedWindow {
        let window = ClickedWindow(
            SettingsView.page { RepliesSection() }.environment(store).environment(\.speechListener, listener)
                .defaultAppStorage(own.defaults).environment(\.colorScheme, .light).unanimated(),
            width: 700, height: 600, own: false)
        try await pause(.milliseconds(300))
        return window
    }

    @Test func itsSwitchTurnsReplyByVoiceOffOnThisDevice() async throws {
        let store = try await ComposeServer().store()
        store.aiSettings = settings(offering: choices)
        let own = try OwnDefaults()
        let window = try await window(store, own)
        defer { window.close() }
        let toggle = try #require(window.views(NSSwitch.self).first)
        #expect(toggle.state == .on)
        let tall = window.scrolledHeight
        let place = window.frame(of: toggle)
        try await window.click(place.midX, place.midY, until: "it is off") {
            own.defaults.object(forKey: SpokenReplies.key) as? Bool == false
        }
        // The language is of no use then.
        try await waitUntil("its language is gone") { window.scrolledHeight < tall - 20 }
    }

    @Test func eachPartShowsWhereItDoesSomething() async throws {
        let own = try OwnDefaults()
        func height(_ change: (MailStore) -> Void) async throws -> (CGFloat, switches: Int) {
            let store = try await ComposeServer().store()
            change(store)
            let window = try await window(store, own)
            defer { window.close() }
            return (window.scrolledHeight, window.views(NSSwitch.self).count)
        }
        let both = try await height { $0.aiSettings = settings(offering: choices) }
        let voice = try await height { $0.aiSettings = settings(offering: nil) }
        let model = try await height {
            $0.aiSettings = settings(offering: choices)
            $0.serverInfo?.drafting = nil
        }
        let neither = try await height {
            $0.aiSettings = settings(offering: nil)
            $0.serverInfo?.drafting = nil
        }
        #expect(both.switches == 1 && voice.switches == 1 && model.switches == 0 && neither.switches == 0)
        #expect(
            both.0 > voice.0 + 20 && voice.0 > model.0 && model.0 > neither.0 + 40,
            "\(both) \(voice) \(model) \(neither)")
        // Why the model can't write, in the server's words.
        let trouble = try await height {
            $0.aiSettings = settings(offering: choices, problem: "This model can't answer in the form drafts need.")
        }
        #expect(trouble.0 > both.0 + 10)
        // And where the microphone may not be used, what to do.
        let store = try await ComposeServer().store()
        store.aiSettings = settings(offering: choices)
        let refused = try await window(store, own, listener: HeardListener(.refused))
        defer { refused.close() }
        #expect(refused.scrolledHeight > both.0 + 20)
    }

    /// The model stands in one place: with the choice of it, else among the service's, as for an older server.
    @Test func theServicesRowsLeaveOutWhatIsChosenHere() {
        func height(_ settings: AiSettings) -> CGFloat {
            NSHostingView(rootView: VStack { AISettingsRows(settings: settings) }.frame(width: 600)).fittingSize.height
        }
        #expect(height(settings(offering: nil)) > height(settings(offering: choices)) + 10)
    }
}
