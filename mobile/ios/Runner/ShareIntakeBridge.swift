import Flutter
import UIKit
import UniformTypeIdentifiers

/// Native iOS bridge for receiving PDFs and images opened in or shared to Kivilo
/// (OneDrive, WhatsApp, Mail, Files, Google Drive, Dropbox).
/// Copies files into `tmp/shared_inbox/` immediately so security-scoped or Inbox
/// copies remain readable and never bloat iCloud backups.
final class ShareIntakeBridge: NSObject {
  static let channelName = "one.kivilo.kivilo/share_intake"
  static let shared = ShareIntakeBridge()

  private static let maxFilesPerShare = 6
  private static let maxBytesPerFile: Int64 = 12 * 1024 * 1024
  private static let staleRetentionSeconds: TimeInterval = 24 * 60 * 60
  private static let allowedExtensions: Set<String> = [
    "pdf", "jpg", "jpeg", "png", "heic", "heif", "webp",
  ]

  private var channel: FlutterMethodChannel?
  private var pendingFiles: [[String: Any]] = []
  private let lock = NSLock()

  static func register(with registrar: FlutterPluginRegistrar) {
    let channel = FlutterMethodChannel(
      name: channelName,
      binaryMessenger: registrar.messenger()
    )
    shared.attach(channel: channel)
  }

  private func attach(channel: FlutterMethodChannel) {
    self.channel = channel
    purgeStaleInboxFiles()
    channel.setMethodCallHandler { [weak self] call, result in
      self?.handle(call, result: result)
    }
    let hasPending: Bool = {
      lock.lock()
      defer { lock.unlock() }
      return !pendingFiles.isEmpty
    }()
    if hasPending {
      DispatchQueue.main.async { [weak self] in
        self?.channel?.invokeMethod("onSharedFilesAvailable", arguments: nil)
      }
    }
  }

  private func handle(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
    switch call.method {
    case "consumePendingFiles":
      lock.lock()
      let items = pendingFiles
      pendingFiles = []
      lock.unlock()
      result(items)
    default:
      result(FlutterMethodNotImplemented)
    }
  }

  func handleIncomingURLs(_ urls: [URL]) {
    let fileURLs = urls.filter { $0.isFileURL }
    guard !fileURLs.isEmpty else { return }

    var copied: [[String: Any]] = []
    for url in fileURLs.prefix(Self.maxFilesPerShare) {
      if let item = copyIncomingFile(url) {
        copied.append(item)
      }
    }
    guard !copied.isEmpty else { return }

    lock.lock()
    pendingFiles = copied
    lock.unlock()

    DispatchQueue.main.async { [weak self] in
      self?.channel?.invokeMethod("onSharedFilesAvailable", arguments: nil)
    }
  }

  private func copyIncomingFile(_ sourceURL: URL) -> [String: Any]? {
    let didAccess = sourceURL.startAccessingSecurityScopedResource()
    defer {
      if didAccess {
        sourceURL.stopAccessingSecurityScopedResource()
      }
    }

    let fm = FileManager.default
    let ext = resolvedExtension(for: sourceURL)
    guard Self.allowedExtensions.contains(ext) else { return nil }

    guard let attrs = try? fm.attributesOfItem(atPath: sourceURL.path),
          let sizeNum = attrs[.size] as? NSNumber else {
      return nil
    }
    let sizeBytes = sizeNum.int64Value
    guard sizeBytes > 0, sizeBytes <= Self.maxBytesPerFile else { return nil }

    let safeName = sanitizedFilename(sourceURL.lastPathComponent, fallbackExtension: ext)
    let inboxDir = fm.temporaryDirectory
      .appendingPathComponent("shared_inbox", isDirectory: true)
      .appendingPathComponent(UUID().uuidString, isDirectory: true)
    let destURL = inboxDir.appendingPathComponent(safeName)

    do {
      try fm.createDirectory(at: inboxDir, withIntermediateDirectories: true)
      try fm.copyItem(at: sourceURL, to: destURL)
      removeIfDocumentsInboxCopy(sourceURL)
      return [
        "path": destURL.path,
        "name": safeName,
        "mimeType": mimeType(for: ext),
        "sizeBytes": Int(sizeBytes),
      ]
    } catch {
      try? fm.removeItem(at: inboxDir)
      return nil
    }
  }

  private func resolvedExtension(for url: URL) -> String {
    let rawExt = url.pathExtension.lowercased()
    if Self.allowedExtensions.contains(rawExt) {
      return rawExt
    }
    if let values = try? url.resourceValues(forKeys: [.contentTypeKey]),
       let utType = values.contentType {
      if utType.conforms(to: .pdf) { return "pdf" }
      if utType.conforms(to: .jpeg) { return "jpg" }
      if utType.conforms(to: .png) { return "png" }
      if utType.conforms(to: .heic) { return "heic" }
      if utType.conforms(to: .webP) { return "webp" }
      if utType.conforms(to: .image) { return "jpg" }
    }
    return rawExt
  }

  private func mimeType(for ext: String) -> String {
    switch ext {
    case "pdf": return "application/pdf"
    case "png": return "image/png"
    case "heic": return "image/heic"
    case "heif": return "image/heif"
    case "webp": return "image/webp"
    default: return "image/jpeg"
    }
  }

  private func sanitizedFilename(_ raw: String, fallbackExtension: String) -> String {
    let base = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    let cleaned = base.replacingOccurrences(
      of: "[^A-Za-z0-9._ -]",
      with: "_",
      options: .regularExpression
    )
    let trimmed = cleaned.trimmingCharacters(in: CharacterSet(charactersIn: ". "))
    if trimmed.isEmpty {
      return "shared_document.\(fallbackExtension)"
    }
    if URL(fileURLWithPath: trimmed).pathExtension.isEmpty {
      return "\(trimmed).\(fallbackExtension)"
    }
    return String(trimmed.prefix(120))
  }

  private func removeIfDocumentsInboxCopy(_ url: URL) {
    let fm = FileManager.default
    guard let docs = fm.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
    let inboxPath = docs.appendingPathComponent("Inbox", isDirectory: true).standardizedFileURL.path
    let filePath = url.standardizedFileURL.path
    if filePath.hasPrefix(inboxPath + "/") {
      try? fm.removeItem(at: url)
    }
  }

  private func purgeStaleInboxFiles() {
    let fm = FileManager.default
    let root = fm.temporaryDirectory.appendingPathComponent("shared_inbox", isDirectory: true)
    guard let entries = try? fm.contentsOfDirectory(
      at: root,
      includingPropertiesForKeys: [.contentModificationDateKey],
      options: [.skipsHiddenFiles]
    ) else { return }

    let cutoff = Date().addingTimeInterval(-Self.staleRetentionSeconds)
    for entry in entries {
      if let values = try? entry.resourceValues(forKeys: [.contentModificationDateKey]),
         let modified = values.contentModificationDate,
         modified < cutoff {
        try? fm.removeItem(at: entry)
      }
    }
  }
}
