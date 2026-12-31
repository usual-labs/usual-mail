import Foundation
import Synchronization
import UsualMailKit

/// A listener whose microphone hears what a test says.
final class HeardListener: SpeechListener {
    private struct State {
        var permission: MicrophonePermission
        /// The languages it listened to, in order.
        var listened: [String] = []
        var out: AsyncThrowingStream<Heard, any Error>.Continuation?
        var isOn = false
    }

    private let state: Mutex<State>
    private let offered: [Locale]

    init(_ permission: MicrophonePermission = .allowed, languages: [String] = ["de-DE", "en-GB", "en-US", "ja-JP"]) {
        state = Mutex(State(permission: permission))
        offered = languages.map(Locale.init(identifier:))
    }

    func permission() async -> MicrophonePermission { state.withLock { $0.permission } }
    func askPermission() async -> Bool { state.withLock { $0.permission != .refused } }
    func getReady() async {}
    func languages() async -> [Locale] { offered }

    func listen(in language: Locale) -> Listening {
        let (heard, out) = AsyncThrowingStream<Heard, any Error>.makeStream()
        out.onTermination = { [weak self] _ in self?.state.withLock { $0.isOn = false } }
        state.withLock { state in
            state.listened.append(language.tag)
            state.out = out
            state.isOn = true
        }
        out.yield(.listening)
        return Listening(heard: heard) { out.finish() }
    }

    /// The microphone hears this.
    func hears(_ heard: Heard...) {
        let out = state.withLock { $0.out }
        heard.forEach { out?.yield($0) }
    }

    /// It stops by itself.
    func breaks(_ problem: ListeningProblem) { state.withLock { $0.out }?.finish(throwing: problem) }

    var listened: [String] { state.withLock { $0.listened } }
    /// Whether the microphone is on.
    var isOn: Bool { state.withLock { $0.isOn } }
}
