import Foundation

/// Whether the copy may be behind the server (`mayBeBehind`), and what brings it level: a refresh started after it fell
/// behind that fetched and loaded its lists while the event stream was up (`runRefresh`). Here: falling behind,
/// reconnecting the stream, and trying a failed refresh again while behind (the review of 0.1.9).
extension MailStore {
    /// How long `catchUp` waits before each try: 2, 5, 15 and 30 seconds, then every 60.
    static let catchUpDelays: [Duration] = [.seconds(2), .seconds(5), .seconds(15), .seconds(30), .seconds(60)]

    /// The copy may have fallen behind the server (the app went to the background, or was away a long time): the
    /// Feed holds its marks until a refresh started after this has loaded its lists with the stream up
    /// (`mayBeBehind`). Nothing for the sample, which has no server to be behind and nothing that would bring it level.
    public func markBehind() {
        guard !isSample else { return }
        mayBeBehind = true
        behindMark = fetchesStarted
    }

    /// The connection may have died without a word (the app back in front, the Mac waking): the copy may be behind, and
    /// the event stream drops what it has and connects again at once (`EventStream.restart()`); the refresh its
    /// connecting starts brings the copy level, and until it has connected no refresh does. Without a stream, only
    /// behind.
    public func reconnect() {
        markBehind()
        guard let events else { return }
        streamUp = false
        catchUpTask?.cancel()
        events.restart()
    }

    /// After each refresh: while the copy may be behind and the last fetch failed with the event stream up (the Mac's
    /// return answered 502, or timed out, over a stream still connected), nothing else would refresh until the stream
    /// drops, the app goes away and comes back, or the person pulls. So a refresh is tried again after the next of
    /// `catchUpDelays`, until one works. Not while the stream is down (its connecting refreshes), nor without one.
    func catchUp() {
        catchUpTask?.cancel()
        catchUpTask = nil
        guard events != nil, streamUp, mayBeBehind, lastFetchFailed else {
            catchUpTries = 0
            return
        }
        let delay = Self.catchUpDelays[min(catchUpTries, Self.catchUpDelays.count - 1)]
        catchUpTries += 1
        let sleep = catchUpSleep
        catchUpTask = Task { [weak self] in
            guard (try? await sleep(delay)) != nil, !Task.isCancelled else { return }
            await self?.refresh()
        }
    }
}
