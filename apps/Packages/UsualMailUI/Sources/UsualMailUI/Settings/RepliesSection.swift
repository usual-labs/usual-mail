import SwiftUI
import UsualMailKit

/// "Replies", on Settings' AI tab: the model that writes the person's answers, where the server offers some to choose
/// from, and saying a reply instead of typing it (`SpokenReplies`): whether Reply listens on this device, and to which
/// language.
struct RepliesSection: View {
    @Environment(MailStore.self) private var store
    @Environment(\.speechListener) private var listener
    @AppStorage(SpokenReplies.key) private var speaks = true
    @AppStorage(SpokenLanguage.key) private var language = ""
    @State private var setup: DraftModelSetup?
    /// The languages the device can write down, once it has said.
    @State private var languages: [Locale] = []
    @State private var isRefused = false
    /// Asking for a model that isn't offered, and what is typed there.
    @State private var isNaming = false
    @State private var named = ""

    var body: some View {
        let offersModels = store.aiSettings?.jobs.contains { $0.choices?.isEmpty == false } == true
        if offersModels || store.draftsAnswers {
            SettingsView.group("Replies", footer: store.draftsAnswers ? RepliesWords.about : []) {
                if offersModels, let setup { model(setup) }
                if store.draftsAnswers { voice }
            }
            .animation(Motion.reveal, value: setup?.trying)
            .animation(Motion.reveal, value: setup?.refusal)
            .animation(Motion.reveal, value: speaks)
            .task {
                if setup == nil { setup = DraftModelSetup(store: store) }
                languages = await listener.languages()
                isRefused = await listener.permission() == .refused
            }
        }
    }

    // MARK: The model

    @ViewBuilder private func model(_ setup: DraftModelSetup) -> some View {
        MenuPicker(RepliesWords.model, choice(setup), setup.choices.map { .offered($0.model) } + [.another]) {
            RepliesWords.name($0, in: setup)
        }
        .disabled(setup.trying != nil)
        .alert(RepliesWords.another, isPresented: $isNaming) {
            TextField(RepliesWords.another, text: $named, prompt: Text(verbatim: setup.setting?.defaultModel ?? ""))
                .autocorrectionDisabled()
            Button("Use it") { Task { await setup.choose(named) } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text(verbatim: RepliesWords.anotherDetail)
        }
        if setup.trying != nil {
            HStack(spacing: 8) {
                ProgressView().controlSize(.small)
                SettingsView.note(RepliesWords.trying)
            }
            .transition(.blurReveal)
        } else if let problem = setup.refusal ?? setup.setting?.problem {
            SettingsView.refusal(problem).transition(.blurReveal)
        }
    }

    private func choice(_ setup: DraftModelSetup) -> Binding<ModelChoice> {
        Binding {
            .offered(setup.model)
        } set: { choice in
            switch choice {
            case .offered(let model): Task { await setup.choose(model) }
            case .another:
                named = ""
                isNaming = true
            }
        }
    }

    enum ModelChoice: Hashable {
        /// By its id.
        case offered(String)
        /// One the person names.
        case another
    }

    // MARK: The voice

    @ViewBuilder private var voice: some View {
        Toggle(RepliesWords.voice, isOn: $speaks)
            .rowSwitch()
            .foregroundStyle(Theme.ink)
            .pointer()
        if speaks {
            if !languages.isEmpty {
                MenuPicker(RepliesWords.language, spoken, [""] + RepliesWords.order(languages).map(\.tag)) {
                    RepliesWords.name(ofLanguage: $0, offered: languages)
                }
            }
            if isRefused {
                SettingsView.note(SpeakWords.prompt(.unable(.refused), language: nil))
                SettingsView.link(SpeakWords.settings) { Links.open(Links.microphoneSettings) }
            } else if let problem = ComposeDesk.shared.cannotListen, problem != .refused {
                SettingsView.note(SpeakWords.prompt(.unable(problem), language: nil))
            }
        }
    }

    /// The choice, or none for one this device doesn't offer.
    private var spoken: Binding<String> {
        Binding {
            languages.contains { $0.tag == language } ? language : ""
        } set: {
            language = $0
        }
    }
}

/// The words of Settings' Replies.
enum RepliesWords {
    static let model = "Model"
    static let another = "Another model"
    static let anotherDetail = "Its id, as your AI service writes it."
    static let trying = "Trying it out…"
    static let voice = "Reply by voice"
    static let language = "Language you speak"
    static let about = [
        "Reply listens to what you want to say, and the AI writes the mail from it, for you to read, change and send.",
        "Your voice becomes words on \(SettingsWords.device), and isn't kept or sent. Whether Reply listens, and to which "
            + "language, stays on \(SettingsWords.device).",
    ]

    /// A model by the name people know, the server's own choice marked.
    @MainActor
    static func name(_ choice: RepliesSection.ModelChoice, in setup: DraftModelSetup) -> String {
        guard case .offered(let model) = choice else { return "\(another)…" }
        let name = setup.choices.first { $0.model == model }?.name ?? model
        return model == setup.setting?.defaultModel ? "\(name) (default)" : name
    }

    /// The device's own languages first, then the others by name.
    static func order(_ languages: [Locale], preferred: [String] = Locale.preferredLanguages) -> [Locale] {
        let likely = SpokenLanguage.likely(preferred, offered: languages)
        return likely
            + languages.filter { !likely.contains($0) }
            .sorted { SpeakWords.full($0).localizedStandardCompare(SpeakWords.full($1)) == .orderedAscending }
    }

    /// Without a choice, the one it takes by itself.
    static func name(
        ofLanguage tag: String, offered: [Locale], preferred: [String] = Locale.preferredLanguages
    ) -> String {
        if let language = offered.first(where: { $0.tag == tag }) { return SpeakWords.full(language) }
        let own = SpokenLanguage.pick("", preferred: preferred, offered: offered)
        return own.map { "Automatic: \(SpeakWords.full($0))" } ?? "Automatic"
    }
}
