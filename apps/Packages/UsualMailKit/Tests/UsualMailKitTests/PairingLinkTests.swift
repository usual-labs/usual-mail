import Foundation
import Testing

@testable import UsualMailKit

/// Pairing links (`usualmail://pair?server=…&code=…`): what is read strictly, and what opening one does in each state.
struct PairingLinkTests {
    /// The link the dashboard makes for `server` and `code`, each value percent-encoded as `encodeURIComponent` does.
    private func link(server: String, code: String) -> URL {
        URL(string: "usualmail://pair?server=\(escaped(server))&code=\(escaped(code))")!
    }

    private func escaped(_ value: String) -> String {
        value.addingPercentEncoding(withAllowedCharacters: Self.unreserved)!
    }

    /// What `encodeURIComponent` leaves as it is: ASCII letters and digits and `-_.!~*'()`.
    private static let unreserved = CharacterSet(
        charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.!~*'()")

    private func read(_ text: String) -> PairingLink? {
        URL(string: text).flatMap(PairingLink.init)
    }

    @Test func theDashboardsLinksAreRead() throws {
        for server in [
            "https://mail.example.com", "http://192.168.1.20:8484", "http://127.0.0.1:8484",
            "https://mail.example.com/usual", "http://usual-box.tail1234.ts.net:8484",
        ] {
            let found = try #require(PairingLink(link(server: server, code: "ABCD-EFGH")))
            #expect(found.server == server)
            #expect(found.code == "ABCD-EFGH")
            #expect(found.address == (try ServerAddress(parsing: server)))
        }
        // The scheme and host in any case; a slash for a path; the items in either order.
        #expect(read("USUALMAIL://PAIR?server=https%3A%2F%2Fmail.example.com&code=ABCD-EFGH")?.code == "ABCD-EFGH")
        #expect(read("usualmail://pair/?server=https%3A%2F%2Fmail.example.com&code=ABCD-EFGH") != nil)
        #expect(
            read("usualmail://pair?code=ABCD-EFGH&server=https%3A%2F%2Fmail.example.com")?.server
                == "https://mail.example.com")
    }

    @Test func codesAreTakenAsThePairingStepTakesThem() throws {
        // Trimmed, otherwise as written: the server reads any case, spaces and dashes (and O for 0, I or L for 1).
        let lower = try #require(PairingLink(link(server: "https://mail.example.com", code: "abcd-efgh")))
        #expect(lower.code == "abcd-efgh")
        let spaced = try #require(PairingLink(link(server: "https://mail.example.com", code: "  ABCD EFGH \n")))
        #expect(spaced.code == "ABCD EFGH")
        let plain = try #require(PairingLink(link(server: "https://mail.example.com", code: "abcdefgh")))
        #expect(plain.code == "abcdefgh")
        // An address is trimmed too, as one typed is.
        let padded = try #require(PairingLink(link(server: " https://mail.example.com ", code: "ABCD-EFGH")))
        #expect(padded.server == "https://mail.example.com")
    }

    @Test func otherSchemesAndHostsAreNotPairingLinks() {
        let items = "server=https%3A%2F%2Fmail.example.com&code=ABCD-EFGH"
        for text in [
            "https://pair?\(items)", "usualmailx://pair?\(items)", "usual-mail://pair?\(items)",
            "usualmail://pairing?\(items)", "usualmail://evil.example/pair?\(items)", "usualmail://pair/more?\(items)",
            "usualmail:///pair?\(items)", "usualmail:pair?\(items)", "usualmail://user@pair?\(items)",
            "usualmail://pair:8484?\(items)", "usualmail://pair?\(items)#here", "usualmail://open?\(items)",
        ] {
            #expect(read(text) == nil, "\(text)")
        }
    }

    @Test func bothItemsOnceAndNothingElse() {
        let server = "server=https%3A%2F%2Fmail.example.com"
        for text in [
            "usualmail://pair", "usualmail://pair?", "usualmail://pair?\(server)", "usualmail://pair?code=ABCD-EFGH",
            "usualmail://pair?\(server)&code=ABCD-EFGH&code=WXYZ-2345",
            "usualmail://pair?\(server)&\(server)&code=ABCD-EFGH",
            "usualmail://pair?\(server)&code=ABCD-EFGH&name=Mac", "usualmail://pair?\(server)&code=ABCD-EFGH&",
            "usualmail://pair?\(server)&code=", "usualmail://pair?\(server)&code", "usualmail://pair?server=&code=ABCD",
            "usualmail://pair?\(server)&code=%20%20", "usualmail://pair?Server=https%3A%2F%2Fmail.example.com&code=AB",
        ] {
            #expect(read(text) == nil, "\(text)")
        }
    }

    @Test func onlyWebAddressesTheAppWouldConnectTo() {
        for server in [
            "javascript:alert(1)", "javascript://mail.example.com/%0Aalert(1)", "file:///etc/passwd",
            "ftp://mail.example.com", "mail.example.com", "192.168.1.20:8484",
            // Plain http to the internet, which the app never sends a token over.
            "http://mail.example.com",
            // Not one address: a user, a query, a fragment, a space.
            "https://someone@mail.example.com", "https://mail.example.com?x=1", "https://mail.example.com#top",
            "https://mail example.com", "https://",
        ] {
            #expect(PairingLink(link(server: server, code: "ABCD-EFGH")) == nil, "\(server)")
        }
    }

    @Test func codesWithOtherCharactersAreRefused() {
        for code in ["ABCD_EFGH", "ABCD/EFGH", "<b>ABCD</b>", "ABCD\u{202E}EFGH", "ÄBCD-EFGH", "ABCD\nEFGH", "🔑"] {
            #expect(PairingLink(link(server: "https://mail.example.com", code: code)) == nil, "\(code)")
        }
    }

    @Test func overlongValuesAreRefused() {
        let longCode = String(repeating: "A", count: PairingLink.longestCode + 1)
        #expect(PairingLink(link(server: "https://mail.example.com", code: longCode)) == nil)
        let longestCode = String(repeating: "A", count: PairingLink.longestCode)
        #expect(PairingLink(link(server: "https://mail.example.com", code: longestCode)) != nil)
        let host = String(repeating: "a", count: PairingLink.longestServer) + ".example.com"
        #expect(PairingLink(link(server: "https://\(host)", code: "ABCD-EFGH")) == nil)
        let path = String(repeating: "p", count: PairingLink.longestLink)
        #expect(PairingLink(link(server: "https://mail.example.com/\(path)", code: "ABCD-EFGH")) == nil)
    }

    @Test func printingALinkNeverShowsItsCode() throws {
        let found = try #require(PairingLink(link(server: "https://mail.example.com", code: "ABCD-EFGH")))
        #expect(!String(describing: found).contains("ABCD"))
        #expect(!String(reflecting: found).contains("ABCD"))
        #expect(String(describing: found) == "Pairing link for mail.example.com")
    }

    // MARK: What opening one does

    @Test func notPairedFillsTheStep() throws {
        let url = link(server: "https://mail.example.com", code: "ABCD-EFGH")
        let found = try #require(PairingLink(url))
        #expect(PairingLink.outcome(of: url, pairedWith: nil, inSample: false) == .fill(found))
    }

    @Test func inTheSampleItLeavesItForTheStep() throws {
        let url = link(server: "http://192.168.1.20:8484", code: "ABCD-EFGH")
        let found = try #require(PairingLink(url))
        #expect(PairingLink.outcome(of: url, pairedWith: nil, inSample: true) == .leaveSample(found))
    }

    @Test func pairedWithThatServerOnlySaysSo() throws {
        let paired = try ServerAddress(parsing: "mail.example.com")
        for server in [
            "https://mail.example.com", "HTTPS://Mail.Example.COM", "https://mail.example.com:443",
            "https://mail.example.com/",
        ] {
            let url = link(server: server, code: "ABCD-EFGH")
            #expect(PairingLink.outcome(of: url, pairedWith: paired, inSample: false) == .alreadyConnected(paired))
        }
        // A paired device never shows the sample: pairing decides first.
        let url = link(server: "https://mail.example.com", code: "ABCD-EFGH")
        #expect(PairingLink.outcome(of: url, pairedWith: paired, inSample: true) == .alreadyConnected(paired))
    }

    @Test func pairedWithAnotherServerAsksFirst() throws {
        let paired = try ServerAddress(parsing: "https://mail.example.com")
        for server in [
            "https://other.example.com", "http://192.168.1.20:8484", "https://mail.example.com:8443",
            "https://mail.example.com/usual", "http://127.0.0.1:8484",
        ] {
            let url = link(server: server, code: "ABCD-EFGH")
            let found = try #require(PairingLink(url))
            #expect(
                PairingLink.outcome(of: url, pairedWith: paired, inSample: false) == .askToSwitch(found, from: paired))
        }
        // Plain http on the same host and port is another server.
        let local = try ServerAddress(parsing: "http://192.168.1.20:8484")
        let secure = link(server: "https://192.168.1.20:8484", code: "ABCD-EFGH")
        #expect(PairingLink.outcome(of: secure, pairedWith: local, inSample: false) != .alreadyConnected(local))
    }

    @Test func aLinkThatIsntOneIsRefusedWherever() throws {
        let paired = try ServerAddress(parsing: "mail.example.com")
        let bad = URL(string: "usualmail://pair?server=javascript%3Aalert(1)&code=ABCD-EFGH")!
        #expect(PairingLink.outcome(of: bad, pairedWith: nil, inSample: false) == .refused)
        #expect(PairingLink.outcome(of: bad, pairedWith: nil, inSample: true) == .refused)
        #expect(PairingLink.outcome(of: bad, pairedWith: paired, inSample: false) == .refused)
        #expect(
            PairingLink.outcome(of: URL(string: "https://mail.example.com")!, pairedWith: nil, inSample: false)
                == .refused)
    }
}
