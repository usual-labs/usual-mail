import SwiftUI
import UsualMailKit

extension EnvironmentValues {
    /// What hears the person speak. Nothing does but in an app's own windows (`hearsSpeech`): a view a test shows never
    /// turns a microphone on.
    @Entry var speechListener: any SpeechListener = NoListener()
}

extension View {
    /// The device's microphone, for a window's root: an answer can be said in it and in its sheets.
    public func hearsSpeech() -> some View { environment(\.speechListener, DeviceListener()) }
}
