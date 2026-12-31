import AVFoundation
import Speech

/// Listens with the device's microphone and writes down what it hears with Apple's Speech, on the device: no recording is
/// kept, and none is sent, not even to Apple. Only the microphone's permission is asked for; the system's speech
/// permission is for its older recognizer.
public struct DeviceListener: SpeechListener {
    /// A new source of sound for each time of listening; the tests' own.
    let makeSource: @Sendable () -> any SoundSource

    public init() { makeSource = { Microphone() } }
    init(source: @escaping @Sendable () -> any SoundSource) { makeSource = source }

    public func permission() async -> MicrophonePermission {
        switch AVCaptureDevice.authorizationStatus(for: .audio) {
        case .authorized: .allowed
        case .notDetermined: .notAsked
        default: .refused
        }
    }

    public func askPermission() async -> Bool { await AVCaptureDevice.requestAccess(for: .audio) }

    public func getReady() async {
        if await permission() == .allowed { Microphone.getReady() }
    }

    public func languages() async -> [Locale] {
        let best = SpeechTranscriber.isAvailable ? await SpeechTranscriber.supportedLocales : []
        let others = await DictationTranscriber.supportedLocales
        var tags: Set<String> = []
        return (best + others).filter { language in
            // "mul", several languages at once, is no one's.
            language.language.languageCode?.identifier != "mul" && tags.insert(language.tag).inserted
        }
    }

    public func listen(in language: Locale) -> Listening {
        let (heard, out) = AsyncThrowingStream<Heard, any Error>.makeStream()
        let source = makeSource()
        let work = Task {
            do {
                try await Self.listen(to: source, in: language) { out.yield($0) }
                out.finish()
            } catch {
                out.finish(throwing: error)
            }
        }
        out.onTermination = { _ in
            source.stop()
            work.cancel()
        }
        return Listening(heard: heard) { source.finish() }
    }

    private static func listen(
        to source: any SoundSource, in language: Locale, tell: @escaping @Sendable (Heard) -> Void
    ) async throws {
        defer { source.stop() }
        let writer = try await Writer(language)
        try await writer.fetch(language, tell)
        try Task.checkCancellation()
        let analyzer = SpeechAnalyzer(
            modules: [writer.module], options: .init(priority: .userInitiated, modelRetention: .lingering))
        do {
            // Both at once: what is said while the recognizer wakes up is heard all the same.
            async let sounds = source.start()
            guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [writer.module]) else {
                throw ListeningProblem.unsupported
            }
            try await analyzer.prepareToAnalyze(in: format)
            let (inputs, put) = AsyncStream<AnalyzerInput>.makeStream()
            try await analyzer.start(inputSequence: inputs)
            let heard = try await sounds
            try await withThrowingTaskGroup(of: Void.self) { group in
                group.addTask { try await writer.read(tell) }
                group.addTask {
                    defer { put.finish() }
                    let converter = Converter(to: format)
                    var isOn = false
                    for try await sound in heard {
                        if !isOn { tell(.listening) }
                        isOn = true
                        tell(.level(sound.level))
                        if let input = try converter.input(sound) { put.yield(input) }
                    }
                    try Task.checkCancellation()
                    put.finish()
                    try await analyzer.finalizeAndFinishThroughEndOfInput()
                }
                try await group.waitForAll()
            }
        } catch {
            await analyzer.cancelAndFinishNow()
            throw error
        }
    }
}

/// Writes down one language: with the newer of Apple's two recognizers where that knows it and the device can run it, else
/// with the one the keyboard dictates with.
private enum Writer {
    case speech(SpeechTranscriber)
    case dictation(DictationTranscriber)

    init(_ language: Locale) async throws {
        if SpeechTranscriber.isAvailable, let own = Self.own(language, of: await SpeechTranscriber.supportedLocales) {
            self = .speech(SpeechTranscriber(locale: own, preset: .progressiveTranscription))
        } else if let own = Self.own(language, of: await DictationTranscriber.supportedLocales) {
            self = .dictation(DictationTranscriber(locale: own, preset: .progressiveLongDictation))
        } else {
            throw ListeningProblem.unsupported
        }
    }

    private static func own(_ language: Locale, of offered: [Locale]) -> Locale? {
        offered.first { $0.tag == language.tag }
    }

    var module: any SpeechModule {
        switch self {
        case .speech(let writer): writer
        case .dictation(let writer): writer
        }
    }

    /// Has the system fetch the language, unless it is there.
    func fetch(_ language: Locale, _ tell: @escaping @Sendable (Heard) -> Void) async throws {
        // An app may hold on to a few only: one goes for this one, and is quick to have back.
        let held = await AssetInventory.reservedLocales
        if held.count >= AssetInventory.maximumReservedLocales, !held.contains(where: { $0.tag == language.tag }) {
            await AssetInventory.release(reservedLocale: held[0])
        }
        do {
            guard let request = try await AssetInventory.assetInstallationRequest(supporting: [module]) else { return }
            tell(.fetching(0))
            let watching = request.progress.observe(\.fractionCompleted) { progress, _ in
                tell(.fetching(progress.fractionCompleted))
            }
            defer { watching.invalidate() }
            try await request.downloadAndInstall()
        } catch {
            throw ListeningProblem.notFetched
        }
    }

    /// Tells what it writes down, until the sound has ended.
    func read(_ tell: (Heard) -> Void) async throws {
        switch self {
        case .speech(let writer): try await Self.read(writer.results, tell) { $0.text }
        case .dictation(let writer): try await Self.read(writer.results, tell) { $0.text }
        }
    }

    private static func read<Results: AsyncSequence>(
        _ results: Results, _ tell: (Heard) -> Void, text: (Results.Element) -> AttributedString
    ) async throws where Results.Element: SpeechModuleResult {
        for try await result in results {
            let words = String(text(result).characters)
            tell(result.isFinal ? .settled(words) : .unsettled(words))
        }
    }
}

/// Puts the microphone's sound into the recognizer's own format.
private final class Converter {
    private let format: AVAudioFormat
    private var converter: AVAudioConverter?

    init(to format: AVAudioFormat) { self.format = format }

    /// Nil for a piece too short to give any.
    func input(_ sound: Sound) throws -> AnalyzerInput? {
        let buffer = sound.buffer
        guard buffer.format != format else { return AnalyzerInput(buffer: buffer) }
        // Another microphone may sound different.
        if converter?.inputFormat != buffer.format {
            converter = AVAudioConverter(from: buffer.format, to: format)
            // Nothing before the first sound is made up.
            converter?.primeMethod = .none
        }
        let length = (Double(buffer.frameLength) * format.sampleRate / buffer.format.sampleRate).rounded(.up)
        let room = AVAudioFrameCount(length) + 32
        guard let converter, let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: room)
        else { throw ListeningProblem.failed }
        nonisolated(unsafe) var given = false
        var problem: NSError?
        converter.convert(to: out, error: &problem) { _, status in
            status.pointee = given ? .noDataNow : .haveData
            defer { given = true }
            return given ? nil : sound.buffer
        }
        if problem != nil { throw ListeningProblem.failed }
        return out.frameLength > 0 ? AnalyzerInput(buffer: out) : nil
    }
}
