import CoreGraphics

/// The iPhone's system menus (the switcher's, a mail's More and snooze) draw an icon as a template, from its alpha
/// alone, so a drawing's colours are lost. A light fill under a dark stroke (the person's #D9D9D9 under #141B34) would
/// come out as solid as the stroke (seen 2026-11-28). So each pixel's alpha is first scaled by how much lighter it is
/// than the drawing's darkest colour: within `same` of it all of it, a colour `fade` lighter (in luminance, 0 to 1) or
/// more none, edges between them their share. A drawing in one colour, however light, keeps all of it: Screening's let in
/// and block are grey (#AEAEB2), and an absolute rule of darkness (`d3e1da5`) all but erased them in More (the review
/// of 0.1.9). Pure, so the Mac's tests run it over every icon.
enum MenuTemplate {
    /// The side of the box, in points, an icon of the iPhone's menus is drawn into (`Icon.menuSide`).
    static let side: CGFloat = 18
    /// How much lighter than the drawing's darkest a colour may be and still keep all its alpha: the stroke's own
    /// pixels vary a little as they are drawn.
    static let same = 0.05
    /// How much lighter than the drawing's darkest a colour may be before none of its alpha is kept.
    static let fade = 0.6
    /// The least alpha of a pixel whose colour counts towards the drawing's darkest: fainter edges' colours are less sure.
    static let sure: UInt8 = 128

    /// The luminance (0 to 1) of an unpremultiplied colour.
    static func luminance(red: UInt8, green: UInt8, blue: UInt8) -> Double {
        (0.2126 * Double(red) + 0.7152 * Double(green) + 0.0722 * Double(blue)) / 255
    }

    /// The alpha a pixel of luminance `lightness` and `alpha` keeps, in a drawing whose darkest colour is `darkest`.
    static func alpha(_ alpha: UInt8, lightness: Double, darkest: Double) -> UInt8 {
        let kept = min(1, max(0, 1 - (lightness - darkest - same) / (fade - same)))
        return UInt8((Double(alpha) * kept).rounded())
    }

    /// `pixels` (RGBA, 8 bits each, alpha premultiplied) as a template: black, each alpha scaled as above.
    static func apply(to pixels: inout [UInt8]) {
        func colour(at start: Int) -> (UInt8, UInt8, UInt8) {
            let alpha = Int(pixels[start + 3])
            let unpremultiplied = { (value: UInt8) in UInt8(min(255, Int(value) * 255 / alpha)) }
            return (
                unpremultiplied(pixels[start]), unpremultiplied(pixels[start + 1]), unpremultiplied(pixels[start + 2])
            )
        }
        var darkest = 1.0
        for start in stride(from: 0, to: pixels.count, by: 4) where pixels[start + 3] >= sure {
            let (red, green, blue) = colour(at: start)
            darkest = min(darkest, luminance(red: red, green: green, blue: blue))
        }
        for start in stride(from: 0, to: pixels.count, by: 4) {
            let alpha = pixels[start + 3]
            var kept: UInt8 = 0
            if alpha > 0 {
                let (red, green, blue) = colour(at: start)
                kept = Self.alpha(alpha, lightness: luminance(red: red, green: green, blue: blue), darkest: darkest)
            }
            pixels[start] = 0
            pixels[start + 1] = 0
            pixels[start + 2] = 0
            pixels[start + 3] = kept
        }
    }

    /// `image` as a template (`apply`), or nil when it can't be read.
    static func template(_ image: CGImage) -> CGImage? {
        let width = image.width
        let height = image.height
        var pixels = [UInt8](repeating: 0, count: width * height * 4)
        let space = CGColorSpaceCreateDeviceRGB()
        let info = CGImageAlphaInfo.premultipliedLast.rawValue
        let read = pixels.withUnsafeMutableBytes { buffer -> Bool in
            guard
                let context = CGContext(
                    data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
                    bytesPerRow: width * 4, space: space, bitmapInfo: info)
            else { return false }
            context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
            return true
        }
        guard read else { return nil }
        apply(to: &pixels)
        return pixels.withUnsafeMutableBytes { buffer in
            CGContext(
                data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
                space: space, bitmapInfo: info)?.makeImage()
        }
    }
}
