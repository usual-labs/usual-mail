import CoreGraphics
import Testing
import UsualMailKit

@testable import UsualMailUI

/// The iPhone's two sets of tabs (the owner's words of 2026-11-29: "I want user to be able to have two set of bottom
/// tabs ... they appear as user swipe on a tab item"), as far as the Mac can decide them: which set shows as the window
/// moves, the swipe's decision, where the drum draws the sets, and what the row holds.
@MainActor
struct TabSetTests {
    // MARK: The sets

    @Test func theSetsAreTheTabsAndTheSwitchersPages() {
        // Home, Updates, Feed and Receipts on a server without Tasks; Tasks after Home on one with it (2026-12-05).
        #expect(
            TabSet.tabs.places(tasks: false) == [.tab(.home), .tab(.notifications), .tab(.reads), .tab(.receipts)])
        #expect(
            TabSet.tabs.places(tasks: true)
                == [.tab(.home), .tab(.tasks), .tab(.notifications), .tab(.reads), .tab(.receipts)])
        #expect(TabSet.pages.places(tasks: false) == [.toReply, .pinned, .snoozed, .inbox])
        #expect(TabSet.pages.places(tasks: true) == PhoneSwitch.pages)
        #expect(TabSet.tabs.other == .pages && TabSet.pages.other == .tabs)
        for place in TabSet.tabs.places(tasks: true) { #expect(TabSet.holding(place) == .tabs) }
        for place in TabSet.pages.places(tasks: true) { #expect(TabSet.holding(place) == .pages) }
        // Screening's capsule is in both; search and Settings have rows of their own.
        for place in [Place.screening, .search, .settings] { #expect(TabSet.holding(place) == nil) }
    }

    @Test func voiceOverNamesTheSetATurnShows() {
        #expect(TabSet.pages.showWords(tasks: true) == "Show To reply, Pinned, Snoozed and Inbox")
        #expect(TabSet.tabs.showWords(tasks: false) == "Show Home, Updates, Feed and Receipts")
        #expect(TabSet.tabs.showWords(tasks: true) == "Show Home, Tasks, Updates, Feed and Receipts")
        // Said as the set comes round by VoiceOver's action (the review of 0.1.9).
        #expect(TabSet.pages.names(tasks: false) == "To reply, Pinned, Snoozed, Inbox")
        #expect(TabSet.tabs.names(tasks: false) == "Home, Updates, Feed, Receipts")
        #expect(TabSet.tabs.names(tasks: true) == "Home, Tasks, Updates, Feed, Receipts")
        // And waits its turn after what the focus moving says (the review of 0.1.10).
        #expect(String(TabSet.pages.announcement(tasks: true).characters) == TabSet.pages.names(tasks: true))
        #expect(TabSet.pages.announcement(tasks: true).accessibilitySpeechAnnouncementPriority == .low)
    }

    // MARK: Which set shows

    @Test func theAppOpensOnTheSetHoldingItsFirstPage() {
        #expect(TabSets(opening: Navigation()).shown(on: Navigation()) == .tabs)
        for place in [Place.tab(.receipts), .screening, .search, .settings] {
            let nav = Navigation(place: place)
            #expect(TabSets(opening: nav).shown(on: nav) == .tabs)
        }
        for place in PhoneSwitch.pages {
            let nav = Navigation(place: place)
            #expect(TabSets(opening: nav).shown(on: nav) == .pages)
        }
    }

    @Test func aSwipeTurnsTheSetAndLeavesThePage() {
        var nav = Navigation()
        var sets = TabSets(opening: nav)
        sets.turn(on: nav)
        #expect(sets.shown(on: nav) == .pages)
        #expect(nav.place == .tab(.home))
        sets.turn(on: nav)
        #expect(sets.shown(on: nav) == .tabs)
        // On To reply, a swipe shows the first set, To reply still open.
        nav.press(.toReply)
        sets.follow(nav)
        #expect(sets.shown(on: nav) == .pages)
        sets.turn(on: nav)
        #expect(sets.shown(on: nav) == .tabs)
        #expect(nav.place == .toReply)
        // A swipe turns from the set showing even before the window has kept up with a new page.
        nav.show(.pinned)
        sets.turn(on: nav)
        #expect(sets.shown(on: nav) == .tabs)
    }

    @Test func aPageReachedAnotherWayShowsItsSet() {
        var nav = Navigation()
        var sets = TabSets(opening: nav)
        // To reply chosen in the switcher's menu: the second set.
        nav.press(.toReply)
        #expect(sets.shown(on: nav) == .pages)
        sets.follow(nav)
        // A first-set tab tapped after a swipe: the first set.
        sets.turn(on: nav)
        nav.show(.tab(.reads))
        #expect(sets.shown(on: nav) == .tabs)
        sets.follow(nav)
        // A profile chosen from To reply: the mail stack's page, the first set.
        nav.press(.pinned)
        sets.follow(nav)
        nav.choose(profile: nil)
        #expect(sets.shown(on: nav) == .tabs)
        sets.follow(nav)
        // Settings, in neither, keeps the set; a page from there shows its own.
        sets.turn(on: nav)
        nav.press(.settings)
        sets.follow(nav)
        #expect(sets.shown(on: nav) == .pages)
        nav.choose(profile: nil)
        #expect(sets.shown(on: nav) == .tabs)
        sets.follow(nav)
        // Screening, in both, keeps the set showing.
        sets.turn(on: nav)
        nav.show(.screening)
        sets.follow(nav)
        #expect(sets.shown(on: nav) == .pages)
    }

    @Test func aMailOpenedAndClosedOrSearchKeepsTheSet() {
        var nav = Navigation()
        var sets = TabSets(opening: nav)
        sets.turn(on: nav)
        nav.open("thr_1")
        sets.follow(nav)
        #expect(sets.shown(on: nav) == .pages)
        nav.back()
        sets.follow(nav)
        #expect(sets.shown(on: nav) == .pages)
        nav.press(.search)
        sets.follow(nav)
        nav.open("thr_2")
        sets.follow(nav)
        nav.leaveSearch()
        sets.follow(nav)
        #expect(sets.shown(on: nav) == .pages)
        // The same on a page of the second set, turned to the first.
        nav.show(.snoozed)
        sets.follow(nav)
        sets.turn(on: nav)
        nav.open("thr_3")
        sets.follow(nav)
        nav.back()
        sets.follow(nav)
        #expect(sets.shown(on: nav) == .tabs)
    }

    @Test func theSetIsKnownInTheMomentThePageChanges() {
        // Drawn for the new page before `follow` runs, and the same after it.
        var nav = Navigation()
        var sets = TabSets(opening: nav)
        nav.press(.inbox)
        let before = sets.shown(on: nav)
        sets.follow(nav)
        #expect(before == .pages && sets.shown(on: nav) == .pages)
        #expect(sets.page == .inbox)
    }

    // MARK: Moving between stacks from the row

    @Test func aTabInTheRowShowsItsPageFromAnyStack() {
        var nav = Navigation()
        nav.press(.toReply)
        nav.show(.tab(.reads))
        #expect(nav.place == .tab(.reads) && nav.destination == .mail)
        nav.show(.pinned)
        #expect(nav.place == .pinned)
        nav.show(.screening)
        #expect(nav.place == .screening)
        // From search, leaving it.
        nav.press(.search)
        nav.show(.inbox)
        #expect(nav.place == .inbox)
        // The mail stack as it was left when its page is the one it had: the mail open there still open.
        nav.show(.tab(.home))
        nav.open("thr_1")
        nav.show(.snoozed)
        nav.show(.tab(.home))
        #expect(nav.reading == "thr_1")
        // Another tab closes it, as on the Mac.
        nav.show(.tab(.receipts))
        #expect(nav.reading == nil)
    }

    @Test func theRowOfTabsShowsOnTheMailStackAndTheSecondSetsPages() {
        var nav = Navigation()
        #expect(TabSet.showsRow(nav) && TabSet.rowPlace(nav) == .tab(.home))
        nav.press(.toReply)
        #expect(TabSet.showsRow(nav) && TabSet.rowPlace(nav) == .toReply)
        nav.open("thr_1")
        #expect(TabSet.showsRow(nav))
        nav.press(.search)
        #expect(!TabSet.showsRow(nav))
        nav.leaveSearch()
        nav.press(.settings)
        // Settings' row over it; the row of tabs blurs out drawn for the mail stack's page.
        #expect(!TabSet.showsRow(nav) && TabSet.rowPlace(nav) == .tab(.home))
    }

    // MARK: The swipe

    @Test func aDragIsTheRowsWhenItStartsUpOrDown() {
        #expect(TabSwipe.claims(2, -10))
        #expect(TabSwipe.claims(-6, 9))
        #expect(!TabSwipe.claims(10, 3))
        #expect(!TabSwipe.claims(8, 8))
        // Decided as it begins, for good.
        let ignored = TabSwipe.Pull.idle.moved(12, 2)
        #expect(ignored == .ignored)
        #expect(ignored.moved(0, -40) == .ignored)
        #expect(ignored.travel == nil)
        let moving = TabSwipe.Pull.idle.moved(1, -11)
        #expect(moving == .moving(-11))
        #expect(moving.moved(30, -20) == .moving(-20))
        #expect(moving.moved(30, -20).travel == -20)
    }

    @Test func pastTwentyFourPointsOrFlickedItTurns() {
        #expect(TabSwipe.threshold == 24)
        #expect(TabSwipe.turn(travel: -24, speed: 0) == .up)
        #expect(TabSwipe.turn(travel: 30, speed: 50) == .down)
        #expect(TabSwipe.turn(travel: -23, speed: -100) == nil)
        #expect(TabSwipe.turn(travel: 12, speed: 0) == nil)
        // A flick turns it however short.
        #expect(TabSwipe.turn(travel: -12, speed: -400) == .up)
        #expect(TabSwipe.turn(travel: 11, speed: 300) == .down)
        // A flick back against the drag doesn't, even past the threshold; nor one against a short drag.
        #expect(TabSwipe.turn(travel: -40, speed: 500) == nil)
        #expect(TabSwipe.turn(travel: -12, speed: 400) == nil)
        // Back past the threshold slowly still turns, its own way.
        #expect(TabSwipe.turn(travel: 40, speed: -100) == .down)
    }

    // MARK: The drum

    @Test func atRestOnlyTheSetShowingIsSeen() {
        let drum = TabDrum()
        #expect(drum.shown() == TabDrum.Look(offset: 0))
        #expect(drum.shown().opacity == 1 && drum.shown().scale == 1)
        #expect(drum.other().offset == TabDrum.travel)
        #expect(drum.other().opacity == 0)
        #expect(drum.other().scale == TabDrum.smallest)
    }

    @Test func theSetShowingFollowsTheFingerAndTheOtherComesFromTheOppositeSide() {
        var drum = TabDrum()
        // Up: the set showing goes up, the other comes from below.
        drum.lean(-20)
        #expect(drum.shown(pull: -20).offset == -20)
        #expect(drum.other(pull: -20).offset == 24)
        #expect(drum.shown(pull: -22).opacity == 0.5)
        // Down: from above.
        drum.lean(20)
        #expect(drum.other(pull: 20).offset == -24)
        // No further than out of sight, the other set then in its place.
        drum.lean(-100)
        #expect(drum.shown(pull: -100).offset == -TabDrum.travel)
        #expect(drum.other(pull: -100) == TabDrum.Look(offset: 0))
    }

    @Test func aTurnKeepsTheSetsWhereTheyAreThenTheyGoOnTheSameWay() {
        // Swiped up 30 and let go: the set coming in is now the one showing, drawn where it was; the one that showed
        // waits above, where it went, so settling carries both on up.
        var drum = TabDrum()
        drum.lean(-30)
        let coming = drum.other(pull: -30)
        let going = drum.shown(pull: -30)
        drum.turned()
        #expect(coming.offset == 14 && going.offset == -30)
        #expect(drum.shown().offset == 0)
        #expect(drum.other().offset == -TabDrum.travel)
        #expect(drum.shown().offset < coming.offset && drum.other().offset < going.offset)
        // Swiped down: the one that showed waits below.
        drum.lean(30)
        drum.turned()
        #expect(drum.other().offset == TabDrum.travel)
        // A turn with no swipe (a page reached another way, VoiceOver) brings the other set from where it waited.
        var still = TabDrum()
        #expect(still.other().offset == TabDrum.travel)
        still.turned()
        #expect(still.other().offset == -TabDrum.travel)
    }

    @Test func aDragLetGoShortWaitsWhereItCameFrom() {
        // Up 10 and back: the other set goes back down, where it came from (no turn, the side kept).
        var drum = TabDrum()
        drum.lean(-10)
        #expect(drum.other().offset == TabDrum.travel)
        drum.lean(10)
        #expect(drum.other().offset == -TabDrum.travel)
    }

    // MARK: The row

    @Test func theRowHoldsTheDrumTheGapAndScreening() {
        for place in TabSet.allCases.flatMap { $0.places(tasks: true) } + [.screening] {
            #expect(TopBar.setItems(place: place, reading: false) == [.drum, .gap, .screening])
        }
        for place in TabSet.allCases.flatMap { $0.places(tasks: true) } {
            #expect(
                TopBar.setItems(place: place, reading: true)
                    == [.drum, .gap] + BarAction.mailActions.map(TopBar.Item.action))
        }
        #expect(
            TopBar.setItems(place: .screening, reading: true)
                == [.screening, .gap] + BarAction.screeningActions.map(TopBar.Item.action))
        // Search and Settings keep their own rows.
        for reading in [false, true] {
            #expect(
                TopBar.setItems(place: .search, reading: reading)
                    == TopBar.items(place: .search, reading: reading, compact: true))
        }
        #expect(TopBar.setItems(place: .settings, reading: false) == SettingsTab.allCases.map(TopBar.Item.settings))
    }

    @Test func theDrumHoldsEachSetsTabsAndWithAMailOnlyTheOneItCameFrom() {
        #expect(
            TopBar.drumItems(.tabs, place: .toReply, reading: false)
                == Tab.shown(tasks: false).map(TopBar.Item.tab))
        #expect(
            TopBar.drumItems(.tabs, place: .toReply, reading: false, tasks: true) == Tab.allCases.map(TopBar.Item.tab))
        #expect(
            TopBar.drumItems(.pages, place: .tab(.home), reading: false) == PhoneSwitch.pages.map(TopBar.Item.page))
        #expect(TopBar.drumItems(.pages, place: .pinned, reading: true) == [.page(.pinned)])
        #expect(TopBar.drumItems(.tabs, place: .pinned, reading: true).isEmpty)
        #expect(TopBar.drumItems(.tabs, place: .tab(.reads), reading: true) == [.tab(.reads)])
        #expect(TopBar.item(for: .tab(.receipts)) == .tab(.receipts))
        #expect(TopBar.item(for: .inbox) == .page(.inbox))
    }

    @Test func theSetBehindIsDrawnOnlyWhileTheDrumMoves() {
        let pages = PhoneSwitch.pages.map(TopBar.Item.page)
        #expect(TopBar.drawnItems(.pages, front: .pages, turning: false, place: .tab(.home), reading: false) == pages)
        #expect(TopBar.drawnItems(.pages, front: .tabs, turning: false, place: .tab(.home), reading: false).isEmpty)
        #expect(TopBar.drawnItems(.pages, front: .tabs, turning: true, place: .tab(.home), reading: false) == pages)
    }

    @Test func theSecondSetsBadgesAreTheServersCountsButOnTheTabLit() {
        let counts = Counts(
            all: ThreadCounts(home: 9, unread: 4, stacks: [.replyLater: 3, .setAside: 120], waiting: 0, screened: 2),
            inboxes: [], version: 1)
        #expect(TopBar.badge(.toReply, place: .tab(.home), counts: counts) == "3")
        #expect(TopBar.badge(.pinned, place: .tab(.home), counts: counts) == "99+")
        #expect(TopBar.badge(.snoozed, place: .tab(.home), counts: counts) == nil)
        #expect(TopBar.badge(.inbox, place: .tab(.home), counts: counts) == nil)
        #expect(TopBar.badge(.toReply, place: .toReply, counts: counts) == nil)
        #expect(TopBar.badge(.pinned, place: .toReply, counts: counts) == "99+")
        #expect(TopBar.badge(.toReply, place: .pinned, counts: nil) == nil)
    }

    @Test func aDotOverTheTabsWhenNewMailIsBehindTheSecondSet() {
        #expect(TopBar.showsSetNews(front: .pages, reading: false, dots: [.reads]))
        #expect(!TopBar.showsSetNews(front: .pages, reading: false, dots: []))
        #expect(!TopBar.showsSetNews(front: .tabs, reading: false, dots: [.reads]))
        #expect(!TopBar.showsSetNews(front: .pages, reading: true, dots: [.reads]))
    }

    @Test func theSecondSetIsMeasuredAsTheFirst() {
        // Its tabs are capsules as the first set's: "To reply" named where "Home" would be.
        let words: (String) -> CGFloat = { CGFloat($0.count) * 7 }
        // As many as an older server's four tabs.
        let first: [TopBar.Item] = Tab.shown(tasks: false).map(TopBar.Item.tab) + [.gap, .screening]
        let second: [TopBar.Item] = PhoneSwitch.pages.map(TopBar.Item.page) + [.gap, .screening]
        let name: [TopBar.Item: String] = [.tab(.receipts): "To reply", .page(.toReply): "To reply"]
        #expect(
            BarFit.width(first, title: { name[$0] }, words: words, measures: ControlSize.phone)
                == BarFit.width(second, title: { name[$0] }, words: words, measures: ControlSize.phone))
    }
}
