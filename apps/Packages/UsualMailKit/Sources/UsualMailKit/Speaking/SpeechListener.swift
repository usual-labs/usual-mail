import Foundation

/// Hears a person speak and writes down what they say, on the device itself (`DeviceListener`).
public protocol SpeechListener: Sendable {
    /// Whether the microphone may be used, as far as it is known without asking.
    func permission() async -> MicrophonePermission
    /// Has the system ask the person for the microphone, which it does once. True when it may be used.
    func askPermission() async -> Bool
    /// Does what takes a while the first time, ahead of listening. No microphone is turned on.
    func getReady() async
    /// The languages it can write down.
    func languages() async -> [Locale]
    /// Listens to one of them until `Listening.finish`, or until nobody reads what it hears any more.
    func listen(in language: Locale) -> Listening
}

/// Nobody listens: what a view has until an app gives it the device's listener, so that only the apps ever turn a
/// microphone on.
public struct NoListener: SpeechListener {
    public init() {}

    public func permission() async -> MicrophonePermission { .notAsked }
    public func askPermission() async -> Bool { true }
    public func getReady() async {}
    public func languages() async -> [Locale] { [] }

    public func listen(in language: Locale) -> Listening {
        Listening(heard: AsyncThrowingStream { $0.finish(throwing: ListeningProblem.unsupported) }) {}
    }
}

public enum MicrophonePermission: Hashable, Sendable {
    case notAsked, allowed, refused
}

/// One time of listening.
public struct Listening: Sendable {
    /// What it hears, in order. After `finish` it ends, once the last words are written down.
    public let heard: AsyncThrowingStream<Heard, any Error>
    /// Turns the microphone off.
    public let finish: @Sendable () -> Void

    public init(heard: AsyncThrowingStream<Heard, any Error>, finish: @escaping @Sendable () -> Void) {
        self.heard = heard
        self.finish = finish
    }
}

public enum Heard: Hashable, Sendable {
    /// The language is being fetched first, this far, from 0 to 1. The microphone is off meanwhile.
    case fetching(Double)
    /// The microphone hears from now on.
    case listening
    /// How loud it is now, from 0 to 1.
    case level(Float)
    /// Words that won't change any more, after those before them.
    case settled(String)
    /// What it makes of the words since then, for now: each takes the place of the one before.
    case unsettled(String)
}

/// Why it doesn't listen, or stopped.
public enum ListeningProblem: Error, Hashable, Sendable {
    /// The microphone may not be used.
    case refused
    /// There is no microphone, or something else has it.
    case noMicrophone
    /// The device writes down no speech, or not this language.
    case unsupported
    /// The language isn't on the device, and couldn't be fetched.
    case notFetched
    /// The system took the microphone away, as for a call.
    case interrupted
    /// The words stopped coming.
    case failed
}
