import SwiftUI
import UsualMailKit

/// Settings' About tab, in sections: the wordmark and the owner's manifesto (onboarding's, `WelcomeStep.manifesto`);
/// Links, a row each (the website; the source code once the repository is public, `ProjectLinks.isPublished`);
/// Versions, a row each for this app and the server (its API's too), or that the sample has no server; the app's
/// Licence, and the Acknowledgements of what it ships from others (`Acknowledgements`), each row opening its full text
/// (`LicenceSheet`), offline.
struct AboutTab: View {
    @Environment(MailStore.self) private var store
    @Environment(\.windowSize) private var window
    /// The licence whose text shows.
    @State private var reading: Acknowledgement?

    var body: some View {
        SettingsView.page {
            SettingsView.group(nil) {
                VStack(alignment: .leading, spacing: 12) {
                    Text(verbatim: "Usual Mail")
                        .font(Theme.wordmark(22))
                        .foregroundStyle(Theme.ink)
                    Text(verbatim: WelcomeStep.manifesto)
                        .font(Theme.sans(SettingsType.body))
                        .lineSpacing(4)
                        .foregroundStyle(Theme.body)
                        .fixedSize(horizontal: false, vertical: true)
                        .textSelection(.enabled)
                }
                .padding(.vertical, 6)
            }
            SettingsView.group("Links") {
                ForEach(AboutWords.links(published: ProjectLinks.isPublished), id: \.url) { link in
                    Link(destination: link.url) {
                        LabeledContent {
                            Text(verbatim: link.shown)
                                .foregroundStyle(Theme.secondary)
                        } label: {
                            Text(verbatim: link.title)
                                .foregroundStyle(Theme.ink)
                        }
                    }
                    .pointer()
                }
            }
            SettingsView.group("Versions") {
                ForEach(versions, id: \.label) { line in
                    SettingsView.row(line.label, value: line.value)
                }
            }
            SettingsView.group("Licence", footer: [AboutWords.licence]) {
                licenceRow(Acknowledgements.own)
            }
            SettingsView.group("Acknowledgements", footer: [AboutWords.acknowledgements]) {
                ForEach(Acknowledgements.others) { licenceRow($0) }
            }
        }
        .animation(Motion.reveal, value: store.serverInfo)
        .task { await store.loadServerInfo() }
        .sheet(item: $reading) { entry in
            LicenceSheet(entry: entry) { reading = nil }
                .environment(\.windowSize, window)
                #if os(iOS)
                    .presentationDetents([.large])
                #endif
        }
    }

    /// A row with what it is at the left and its licence at the right, opening the licence's text.
    private func licenceRow(_ entry: Acknowledgement) -> some View {
        Button {
            reading = entry
        } label: {
            LabeledContent {
                Text(verbatim: entry.licence)
                    .foregroundStyle(Theme.secondary)
                    .multilineTextAlignment(.trailing)
            } label: {
                Text(verbatim: entry.name)
                    .foregroundStyle(Theme.ink)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .pointer()
        .accessibilityHint(AboutWords.opensText)
    }

    private var versions: [AboutWords.Line] {
        let info = Bundle.main.infoDictionary
        return AboutWords.versions(
            appVersion: info?["CFBundleShortVersionString"] as? String, build: info?["CFBundleVersion"] as? String,
            server: store.serverInfo, sample: store.isSample)
    }
}

/// The About tab's words.
enum AboutWords {
    /// Under the app's licence: what the AGPL's notices ask an app to say (it is free software under that licence,
    /// with no warranty; the row shows the licence). For the owner's review.
    static let licence =
        "Usual Mail is free software: you may share and change it under the GNU Affero General Public License, "
        + "version 3 only. It comes with no warranty."

    /// Under the acknowledgements.
    static let acknowledgements = "Usual Mail is built with these. Each keeps its own licence."

    /// What VoiceOver hears a licence's row does.
    static let opensText = "Shows the licence's full text."

    struct Link: Hashable {
        let title: String
        let url: URL
        /// The address as shown, without its scheme.
        var shown: String { url.absoluteString.replacingOccurrences(of: "https://", with: "") }
    }

    struct Line: Hashable {
        let label: String
        let value: String
    }

    /// The website, and the source code only once the repository is published.
    static func links(published: Bool) -> [Link] {
        var links = [Link(title: "Website", url: ProjectLinks.website)]
        if let source = ProjectLinks.sourceCode(published: published) {
            links.append(Link(title: "Source code", url: source))
        }
        return links
    }

    /// "App 0.1.0 (1)"; the server's version and its API's, "not heard from yet" before it answers; in the sample, that
    /// there is no server.
    static func versions(appVersion: String?, build: String?, server: ServerInfo?, sample: Bool) -> [Line] {
        let app: String =
            switch (appVersion, build) {
            case (let version?, let build?) where build != version: "\(version) (\(build))"
            case (let version?, _): version
            default: "Not known"
            }
        if sample {
            return [Line(label: "App", value: app), Line(label: "Server", value: Onboarding.Sample.noServerRow)]
        }
        guard let server else {
            return [Line(label: "App", value: app), Line(label: "Server", value: "Not heard from yet")]
        }
        return [
            Line(label: "App", value: app), Line(label: "Server", value: server.version),
            Line(label: "API", value: "Version \(server.apiVersion)"),
        ]
    }
}
