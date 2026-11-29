import Foundation
import SwiftUI
import Testing
import UsualMailKit

@testable import UsualMailUI

/// How the app goes away and comes back (`Comeback`, the reviews of 2026-11-29), tested on the Mac for both platforms:
/// the iPhone's background marks the copy behind and its return starts a refresh, waited for at most 30 seconds, then
/// shows the Feed afresh after five minutes; inactive alone changes nothing; the Mac's window away five minutes does
/// the same, a short time nothing. And the Feed holding its marks while the copy may be behind.
@MainActor
struct ComebackTests {
    private let start = Date(timeIntervalSince1970: 1_800_000_000)

    private func feed(_ store: MailStore) -> [MailThread] {
        CategoryList(store.lists, tab: .reads, inbox: nil, now: store.now).threads
    }

    @Test func theIPhonesControlCenterChangesNothing() async throws {
        let store = try await MailStore.sample()
        let seen = FeedSeen()
        seen.show(feed(store))
        var comeback = Comeback()
        let inactive = comeback.phone(.inactive, at: start, store: store, feed: seen)
        let active = comeback.phone(.active, at: start.addingTimeInterval(600), store: store, feed: seen)
        #expect(inactive == nil && active == nil)
        #expect(!store.mayBeBehind && seen.toTop == 0)
    }

    @Test func theIPhonesBackgroundMarksTheCopyBehindAndAShortTripKeepsTheFeed() async throws {
        let store = try await MailStore.sample()
        let seen = FeedSeen()
        seen.show(feed(store))
        var comeback = Comeback()
        _ = comeback.phone(.inactive, at: start, store: store, feed: seen)
        _ = comeback.phone(.background, at: start, store: store, feed: seen)
        #expect(store.mayBeBehind)
        let returned = comeback.phone(.active, at: start.addingTimeInterval(60), store: store, feed: seen)
        let back = try #require(returned)
        await back.value
        #expect(seen.toTop == 0)
    }

    @Test func theIPhoneBackAfterFiveMinutesShowsTheFeedAfresh() async throws {
        let store = try await MailStore.sample()
        let seen = FeedSeen()
        seen.show(feed(store))
        var comeback = Comeback()
        _ = comeback.phone(.background, at: start, store: store, feed: seen)
        // The sample's refresh can't reach a server and ends at once: in time.
        let returned = comeback.phone(
            .active, at: start.addingTimeInterval(FeedSeen.resplitAfter), store: store, feed: seen)
        let back = try #require(returned)
        await back.value
        #expect(seen.toTop == 1)
        #expect(Comeback.refreshLimit == .seconds(30))
    }

    @Test func theMacsWindowAwayFiveMinutesIsShownAfreshAShortTimeNot() async throws {
        let store = try await MailStore.sample()
        let seen = FeedSeen()
        seen.show(feed(store))
        var comeback = Comeback()
        _ = comeback.mac(active: false, at: start, store: store, feed: seen)
        let short = comeback.mac(active: true, at: start.addingTimeInterval(60), store: store, feed: seen)
        #expect(short == nil)
        #expect(!store.mayBeBehind)
        _ = comeback.mac(active: false, at: start, store: store, feed: seen)
        let returned = comeback.mac(
            active: true, at: start.addingTimeInterval(FeedSeen.resplitAfter), store: store, feed: seen)
        let back = try #require(returned)
        #expect(store.mayBeBehind)
        await back.value
        #expect(seen.toTop == 1)
    }
}
