import SwiftUI
import UsualMailKit

/// In a composer, in its foot's place: the card the person says their answer in, which the AI then writes out after what
/// stands there.
struct SpokenAnswerCard: View {
    let model: ComposeModel
    let speaking: Speaking
    /// How tall the composer is.
    let room: CGFloat
    /// Closes it, with what was said.
    let close: () -> Void

    var body: some View {
        SpeakCard(
            speaking: speaking, title: SpeakWords.answer, inbox: model.inbox, room: room, hasKeys: true,
            write: { Task { await write() } }, close: close
        )
        .frame(maxWidth: .infinity)
        .padding(.top, 8)
        .padding(.bottom, ComposeView.inset)
    }

    private func write() async {
        // None where nothing was heard, which the card says, or when it was closed meanwhile.
        guard let words = await speaking.finish() else { return }
        close()
        model.say(words)
    }
}

extension ComposeModel {
    /// How much can be said into it: the AI takes what stands there too (`say`).
    var roomToSpeak: Int {
        let standing = body.trimmingCharacters(in: .whitespacesAndNewlines).utf16.count
        return DraftAskInput.maxPoints - (standing > 0 ? standing + 2 : 0)
    }
}
