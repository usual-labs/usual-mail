import Foundation
import Synchronization

@testable import UsualMailKit

/// A listener whose microphone hears what a test says.
final class FakeListener: SpeechListener {
    struct State {
        var permission = MicrophonePermission.allowed
        /// What the person answers when asked for the microphone.
        var allows = true
        var asks = 0
        var languages = ["de-DE", "en-GB", "en-US", "ja-JP"].map(Locale.init(identifier:))
        /// The languages it listened to, in order.
        var listened: [String] = []
        /// How often the microphone was turned off by the person, and how often because nobody read on.
        var finishes = 0
        var drops = 0
        /// What the last words are once the microphone is off; nil: they never come.
        var last: [Heard]? = []
        fileprivate var out: [AsyncThrowingStream<Heard, any Error>.Continuation] = []
    }

    let state: Mutex<State>

    init(_ change: (inout State) -> Void = { _ in }) {
        var state = State()
        change(&state)
        self.state = Mutex(state)
    }

    func permission() async -> MicrophonePermission { state.withLock { $0.permission } }
    func getReady() async {}

    func askPermission() async -> Bool {
        state.withLock { state in
            state.asks += 1
            state.permission = state.allows ? .allowed : .refused
            return state.allows
        }
    }

    func languages() async -> [Locale] { state.withLock { $0.languages } }

    func listen(in language: Locale) -> Listening {
        let (heard, out) = AsyncThrowingStream<Heard, any Error>.makeStream()
        out.onTermination = { [weak self] end in
            if case .cancelled = end { self?.state.withLock { $0.drops += 1 } }
        }
        state.withLock { state in
            state.listened.append(language.tag)
            state.out.append(out)
        }
        return Listening(heard: heard) { [weak self] in
            let last = self?.state.withLock { state in
                state.finishes += 1
                return state.last
            }
            guard let last else { return }
            last.forEach { out.yield($0) }
            out.finish()
        }
    }

    /// The newest microphone hears this.
    func hears(_ heard: Heard...) {
        let out = state.withLock { $0.out.last }
        heard.forEach { out?.yield($0) }
    }

    /// It stops by itself.
    func breaks(_ problem: ListeningProblem) {
        state.withLock { $0.out.last }?.finish(throwing: problem)
    }

    var listened: [String] { state.withLock { $0.listened } }
}
