import AppKit
import Testing

@testable import UsualMailUI

/// The iPhone's system menus draw their icons as templates, from alpha alone (`MenuTemplate`): the person icon's grey
/// fill must go, an outline like the others' (the screenshot pass of 2026-11-28: it drew solid black), and every icon's
/// stroke must stay, whatever its colour (the review of 0.1.9: let in and block, grey, all but vanished from More).
struct MenuIconTests {
    @Test func theDarkestStaysAndAMuchLighterFillGoes() {
        // The icons' stroke (#141B34) in a drawing whose darkest it is: whole.
        let stroke = MenuTemplate.luminance(red: 0x14, green: 0x1B, blue: 0x34)
        #expect(MenuTemplate.alpha(255, lightness: stroke, darkest: stroke) == 255)
        // The person's fill (#D9D9D9) under that stroke: gone.
        let fill = MenuTemplate.luminance(red: 0xD9, green: 0xD9, blue: 0xD9)
        #expect(MenuTemplate.alpha(255, lightness: fill, darkest: stroke) == 0)
        // An edge half covered by the stroke keeps half.
        #expect(MenuTemplate.alpha(128, lightness: stroke, darkest: stroke) == 128)
        // A grey drawing (#AEAEB2, Screening's let in and block) is its own darkest: whole.
        let grey = MenuTemplate.luminance(red: 0xAE, green: 0xAE, blue: 0xB2)
        #expect(MenuTemplate.alpha(255, lightness: grey, darkest: grey) == 255)
        #expect(MenuTemplate.alpha(0, lightness: 0, darkest: 0) == 0)
    }

    @Test func everyIconKeepsItsStrokeInAMenu() throws {
        for icon in Icon.allCases {
            let before = try Self.pixels(of: icon)
            let after = try Self.template(before)
            // Its stroke: the pixels as dark as its darkest colour, nearly opaque. Each keeps nearly all its alpha.
            let darkest = Self.darkest(before)
            var stroke = 0
            for start in stride(from: 0, to: before.count, by: 4) where before[start + 3] >= 200 {
                guard Self.lightness(before, at: start) <= darkest + 0.05 else { continue }
                stroke += 1
                #expect(
                    after[start + 3] >= before[start + 3] - 10, "\(icon): a stroke pixel lost its alpha")
            }
            #expect(stroke > 20, "\(icon) draws too little stroke to check")
        }
    }

    @Test func thePersonsFillGoes() throws {
        let before = try Self.pixels(of: .person)
        let after = try Self.template(before)
        let darkest = Self.darkest(before)
        var fill = 0
        for start in stride(from: 0, to: before.count, by: 4) where before[start + 3] >= 200 {
            guard Self.lightness(before, at: start) >= darkest + MenuTemplate.fade else { continue }
            fill += 1
            #expect(after[start + 3] == 0)
        }
        #expect(fill > 20, "the person icon has no light fill to take out")
    }

    // MARK: Drawing

    /// The side the menu draws an icon at on a 3× iPhone, in pixels.
    static let side = Int(MenuTemplate.side) * 3

    /// `icon` drawn as the menu draws it, into a `side` square: RGBA, alpha premultiplied.
    static func pixels(of icon: Icon) throws -> [UInt8] {
        let drawing = try #require(icon.catalog.image(forResource: icon.rawValue), "\(icon) has no drawing")
        var pixels = [UInt8](repeating: 0, count: side * side * 4)
        try pixels.withUnsafeMutableBytes { buffer in
            let context = try #require(
                CGContext(
                    data: buffer.baseAddress, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4,
                    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
            NSGraphicsContext.saveGraphicsState()
            NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: false)
            drawing.draw(in: NSRect(x: 0, y: 0, width: side, height: side))
            NSGraphicsContext.restoreGraphicsState()
        }
        return pixels
    }

    /// `pixels` as an image through the menu's template (`MenuTemplate.template`, as the iPhone's `menuImage`), read
    /// back.
    static func template(_ pixels: [UInt8]) throws -> [UInt8] {
        let space = CGColorSpaceCreateDeviceRGB()
        let info = CGImageAlphaInfo.premultipliedLast.rawValue
        var source = pixels
        let image = try source.withUnsafeMutableBytes { buffer in
            try #require(
                CGContext(
                    data: buffer.baseAddress, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4,
                    space: space, bitmapInfo: info)?.makeImage())
        }
        let template = try #require(MenuTemplate.template(image))
        var read = [UInt8](repeating: 0, count: side * side * 4)
        try read.withUnsafeMutableBytes { buffer in
            let context = try #require(
                CGContext(
                    data: buffer.baseAddress, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4,
                    space: space, bitmapInfo: info))
            context.draw(template, in: CGRect(x: 0, y: 0, width: side, height: side))
        }
        return read
    }

    static func lightness(_ pixels: [UInt8], at start: Int) -> Double {
        let alpha = Int(pixels[start + 3])
        let colour = { (value: UInt8) in UInt8(min(255, Int(value) * 255 / alpha)) }
        return MenuTemplate.luminance(
            red: colour(pixels[start]), green: colour(pixels[start + 1]), blue: colour(pixels[start + 2]))
    }

    static func darkest(_ pixels: [UInt8]) -> Double {
        stride(from: 0, to: pixels.count, by: 4).filter { pixels[$0 + 3] >= MenuTemplate.sure }
            .map { lightness(pixels, at: $0) }.min() ?? 1
    }
}
