import Foundation

// Mirrors of `DraftAskInput` and `DraftAskResult` in `core/src/drafting.ts` (docs/contract-drafting.md): an answer the
// server's AI writes when the person asks for one.

/// What an answer is asked with (`DraftAskInput` in core). Person only, and only when the person asks. The server saves
/// and sends nothing.
public struct DraftAskInput: Codable, Hashable, Sendable {
    public var threadId: String
    /// The mail to answer. Nil: the thread's newest from somebody else. One the inbox itself wrote gets a nudge.
    public var messageId: String?
    /// What the person typed so far, or what they want said, in their own words.
    public var points: String?
    /// True: `points` is what they said aloud, as a machine wrote it down. Only to a server that knows it
    /// (`ServerInfo.spokenDrafts`): an older one refuses the field.
    public var spoken: Bool?
    /// The IANA time zone "tomorrow" is read in. Nil: the server's.
    public var tz: String?

    /// Core's `DRAFT_POINTS_LIMIT`: the most of the person's words one ask takes, counted as the server counts (UTF-16
    /// units).
    public static let maxPoints = 4_000

    public init(
        threadId: String, messageId: String? = nil, points: String? = nil, spoken: Bool? = nil, tz: String? = nil
    ) {
        self.threadId = threadId
        self.messageId = messageId
        self.points = points
        self.spoken = spoken
        self.tz = tz
    }
}

/// An answer the server's AI wrote (`DraftAskResult` in core), checked by the server: plain words for the person to
/// read, change and send.
public struct DraftAskResult: Codable, Hashable, Sendable {
    /// The words, without the inbox's signature. Empty when there are none: `detail` says why.
    public var text: String
    /// The places in `text` left open for something only the person knows, as they stand there: "[price]".
    public var gaps: [String]
    /// What to look at before sending, each a short sentence.
    public var check: [String]
    /// Other answers the person may want instead, a few words each: "Say no".
    public var instead: [String]
    /// How many mails the person sent from this inbox it read for how they write.
    public var sentRead: Int
    /// `working` when the AI answered this ask; otherwise why it wasn't asked or didn't answer.
    public var ai: AiState
    /// Why there are no words, for a person to act on.
    public var detail: String?

    public init(
        text: String, gaps: [String] = [], check: [String] = [], instead: [String] = [], sentRead: Int = 0,
        ai: AiState = .working, detail: String? = nil
    ) {
        self.text = text
        self.gaps = gaps
        self.check = check
        self.instead = instead
        self.sentRead = sentRead
        self.ai = ai
        self.detail = detail
    }
}
