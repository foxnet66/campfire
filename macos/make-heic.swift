import Foundation
import ImageIO
import UniformTypeIdentifiers

// macOS reads a base64 binary plist from the primary image's XMP.
struct Schedule: Codable, Equatable {
    struct Appearance: Codable, Equatable { let l, d: Int }
    struct Anchor: Codable, Equatable { let i: Int; let t: Double }
    let ap: Appearance
    let ti: [Anchor]
}

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data("Campfire HEIC: \(message)\n".utf8))
    exit(1)
}

guard CommandLine.arguments.count == 3 else {
    fail("Usage: swift macos/make-heic.swift <frames folder> <output.heic>")
}
let folder = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let output = URL(fileURLWithPath: CommandLine.arguments[2])
let manifest = try Data(contentsOf: folder.appendingPathComponent("schedule.json"))
let schedule = try JSONDecoder().decode(Schedule.self, from: manifest)
let times = schedule.ti.map(\.t)
guard times.first == 0, let last = times.last, last < 1, zip(times, times.dropFirst()).allSatisfy(<),
      schedule.ti.map(\.i) == Array(times.indices),
      times.indices.contains(schedule.ap.l), times.indices.contains(schedule.ap.d) else {
    fail("Invalid time or image index")
}

let encoder = PropertyListEncoder()
encoder.outputFormat = .binary
let payload = try encoder.encode(schedule).base64EncodedString()
let metadata = CGImageMetadataCreateMutable()
let path = "apple_desktop:h24" as CFString
let namespace = "http://ns.apple.com/namespace/1.0/" as CFString
guard CGImageMetadataRegisterNamespaceForPrefix(metadata, namespace, "apple_desktop" as CFString, nil),
      CGImageMetadataSetValueWithPath(metadata, nil, path, payload as CFString) else {
    fail("Could not create Dynamic Desktop metadata")
}

let data = NSMutableData()
guard let destination = CGImageDestinationCreateWithData(data, UTType.heic.identifier as CFString, times.count, nil) else {
    fail("HEIC encoding is unavailable")
}
let options = [kCGImageDestinationLossyCompressionQuality: 0.91] as CFDictionary
for i in times.indices {
    autoreleasepool {
        let url = folder.appendingPathComponent("\(i).png")
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let frame = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
            fail("Cannot read \(url.path)")
        }
        CGImageDestinationAddImageAndMetadata(destination, frame, i == 0 ? metadata : nil, options)
    }
}
guard CGImageDestinationFinalize(destination),
      let source = CGImageSourceCreateWithData(data, nil),
      CGImageSourceGetCount(source) == times.count,
      CGImageSourceGetPrimaryImageIndex(source) == 0,
      let tags = CGImageSourceCopyMetadataAtIndex(source, 0, nil),
      let value = CGImageMetadataCopyStringValueWithPath(tags, nil, path),
      let plist = Data(base64Encoded: value as String),
      try PropertyListDecoder().decode(Schedule.self, from: plist) == schedule else {
    fail("HEIC schedule did not survive encoding")
}
for i in times.indices {
    autoreleasepool {
        let readOptions = [kCGImageSourceShouldCacheImmediately: true] as CFDictionary
        guard let image = CGImageSourceCreateImageAtIndex(source, i, readOptions),
              image.width == 2880, image.height == 1800 else {
            fail("Invalid HEIC frame \(i)")
        }
    }
}
try data.write(to: output, options: .atomic)
print("Verified \(times.count) frames (2880 × 1800) and h24 metadata • \(output.lastPathComponent)")
