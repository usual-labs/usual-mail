import Foundation
import Observation

/// The first run's AI key step. It offers the services the server takes a key for, in the server's order
/// (`AiSettings.offeredServices`: the server's list since 0.2.0, the three of 0.1 from an older server), the one the
/// server already holds a key for chosen at the start. For the chosen service it asks the server what leaves it and to
/// whom (core's words, `aiDisclosure`) before a key can be saved, since saving one is the person's yes for every
/// inbox's mail; it saves the key as that service's credentials through the store, which the server tests before it
/// answers; then it reads the status and says how the test went, naming the service.
///
/// The key is used for that one request only: this type never keeps it, and nothing here writes it anywhere. The
/// store keeps it out of any words it shows (`updateAiSettings`).
@MainActor
@Observable
public final class OnboardingAiKey {
    /// The words on what leaves the server, for one service.
    public enum Disclosure: Hashable, Sendable {
        case loading
        case loaded(AiDisclosure)
        /// They couldn't be had, in words, so no key may be saved yet.
        case failed(String)
    }

    /// Where saving or testing the key stands.
    public enum Check: Hashable, Sendable {
        case idle
        /// Saving it, or testing it again; the server answers once its test has run.
        case busy
        case done(Onboarding.KeyCheck)
    }

    public private(set) var check = Check.idle
    /// Each service's words, as far as they were asked for.
    private var disclosures: [AiConnection: Disclosure] = [:]
    /// The service the person picked; nil until they pick one.
    private var picked: AiConnection?

    @ObservationIgnored private let store: MailStore

    public init(store: MailStore) {
        self.store = store
        // A key saved earlier that the service refused (the person quit before fixing it) says why at once.
        check = heldCheck(for: chosen)
    }

    /// The services offered, in the server's order. Empty only when the server lists none this app can send a key for.
    public var services: [AiServiceChoice] {
        store.aiSettings?.offeredServices ?? AiServiceChoice.olderServer
    }

    /// The service a key is typed for: the one picked; else the one the server holds a key for (or remembers one for);
    /// else the first offered.
    public var chosen: AiServiceChoice? {
        let services = services
        let held = store.aiSettings?.connection
        return services.first { $0.connection == picked } ?? services.first { $0.connection == held }
            ?? services.first
    }

    /// Picks the service a key is typed for. Its words are asked for by `loadDisclosure()`. How another service's
    /// test went says nothing of this one: what shows is how the server's test of the key it holds for this one went.
    public func choose(_ service: AiServiceChoice) {
        guard services.contains(service), check != .busy else { return }
        picked = service.connection
        check = heldCheck(for: service)
    }

    /// How the server's test of the key it holds went, for `service`: why it fails, when the server holds a key for that
    /// service that its test refused; otherwise nothing yet.
    private func heldCheck(for service: AiServiceChoice?) -> Check {
        guard let service, let settings = store.aiSettings, settings.credentialsSet,
            service.connection == settings.connection, let status = store.aiStatus,
            case .problem = Onboarding.keyCheck(status)
        else { return .idle }
        return .done(Onboarding.keyCheck(status, company: service.company))
    }

    /// The chosen service's words.
    public var disclosure: Disclosure {
        chosen.flatMap { disclosures[$0.connection] } ?? .loading
    }

    /// A key may be saved once the chosen service's words are on screen, and not while one is being saved.
    public var canSave: Bool {
        guard case .loaded = disclosure else { return false }
        return check != .busy
    }

    /// The server already holds a key for the chosen service that the test refused: it can be tested again without
    /// typing it, once the person fixed their account.
    public var canTestAgain: Bool {
        guard store.aiSettings?.credentialsSet == true, check != .busy,
            let chosen, chosen.connection == store.aiSettings?.connection
        else { return false }
        if case .done(.problem) = check { return true }
        return false
    }

    /// Asks the server for the words to show before a key for the chosen service is saved, unless they are already
    /// here. An answer that comes after another service was chosen is kept for that service, not shown for this one.
    public func loadDisclosure() async {
        guard let connection = chosen?.connection else { return }
        if case .loaded = disclosures[connection] { return }
        disclosures[connection] = .loading
        do {
            let words = try await store.apiClient.aiDisclosure(for: connection)
            guard Self.says(words.destination), Self.says(words.terms) else {
                disclosures[connection] = .failed("Your server sent no words on what the AI would be sent.")
                return
            }
            disclosures[connection] = .loaded(words)
        } catch is CancellationError {
            return
        } catch {
            disclosures[connection] = .failed(
                "Your server couldn't say what the AI would be sent, so the key can't be saved yet. "
                    + Self.words(error))
        }
    }

    /// Saves `key` as the server's AI key for the chosen service and says how the server's test of it went. Only once
    /// that service's words are shown.
    public func save(key: String) async {
        let key = key.trimmingCharacters(in: .whitespacesAndNewlines)
        guard canSave, !key.isEmpty, let service = chosen else { return }
        check = .busy
        let shown = store.problem?.id
        let patch = AiSettingsPatch(credentials: .set(AiCredentials(service.connection, apiKey: key)))
        guard await store.updateAiSettings(patch) else {
            check = .done(.problem(refusal(since: shown, otherwise: "The key couldn't be saved. Try again.")))
            return
        }
        // The server answered after its test, so the status read now says how it went.
        do {
            let status = try await store.apiClient.aiStatus()
            await store.keep(aiStatus: status)
            check = .done(Onboarding.keyCheck(status, company: service.company))
        } catch {
            check = .done(
                .problem("The key was saved, but your server couldn't say whether it works. \(Self.words(error))"))
        }
    }

    /// Tests the key the server holds again, after the person fixed their account with the service.
    public func testAgain() async {
        guard canTestAgain else { return }
        check = .busy
        let shown = store.problem?.id
        if let status = await store.testAi() {
            check = .done(Onboarding.keyCheck(status, company: chosen?.company))
        } else {
            check = .done(.problem(refusal(since: shown, otherwise: "The key couldn't be tested. Try again.")))
        }
    }

    /// The store's words for a refusal it reported since `shown`, taken from it, since this step shows them.
    private func refusal(since shown: UUID?, otherwise: String) -> String {
        guard let problem = store.problem, problem.id != shown else { return otherwise }
        store.dismissProblem()
        return problem.message
    }

    private static func says(_ words: String) -> Bool {
        !words.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private static func words(_ error: any Error) -> String {
        (error as? APIError)?.errorDescription ?? error.localizedDescription
    }
}

extension MailStore {
    /// Keeps a status read straight after saving a key, unless the copy holds a newer one.
    func keep(aiStatus status: AiStatus) async {
        await write(RefreshKeep()) { try $0.save(aiStatus: status) }
        await reloadLists()
    }
}
