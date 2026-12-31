import Foundation
import UsualMailKit

/// What the composer asks before something is lost, or goes out unfinished.
enum ComposeQuestion: Hashable {
    case throwAway, unsaved
    /// Sending, now or at a time, with places the AI left open.
    case open([String], at: Date?)

    var title: String {
        switch self {
        case .throwAway: "Throw this mail away?"
        case .unsaved: "This mail isn't saved"
        case .open(let gaps, _): DraftedWords.stillOpen(gaps)
        }
    }

    /// `saved`: how far the mail is.
    func detail(_ saved: ComposeModel.Saved) -> String {
        switch self {
        case .throwAway: return "Its words and files are gone for good."
        case .unsaved:
            let lost = "What you wrote is lost if you close it now."
            guard case .failed(let why) = saved else { return lost }
            return "\(why)\n\n\(lost)"
        case .open(let gaps, _): return DraftedWords.stillOpenDetail(gaps)
        }
    }
}
