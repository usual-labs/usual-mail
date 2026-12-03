import SwiftUI
import UsualMailDesign
import UsualMailKit

/// "Add your AI key", required: the services the server takes a key for as choice rows in its order (none when it takes
/// one), then the key for the chosen one, where to get one, and what leaves the server and to whom for it, in the
/// server's (core's) words: the destination, the terms and the rough cost always above the button, the rest under "What
/// the AI sees". Saving is the person's yes, so it waits for that service's words; the server tests the key before it
/// answers, and a key that works moves on by itself. The key leaves the field the moment it is sent and is kept nowhere
/// on this device. The choice, the key and the words scroll together when the window is short, the title and the foot
/// staying in view.
struct AiKeyStep: View {
    let session: AppSession
    let next: () -> Void
    @Environment(MailStore.self) private var store
    @State private var model: OnboardingAiKey?
    @State private var key = ""
    @State private var showsDetail = false
    /// The button pressed last, which keeps its name while the server tests.
    @State private var pressed = "Save and test"

    static let words =
        "Usual Mail sorts every message and writes a line on what it says, using your own key for an AI service. You "
        + "pay the service for what you use, nothing more. The key stays on your server; no app or device sees it again."

    /// The key field's name: "OpenRouter key".
    static func label(_ service: AiServiceChoice) -> String { "\(service.name) key" }

    /// The link to the service's page for keys: "Get a key from OpenRouter".
    static func getKey(_ service: AiServiceChoice) -> String { "Get a key from \(service.name)" }

    /// When the server lists no service this app can send a key for (a later kind of connection).
    static let noService =
        "Your server named no AI service this app can set up. Set the key on your server's dashboard, or update the app."

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            StepTitle("Add your AI key")
            StepText(Self.words)
            FittedScroll(floor: 120) {
                VStack(alignment: .leading, spacing: 16) {
                    if let model {
                        if model.services.count > 1 {
                            ServiceChoice(services: model.services, chosen: model.chosen) { service in
                                withAnimation(Motion.move) { model.choose(service) }
                            }
                        }
                        if let service = model.chosen {
                            VStack(alignment: .leading, spacing: 6) {
                                StepField(label: Self.label(service), text: $key, secure: true)
                                    .onSubmit(save)
                                if let page = service.keyPage {
                                    WebLink(title: Self.getKey(service), destination: page)
                                }
                            }
                            disclosure
                        } else {
                            StepText(Self.noService, color: UsualColor.danger)
                        }
                    }
                }
            }
            if case .done(.problem(let words)) = model?.check {
                StepText(words, color: UsualColor.danger)
                    .transition(.blurReveal)
            }
            OnboardingFooter(session: session) {
                if busy {
                    PrimaryButton(title: pressed, busy: true) {}
                } else if key.isEmpty, model?.canTestAgain == true {
                    PrimaryButton(title: "Test again") {
                        pressed = "Test again"
                        Task { await model?.testAgain() }
                    }
                } else {
                    PrimaryButton(title: "Save and test", busy: busy, enabled: canSave, action: save)
                }
            }
        }
        .animation(Motion.reveal, value: model?.check)
        .animation(Motion.reveal, value: model?.disclosure)
        .onboardingCard(width: 460)
        .revealOnAppear()
        .task {
            guard model == nil else { return }
            model = OnboardingAiKey(store: store)
        }
        // The chosen service's words, asked for as it is chosen (once each; a choice changed meanwhile stops the ask).
        .task(id: model?.chosen?.connection) { await model?.loadDisclosure() }
        .onChange(of: model?.check) { _, check in
            if check == .done(.works) { next() }
        }
    }

    @ViewBuilder private var disclosure: some View {
        switch model?.disclosure ?? .loading {
        case .loading:
            ProgressView().controlSize(.small)
        case .failed(let words):
            VStack(alignment: .leading, spacing: 6) {
                StepText(words, color: UsualColor.danger)
                QuietButton("Try again") { Task { await model?.loadDisclosure() } }
            }
            .transition(.blurReveal)
        case .loaded(let words):
            VStack(alignment: .leading, spacing: 8) {
                StepText(words.destination, color: Theme.ink)
                StepText(words.terms, color: Theme.ink)
                if let cost = words.costWords {
                    StepText(cost, color: Theme.ink)
                }
                // The toggle is a button, so it has the pointing hand and the rows' soft highlight under the pointer.
                Button {
                    withAnimation(Motion.move) { showsDetail.toggle() }
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: "chevron.right")
                            .font(.system(size: 9, weight: .semibold))
                            .foregroundStyle(Theme.secondary)
                            .rotationEffect(.degrees(showsDetail ? 90 : 0))
                        Text("What the AI sees")
                            .font(Theme.sans(12, weight: .medium))
                            .foregroundStyle(Theme.ink)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                    .rowHover()
                }
                .buttonStyle(PlainControlStyle())
                .accessibilityValue(showsDetail ? "Shown" : "Hidden")
                if showsDetail {
                    AiDisclosureDetail(words: words)
                        .padding(.leading, 15)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .transition(.blurReveal)
                }
            }
            .layoutMark(.disclosure)
            .transition(.blurReveal)
        }
    }

    private var busy: Bool { model?.check == .busy }

    private var canSave: Bool {
        model?.canSave == true && !key.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    /// Sends the key and clears the field at once, so it stays nowhere while the server tests it.
    private func save() {
        guard canSave, let model else { return }
        let typed = key
        key = ""
        pressed = "Save and test"
        Task { await model.save(key: typed) }
    }
}

/// The services the server takes a key for, as choice rows in its order, each its name and what its key reaches: on the
/// Mac two side by side, as the card's width holds them; on the iPhone one above the other.
private struct ServiceChoice: View {
    let services: [AiServiceChoice]
    let chosen: AiServiceChoice?
    let choose: (AiServiceChoice) -> Void

    var body: some View {
        VStack(spacing: 6) {
            #if os(macOS)
                ForEach(Array(stride(from: 0, to: services.count, by: 2)), id: \.self) { start in
                    HStack(alignment: .top, spacing: 6) {
                        row(services[start])
                        if start + 1 < services.count {
                            row(services[start + 1])
                        } else {
                            Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
                        }
                    }
                }
            #else
                ForEach(services) { row($0) }
            #endif
        }
    }

    private func row(_ service: AiServiceChoice) -> some View {
        ChoiceRow(title: service.name, words: service.about, selected: service == chosen) { choose(service) }
    }
}

/// The detail of what leaves the server, as the server words it: the lead, each part sent (and what never is), then
/// how far back.
struct AiDisclosureDetail: View {
    let words: AiDisclosure

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if !words.lead.isEmpty {
                StepText(words.lead)
            }
            ForEach(Array(words.sent.enumerated()), id: \.offset) { _, item in
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: item.label)
                        .font(Theme.sans(12, weight: .semibold))
                        .foregroundStyle(Theme.ink)
                    StepText(item.words)
                }
            }
            if !words.history.isEmpty {
                StepText(words.history)
            }
        }
    }
}
