import AVFoundation
import Foundation
import Testing

@testable import UsualMailKit

/// The device's own listener (`DeviceListener`). What the recognizer makes of a voice needs its languages on the Mac, so
/// those tests run only with `USUAL_MAIL_SPEECH_TESTS=1`; the voice is the Mac's own, written to a file, never the
/// microphone's.
@Suite(.serialized)
struct DeviceListenerTests {
    /// A tenth of a second of a tone this loud, at most 1.
    private func tone(_ height: Float, channels: AVAudioChannelCount = 1) throws -> Sound {
        let format = try #require(AVAudioFormat(standardFormatWithSampleRate: 48_000, channels: channels))
        let buffer = try #require(AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 4_800))
        buffer.frameLength = 4_800
        for frame in 0..<4_800 {
            for channel in 0..<Int(channels) {
                buffer.floatChannelData?[channel][frame] = height * sin(Float(frame) * 0.05)
            }
        }
        return Sound(buffer: buffer)
    }

    @Test func soundIsAsLoudAsItSeems() throws {
        #expect(try tone(0).level == 0 && tone(0.001).level == 0)
        #expect(try tone(1).level == 1 && tone(0.5).level == 1)
        let (soft, loud) = (try tone(0.01).level, try tone(0.1, channels: 2).level)
        #expect(soft > 0.1 && soft < loud && loud < 0.9)
    }

    /// The microphone, its engine cut off from the Mac's devices and fed a tone: what it hears comes in pieces, from
    /// whichever thread the engine has, until it is turned off.
    @Test func theMicrophoneGivesWhatItHears() async throws {
        let format = try #require(AVAudioFormat(standardFormatWithSampleRate: 48_000, channels: 1))
        let engine = AVAudioEngine()
        try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4_800)
        let tone = try tone(0.5)
        engine.inputNode.setManualRenderingInputPCMFormat(format) { _ in tone.buffer.audioBufferList }
        engine.connect(engine.inputNode, to: engine.mainMixerNode, format: format)
        let microphone = Microphone(engine: engine)
        let sounds = try await microphone.start()
        let rendering = Task.detached {
            let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 4_800)!
            while engine.isRunning {
                _ = try engine.renderOffline(4_800, to: out)
                try await Task.sleep(for: .milliseconds(10))
            }
        }
        var levels: [Float] = []
        for try await sound in sounds {
            levels.append(sound.level)
            if levels.count == 5 { microphone.finish() }
        }
        rendering.cancel()
        #expect(levels.count >= 5 && levels.allSatisfy { $0 > 0.9 })
        #expect(!engine.isRunning)
        // Turned off before it was on, it never is.
        let other = Microphone(engine: AVAudioEngine())
        other.stop()
        for try await _ in try await other.start() { Issue.record("It hears something.") }
    }

    private static let speaks = ProcessInfo.processInfo.environment["USUAL_MAIL_SPEECH_TESTS"] == "1"

    @MainActor
    private func hear(_ words: String, voice: String, in language: String) async throws -> (Speaking, FileVoice) {
        let voice = try FileVoice(words, voice: voice)
        let speaking = Speaking(listener: AllowedListener(DeviceListener { voice }), language: language)
        speaking.start()
        try await waitUntil("it listens", timeout: .seconds(20)) { speaking.phase == .listening }
        return (speaking, voice)
    }

    @MainActor
    @Test(.enabled(if: speaks), .timeLimit(.minutes(1)))
    func itWritesDownWhatIsSaid() async throws {
        let (speaking, voice) = try await hear(
            "Yes, Friday at ten works for me. Please thank the team, and ask them about parking.", voice: "Samantha",
            in: "en-US")
        #expect(speaking.languages.count > 40 && speaking.language?.tag == "en-US")
        try await waitUntil("words show while it is said", timeout: .seconds(20)) { speaking.words.contains("Friday") }
        #expect(!voice.isOver && speaking.levels.contains { $0 > 0.2 })
        // Off as the last word is said, it is still written down.
        try await waitUntil("all of it is said", timeout: .seconds(20)) { voice.isOver }
        speaking.pause()
        // Going on after that, it says the same again.
        speaking.start()
        try await waitUntil("it listens again", timeout: .seconds(20)) { speaking.phase == .listening }
        let first = speaking.words
        #expect(first.hasPrefix("Yes") && first.lowercased().contains("parking"), "\(first)")
        try await waitUntil("all of it is said", timeout: .seconds(20)) { voice.isOver }
        let words = try #require(await speaking.finish())
        #expect(words.hasPrefix(first) && words.lowercased().split(separator: "parking").count > 1, "\(words)")
    }

    @MainActor
    @Test(.enabled(if: speaks), .timeLimit(.minutes(1)))
    func itWritesDownAnotherLanguage() async throws {
        let (speaking, voice) = try await hear("Ja, Freitag um zehn passt mir gut.", voice: "Anna", in: "de-DE")
        try await waitUntil("all of it is said", timeout: .seconds(20)) { voice.isOver }
        let words = try #require(await speaking.finish())
        #expect(words.contains("Freitag"), "\(words)")
    }

    /// The system lets an app hold on to five languages.
    @MainActor
    @Test(.enabled(if: speaks), .timeLimit(.minutes(1)))
    func manyLanguagesOneAfterAnother() async throws {
        for language in ["en-AU", "en-CA", "en-GB", "en-IE", "en-IN", "en-NZ", "en-US"] {
            let (speaking, _) = try await hear("Hello.", voice: "Samantha", in: language)
            #expect(speaking.language?.tag == language)
            speaking.cancel()
        }
    }
}

/// The device's listener where the microphone may be used, as no one is asked for a file.
private struct AllowedListener: SpeechListener {
    let own: DeviceListener
    init(_ own: DeviceListener) { self.own = own }
    func permission() async -> MicrophonePermission { .allowed }
    func askPermission() async -> Bool { true }
    func getReady() async {}
    func languages() async -> [Locale] { await own.languages() }
    func listen(in language: Locale) -> Listening { own.listen(in: language) }
}

/// One of the Mac's voices saying something, four times as fast as it speaks; then silence, until it is turned off.
private final class FileVoice: SoundSource, @unchecked Sendable {
    private let file: URL
    private let lock = NSLock()
    private var over = false
    private var off = false

    init(_ words: String, voice: String) throws {
        file = FileManager.default.temporaryDirectory.appending(path: "voice-\(UUID().uuidString).aiff")
        let say = Process()
        say.executableURL = URL(filePath: "/usr/bin/say")
        say.arguments = ["-v", voice, "-o", file.path, words]
        try say.run()
        say.waitUntilExit()
    }

    deinit { try? FileManager.default.removeItem(at: file) }

    var isOver: Bool { lock.withLock { over } }
    func finish() { lock.withLock { off = true } }
    func stop() { finish() }

    func start() async throws -> AsyncThrowingStream<Sound, any Error> {
        lock.withLock { (over, off) = (false, false) }
        return AsyncThrowingStream { out in
            _ = Task {
                defer { out.finish() }
                let sound = try AVAudioFile(forReading: file)
                let format = sound.processingFormat
                while !lock.withLock({ off }) {
                    guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 2_205) else { break }
                    if sound.framePosition < sound.length {
                        try sound.read(into: buffer)
                    } else {
                        lock.withLock { over = true }
                        buffer.frameLength = 2_205
                    }
                    out.yield(Sound(buffer: buffer))
                    try await Task.sleep(for: .milliseconds(25))
                }
            }
        }
    }
}
