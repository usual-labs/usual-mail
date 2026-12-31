import SwiftUI
import UsualMailDesign
import UsualMailKit

/// Over a mail that waits for its time: when that is, and the way to change it.
struct PlannedNote: View {
    let date: Date
    let now: Date
    let edit: () -> Void

    var body: some View {
        LineOrStack(spacing: 8) {
            HStack(spacing: 8) {
                Icon.sendLater.view()
                Text(verbatim: "Goes out \(SendWords.day(date, now: now)).")
                    .sans(ComposeType.field)
                    .foregroundStyle(Theme.ink)
            }
            LineSpacer(minLength: 8)
            Button(action: edit) { PaperButtonLabel(title: "Change it") }
                .buttonStyle(PlainControlStyle())
        }
        .padding(.leading, 12)
        .padding(6)
        .paper(in: RoundedRectangle(cornerRadius: 16))
        .padding(.top, 12)
    }
}

/// Over a mail that didn't go out, or became a draft of its own: why.
struct ComposeNote: View {
    let words: String

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Icon.alert.view(tint: UsualColor.danger)
                .alignmentGuide(.firstTextBaseline) { $0[.bottom] - 3 }
            Text(verbatim: words)
                .sans(ComposeType.field)
                .foregroundStyle(Theme.ink)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .padding(12)
        .background(UsualColor.danger.opacity(0.08), in: RoundedRectangle(cornerRadius: 16))
        .padding(.top, 12)
    }
}
