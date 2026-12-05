import Foundation

extension MailStore {
    /// Whether this server has Tasks (docs/contract.md, "Tasks"): it says so (`ServerInfo.tasks`), or its counts count
    /// tasks, which the copy keeps, so the Tasks tab shows offline too and doesn't wait for the server's info. An older
    /// server has neither: the apps show Updates alone there.
    public var hasTasks: Bool {
        serverInfo?.tasks == true || counts?.all.tasks != nil
    }
}
