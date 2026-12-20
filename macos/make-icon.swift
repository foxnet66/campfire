// swift macos/make-icon.swift path/to/AppIcon.iconset
import Foundation
import CoreGraphics
import ImageIO

guard CommandLine.arguments.count == 2 else {
    fatalError("Expected an output .iconset directory")
}
let output = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)

let space = CGColorSpace(name: CGColorSpace.sRGB)!
func bitmap(_ size: Int) -> CGContext {
    CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
              space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
}
func color(_ rgb: Int, _ alpha: CGFloat = 1) -> CGColor {
    let channels = [16, 8, 0].map { CGFloat((rgb >> $0) & 255) / 255 }
    return CGColor(colorSpace: space, components: channels + [alpha])!
}
func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }
func polygon(_ vertices: CGFloat...) -> CGMutablePath {
    let path = CGMutablePath()
    path.addLines(between: stride(from: 0, to: vertices.count, by: 2).map {
        point(vertices[$0], vertices[$0+1])
    })
    return path
}
extension CGMutablePath {
    func curve(_ x1: CGFloat, _ y1: CGFloat, _ x2: CGFloat, _ y2: CGFloat, _ x: CGFloat, _ y: CGFloat) {
        addCurve(to: point(x, y), control1: point(x1, y1), control2: point(x2, y2))
    }
}

// Work top-to-bottom in a 1024-point grid, then downsample for the Finder and Dock.
let g = bitmap(2048)
g.translateBy(x: 0, y: 2048)
g.scaleBy(x: 2, y: -2)
func fill(_ shape: CGPath, _ rgb: Int, _ alpha: CGFloat = 1) {
    g.setFillColor(color(rgb, alpha))
    g.addPath(shape)
    g.fillPath()
}
func shade(_ shape: CGPath, _ from: CGFloat, _ to: CGFloat, _ stops: Int...) {
    g.saveGState()
    g.addPath(shape)
    g.clip()
    let gradient = CGGradient(colorsSpace: space, colors: stops.map { color($0) } as CFArray, locations: nil)!
    g.drawLinearGradient(gradient, start: point(0, from), end: point(0, to),
                         options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
    g.restoreGState()
}
func glow(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ rgb: Int, _ alpha: CGFloat) {
    g.saveGState()
    g.translateBy(x: x, y: y)
    g.scaleBy(x: w, y: h)
    let colors = [color(rgb, alpha), color(rgb, alpha * 0.38), color(rgb, 0)]
    let gradient = CGGradient(colorsSpace: space, colors: colors as CFArray, locations: nil)!
    g.drawRadialGradient(gradient, startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: 1, options: [])
    g.restoreGState()
}
func disc(_ x: CGFloat, _ y: CGFloat, _ radius: CGFloat, _ rgb: Int) {
    g.setFillColor(color(rgb))
    g.fillEllipse(in: CGRect(x: x-radius, y: y-radius, width: 2*radius, height: 2*radius))
}

let tile = polygon(378, 100, 646, 100)
tile.curve(851,100, 924,173, 924,378)
tile.addLine(to: point(924,646))
tile.curve(924,851, 851,924, 646,924)
tile.addLine(to: point(378,924))
tile.curve(173,924, 100,851, 100,646)
tile.addLine(to: point(100,378))
tile.curve(100,173, 173,100, 378,100)
tile.closeSubpath()
g.saveGState()
g.setShadow(offset: CGSize(width: 0, height: -20), blur: 28, color: color(0x030515, 0.46))
fill(tile, 0x12142a)
g.restoreGState()
g.addPath(tile)
g.clip()
shade(tile, 100, 585, 0x111433, 0x204779, 0x4ac7c9)
glow(631, 469, 470, 286, 0x6be8da, 0.65)

for (x,y,r): (CGFloat,CGFloat,CGFloat) in [
    (208,219,3),(264,288,5),(332,175,4),(435,301,3),(557,157,3),
    (635,273,4),(718,195,3),(801,264,5),(859,303,2),(148,373,3)
] {
    disc(x, y, r, 0xbeebff)
}
let star = polygon(738,243, 743,263, 760,268, 743,273, 738,293, 733,273, 716,268, 733,263)
fill(star, 0xcafcff)
glow(738, 268, 60, 60, 0xbfefff, 0.36)

// Snow faces, then two depths of spruce silhouettes.
shade(polygon(90,410, 165,351, 227,406, 300,321, 502,521, 635,462, 762,333,
              848,416, 892,371, 940,411, 940,720, 90,720), 320, 622, 0x296594, 0x15365a)
fill(polygon(227,406, 300,321, 287,379, 254,392, 215,435, 165,351), 0x60afbf)
fill(polygon(663,434, 762,333, 746,395, 723,398, 700,426, 705,405), 0x77c5ce)
fill(polygon(762,333, 848,416, 892,371, 881,406, 846,455, 803,392, 795,397), 0x438caa)
func spruce(_ x: CGFloat, _ y: CGFloat, _ h: CGFloat, _ rgb: Int) {
    g.saveGState()
    g.translateBy(x: x, y: y)
    g.scaleBy(x: h/100, y: h/100)
    fill(polygon(0,0, 12,40, 7,38, 20,67, 12,64, 28,100, -28,100,
                 -12,64, -20,67, -7,38, -12,40), rgb)
    g.restoreGState()
}
for (x,y): (CGFloat,CGFloat) in [(132,413),(192,467),(281,433),(325,485),(707,472),(755,432),(834,484),(890,418)] {
    spruce(x, y, 694-y, 0x153353)
}
for (x,y): (CGFloat,CGFloat) in [(101,462),(208,378),(275,511),(732,524),(821,412),(904,493)] {
    spruce(x, y, 746-y, 0x091b36)
}
let ground = polygon(92,622)
ground.curve(373,714, 628,718, 932,611)
ground.addLine(to: point(932,955))
ground.addLine(to: point(92,955))
shade(ground, 642, 905, 0x091b36, 0x0a1027)
glow(510, 723, 390, 168, 0xed4a24, 0.60)
glow(510, 552, 334, 354, 0xff6321, 0.83)

// Two charred logs with warm rims and rings in the exposed end grain.
func log(_ angle: CGFloat, _ y: CGFloat) {
    g.saveGState()
    g.translateBy(x: 512, y: y)
    g.rotate(by: angle)
    let bark = CGPath(roundedRect: CGRect(x: -225, y: -42, width: 450, height: 84),
                      cornerWidth: 42, cornerHeight: 42, transform: nil)
    shade(bark, -42, 40, 0xff9040, 0x843025, 0x341832, 0x180f25)
    fill(polygon(-158,-15, -82,-18, 12,-9, -87,-11), 0xffaf50, 0.54)
    fill(polygon(33,4, 148,-3, 164,1), 0x210f21)
    let x: CGFloat = angle > 0 ? 183 : -183
    disc(x, 0, 43, 0x211127)
    disc(x, -2, 36, 0xf59647)
    disc(x, -1, 28, 0x843125)
    disc(x, -1, 19, 0xdb6738)
    disc(x, 0, 10, 0x8d3027)
    g.restoreGState()
}
log(0.255, 723)
log(-0.255, 739)

let fire = polygon(500,208)
fire.curve(501,337, 365,351, 385,501)
fire.curve(356,486, 334,455, 329,433)
fire.curve(235,625, 390,718, 511,711)
fire.curve(666,712, 797,574, 655,358)
fire.curve(659,408, 638,450, 611,460)
fire.curve(638,351, 574,255, 500,208)
shade(fire, 227, 707, 0xffce43, 0xff8624, 0xff5326, 0xce2326)
let gold = polygon(518,351)
gold.curve(508,454, 374,492, 453,597)
gold.curve(424,592, 390,566, 380,539)
gold.curve(363,660, 471,700, 518,699)
gold.curve(620,697, 677,615, 634,502)
gold.curve(624,543, 598,561, 576,566)
gold.curve(607,472, 560,411, 518,351)
shade(gold, 351, 701, 0xfff8a0, 0xffdd46, 0xff9522)
let core = polygon(523,514)
core.curve(521,575, 452,588, 463,647)
core.curve(472,706, 563,706, 580,641)
core.curve(591,595, 554,558, 523,514)
shade(core, 514, 690, 0xfff3aa, 0xfffede)
glow(521, 674, 126, 73, 0xffdf6d, 0.44)

for (x,y,r): (CGFloat,CGFloat,CGFloat) in [(390,255,10),(351,220,6),(666,314,8),(629,217,12),(590,180,4),(318,390,6)] {
    glow(x, y, r*3, r*4, 0xff742e, 0.42)
    fill(polygon(x-r*0.75,y, x+r*0.48,y-r*1.65, x+r*0.75,y, x-r*0.48,y+r*1.65), 0xffbc51)
}
g.setStrokeColor(color(0xc0ebff, 0.22))
g.setLineWidth(5)
g.addPath(tile)
g.strokePath()

let master = g.makeImage()!
for points in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let size = points * scale
        let suffix = scale == 1 ? "" : "@2x"
        let file = output.appendingPathComponent("icon_\(points)x\(points)\(suffix).png")
        let target = bitmap(size)
        target.interpolationQuality = .high
        target.draw(master, in: CGRect(x: 0, y: 0, width: size, height: size))
        let image = CGImageDestinationCreateWithURL(file as CFURL, "public.png" as CFString, 1, nil)!
        CGImageDestinationAddImage(image, target.makeImage()!, nil)
        guard CGImageDestinationFinalize(image) else { fatalError("Cannot write \(file.path)") }
    }
}
