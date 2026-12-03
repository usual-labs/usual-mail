import AppKit
import Foundation
import SwiftUI
import Testing
import UsualMailKit

@testable import UsualMailUI

/// The sample a person looks around in before they have a server: nothing in it reads as a fault or waits for ever,
/// it goes straight to the mail, its marker shows only there, and it keeps nothing a paired server's lists would later
/// be compared with.
@MainActor
struct VisitorSampleTests {
    /// Defaults in memory, of the test's own.
    private final class MemoryDefaults: OnboardingDefaults {
        var values: [String: Any] = [:]
        func object(forKey defaultName: String) -> Any? { values[defaultName] }
        func set(_ value: Any?, forKey defaultName: String) { values[defaultName] = value }
    }

    @Test func nothingReadsAsAFaultOrWaitsForEver() {
        let sample = SampleData.visitor
        // No inbox stopped syncing (no red notice over the lists, no triangle), none fetching for ever.
        #expect(sample.inboxes.allSatisfy { $0.status == .ok && $0.statusDetail == nil && !$0.isFetching })
        #expect(SyncNotice.notice(for: sample.inboxes.filter { $0.status == .needsAttention }) == nil)
        // No corner note with nothing to move it on.
        #expect(ActivityWords.lines(inboxes: sample.inboxes, status: sample.aiStatus).isEmpty)
        // A line on every mail; the code pill stays, a feature to look at.
        #expect(sample.threads.allSatisfy { !($0.summary ?? "").isEmpty })
        #expect(sample.recentCode != nil)
        // Core's sample itself is unchanged, and the tour is the visitor's without its code.
        #expect(SampleData.bundled.inboxes.contains { $0.status == .needsAttention })
        #expect(SampleData.tour.recentCode == nil)
    }

    @Test func itGoesStraightToTheMail() async throws {
        let store = try await MailStore.sample(.visitor, keepsActions: true)
        let progress = OnboardingProgress(defaults: MemoryDefaults())
        #expect(store.isSample)
        #expect(!Onboarding.isNeeded(store, progress: progress))
        #expect(MailStage.showing(store, onboarding: false) == .mail)
        await store.start()
        #expect(MailStage.showing(store, onboarding: false) == .mail)
        #expect(
            AboutWords.versions(appVersion: "0.2.0", build: "1", server: nil, sample: true).map(\.value)
                == ["0.2.0 (1)", "Sample data, no server"])
    }

    @Test func theMarkerShowsOnlyWithAWayOut() {
        let without = NSHostingView(rootView: SampleMarker()).fittingSize
        #expect(without.height == 0)
        let marker = SampleMarker().environment(\.sampleExit, SampleExit(leave: {}))
        let with = NSHostingView(rootView: marker).fittingSize
        #expect(with.height == UndoStrip.height)
        #expect(with.width > 150)
        // Every way out is the same, so a new one changes nothing that shows.
        #expect(SampleExit(leave: {}) == SampleExit(leave: { _ = 1 }))
    }

    @Test func theSamplesLooksAtTheTabsAreNotKept() async throws {
        let suite = "UsualMailUITests.VisitorSample.\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let sample = SampleData.visitor
        let store = try await MailStore.sample(sample, keepsActions: true)
        let news = TabNews(defaults: defaults)
        news.update(lists: store.lists, inbox: nil, now: sample.now, looking: .home, keeps: false)
        #expect(!news.seen.isEmpty)
        #expect(defaults.dictionary(forKey: TabNews.defaultsKey) == nil)
        // A paired window's are, as before.
        TabNews(defaults: defaults).update(lists: store.lists, inbox: nil, now: sample.now, looking: .home, keeps: true)
        #expect(defaults.dictionary(forKey: TabNews.defaultsKey) != nil)
    }

    @Test func theWordsAreTheOwnersToReview() {
        #expect(Onboarding.Sample.lookAround == "Look around with sample mail")
        #expect(Onboarding.Sample.marker == "Sample mail")
        #expect(Onboarding.Sample.connect == "Connect your server")
        // Plain words: no dashes standing in for a full stop, nothing about faults.
        for words in [
            Onboarding.Sample.noServer, Onboarding.Sample.noNewMail, Onboarding.Sample.gmail,
            Onboarding.Sample.unsubscribed, Onboarding.PairingLinkWords.refused,
        ] {
            #expect(!words.contains("—") && !words.contains(" - "), "\(words)")
            #expect(!words.lowercased().contains("error") && !words.lowercased().contains("offline"), "\(words)")
        }
    }
}
