import Foundation
import Testing
import UsualMailKit

@testable import UsualMailUI

/// What opening a pairing link does in each state of the app (`PairingDoor`): it waits while the app starts; not
/// paired, it fills the server step once; in the sample, it leaves the sample for that step; paired with that server, a
/// notice; with another, a question, which changes nothing until the person says yes. No test reaches a network.
@MainActor
struct PairingDoorTests {
    /// Defaults in memory, of the test's own.
    private final class MemoryDefaults: OnboardingDefaults {
        var values: [String: Any] = [:]
        func object(forKey defaultName: String) -> Any? { values[defaultName] }
        func set(_ value: Any?, forKey defaultName: String) { values[defaultName] = value }
    }

    /// A server that takes every request with an empty answer (a device revoked), counting them.
    private final class TakingTransport: HTTPTransport, @unchecked Sendable {
        private let lock = NSLock()
        private var paths: [String] = []
        var asked: [String] { lock.withLock { paths } }

        func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
            lock.withLock { paths.append("\(request.httpMethod ?? "") \(request.url?.path ?? "")") }
            let response = HTTPURLResponse(
                url: request.url!, statusCode: 204, httpVersion: "HTTP/1.1", headerFields: [:])!
            return (Data(), response)
        }

        func stream(for request: URLRequest) async throws -> (HTTPURLResponse, AsyncThrowingStream<Data, any Error>) {
            throw URLError(.notConnectedToInternet)
        }
    }

    private let defaults = MemoryDefaults()
    private let transport = TakingTransport()

    private var progress: OnboardingProgress { OnboardingProgress(defaults: defaults) }

    /// A session with nothing on disk, paired with `server` when given.
    private func session(pairedWith server: String? = nil) throws -> AppSession {
        let saved = try server.map {
            Credentials(server: try ServerAddress(parsing: $0), token: "umt_test", deviceId: "dev_1", deviceName: "Mac")
        }
        return AppSession(
            credentials: MemoryCredentialStore(saved), transport: transport, databaseDirectory: nil, deviceName: "Mac",
            listens: false)
    }

    private let link = URL(string: "usualmail://pair?server=https%3A%2F%2Fnew.example.com&code=WXYZ-2345")!

    @Test func aLinkThatLaunchesTheAppWaitsUntilItKnowsWhetherItIsPaired() throws {
        let session = try session()
        let progress = progress
        let door = PairingDoor(progress: progress)
        door.open(link, session: session)
        #expect(door.fill == nil && door.notice == nil && door.switching == nil)
        session.restore()
        door.handle(session: session)
        #expect(door.fill?.server == "https://new.example.com")
        #expect(door.fills == 1)
    }

    @Test func notPairedTheStepTakesTheAddressAndCodeOnce() throws {
        let session = try session()
        session.restore()
        let progress = progress
        let door = PairingDoor(progress: progress)
        door.open(link, session: session)
        // Pairing opens at the server's address, as for someone running their own server.
        #expect(progress.choseOwnServer)
        let taken = try #require(door.takeFill())
        #expect(taken.server == "https://new.example.com")
        #expect(taken.code == "WXYZ-2345")
        // Held nowhere after: the code is in the field only.
        #expect(door.takeFill() == nil)
        #expect(door.fill == nil)
        // Nothing was sent.
        #expect(transport.asked.isEmpty)
        if case .unpaired = session.state {} else { Issue.record("Still unpaired") }
    }

    @Test func inTheSampleItLeavesItForTheStep() throws {
        let session = try session()
        session.restore()
        let progress = progress
        progress.lookAround()
        let door = PairingDoor(progress: progress)
        door.open(link, session: session)
        #expect(!progress.looksAround)
        #expect(door.fill?.code == "WXYZ-2345")
        #expect(transport.asked.isEmpty)
    }

    @Test func pairedWithThatServerItOnlySaysSo() throws {
        let session = try session(pairedWith: "https://new.example.com")
        session.restore()
        let door = PairingDoor(progress: progress)
        door.open(link, session: session)
        #expect(door.notice?.words == "This app is already connected to new.example.com.")
        #expect(door.fill == nil && door.switching == nil)
        #expect(session.store != nil)
        #expect(transport.asked.isEmpty)
    }

    @Test func pairedWithAnotherServerItAsksAndCancelChangesNothing() throws {
        let session = try session(pairedWith: "https://mail.example.com")
        session.restore()
        let door = PairingDoor(progress: progress)
        door.open(link, session: session)
        let question = try #require(door.switching)
        #expect(question.from.displayName == "mail.example.com")
        #expect(question.link.address.displayName == "new.example.com")
        #expect(
            Onboarding.PairingLinkWords.switchTitle(to: "new.example.com", from: "mail.example.com")
                == "Connect to new.example.com instead of mail.example.com?")
        #expect(door.fill == nil)
        door.cancelSwitch()
        #expect(door.switching == nil && door.fill == nil)
        #expect(session.credentials?.server.displayName == "mail.example.com")
        #expect(transport.asked.isEmpty)
    }

    @Test func yesDisconnectsAsUseAnotherServerDoesThenFillsTheStep() async throws {
        let session = try session(pairedWith: "https://mail.example.com")
        session.restore()
        let door = PairingDoor(progress: progress)
        door.open(link, session: session)
        let question = try #require(door.switching)
        await door.confirm(question, session: session)
        // Revoked on the old server, forgotten here; nothing sent to the new one.
        #expect(transport.asked == ["DELETE /v1/devices/dev_1"])
        if case .unpaired = session.state {} else { Issue.record("Not disconnected") }
        #expect(session.credentials == nil)
        #expect(door.switching == nil)
        #expect(door.takeFill()?.code == "WXYZ-2345")
    }

    @Test func aLinkThatIsntOneSaysSoAndNothingElse() throws {
        let session = try session()
        session.restore()
        let progress = progress
        progress.lookAround()
        let door = PairingDoor(progress: progress)
        door.open(URL(string: "usualmail://pair?server=javascript%3Aalert(1)&code=WXYZ-2345")!, session: session)
        #expect(door.notice?.words == "That link isn't a Usual Mail pairing link.")
        #expect(door.fill == nil)
        // The sample stays.
        #expect(progress.looksAround)
    }

    @Test func theSameNoticeAgainShowsAgain() throws {
        let session = try session()
        session.restore()
        let door = PairingDoor(progress: progress)
        let bad = URL(string: "usualmail://open")!
        door.open(bad, session: session)
        let first = try #require(door.notice)
        door.open(bad, session: session)
        let second = try #require(door.notice)
        #expect(first.words == second.words && first.id != second.id)
        door.dismiss(first)
        #expect(door.notice == second)
        door.dismiss(second)
        #expect(door.notice == nil)
    }
}
