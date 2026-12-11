import PDFKit
import AppKit
import Foundation
let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1]))!
var out: [[String: Any]] = []
for i in 0..<doc.pageCount {
  let p = doc.page(at: i)!
  guard let sel = p.selection(for: p.bounds(for: .mediaBox)) else { continue }
  for line in sel.selectionsByLine() {
    let b = line.bounds(for: p)
    guard let a = line.attributedString else { continue }
    var txt = ""
    var bold = false
    var size: CGFloat = 0
    a.enumerateAttribute(.font, in: NSRange(location: 0, length: a.length)) { v, r, _ in
      let s = (a.string as NSString).substring(with: r)
      var isB = false
      if let f = v as? NSFont {
        let n = f.fontName.lowercased()
        isB = n.contains("bold") || n.contains("black") || n.contains("semibold")
        size = max(size, f.pointSize)
      }
      if isB != bold { txt += "**"; bold = isB }
      txt += s
    }
    if bold { txt += "**" }
    out.append(["p": i, "x": Double(b.minX), "y": Double(b.maxY), "h": Double(b.height), "s": Double(size), "t": txt])
  }
}
let d = try! JSONSerialization.data(withJSONObject: out, options: [])
FileManager.default.createFile(atPath: CommandLine.arguments[2], contents: d)
