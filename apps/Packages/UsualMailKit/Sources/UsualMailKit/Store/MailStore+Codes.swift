import Foundation

extension MailStore {
    /// Asks the server for the newest one-time code and sign-in link (`GET /v1/codes/recent`). A server older than
    /// 0.1.6 has no such route, and any refusal shows no code and no problem; offline, the code shown stays until its own
    /// end. Neither is ever logged or put in an error's words.
    func loadRecentCode() async {
        guard !isSample else { return }
        let events = codeEvents
        let answer: (code: RecentCode?, link: RecentLink?, now: Date?)
        do {
            answer = try await client.recentCode()
        } catch let error as APIError where error.isOffline {
            return
        } catch {
            answer = (nil, nil, nil)
        }
        // A `code.changed` that came while this was asked is newer than the answer.
        guard codeEvents == events else { return }
        show(answer.code, link: answer.link, serverNow: answer.now)
    }

    /// Shows the newer of `code` and `link` (`RecentPill`: the code when they came at once, never a link this app
    /// wouldn't open) until its five minutes end, then nothing; neither, or one already over, at once. The other ends no
    /// later, being older. The end is moved by how far this device's clock is from the server's (`serverNow`, the
    /// server's time as it answered or sent it), so a clock minutes fast or slow still shows it its five minutes.
    func show(_ code: RecentCode?, link: RecentLink? = nil, serverNow: Date?) {
        let now = clock()
        let pill = RecentPill(code: code, link: link)
        let end = pill.map { $0.endsAt.addingTimeInterval(now.timeIntervalSince(serverNow ?? now)) }
        let shown = end.map { now < $0 } == true ? pill : nil
        var shownCode: RecentCode?
        var shownLink: RecentLink?
        switch shown {
        case .code(let code): shownCode = code
        case .link(let link): shownLink = link
        case nil: break
        }
        if recentCode != shownCode { recentCode = shownCode }
        if recentLink != shownLink { recentLink = shownLink }
        recentCodeEnd = shown == nil ? nil : end
        codeEnd?.cancel()
        guard let shown, let end else { return }
        codeEnd = Task { [weak self] in
            try? await Task.sleep(for: .seconds(end.timeIntervalSince(now)))
            guard !Task.isCancelled, let self, self.recentPill == shown else { return }
            self.recentCode = nil
            self.recentLink = nil
            self.recentCodeEnd = nil
        }
    }
}
