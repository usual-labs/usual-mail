import Foundation

extension MailStore {
    /// Asks the server for the newest one-time code (`GET /v1/codes/recent`). A server older than 0.1.6 has no such
    /// route, and any refusal shows no code and no problem; offline, the code shown stays until its own end. The code
    /// is never logged or put in an error's words.
    func loadRecentCode() async {
        guard !isSample else { return }
        let events = codeEvents
        let code: RecentCode?
        do {
            code = try await client.recentCode()
        } catch let error as APIError where error.isOffline {
            return
        } catch {
            code = nil
        }
        // A `code.changed` that came while this was asked is newer than the answer.
        guard codeEvents == events else { return }
        show(code)
    }

    /// Shows `code` until its five minutes end (`RecentCode.endsAt`), then nothing; nil, or one already over, at once.
    func show(_ code: RecentCode?) {
        let shown = code.flatMap { $0.isShown(at: clock()) ? $0 : nil }
        if recentCode != shown { recentCode = shown }
        codeEnd?.cancel()
        guard let shown else { return }
        let wait = shown.endsAt.timeIntervalSince(clock())
        codeEnd = Task { [weak self] in
            try? await Task.sleep(for: .seconds(wait))
            guard !Task.isCancelled, let self, self.recentCode == shown else { return }
            self.recentCode = nil
        }
    }
}
