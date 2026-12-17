// scanshim -- the local rendering and OCR back end for scansort.
//
// Everything scansort needs from the Mac that Python cannot do: rasterising PDF
// pages through CoreGraphics and reading handwriting through Vision. Talks JSON
// on stdout so the Python side never has to care how any of it works.
//
// Crop rectangles are given in *display* space -- the page as a human sees it,
// /Rotate already applied, origin at the top left -- as fractions of the page,
// so a profile written for one scanner keeps working at any resolution.

import Foundation
import CoreGraphics
import ImageIO
import Vision
import UniformTypeIdentifiers

// MARK: - argument plumbing

struct Args {
    var flags: [String: String] = [:]
    let command: String

    init(_ argv: [String]) {
        command = argv.count > 1 ? argv[1] : ""
        var i = 2
        while i < argv.count {
            let a = argv[i]
            guard a.hasPrefix("--") else { i += 1; continue }
            let key = String(a.dropFirst(2))
            if i + 1 < argv.count && !argv[i + 1].hasPrefix("--") {
                flags[key] = argv[i + 1]
                i += 2
            } else {
                flags[key] = "true"
                i += 1
            }
        }
    }

    func str(_ k: String) -> String? { flags[k] }
    func req(_ k: String) -> String {
        guard let v = flags[k] else { die("missing --\(k)") }
        return v
    }
    func dbl(_ k: String, _ fallback: Double) -> Double {
        flags[k].flatMap(Double.init) ?? fallback
    }
    func int(_ k: String, _ fallback: Int) -> Int {
        flags[k].flatMap(Int.init) ?? fallback
    }
    func bool(_ k: String) -> Bool { flags[k] != nil && flags[k] != "false" }
}

func die(_ msg: String) -> Never {
    FileHandle.standardError.write(("scanshim: " + msg + "\n").data(using: .utf8)!)
    exit(1)
}

func emit(_ value: Any) {
    let data = try! JSONSerialization.data(withJSONObject: value, options: [.sortedKeys])
    FileHandle.standardOutput.write(data)
    FileHandle.standardOutput.write("\n".data(using: .utf8)!)
}

// MARK: - PDF rendering

func openPDF(_ path: String) -> CGPDFDocument {
    let url = URL(fileURLWithPath: path) as CFURL
    guard let doc = CGPDFDocument(url) else { die("cannot open PDF: \(path)") }
    return doc
}

/// Page size as displayed, i.e. with /Rotate applied.
func displaySize(_ page: CGPDFPage) -> CGSize {
    let box = page.getBoxRect(.mediaBox)
    let quarterTurn = (page.rotationAngle / 90) % 2 != 0
    return quarterTurn ? CGSize(width: box.height, height: box.width)
                       : CGSize(width: box.width, height: box.height)
}

/// Parse "x0,y0,x1,y1" fractions into a rect in display points, top-left origin.
func cropRect(_ spec: String?, _ size: CGSize) -> CGRect {
    guard let spec = spec else { return CGRect(origin: .zero, size: size) }
    let f = spec.split(separator: ",").compactMap { Double($0.trimmingCharacters(in: .whitespaces)) }
    guard f.count == 4 else { die("--rect wants x0,y0,x1,y1 as fractions") }
    let x0 = min(f[0], f[2]), x1 = max(f[0], f[2])
    let y0 = min(f[1], f[3]), y1 = max(f[1], f[3])
    return CGRect(x: x0 * Double(size.width), y: y0 * Double(size.height),
                  width: (x1 - x0) * Double(size.width), height: (y1 - y0) * Double(size.height))
}

/// Render one crop of one page, upright, at `scale` pixels per point.
func render(_ page: CGPDFPage, rect: CGRect, scale: Double, gray: Bool = false) -> CGImage {
    let size = displaySize(page)
    let pxW = max(1, Int((rect.width * scale).rounded()))
    let pxH = max(1, Int((rect.height * scale).rounded()))
    let space = gray ? CGColorSpaceCreateDeviceGray() : CGColorSpaceCreateDeviceRGB()
    let info: UInt32 = gray ? CGImageAlphaInfo.none.rawValue
                            : CGImageAlphaInfo.noneSkipLast.rawValue
    guard let ctx = CGContext(data: nil, width: pxW, height: pxH, bitsPerComponent: 8,
                              bytesPerRow: 0, space: space, bitmapInfo: info) else {
        die("cannot create a \(pxW)x\(pxH) bitmap")
    }
    ctx.setFillColor(gray: 1, alpha: 1)
    ctx.fill(CGRect(x: 0, y: 0, width: pxW, height: pxH))
    ctx.interpolationQuality = .high

    ctx.scaleBy(x: scale, y: scale)
    // Flip the top-left crop origin into CoreGraphics' bottom-left space.
    ctx.translateBy(x: -rect.minX, y: -(Double(size.height) - rect.maxY))
    // getDrawingTransform is what applies /Rotate; drawPDFPage does not.
    ctx.concatenate(page.getDrawingTransform(.mediaBox,
                                             rect: CGRect(origin: .zero, size: size),
                                             rotate: 0, preserveAspectRatio: true))
    ctx.drawPDFPage(page)
    guard let image = ctx.makeImage() else { die("render failed") }
    return image
}

func writePNG(_ images: [CGImage], to path: String, gap: Int = 8) {
    guard !images.isEmpty else { die("nothing to write") }
    let image: CGImage
    if images.count == 1 {
        image = images[0]
    } else {
        // Stack vertically into one contact sheet -- a whole batch readable at a glance.
        let width = images.map(\.width).max()!
        let height = images.map(\.height).reduce(0, +) + gap * (images.count - 1)
        guard let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
                                  bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else {
            die("cannot create the contact sheet bitmap")
        }
        ctx.setFillColor(gray: 0.85, alpha: 1)
        ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
        var y = height
        for img in images {
            y -= img.height
            ctx.draw(img, in: CGRect(x: 0, y: y, width: img.width, height: img.height))
            y -= gap
        }
        image = ctx.makeImage()!
    }
    let url = URL(fileURLWithPath: path) as CFURL
    guard let dest = CGImageDestinationCreateWithURL(url, UTType.png.identifier as CFString, 1, nil) else {
        die("cannot write \(path)")
    }
    CGImageDestinationAddImage(dest, image, nil)
    guard CGImageDestinationFinalize(dest) else { die("cannot finalise \(path)") }
}

// MARK: - Vision

/// Recognised text for one image: every line, plus alternates for the best line.
func readText(_ image: CGImage, words: [String], fast: Bool) -> [String: Any] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = fast ? .fast : .accurate
    request.usesLanguageCorrection = false   // names are not dictionary words
    request.recognitionLanguages = ["en-US"]
    if !words.isEmpty { request.customWords = words }

    let handler = VNImageRequestHandler(cgImage: image, options: [:])
    do { try handler.perform([request]) } catch { return ["lines": [], "error": "\(error)"] }

    var lines: [[String: Any]] = []
    for obs in (request.results ?? []) {
        let candidates = obs.topCandidates(5)
        guard let best = candidates.first else { continue }
        lines.append([
            "text": best.string,
            "confidence": Double(best.confidence),
            "alternates": candidates.map { ["text": $0.string, "confidence": Double($0.confidence)] },
            "box": [obs.boundingBox.minX, obs.boundingBox.minY,
                    obs.boundingBox.maxX, obs.boundingBox.maxY],
        ])
    }
    return ["lines": lines]
}

// MARK: - commands

func pageList(_ args: Args, _ doc: CGPDFDocument) -> [Int] {
    guard let spec = args.str("pages"), spec != "all" else {
        return Array(1...doc.numberOfPages)
    }
    var out: [Int] = []
    for part in spec.split(separator: ",") {
        let piece = part.trimmingCharacters(in: .whitespaces)
        if piece.contains("-") {
            let ends = piece.split(separator: "-").compactMap { Int($0) }
            if ends.count == 2 { out.append(contentsOf: ends[0]...ends[1]) }
        } else if let n = Int(piece) {
            out.append(n)
        }
    }
    return out
}

func customWords(_ args: Args) -> [String] {
    guard let path = args.str("words"), let text = try? String(contentsOfFile: path, encoding: .utf8)
    else { return [] }
    return text.split(separator: "\n").map(String.init).filter { !$0.isEmpty }
}

let args = Args(CommandLine.arguments)

switch args.command {

case "pages":
    let doc = openPDF(args.req("pdf"))
    var out: [[String: Any]] = []
    for n in 1...doc.numberOfPages {
        guard let page = doc.page(at: n) else { continue }
        let size = displaySize(page)
        out.append(["page": n, "width": Double(size.width), "height": Double(size.height),
                    "rotate": page.rotationAngle])
    }
    emit(["pages": out])

case "render":
    let doc = openPDF(args.req("pdf"))
    let scale = args.dbl("scale", 2.2)
    var images: [CGImage] = []
    for n in pageList(args, doc) {
        guard let page = doc.page(at: n) else { continue }
        images.append(render(page, rect: cropRect(args.str("rect"), displaySize(page)), scale: scale))
    }
    writePNG(images, to: args.req("out"))
    emit(["wrote": args.req("out"), "images": images.count])

case "ocr":
    let doc = openPDF(args.req("pdf"))
    let scale = args.dbl("scale", 3.0)
    let words = customWords(args)
    let fast = args.bool("fast")
    var out: [[String: Any]] = []
    for n in pageList(args, doc) {
        guard let page = doc.page(at: n) else { continue }
        let image = render(page, rect: cropRect(args.str("rect"), displaySize(page)), scale: scale)
        var entry = readText(image, words: words, fast: fast)
        entry["page"] = n
        out.append(entry)
    }
    emit(["results": out])

case "thumbs":
    // Tiny grayscale rasters of whole pages, for template correlation.
    let doc = openPDF(args.req("pdf"))
    let cols = args.int("cols", 24)
    var out: [[String: Any]] = []
    for n in pageList(args, doc) {
        guard let page = doc.page(at: n) else { continue }
        let size = displaySize(page)
        let scale = Double(cols) / Double(size.width)
        let image = render(page, rect: CGRect(origin: .zero, size: size), scale: scale, gray: true)
        guard let data = image.dataProvider?.data as Data? else { continue }
        // Rows are padded to bytesPerRow; hand back the geometry so Python can unpad.
        out.append(["page": n, "width": image.width, "height": image.height,
                    "stride": image.bytesPerRow,
                    "pixels": data.base64EncodedString()])
    }
    emit(["thumbs": out])

default:
    die("usage: scanshim pages|render|ocr|thumbs --pdf FILE [--pages 1,3,5] [--rect x0,y0,x1,y1] ...")
}
