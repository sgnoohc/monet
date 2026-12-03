// Draws the app icon: swiftc make_icon.swift -o /tmp/mk && /tmp/mk icon-1024.png,
// then iconutil turns an iconset of it into scansplit.icns.
import AppKit
let S: CGFloat = 1024
let ctx = CGContext(data: nil, width: Int(S), height: Int(S), bitsPerComponent: 8, bytesPerRow: 0,
                    space: CGColorSpace(name: CGColorSpace.sRGB)!,
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
func c(_ r: CGFloat,_ g: CGFloat,_ b: CGFloat,_ a: CGFloat = 1) -> CGColor { CGColor(srgbRed: r/255, green: g/255, blue: b/255, alpha: a) }
// flip to top-left origin
ctx.translateBy(x: 0, y: S); ctx.scaleBy(x: 1, y: -1)

// background squircle (macOS icon grid: 824 inside 1024)
let bg = CGRect(x: 100, y: 100, width: 824, height: 824)
ctx.saveGState()
ctx.setShadow(offset: CGSize(width: 0, height: -10), blur: 24, color: c(0,0,0,0.25))
ctx.addPath(CGPath(roundedRect: bg, cornerWidth: 185, cornerHeight: 185, transform: nil))
ctx.setFillColor(c(245,244,240)); ctx.fillPath()
ctx.restoreGState()

let blue = c(30,95,168), line = c(214,214,210), edge = c(200,200,196)

func sheet(_ cx: CGFloat, _ cy: CGFloat, _ angle: CGFloat, name: Bool, shade: CGFloat) {
    let w: CGFloat = 330, h: CGFloat = 430
    ctx.saveGState()
    ctx.translateBy(x: cx, y: cy); ctx.rotate(by: angle * .pi / 180)
    let r = CGRect(x: -w/2, y: -h/2, width: w, height: h)
    ctx.setShadow(offset: CGSize(width: 0, height: -8), blur: 18, color: c(0,0,0,0.18))
    ctx.addPath(CGPath(roundedRect: r, cornerWidth: 16, cornerHeight: 16, transform: nil))
    ctx.setFillColor(c(255*shade,255*shade,255*shade)); ctx.fillPath()
    ctx.setShadow(offset: .zero, blur: 0, color: nil)
    ctx.addPath(CGPath(roundedRect: r, cornerWidth: 16, cornerHeight: 16, transform: nil))
    ctx.setStrokeColor(edge); ctx.setLineWidth(3); ctx.strokePath()
    if name {
        // name box with a handwritten scribble
        let nb = CGRect(x: -w/2 + 120, y: -h/2 + 34, width: 180, height: 62)
        ctx.addPath(CGPath(roundedRect: nb, cornerWidth: 10, cornerHeight: 10, transform: nil))
        ctx.setFillColor(c(30,95,168,0.14)); ctx.fillPath()
        ctx.addPath(CGPath(roundedRect: nb, cornerWidth: 10, cornerHeight: 10, transform: nil))
        ctx.setStrokeColor(blue); ctx.setLineWidth(6); ctx.strokePath()
        let p = CGMutablePath()
        let x0 = nb.minX + 22, y0 = nb.midY + 6
        p.move(to: CGPoint(x: x0, y: y0))
        p.addCurve(to: CGPoint(x: x0+40, y: y0-4), control1: CGPoint(x: x0+8, y: y0-34), control2: CGPoint(x: x0+26, y: y0+22))
        p.addCurve(to: CGPoint(x: x0+82, y: y0), control1: CGPoint(x: x0+52, y: y0-30), control2: CGPoint(x: x0+64, y: y0+20))
        p.addCurve(to: CGPoint(x: x0+136, y: y0-6), control1: CGPoint(x: x0+98, y: y0-26), control2: CGPoint(x: x0+116, y: y0+18))
        ctx.addPath(p); ctx.setStrokeColor(c(40,40,48)); ctx.setLineWidth(7); ctx.setLineCap(.round); ctx.strokePath()
        // label stub left of the box
        ctx.setFillColor(line); ctx.fill(CGRect(x: -w/2 + 34, y: nb.midY - 6, width: 66, height: 12))
    }
    // text lines
    ctx.setFillColor(line)
    for i in 0..<6 {
        let y = -h/2 + 140 + CGFloat(i) * 44
        let len: CGFloat = i % 3 == 2 ? 170 : 262
        ctx.addPath(CGPath(roundedRect: CGRect(x: -w/2 + 34, y: y, width: len, height: 13), cornerWidth: 6.5, cornerHeight: 6.5, transform: nil))
        ctx.fillPath()
    }
    ctx.restoreGState()
}
// fanned: back sheets peel away to the right
sheet(440, 540, -9, name: true, shade: 0.965)
sheet(500, 525, -1, name: true, shade: 0.985)
sheet(585, 500, 8, name: true, shade: 1)

let img = ctx.makeImage()!
let rep = NSBitmapImageRep(cgImage: img)
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
