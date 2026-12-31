import SwiftUI
import UsualMailKit

/// Settings' AI tab, in sections: Service, the service the server's AI reaches and each job's model (`AISettingsRows`);
/// Status, how it stands and how much it still has to do; Replies, the model that writes them and saying them aloud
/// (`RepliesSection`); Translation, the language a mail is put into when asked, a setting of this device; Usage, what it
/// used (`AIUsageSection`), asked for while the tab shows; Agents, the person's own assistants and what each may do and
/// did (`AgentsSection`); then Unsubscribing, the optional browser agent for a sender's unsubscribe page
/// (`BrowserAgentSection`), whose key it sets after core's words on what it is sent. It doesn't set the AI key; if it
/// ever does, it must first show the server's disclosure, as onboarding does.
struct AITab: View {
    @Environment(MailStore.self) private var store
    @AppStorage(TranslationLanguage.key) private var language = TranslationLanguage.standard

    var body: some View {
        SettingsView.page(.ai) {
            if let settings = store.aiSettings {
                SettingsView.group("Service") {
                    AISettingsRows(settings: settings)
                }
            }
            if let status = store.aiStatus {
                SettingsView.group("Status") {
                    SettingsView.words(SettingsView.aiWords(status))
                }
            }
            RepliesSection()
            if store.translatesMail {
                SettingsView.group(
                    "Translation",
                    footer: [
                        "Translate, at the end of a mail, shows it in this language. The model that summarizes writes it, "
                            + "and only when you ask. This choice stays on \(SettingsWords.device)."
                    ]
                ) {
                    MenuPicker("Translate into", $language, TranslationLanguage.choices, TranslationLanguage.name)
                }
            }
            if store.aiSettings == nil, store.aiStatus == nil, store.aiUsage == nil {
                SettingsView.group(nil) {
                    SettingsView.words("Your server hasn't told \(SettingsWords.device) about its AI yet.")
                }
            }
            AIUsageSection()
            AgentsSection()
            if store.aiSettings != nil {
                BrowserAgentSection()
            }
        }
        .animation(Motion.reveal, value: store.aiUsage == nil)
        .fetchesAiUsage()
    }
}
