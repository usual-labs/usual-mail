import Foundation
import Testing

@testable import UsualMailKit

/// The sample a person looks around in before they have a server: the choice kept across launches in the defaults, the
/// person's actions kept with their undo, and the sample's own words wherever a server would answer.
@MainActor
struct SampleLookAroundTests {
    /// Defaults in memory, of the test's own.
    private final class MemoryDefaults: OnboardingDefaults {
        var values: [String: Any] = [:]
        func object(forKey defaultName: String) -> Any? { values[defaultName] }
        func set(_ value: Any?, forKey defaultName: String) { values[defaultName] = value }
    }

    @Test func theChoiceLastsUntilThePersonLeavesIt() throws {
        let defaults = MemoryDefaults()
        let progress = OnboardingProgress(defaults: defaults)
        #expect(!progress.looksAround)
        progress.lookAround()
        #expect(progress.looksAround)
        // A relaunch reads it again, as Apple's reviewer quitting and reopening would.
        #expect(OnboardingProgress(defaults: defaults).looksAround)
        #expect(defaults.values[OnboardingProgress.lookingAroundKey] as? Bool == true)
        progress.stopLookingAround()
        #expect(!progress.looksAround)
        #expect(defaults.values[OnboardingProgress.lookingAroundKey] == nil)
        #expect(!OnboardingProgress(defaults: defaults).looksAround)
        // Nothing else of the first run moves with it.
        #expect(!progress.choseOwnServer)
        #expect(progress.step(for: try ServerAddress(parsing: "mail.example.com")) == nil)
    }

    @Test func anActionStaysWithItsUndo() async throws {
        let store = try await MailStore.sample(keepsActions: true)
        #expect(store.lists.home(inbox: nil).contains { $0.id == "thr_1" })
        await store.perform(.done, on: ["thr_1"])
        #expect(!store.lists.home(inbox: nil).contains { $0.id == "thr_1" })
        #expect(store.lists.thread(id: "thr_1") == nil || store.lists.thread(id: "thr_1")?.done == true)
        let recent = try #require(store.lastAction)
        #expect(recent.action == .done)
        #expect(recent.records.map(\.threadId) == ["thr_1"])
        #expect(store.problem == nil)
        await store.undoLastAction()
        #expect(store.lists.home(inbox: nil).contains { $0.id == "thr_1" })
        #expect(store.problem == nil)
    }

    @Test func openingAMailKeepsItRead() async throws {
        let store = try await MailStore.sample(keepsActions: true)
        #expect(store.lists.thread(id: "thr_2")?.unread == true)
        await store.open(threadID: "thr_2")
        await store.open(threadID: nil)
        #expect(store.lists.thread(id: "thr_2")?.unread == false)
    }

    @Test func lettingASenderInTakesTheirOtherMailToo() async throws {
        let store = try await MailStore.sample(keepsActions: true)
        let screened = try #require(store.lists.screening(inbox: nil).first)
        await store.perform(.allowSender, on: [screened.id])
        #expect(!store.lists.screening(inbox: nil).contains { $0.id == screened.id })
        #expect(store.lastAction?.action == .allowSender)
    }

    @Test func withoutKeepingAnActionIsTakenBackAsOffline() async throws {
        // Previews, tests and the debug sample, as before.
        let store = try await MailStore.sample()
        await store.perform(.done, on: ["thr_1"])
        #expect(store.lists.home(inbox: nil).contains { $0.id == "thr_1" })
        #expect(store.lastAction == nil)
        #expect(store.problem?.message == Onboarding.Sample.noServer)
    }

    @Test func whereAServerWouldAnswerItSaysItIsSampleMail() async throws {
        let store = try await MailStore.sample(keepsActions: true)
        #expect(APIError.sample.isOffline)
        #expect(APIError.sample.localizedDescription == Onboarding.Sample.noServer)
        // Starting it asks nothing that can answer: offline, in the sample's words, quietly.
        await store.start()
        #expect(store.connection == .offline(Onboarding.Sample.noServer))
        #expect(store.problem == nil)
        // Pulling a list down to check for mail.
        #expect(await store.checkForMail() == Onboarding.Sample.noNewMail)
        // A blocked sender unblocked: the row comes back, with the sample's words.
        let blocked = try #require(store.blockedSenders?.items.first)
        #expect(await store.unblock(blocked) == Onboarding.Sample.noServer)
        #expect(store.blockedSenders?.contains(blocked.id) == true)
    }

    @Test func unsubscribingSaysNobodyIsAsked() async throws {
        let store = try await MailStore.sample(keepsActions: true)
        #expect(await store.unsubscribe(threadID: "thr_8") == nil)
        #expect(store.lastAction?.words == Onboarding.Sample.unsubscribed)
        #expect(store.lastAction?.action == .blockSender)
    }
}
