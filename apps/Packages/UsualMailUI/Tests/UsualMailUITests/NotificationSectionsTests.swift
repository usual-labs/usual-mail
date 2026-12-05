import Foundation
import Testing
import UsualMailKit

@testable import UsualMailUI

/// The Updates tab in Today, Yesterday, This week and Earlier by when each row's newest mail arrived where the person
/// is, newest first, as an inbox sorts (the owner's decision of 2026-12-05, which retired the event-date sorting and
/// "Coming up"); one row per group, placed by the thread it shows. The grouping itself is in `NotificationGroupsTests`.
@MainActor
struct NotificationSectionsTests {
    let monday = CalendarDay("2026-11-16")!
    let berlin = TimeZone(identifier: "Europe/Berlin")!
    /// 15 Jan 2027, 08:00 UTC: 09:00 on a Friday in Berlin.
    let moment = Date(timeIntervalSince1970: 1_800_000_000)

    private func thread(
        _ id: String, date: String? = nil, time: String? = nil, hoursAgo: Double = 1, status: String? = "Due",
        unread: Bool = false
    ) -> MailThread {
        MailThread(
            id: id, inboxId: "inb_personal", subject: id, lastMessageAt: moment.addingTimeInterval(-hoursAgo * 3600),
            unread: unread, category: .notification,
            event: NotificationEvent(status: status, when: date.map { .init(date: $0, time: time) }))
    }

    /// The person's date at `moment`, in Berlin.
    private var friday: CalendarDay { CalendarDay(moment, in: berlin) }

    /// The threads the rows show.
    private func ids(_ rows: [NotificationRow]) -> [String] { rows.map(\.shown.id) }
    private func ids(_ threads: [MailThread]) -> [String] { threads.map(\.id) }

    @Test func theSampleOnItsMonday() async throws {
        let store = try await MailStore.sample()
        let today = CalendarDay(store.now, in: berlin)
        #expect(today == monday)
        let sections = NotificationSections(store.lists, inbox: nil, today: today, now: store.now, timeZone: berlin)
        // Today, Quillpad's code (10:12 in Berlin) and the parcel out for delivery (08:05); yesterday, the check-up moved
        // (16:40, with its confirmation of the 14th behind it), the order shipped (14:12) and the digest (07:00); this
        // week, the boots delivered (mail of the 14th, its two earlier mails behind it). Nothing is earlier.
        #expect(ids(sections.today) == ["thr_15", "thr_19"])
        #expect(ids(sections.yesterday) == ["thr_25", "thr_11", "thr_22"])
        #expect(ids(sections.thisWeek) == ["thr_21"])
        #expect(sections.earlier.isEmpty)
        #expect(sections.yesterday.map(\.threadIDs) == [["thr_25", "thr_20"], ["thr_11"], ["thr_22"]])
        #expect(sections.thisWeek.map(\.threadIDs) == [["thr_21", "thr_24", "thr_23"]])
        #expect(sections.rows.map(\.count) == [nil, nil, "2 updates", nil, nil, "3 updates"])
        #expect(sections.parts.map(\.title) == ["Today", "Yesterday", "This week"])
        #expect(
            ids(sections.all)
                == ["thr_15", "thr_19", "thr_25", "thr_20", "thr_11", "thr_22", "thr_21", "thr_24", "thr_23"])
        // One profile shows one inbox: the sample's notifications are all the personal inbox's, its code Northwind's.
        let personal = NotificationSections(
            store.lists, inbox: "inb_personal", today: today, now: store.now, timeZone: berlin)
        #expect(ids(personal.all) == ["thr_19", "thr_25", "thr_20", "thr_11", "thr_22", "thr_21", "thr_24", "thr_23"])
        let northwind = NotificationSections(
            store.lists, inbox: "inb_northwind", today: today, now: store.now, timeZone: berlin)
        #expect(ids(northwind.today) == ["thr_15"] && northwind.rows.count == 1)
    }

    @Test func eachPartByTheDayTheNewestMailArrivedNewestFirst() {
        let sections = NotificationSections(
            [
                thread("seven_days", hoursAgo: 7 * 24),
                thread("last_night", hoursAgo: 9.5),
                thread("two_days", hoursAgo: 48),
                thread("now", hoursAgo: 0),
                thread("six_days", hoursAgo: 6 * 24),
                thread("half_past_midnight", hoursAgo: 8.5),
                thread("last_month", hoursAgo: 40 * 24),
                thread("yesterday_morning", hoursAgo: 25),
            ], today: friday, timeZone: berlin)
        // 09:00 now; 00:30 is today, 23:30 the night before is yesterday.
        #expect(ids(sections.today) == ["now", "half_past_midnight"])
        #expect(ids(sections.yesterday) == ["last_night", "yesterday_morning"])
        // Two to six days ago, a rolling week.
        #expect(ids(sections.thisWeek) == ["two_days", "six_days"])
        #expect(ids(sections.earlier) == ["seven_days", "last_month"])
        #expect(sections.parts.map(\.title) == ["Today", "Yesterday", "This week", "Earlier"])
        #expect(
            ids(sections.rows) == [
                "now", "half_past_midnight", "last_night", "yesterday_morning", "two_days", "six_days", "seven_days",
                "last_month",
            ])
    }

    @Test func theDateAMailIsAboutNoLongerPlacesIt() {
        // The owner missed new mail filed under Earlier for having no date of its own: now a mail without one, one
        // about a day long gone and one about a day to come are all where their mail arrived.
        let notReadYet = MailThread(
            id: "not_read_yet", inboxId: "inb_personal", subject: "Your order", lastMessageAt: moment,
            category: .notification)
        let sections = NotificationSections(
            [
                thread("appointment_next_month", date: "2027-02-20", time: "09:00", hoursAgo: 30),
                thread("delivered_last_week", date: "2027-01-08", hoursAgo: 1),
                thread("digest", hoursAgo: 3 * 24, status: nil),
                thread("bad_date", date: "16 November", hoursAgo: 2),
                notReadYet,
            ], today: friday, timeZone: berlin)
        #expect(ids(sections.today) == ["not_read_yet", "delivered_last_week", "bad_date"])
        #expect(ids(sections.yesterday) == ["appointment_next_month"])
        #expect(ids(sections.thisWeek) == ["digest"])
        #expect(sections.earlier.isEmpty)
    }

    @Test func readAndUnreadMixWhereTheyArrived() {
        // The read state never moves a row; the unread ones stand out by their look (`RowLook`).
        let sections = NotificationSections(
            [
                thread("read_new", hoursAgo: 1), thread("unread_older", hoursAgo: 2, unread: true),
                thread("read_oldest", hoursAgo: 3),
            ], today: friday, timeZone: berlin)
        #expect(ids(sections.today) == ["read_new", "unread_older", "read_oldest"])
        #expect(sections.today.map(\.unread) == [false, true, false])
    }

    @Test func aCodeIsPlacedByItsArrivalAsEveryUpdateIs() {
        var code = thread("code", hoursAgo: 0.5)
        code.category = .otp
        code.event = nil
        let sections = NotificationSections(
            [thread("parcel", date: "2027-01-15", time: "08:30", hoursAgo: 3), code, thread("newest", hoursAgo: 0)],
            today: friday, timeZone: berlin)
        #expect(ids(sections.today) == ["newest", "code", "parcel"])
        // The next day where the person is: yesterday.
        let saturday = CalendarDay(moment.addingTimeInterval(86_400), in: berlin)
        #expect(ids(NotificationSections([code], today: saturday, timeZone: berlin).yesterday) == ["code"])
    }

    @Test func aMailFromAClockAheadIsToday() {
        let sections = NotificationSections([thread("ahead", hoursAgo: -30)], today: friday, timeZone: berlin)
        #expect(ids(sections.today) == ["ahead"])
    }

    @Test func anEmptyTab() {
        let sections = NotificationSections([], today: monday)
        #expect(sections.isEmpty && sections.parts.isEmpty && sections.all.isEmpty && sections.rows.isEmpty)
        #expect(CategoryList.emptyWords(for: .notifications) == "No updates.")
        #expect(Tab.notifications.title == "Updates")
    }

    @Test func aroundMidnightWhereThePersonIs() throws {
        // Arrived at 23:30 on Monday in Berlin (22:30 UTC).
        let arrived = try Date("2026-11-16T22:30:00Z", strategy: .iso8601)
        let parcel = MailThread(
            id: "parcel", inboxId: "inb_personal", subject: "Parcel", lastMessageAt: arrived, category: .notification)
        func sections(at moment: String) throws -> NotificationSections {
            NotificationSections(
                [parcel], today: CalendarDay(try Date(moment, strategy: .iso8601), in: berlin), timeZone: berlin)
        }
        // A second before midnight in Berlin (22:59:59 UTC): still Monday, today.
        #expect(ids(try sections(at: "2026-11-16T22:59:59Z").today) == ["parcel"])
        // Midnight: yesterday; six days on, the week's last day; seven days on, earlier.
        #expect(ids(try sections(at: "2026-11-16T23:00:00Z").yesterday) == ["parcel"])
        #expect(ids(try sections(at: "2026-11-22T22:59:59Z").thisWeek) == ["parcel"])
        #expect(ids(try sections(at: "2026-11-22T23:00:00Z").earlier) == ["parcel"])
    }

    @Test func theDayIsTheOneWhereThePersonIs() throws {
        // Arrived at 23:30 UTC on Monday: Tuesday 00:30 in Berlin, Monday 15:30 in Los Angeles. Read at 09:00 UTC on
        // Tuesday, which is Tuesday in both.
        let arrived = try Date("2026-11-16T23:30:00Z", strategy: .iso8601)
        let now = try Date("2026-11-17T09:00:00Z", strategy: .iso8601)
        let parcel = MailThread(
            id: "parcel", inboxId: "inb_personal", subject: "Parcel", lastMessageAt: arrived, category: .notification)
        let losAngeles = try #require(TimeZone(identifier: "America/Los_Angeles"))
        let east = NotificationSections([parcel], today: CalendarDay(now, in: berlin), timeZone: berlin)
        #expect(ids(east.today) == ["parcel"])
        let west = NotificationSections([parcel], today: CalendarDay(now, in: losAngeles), timeZone: losAngeles)
        #expect(ids(west.yesterday) == ["parcel"])
    }

    @Test func aNotificationMovedAwayLeavesAndOneMovedInJoins() async throws {
        let store = try await MailStore.sample()
        func sections() -> NotificationSections {
            NotificationSections(store.lists, inbox: nil, today: monday, now: store.now, timeZone: berlin)
        }
        // The parcel re-sorted as a conversation: its `thread.changed` comes without the event.
        var parcel = try #require(store.lists.thread(id: "thr_19"))
        parcel.category = .conversation
        parcel.event = nil
        parcel.version += 1
        await store.receive(.threadChanged(parcel))
        // Only Quillpad's code, which came today, is left under Today.
        #expect(ids(sections().today) == ["thr_15"])
        #expect(!ids(sections().all).contains("thr_19"))
        // A conversation re-sorted as a notification: today, where its newest mail (16 Nov 09:52 in Berlin) arrived,
        // after the code of 10:12.
        var joining = try #require(store.lists.thread(id: "thr_1"))
        joining.category = .notification
        joining.version += 1
        await store.receive(.threadChanged(joining))
        #expect(ids(sections().today) == ["thr_15", "thr_1"])
    }
}
