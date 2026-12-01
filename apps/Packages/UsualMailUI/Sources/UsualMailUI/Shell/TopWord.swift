import SwiftUI

/// What the top of a list says, one thing at a time in one capsule (the review of `842aac1`: the pull's words, its
/// check, the server out of reach and the Feed's new posts each had a capsule in the same place, 12 points under the
/// top): a check under way first, then a pull's words, then why the last check couldn't reach the server. The Feed's
/// "N new posts" gives way to any of them (`topWord`).
enum TopWord: Equatable {
    /// "Checking for mail…", with a spinner, until the server has answered (the Mac's pull).
    case checking
    /// A pull's words before it checks (`ListPull.words`).
    case pulling(String)
    /// Why the last check couldn't reach the server; a tap takes it away.
    case unreached(String)

    static let checkingWords = "Checking for mail…"

    /// The one shown, if any.
    static func shown(checking: Bool, pulling: String?, unreached: String?) -> TopWord? {
        if checking { return .checking }
        if let pulling { return .pulling(pulling) }
        return unreached.map(TopWord.unreached)
    }

    var words: String {
        switch self {
        case .checking: Self.checkingWords
        case .pulling(let words), .unreached(let words): words
        }
    }

    /// What VoiceOver hears as a pull starts a check: after what it is saying, rather than cutting it off.
    static var checkingAnnouncement: AttributedString {
        var words = AttributedString(checkingWords)
        words.accessibilitySpeechAnnouncementPriority = .low
        return words
    }

    /// How far under the list's top the capsule sits.
    static let inset: CGFloat = 12

    /// The capsule's glass: lightly white, and answering a press when it is a button.
    static func glass(interactive: Bool) -> Glass {
        let glass = Glass.regular.tint(.white.opacity(0.6))
        return interactive ? glass.interactive() : glass
    }
}

extension EnvironmentValues {
    /// What the top of the list says now (`TopWord`), for the Feed's new posts to give way to it.
    @Entry var topWord: TopWord? = nil
}

extension View {
    /// The look of what the top of a list says (`TopWord`, the Feed's new posts): 12-point words in a small glass
    /// capsule; `interactive` for one that is a button.
    func topCapsule(interactive: Bool = false) -> some View {
        font(Theme.sans(12))
            .foregroundStyle(Theme.ink)
            .padding(.horizontal, 16)
            .padding(.vertical, 9)
            .glassEffect(TopWord.glass(interactive: interactive), in: Capsule())
    }
}

/// `TopWord` in its capsule.
struct TopWordView: View {
    let word: TopWord

    var body: some View {
        HStack(spacing: 6) {
            switch word {
            case .checking:
                ProgressView().controlSize(.small)
            case .pulling:
                Image(systemName: "arrow.down")
                    .font(.system(size: 11, weight: .semibold))
            case .unreached:
                EmptyView()
            }
            Text(verbatim: word.words)
                .multilineTextAlignment(.center)
        }
        .topCapsule()
        .accessibilityElement(children: .combine)
    }
}
