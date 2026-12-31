import AVFoundation

/// A piece of what the microphone heard, about a tenth of a second.
struct Sound: @unchecked Sendable {
    /// Written once, by the engine that made it.
    let buffer: AVAudioPCMBuffer

    /// How loud it is, from 0, a quiet room, to 1, a voice close by.
    var level: Float {
        guard let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return 0 }
        let count = Int(buffer.frameLength)
        let power = (0..<count).reduce(Float(0)) { $0 + samples[$1 * buffer.stride] * samples[$1 * buffer.stride] }
        let decibels = 10 * log10(max(power / Float(count), .leastNormalMagnitude))
        return min(max((decibels - Self.quiet) / (Self.loud - Self.quiet), 0), 1)
    }

    private static let quiet: Float = -52
    private static let loud: Float = -14
}

/// Where the sound comes from: the microphone, or a test's file.
protocol SoundSource: Sendable {
    /// Turns it on. The sound ends when it is turned off, with a `ListeningProblem` when it stops by itself.
    func start() async throws -> AsyncThrowingStream<Sound, any Error>
    /// Turns it off once the word on the person's lips is in.
    func finish()
    /// Turns it off now.
    func stop()
}

/// The device's microphone, for one time of listening. It follows a change of microphone, as when earphones are put in,
/// and lets go when the system takes it, as for a call. Nothing it hears is written to disk.
final class Microphone: SoundSource, @unchecked Sendable {
    /// The engine is only touched on it, and one microphone is off before the next is on.
    private static let queue = DispatchQueue(label: "labs.usual.UsualMail.microphone", qos: .userInitiated)
    /// How long it goes on after the person is done: they press the button on their last word.
    private static let lastWord: DispatchTimeInterval = .milliseconds(250)

    private let engine: AVAudioEngine
    private var out: AsyncThrowingStream<Sound, any Error>.Continuation?
    private var isOff = false
    private var watching: [any NSObjectProtocol] = []

    /// A test's `engine` isn't the device's.
    init(engine: AVAudioEngine = AVAudioEngine()) { self.engine = engine }

    /// Wakes the Mac's sound system, which takes up to a second the first time an app asks it for a microphone, so that the
    /// next one is on sooner. Nothing is heard.
    static func getReady() {
        #if os(macOS)
            queue.async {
                let engine = AVAudioEngine()
                withExtendedLifetime(engine) { _ = engine.inputNode.outputFormat(forBus: 0) }
            }
        #endif
    }

    func start() async throws -> AsyncThrowingStream<Sound, any Error> {
        let (sounds, out) = AsyncThrowingStream<Sound, any Error>.makeStream()
        try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, any Error>) in
            Self.queue.async { done.resume(with: Result { try self.turnOn(out) }) }
        }
        return sounds
    }

    func finish() {
        Self.queue.asyncAfter(deadline: .now() + Self.lastWord) { self.turnOff(nil) }
    }

    func stop() {
        Self.queue.async { self.turnOff(nil) }
    }

    private func turnOn(_ out: AsyncThrowingStream<Sound, any Error>.Continuation) throws {
        // Told to stop before it was on.
        guard !isOff else { return out.finish() }
        self.out = out
        do {
            try takeSession()
            watch()
            try hear()
        } catch {
            turnOff(nil)
            throw error
        }
    }

    private func hear() throws {
        let input = engine.inputNode
        input.removeTap(onBus: 0)
        let format = input.outputFormat(forBus: 0)
        // Without a microphone it has none, and a tap would bring the app down.
        guard format.sampleRate > 0, format.channelCount > 0 else { throw ListeningProblem.noMicrophone }
        input.installTap(onBus: 0, bufferSize: AVAudioFrameCount(format.sampleRate / 10), format: nil) {
            [out] buffer, _ in out?.yield(Sound(buffer: buffer))
        }
        engine.prepare()
        do { try engine.start() } catch { throw ListeningProblem.noMicrophone }
    }

    private func turnOff(_ problem: ListeningProblem?) {
        guard !isOff else { return }
        isOff = true
        watching.forEach(NotificationCenter.default.removeObserver)
        watching = []
        if let out {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
            leaveSession()
            out.finish(throwing: problem)
        }
        out = nil
    }

    /// Another microphone, or another quality of sound: the engine has stopped, and starts again with that.
    private func change() {
        guard !isOff, !engine.isRunning else { return }
        do { try hear() } catch { turnOff(.noMicrophone) }
    }

    private func watch() {
        on(.AVAudioEngineConfigurationChange, of: engine) { $0.change() }
        #if os(iOS)
            on(AVAudioSession.interruptionNotification) {
                $0.turnOff(.interrupted)
            } when: {
                $0.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
                    == AVAudioSession.InterruptionType.began.rawValue
            }
            on(AVAudioSession.mediaServicesWereLostNotification) { $0.turnOff(.interrupted) }
        #endif
    }

    private func on(
        _ name: Notification.Name, of object: AnyObject? = nil, act: @escaping @Sendable (Microphone) -> Void,
        when: @escaping @Sendable (Notification) -> Bool = { _ in true }
    ) {
        watching.append(
            NotificationCenter.default.addObserver(forName: name, object: object, queue: nil) { [weak self] news in
                guard let self, when(news) else { return }
                Self.queue.async { act(self) }
            })
    }

    #if os(iOS)
        /// Other sound stops while the person speaks. Earphones' own microphone counts, as good as they have it.
        private func takeSession() throws {
            let session = AVAudioSession.sharedInstance()
            let ways: [AVAudioSession.CategoryOptions] = [
                [.allowBluetoothHFP, .bluetoothHighQualityRecording], .allowBluetoothHFP, [],
            ]
            guard ways.contains(where: { (try? session.setCategory(.record, mode: .default, options: $0)) != nil })
            else { throw ListeningProblem.noMicrophone }
            // A call that rings doesn't stop it; one that is taken does.
            try? session.setPrefersNoInterruptionsFromSystemAlerts(true)
            do { try session.setActive(true) } catch { throw ListeningProblem.noMicrophone }
        }

        private func leaveSession() {
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
    #else
        private func takeSession() throws {}
        private func leaveSession() {}
    #endif
}
