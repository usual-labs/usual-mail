import Foundation

/// What saving an AI key sends and to whom (`AiDisclosure` in core/src/ai-words.ts). The server builds it
/// (`GET /v1/ai/disclosure`) so every interface shows the same words; an interface shows it as given before it saves a
/// key, which is the person's consent for every inbox on the server, now and later.
public struct AiDisclosure: Codable, Hashable, Sendable {
    /// One thing sent, or never sent: "To categorize it", then its words.
    public struct Item: Codable, Hashable, Sendable {
        public var label: String
        public var words: String

        public init(label: String, words: String) {
            self.label = label
            self.words = words
        }
    }

    /// The service the mail goes to: "Vercel's AI Gateway".
    public var service: String
    /// A whole sentence on where every inbox's mail goes.
    public var destination: String
    /// That the service's own terms then apply.
    public var terms: String
    /// What it costs, roughly, on the person's own account at the service: an estimate for the server's default models
    /// (`aiCostWords`). Nil from a server before 0.2.0, which sends none; then nothing is shown for it.
    public var cost: String?
    /// "For each thread the AI processes, the server sends:"
    public var lead: String
    /// To categorize it, to summarize it, and never, in that order.
    public var sent: [Item]
    /// How far back it reaches.
    public var history: String

    public init(
        service: String, destination: String, terms: String, cost: String? = nil, lead: String, sent: [Item],
        history: String
    ) {
        self.service = service
        self.destination = destination
        self.terms = terms
        self.cost = cost
        self.lead = lead
        self.sent = sent
        self.history = history
    }

    /// The cost sentence, when the server sent one with words in it.
    public var costWords: String? {
        guard let cost = cost?.trimmingCharacters(in: .whitespacesAndNewlines), !cost.isEmpty else { return nil }
        return cost
    }
}
