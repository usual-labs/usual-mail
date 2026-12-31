import SwiftUI
import UsualMailKit

/// The mails being written: on which store, and the composers that closed before the server had their words, which come
/// back with them. One for the app, as the Mac's composers are windows of their own beside the mail window.
@MainActor
@Observable
public final class ComposeDesk {
    public static let shared = ComposeDesk()

    /// The store mail is written on: the paired server's, or the sample's a person looks around in. Nil without either.
    public private(set) var store: MailStore?
    /// The mails being answered one by one, in the Mac's window for that (`AnswersWindow`).
    private(set) var session: ReplySession?
    @ObservationIgnored private var kept: [ComposeTarget: ComposeModel] = [:]
    /// What the person said aloud to answer a mail, until its composer opens.
    @ObservationIgnored private var said: [ComposeTarget: Said] = [:]
    /// Why this device doesn't listen to them, once it turned out not to: Reply then opens the composer at once.
    private(set) var cannotListen: ListeningProblem?

    init() {}

    /// The mail window shows `store` now. Composers of another one close.
    func take(_ store: MailStore) {
        guard self.store !== store else { return }
        self.store = store
        session = nil
        (kept, said) = ([:], [:])
    }

    /// The server is forgotten, or the sample left: nothing can be written.
    func clear() {
        store = nil
        session = nil
        (kept, said) = ([:], [:])
    }

    /// Goes through `items` one by one, unless that is under way already.
    func answer(_ items: [ReplySession.Item]) {
        guard let store, session?.item == nil else { return }
        session = ReplySession(items, store: store)
    }

    /// The composer for `target`: the one that closed unsaved, else a new one, with what was said for it. Nil with no
    /// store.
    func model(for target: ComposeTarget) -> ComposeModel? {
        guard let store else { return nil }
        let said = said.removeValue(forKey: target)
        guard let model = kept.removeValue(forKey: target) else {
            return ComposeModel(target, store: store, said: said)
        }
        if let said { model.say(said.words, writesOut: said.writesOut) }
        return model
    }

    /// Gives what the person said to the composer that is open for `target`, or keeps it for the one about to open.
    func say(_ said: Said, to target: ComposeTarget) {
        if store?.say(said, to: target) != true { self.said[target] = said }
    }

    /// Whether something is written or said for `target` that its composer is about to come up with.
    func holds(_ target: ComposeTarget) -> Bool { kept[target] != nil || said[target] != nil }

    /// Notes whether the device listens, from how listening goes. A Mac may have no microphone at all; an iPhone's is only
    /// ever busy.
    func learn(from phase: Speaking.Phase) {
        switch phase {
        case .listening: cannotListen = nil
        case .unable(.refused): cannotListen = .refused
        case .unable(.unsupported): cannotListen = .unsupported
        #if os(macOS)
            case .unable(.noMicrophone): cannotListen = .noMicrophone
        #endif
        default: break
        }
    }

    /// Its window or sheet is gone, however that happened: keeps what is written on the server. True when it couldn't,
    /// so the composer has to come back with it (`model(for:)`).
    func closed(_ model: ComposeModel) async -> Bool {
        // On its way out, it finishes without its window, and comes back only if it stayed, with the reason.
        let wasSending = model.phase == .sending
        while model.phase == .sending {
            guard (try? await Task.sleep(for: .milliseconds(100))) != nil else { return false }
        }
        guard model.phase == .writing else {
            // One that was still loading, or showed a planned mail, lets go of its draft.
            await model.close()
            return false
        }
        if !wasSending, await model.close() { return false }
        guard store === model.store else { return false }
        kept[model.target] = model
        return true
    }

    /// The same for a reply session. The answer that couldn't be kept, if any, comes back in a composer of its own.
    func closed(_ session: ReplySession) async -> ComposeTarget? {
        if self.session === session { self.session = nil }
        guard let model = await session.end(), await closed(model) else { return nil }
        return model.target
    }
}

/// A composer with its model, in a window or a sheet: opened for a target, saved when it goes, and shown again when it
/// couldn't be.
struct ComposeHost: View {
    let target: ComposeTarget
    /// Closes the window or the sheet.
    let close: () -> Void
    /// Opens one again.
    let reopen: @MainActor (ComposeTarget) -> Void
    @State private var model: ComposeModel?
    private var desk: ComposeDesk { .shared }

    var body: some View {
        ZStack {
            Theme.sheet
            if let model, desk.store === model.store {
                ComposeView(model: model, leave: close)
                    .environment(model.store)
            }
        }
        .task {
            guard model == nil else { return }
            model = desk.model(for: target)
            if model == nil { close() }
        }
        .onChange(of: model?.phase) { _, phase in
            // Its draft is open already: that composer comes to the front in this one's place.
            guard case .elsewhere(let other) = phase else { return }
            reopen(other)
            close()
        }
        .onChange(of: desk.store.map(ObjectIdentifier.init)) { _, store in
            // Another server, or none: what was being written belongs to the old one.
            if let model, store != ObjectIdentifier(model.store) { close() }
        }
        .onDisappear {
            guard let model else { return }
            let reopen = reopen
            Task {
                if await ComposeDesk.shared.closed(model) { reopen(model.target) }
            }
        }
    }
}

/// A reply session in its window or sheet: ended when that goes, and an answer that couldn't be saved then shown again in
/// a composer of its own.
struct SessionHost: View {
    let session: ReplySession
    /// Closes the window or the sheet.
    let close: () -> Void
    /// Opens a composer beside it.
    let compose: @MainActor (ComposeTarget) -> Void
    private var desk: ComposeDesk { .shared }

    var body: some View {
        ReplySessionView(session: session, leave: close)
            .environment(session.store)
            .environment(\.senderPictures, session.store.senderPictures)
            // A mail taken back, or one that didn't go out, shows here again when it is from here.
            .environment(
                \.compose,
                ComposeAction { target in
                    Task {
                        if await !session.take(target) { compose(target) }
                    }
                }
            )
            .onChange(of: desk.store.map(ObjectIdentifier.init)) { _, store in
                if store != ObjectIdentifier(session.store) { close() }
            }
            .onDisappear {
                let compose = compose
                Task {
                    if let target = await ComposeDesk.shared.closed(session) { compose(target) }
                }
            }
    }
}
