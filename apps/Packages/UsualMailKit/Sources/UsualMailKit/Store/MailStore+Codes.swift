import Foundation

extension MailStore {
    /// Asks the server for the newest one-time code (`GET /v1/codes/recent`). A server older than 0.1.6 has no such
    /// route, and any refusal shows no code and no problem; offline, the code shown stays until its own end. The code
    /// is never logged or put in an error's words.
    func loadRecentCode() async {
        guard !isSample else { return }
        let events = codeEvents
        let answer: (code: RecentCode?, now: Date?)
        do {
            answer = try await client.recentCode()
        } catch let error as APIError where error.isOffline {
            return
        } catch {
            answer = (nil, nil)
        }
        // A `code.changed` that came while this was asked is newer than the answer.
        guard codeEvents == events else { return }
        show(answer.code, serverNow: answer.now)
    }

    /// Shows `code` until its five minutes end, then nothing; nil, or one already over, at once. The end is moved by
    /// how far this device's clock is from the server's (`serverNow`, the server's time as it answered or sent it), so
    /// a clock minutes fast or slow still shows a code its five minutes.
    func show(_ code: RecentCode?, serverNow: Date?) {
        let now = clock()
        let end = code.map { $0.endsAt.addingTimeInterval(now.timeIntervalSince(serverNow ?? now)) }
        let shown = end.map { now < $0 } == true ? code : nil
        if recentCode != shown { recentCode = shown }
        recentCodeEnd = shown == nil ? nil : end
        codeEnd?.cancel()
        guard let shown, let end else { return }
        codeEnd = Task { [weak self] in
            try? await Task.sleep(for: .seconds(end.timeIntervalSince(now)))
            guard !Task.isCancelled, let self, self.recentCode == shown else { return }
            self.recentCode = nil
            self.recentCodeEnd = nil
        }
    }
}
