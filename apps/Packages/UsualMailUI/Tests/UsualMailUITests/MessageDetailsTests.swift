import Foundation
import Testing
import UsualMailKit

@testable import UsualMailUI

/// The details under a sender line on the mail page: who each person is, "you", which lines show, "and N more", the
/// date where the person is, and the inbox.
struct MessageDetailsTests {
    typealias Words = MessageDetailsWords

    let sample = SampleData.bundled
    /// The sample's first inbox, renamed.
    var inbox: Inbox {
        var inbox = sample.inboxes[0]
        inbox.id = "inb_studio"
        inbox.name = "Studio"
        inbox.address = "hello@studio.example"
        return inbox
    }

    func message(
        from: Address = Address(name: "Maya Kim", email: "maya@lumen.example"), to: [Address] = [],
        cc: [Address] = [], bcc: [Address] = [], outgoing: Bool = false, listId: String? = nil,
        inboxId: String = "inb_studio"
    ) -> Message {
        Message(
            id: "msg_1", threadId: "thr_1", inboxId: inboxId, from: from, to: to, cc: cc, bcc: bcc,
            date: Date(timeIntervalSince1970: 1_795_000_000), subject: "Plans", outgoing: outgoing, listId: listId)
    }

    @Test func aPersonIsTheirNameAndAddressOrTheAddressAlone() {
        let maya = Words.Person(Address(name: "Maya Kim", email: "maya@lumen.example"), ownAddresses: [])
        #expect(maya.name == "Maya Kim")
        #expect(maya.email == "maya@lumen.example")
        #expect(maya.spoken == "Maya Kim, maya@lumen.example")
        // No name, an empty one, one of spaces, or the address again: the address alone.
        for name in [nil, "", "  ", "maya@lumen.example", "MAYA@lumen.example"] {
            let person = Words.Person(Address(name: name, email: "maya@lumen.example"), ownAddresses: [])
            #expect(person.name == nil, "\(String(describing: name))")
            #expect(person.spoken == "maya@lumen.example")
        }
        // A name with spaces around it, trimmed.
        #expect(Words.Person(Address(name: " Maya ", email: "maya@lumen.example"), ownAddresses: []).name == "Maya")
    }

    @Test func theInboxsOwnAddressIsYouWhateverItsCase() {
        let own = Words.Person(Address(name: "Studio", email: "Hello@Studio.example"), ownAddresses: [inbox.address])
        #expect(own.isYou)
        #expect(own.spoken == "Studio, Hello@Studio.example, you")
        #expect(!Words.Person(Address(email: "sam@studio.example"), ownAddresses: [inbox.address]).isYou)
        #expect(!Words.Person(Address(email: "hello@studio.example"), ownAddresses: []).isYou)
        #expect(!Words.Person(Address(email: "hello@studio.example"), ownAddresses: [" "]).isYou)
        #expect(Words.isOwn(" hello@studio.example ", among: ["HELLO@studio.example "]))
        #expect(!Words.isOwn("hello@studio.example.org", among: ["hello@studio.example"]))
        // Any of the person's inboxes; no aliases.
        #expect(Words.isOwn("me@home.example", among: ["hello@studio.example", "me@home.example"]))
        #expect(!Words.isOwn("hello+news@studio.example", among: ["hello@studio.example"]))
    }

    @Test func toCcAndBccMarkYouButFromOnlyWhenTheInboxSentIt() {
        let you = Address(name: "Studio", email: "hello@studio.example")
        let sam = Address(email: "sam@lumen.example")
        let received = message(to: [sam, you], cc: [you])
        let rows = Words.rows(for: received, inbox: inbox)
        #expect(rows.first { $0.field == .to }?.people.map(\.isYou) == [false, true])
        #expect(rows.first { $0.field == .cc }?.people.map(\.isYou) == [true])
        // Mail whose From only names the inbox's address isn't the person's (core's `outgoing`).
        let spoofed = Words.rows(for: message(from: you, to: [you]), inbox: inbox)
        #expect(spoofed.first { $0.field == .from }?.people.first?.isYou == false)
        let sent = Words.rows(for: message(from: you, to: [sam], outgoing: true), inbox: inbox)
        #expect(sent.first { $0.field == .from }?.people.first?.isYou == true)
        #expect(sent.first { $0.field == .to }?.people.first?.isYou == false)
    }

    @Test func anyOfThePersonsInboxesIsYou() {
        // Mail to Northwind that also went to the person's home address: both are theirs.
        let both = message(to: [Address(email: "hello@studio.example"), Address(email: "me@home.example")])
        let rows = Words.rows(for: both, inbox: inbox, ownAddresses: ["hello@studio.example", "me@home.example"])
        #expect(rows.first { $0.field == .to }?.people.map(\.isYou) == [true, true])
        // Given no list, the message's inbox's alone.
        #expect(Words.rows(for: both, inbox: inbox).first { $0.field == .to }?.people.map(\.isYou) == [true, false])
    }

    @Test func linesShowOnlyWhenTheyHaveSomethingToSay() {
        let sam = Address(email: "sam@lumen.example")
        #expect(Words.rows(for: message(to: [sam]), inbox: inbox).map(\.field) == [.from, .to, .date, .inbox])
        let full = message(to: [sam], cc: [sam], bcc: [sam], outgoing: true, listId: "weekly.lumen.example")
        #expect(Words.rows(for: full, inbox: inbox).map(\.field) == Words.Field.allCases)
        #expect(Words.rows(for: full, inbox: inbox).last?.words == "weekly.lumen.example")
        // Nobody on To (mail sent by Bcc), and a blank list id: neither line.
        #expect(Words.rows(for: message(listId: " "), inbox: inbox).map(\.field) == [.from, .date, .inbox])
        // Another inbox's, or none: no Inbox line, and nobody is "you".
        let elsewhere = message(to: [Address(email: "hello@studio.example")], inboxId: "inb_other")
        #expect(Words.rows(for: elsewhere, inbox: inbox).map(\.field) == [.from, .to, .date])
        #expect(Words.rows(for: elsewhere, inbox: inbox)[1].people.first?.isYou == false)
        #expect(Words.rows(for: message(to: [sam]), inbox: nil).map(\.field) == [.from, .to, .date])
    }

    @Test func everyAddressIsListedInItsOrder() {
        let people = (1...7).map { Address(name: "Person \($0)", email: "p\($0)@lumen.example") }
        let rows = Words.rows(for: message(to: people, cc: Array(people.reversed())), inbox: inbox)
        #expect(rows.first { $0.field == .to }?.people.map(\.email) == people.map(\.email))
        #expect(rows.first { $0.field == .cc }?.people.map(\.email) == people.reversed().map(\.email))
    }

    @Test func aLongLineShowsItsFirstFewThenAndNMore() {
        #expect(Words.fewShown == 3)
        // Up to one more than the few: everyone, as "and 1 more" would take a line too.
        for count in 0...4 {
            #expect(Words.split(count, all: false) == (count, 0), "\(count)")
        }
        #expect(Words.split(5, all: false) == (3, 2))
        #expect(Words.split(40, all: false) == (3, 37))
        // Opened: everyone.
        #expect(Words.split(40, all: true) == (40, 0))
        #expect(Words.split(2, all: true) == (2, 0))
        // Another few.
        #expect(Words.split(3, all: false, few: 1) == (1, 2))
        #expect(Words.split(2, all: false, few: 1) == (2, 0))
        #expect(Words.more(2) == "and 2 more")
        #expect(Words.more(37) == "and 37 more")
    }

    @Test func theDateIsWhereThePersonIs() throws {
        let gb = Locale(identifier: "en_GB")
        // 23:30 in London on Tuesday 24 November 2026 is already Wednesday in Berlin, still the afternoon in Los Angeles.
        let date = try #require(ISO8601DateFormatter().date(from: "2026-11-24T23:30:00Z"))
        let berlin = Words.date(date, locale: gb, timeZone: try #require(TimeZone(identifier: "Europe/Berlin")))
        #expect(berlin.contains("Wednesday") && berlin.contains("25 November 2026") && berlin.contains("0:30"))
        let angeles = Words.date(date, locale: gb, timeZone: try #require(TimeZone(identifier: "America/Los_Angeles")))
        #expect(angeles.contains("Tuesday") && angeles.contains("24 November 2026") && angeles.contains("15:30"))
        let rows = Words.rows(
            for: message(), inbox: inbox, locale: gb, timeZone: try #require(TimeZone(identifier: "Europe/Berlin")))
        #expect(
            rows.first { $0.field == .date }?.words
                == Words.date(
                    message().date, locale: gb, timeZone: try #require(TimeZone(identifier: "Europe/Berlin"))))
    }

    @Test func theInboxIsItsNameAndAddress() {
        #expect(Words.inboxWords(inbox) == "Studio · hello@studio.example")
        var bare = inbox
        bare.name = " "
        #expect(Words.inboxWords(bare) == "hello@studio.example")
        bare.name = "Hello@studio.example"
        #expect(Words.inboxWords(bare) == "hello@studio.example")
        #expect(Words.rows(for: message(), inbox: inbox).first { $0.field == .inbox }?.words == Words.inboxWords(inbox))
    }

    @Test func theSamplesContractMail() throws {
        let reply = try #require(sample.messages.first { $0.id == "msg_1b" })
        let inbox = sample.inboxes.first { $0.id == reply.inboxId }
        let rows = Words.rows(for: reply, inbox: inbox)
        #expect(rows.map(\.field) == [.from, .to, .date, .inbox])
        #expect(rows[0].people.first?.isYou == false)
        #expect(rows[1].people.map(\.isYou) == [true])
        #expect(rows[3].words == "Northwind Studio · hello@northwind.example")
    }

    @Test func theControlSaysWhetherTheDetailsShow() {
        #expect(DetailsToggle.state(true) == "Expanded")
        #expect(DetailsToggle.state(false) == "Collapsed")
        #expect(DetailsToggle.help(false) == "Show details")
        #expect(DetailsToggle.help(true) == "Hide details")
        #expect(DetailsToggle.hint(false) != DetailsToggle.hint(true))
    }
}
