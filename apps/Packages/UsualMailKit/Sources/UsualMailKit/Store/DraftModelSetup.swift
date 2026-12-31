import Foundation
import Observation

/// Settings' model for the person's answers (docs/contract-ai.md, "Models"): one of those the server offers, or any other
/// its AI service knows, through `PATCH /v1/ai`. The server tries a model out before it answers, so the settings it answers
/// with, which the store keeps, say whether it works (`AiJobSetting.problem`).
@MainActor
@Observable
public final class DraftModelSetup {
    /// The model being tried out, by its id. Nil while none is.
    public private(set) var trying: String?
    /// Why the last change didn't go through, in words; nil once one does.
    public private(set) var refusal: String?

    @ObservationIgnored private let store: MailStore

    public init(store: MailStore) {
        self.store = store
    }

    /// The job as the server has it. Nil from a server that offers no models for it.
    public var setting: AiJobSetting? {
        store.aiSettings?.job(.draft).flatMap { $0.choices?.isEmpty == false ? $0 : nil }
    }

    /// The model to show: the one being tried out, else the one that writes.
    public var model: String { trying ?? setting?.effectiveModel ?? "" }

    /// The models to choose from, with the one that writes where it isn't among those offered.
    public var choices: [AiModelChoice] {
        let offered = setting?.choices ?? []
        guard !model.isEmpty, !offered.contains(where: { $0.model == model }) else { return offered }
        return offered + [AiModelChoice(model: model, name: model)]
    }

    /// Has the answers written by `model`. The server's own default stays the server's to change.
    public func choose(_ model: String) async {
        let model = model.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let setting, trying == nil, !model.isEmpty, model != setting.effectiveModel else { return }
        trying = model
        defer { trying = nil }
        let patch = AiSettingsPatch(models: [.draft: model == setting.defaultModel ? nil : model])
        refusal = await store.changeAiSettings(patch, otherwise: "The model couldn't be changed. Try again.")
    }
}
