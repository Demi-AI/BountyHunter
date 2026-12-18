import AppKit
import Foundation
import PDFKit
import Vision

guard CommandLine.arguments.count > 1 else {
    fputs("缺少 PDF 檔案路徑", stderr)
    exit(2)
}

let url = URL(fileURLWithPath: CommandLine.arguments[1])
let document = url.pathExtension.lowercased() == "pdf" ? PDFDocument(url: url) : nil
let image = document == nil ? NSImage(contentsOf: url) : nil
guard document != nil || image != nil else {
    fputs("無法開啟 PDF 或圖片", stderr)
    exit(2)
}

let pageCount = document?.pageCount ?? 1
var pageTexts: [String] = []
for index in 0..<pageCount {
    let cgImage: CGImage
    if let document {
        guard let page = document.page(at: index) else { continue }
        let bounds = page.bounds(for: .mediaBox)
        let longestSide: CGFloat = 2200
        let scale = longestSide / max(bounds.width, bounds.height, 1)
        let size = CGSize(width: max(1, bounds.width * scale), height: max(1, bounds.height * scale))
        let pageImage = page.thumbnail(of: size, for: .mediaBox)
        var proposed = CGRect(origin: .zero, size: pageImage.size)
        guard let rendered = pageImage.cgImage(forProposedRect: &proposed, context: nil, hints: nil) else { continue }
        cgImage = rendered
    } else {
        var proposed = CGRect(origin: .zero, size: image!.size)
        guard let loadedImage = image!.cgImage(forProposedRect: &proposed, context: nil, hints: nil) else { continue }
        cgImage = loadedImage
    }

    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["zh-Hant", "en-US"]
    request.usesLanguageCorrection = true
    request.minimumTextHeight = 0.004
    try VNImageRequestHandler(cgImage: cgImage).perform([request])

    let lines = (request.results ?? []).sorted {
        if abs($0.boundingBox.midY - $1.boundingBox.midY) > 0.012 {
            return $0.boundingBox.midY > $1.boundingBox.midY
        }
        return $0.boundingBox.minX < $1.boundingBox.minX
    }.compactMap { $0.topCandidates(1).first?.string }
    pageTexts.append(lines.joined(separator: "\n"))
}

print(pageTexts.joined(separator: "\n\n"))
