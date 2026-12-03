import Foundation

// The services a person can give the server an AI key for (`AiServiceChoice` and `AI_SERVICE_CHOICES` in
// core/src/ai-words.ts; docs/contract-ai.md, "Jobs and settings"). Since 0.2.0 the server sends them with its settings,
// so the apps offer what the server takes; an older server sends none and takes the three of 0.1.

/// One service a person can give the server a key for, as the server offers it (`AiServiceChoice` in core).
public struct AiServiceChoice: Codable, Hashable, Sendable, Identifiable {
    /// What a key for it is sent with (`AiCredentials`), and what its disclosure is asked for.
    public var connection: AiConnection
    /// "OpenRouter".
    public var name: String
    /// What its key reaches, in a few words: "one key reaches several companies' models".
    public var about: String
    /// Where a person makes a key, as the server sent it. Opened only through `keyPage`.
    public var keyUrl: String

    public init(connection: AiConnection, name: String, about: String, keyUrl: String) {
        self.connection = connection
        self.name = name
        self.about = about
        self.keyUrl = keyUrl
    }

    public var id: AiConnection { connection }

    /// The page to open for "Get a key": `keyUrl` when it is an https address with a host and no user, else nil, so
    /// nothing else is ever opened.
    public var keyPage: URL? {
        guard let url = URL(string: keyUrl), url.scheme?.lowercased() == "https", url.host?.isEmpty == false,
            url.user == nil, url.password == nil
        else { return nil }
        return url
    }

    /// Whether this app can send a key for it: a gateway or a provider, known or not (each has its disclosure route's
    /// query and its credentials' shape). A new kind of connection a later server sends needs a later app.
    public var canBeOffered: Bool {
        switch connection {
        case .gateway(let gateway): !gateway.rawValue.isEmpty
        case .direct(let provider): !provider.rawValue.isEmpty
        case .unknown: false
        }
    }

    /// Who the person's account is with, for words such as "Your OpenRouter account": the company for a service this
    /// app knows, else the service's own name.
    public var company: String { connection.company ?? name }

    /// The three a server from before 0.2.0 takes, in core's order and words (`AI_SERVICE_CHOICES` without OpenRouter).
    public static let olderServer: [AiServiceChoice] = [
        AiServiceChoice(
            connection: .gateway(.vercel), name: "Vercel's AI Gateway",
            about: "one key reaches several companies' models",
            keyUrl: "https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys&title=AI+Gateway+API+Keys"),
        AiServiceChoice(
            connection: .direct(.openai), name: "OpenAI", about: "OpenAI's own key",
            keyUrl: "https://platform.openai.com/api-keys"),
        AiServiceChoice(
            connection: .direct(.anthropic), name: "Anthropic", about: "Anthropic's own key",
            keyUrl: "https://platform.claude.com/settings/keys"),
    ]
}

extension AiConnection {
    /// The service as core names it (`aiServiceName`): "Vercel's AI Gateway", "OpenRouter", "OpenAI", "Anthropic"; nil
    /// for one this app doesn't know.
    public var serviceName: String? {
        switch self {
        case .gateway(.vercel): "Vercel's AI Gateway"
        case .gateway(.openrouter): "OpenRouter"
        case .direct(.openai): "OpenAI"
        case .direct(.anthropic): "Anthropic"
        default: nil
        }
    }

    /// Whom a key for it is from, and where its account is: "Vercel", "OpenRouter", "OpenAI", "Anthropic"; nil for one
    /// this app doesn't know.
    public var company: String? {
        switch self {
        case .gateway(.vercel): "Vercel"
        case .gateway(.openrouter): "OpenRouter"
        case .direct(.openai): "OpenAI"
        case .direct(.anthropic): "Anthropic"
        default: nil
        }
    }
}

extension AiSettings {
    /// The services to offer for a key, in the server's order: those of its list this app can send a key for, or, from
    /// a server before 0.2.0 that sends no list, the three of 0.1.
    public var offeredServices: [AiServiceChoice] {
        guard let services else { return AiServiceChoice.olderServer }
        return services.filter(\.canBeOffered)
    }

    /// The service a key for `connection` is for, by the server's own name when it lists it, else core's; nil for one
    /// neither knows.
    public func service(_ connection: AiConnection) -> AiServiceChoice? {
        offeredServices.first { $0.connection == connection }
    }
}
