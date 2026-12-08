import Flutter
import UIKit
#if canImport(RoomPlan)
import RoomPlan
import simd
#endif

/// Native iOS bridge for progressive LiDAR floor-plan scanning using Apple's RoomPlan.
/// Returns `false` cleanly on non-LiDAR devices, simulators, and iOS versions below 16.
final class RoomPlanBridge: NSObject {
  static let channelName = "app.kivilo/room_plan"
  private static var activeSession: AnyObject?

  static func register(with registrar: FlutterPluginRegistrar) {
    let channel = FlutterMethodChannel(
      name: channelName,
      binaryMessenger: registrar.messenger()
    )
    let bridge = RoomPlanBridge()
    channel.setMethodCallHandler { call, result in
      bridge.handle(call, result: result)
    }
  }

  private func handle(_ call: FlutterMethodCall, result: @escaping FlutterResult) {
    switch call.method {
    case "isSupported":
      result(Self.isLiDARSupported())
    case "scanRoom":
      startScan(result: result)
    default:
      result(FlutterMethodNotImplemented)
    }
  }

  static func isLiDARSupported() -> Bool {
    #if canImport(RoomPlan)
    if #available(iOS 16.0, *) {
      return RoomCaptureSession.isSupported
    }
    #endif
    return false
  }

  private func startScan(result: @escaping FlutterResult) {
    #if canImport(RoomPlan)
    if #available(iOS 16.0, *), RoomCaptureSession.isSupported {
      DispatchQueue.main.async {
        guard Self.activeSession == nil else {
          result(FlutterError(
            code: "scan_in_progress",
            message: "A room scan is already open.",
            details: nil
          ))
          return
        }
        guard let presenter = Self.topViewController(),
              presenter.presentedViewController == nil,
              !presenter.isBeingDismissed,
              presenter.viewIfLoaded?.window != nil else {
          result(FlutterError(
            code: "no_presenter",
            message: "Could not open the room scanner from this screen.",
            details: nil
          ))
          return
        }
        let controller = RoomPlanScanViewController { payload, error in
          Self.activeSession = nil
          if let error {
            result(FlutterError(
              code: "scan_failed",
              message: error.localizedDescription,
              details: nil
            ))
          } else {
            result(payload)
          }
        }
        Self.activeSession = controller
        let nav = UINavigationController(rootViewController: controller)
        nav.modalPresentationStyle = .fullScreen
        presenter.present(nav, animated: true)
        if nav.presentingViewController == nil {
          controller.abortPresentation(
            NSError(
              domain: "RoomPlanBridge",
              code: 2,
              userInfo: [
                NSLocalizedDescriptionKey: "Could not present the room scanner.",
              ]
            )
          )
        }
      }
      return
    }
    #endif
    result(nil)
  }

  private static func topViewController() -> UIViewController? {
    let scenes = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
    let window = scenes
      .flatMap(\.windows)
      .first(where: \.isKeyWindow) ?? scenes.first?.windows.first
    var top = window?.rootViewController
    while let presented = top?.presentedViewController {
      top = presented
    }
    return top
  }
}

#if canImport(RoomPlan)
@available(iOS 16.0, *)
private final class RoomPlanScanViewController: UIViewController, RoomCaptureViewDelegate {
  private let completion: ([String: Any]?, Error?) -> Void
  private var captureView: RoomCaptureView?
  private var finished = false
  private var capturedRoom: CapturedRoom?

  init(completion: @escaping ([String: Any]?, Error?) -> Void) {
    self.completion = completion
    super.init(nibName: nil, bundle: nil)
  }

  required init?(coder: NSCoder) {
    return nil
  }

  deinit {
    if !finished {
      finished = true
      let done = completion
      if Thread.isMainThread {
        done(nil, nil)
      } else {
        DispatchQueue.main.async {
          done(nil, nil)
        }
      }
    }
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black
    title = "Scan room"
    navigationItem.leftBarButtonItem = UIBarButtonItem(
      barButtonSystemItem: .cancel,
      target: self,
      action: #selector(cancelScan)
    )
    navigationItem.rightBarButtonItem = UIBarButtonItem(
      barButtonSystemItem: .done,
      target: self,
      action: #selector(finishScan)
    )

    let roomView = RoomCaptureView(frame: view.bounds)
    roomView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    roomView.delegate = self
    view.addSubview(roomView)
    captureView = roomView
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    let configuration = RoomCaptureSession.Configuration()
    captureView?.captureSession.run(configuration: configuration)
  }

  override func viewWillDisappear(_ animated: Bool) {
    super.viewWillDisappear(animated)
    captureView?.captureSession.stop()
  }

  override func viewDidDisappear(_ animated: Bool) {
    super.viewDidDisappear(animated)
    if isBeingDismissed || navigationController?.isBeingDismissed == true || isMovingFromParent {
      completeOnce(payload: nil, error: nil)
    }
  }

  func abortPresentation(_ error: Error) {
    completeOnce(payload: nil, error: error)
  }

  private func completeOnce(payload: [String: Any]?, error: Error?) {
    guard !finished else { return }
    finished = true
    if let captureView {
      captureView.delegate = nil
      captureView.captureSession.stop()
    }
    if presentingViewController != nil {
      dismiss(animated: true) {
        self.completion(payload, error)
      }
    } else {
      completion(payload, error)
    }
  }

  @objc private func cancelScan() {
    completeOnce(payload: nil, error: nil)
  }

  @objc private func finishScan() {
    navigationItem.rightBarButtonItem?.isEnabled = false
    captureView?.captureSession.stop()
  }

  func captureView(shouldPresent roomDataForProcessing: CapturedRoomData, error: Error?) -> Bool {
    if finished {
      return false
    }
    if let error {
      completeOnce(payload: nil, error: error)
      return false
    }
    return true
  }

  func captureView(didPresent processedResult: CapturedRoom, error: Error?) {
    guard !finished else { return }
    if let error {
      completeOnce(payload: nil, error: error)
      return
    }
    self.capturedRoom = processedResult
    do {
      let exported = try RoomPlanProjector.project(room: processedResult)
      completeOnce(payload: exported, error: nil)
    } catch {
      completeOnce(payload: nil, error: error)
    }
  }
}

@available(iOS 16.0, *)
private enum RoomPlanProjector {
  private struct Segment2D {
    let start: CGPoint
    let end: CGPoint
    let lengthMeters: CGFloat
    let kind: SegmentKind
  }

  private enum SegmentKind {
    case wall
    case door
    case window
  }

  static func project(room: CapturedRoom) throws -> [String: Any] {
    var segments: [Segment2D] = []

    func addSurfaces(_ surfaces: [CapturedRoom.Surface], kind: SegmentKind) {
      for surface in surfaces {
        let halfWidth = CGFloat(surface.dimensions.x) / 2.0
        let localStart = simd_float4(-Float(halfWidth), 0, 0, 1)
        let localEnd = simd_float4(Float(halfWidth), 0, 0, 1)
        let worldStart = surface.transform * localStart
        let worldEnd = surface.transform * localEnd
        segments.append(Segment2D(
          start: CGPoint(x: CGFloat(worldStart.x), y: CGFloat(worldStart.z)),
          end: CGPoint(x: CGFloat(worldEnd.x), y: CGFloat(worldEnd.z)),
          lengthMeters: CGFloat(surface.dimensions.x),
          kind: kind
        ))
      }
    }

    addSurfaces(room.walls, kind: .wall)
    addSurfaces(room.doors, kind: .door)
    addSurfaces(room.windows, kind: .window)

    let allPoints = segments.flatMap { [$0.start, $0.end] }
    let minX = allPoints.map(\.x).min() ?? -2.0
    let maxX = allPoints.map(\.x).max() ?? 2.0
    let minY = allPoints.map(\.y).min() ?? -2.0
    let maxY = allPoints.map(\.y).max() ?? 2.0

    let spanX = max(maxX - minX, 0.5)
    let spanY = max(maxY - minY, 0.5)
    let areaSqm = Double(spanX * spanY)

    let canvasSize = CGSize(width: 1400, height: 1050)
    let padding: CGFloat = 120
    let drawWidth = canvasSize.width - padding * 2
    let drawHeight = canvasSize.height - padding * 2
    let scale = min(drawWidth / spanX, drawHeight / spanY)
    let offsetX = (canvasSize.width - spanX * scale) / 2.0
    let offsetY = (canvasSize.height - spanY * scale) / 2.0

    func toCanvas(_ p: CGPoint) -> CGPoint {
      CGPoint(
        x: offsetX + (p.x - minX) * scale,
        y: offsetY + (p.y - minY) * scale
      )
    }

    let renderer = UIGraphicsImageRenderer(size: canvasSize)
    let image = renderer.image { ctx in
      let cg = ctx.cgContext
      UIColor.white.setFill()
      cg.fill(CGRect(origin: .zero, size: canvasSize))

      // Subtle architectural grid
      cg.setStrokeColor(UIColor(white: 0.94, alpha: 1).cgColor)
      cg.setLineWidth(1)
      let gridStep = max(scale, 40)
      var gx = offsetX.truncatingRemainder(dividingBy: gridStep)
      while gx < canvasSize.width {
        cg.move(to: CGPoint(x: gx, y: 0))
        cg.addLine(to: CGPoint(x: gx, y: canvasSize.height))
        gx += gridStep
      }
      var gy = offsetY.truncatingRemainder(dividingBy: gridStep)
      while gy < canvasSize.height {
        cg.move(to: CGPoint(x: 0, y: gy))
        cg.addLine(to: CGPoint(x: canvasSize.width, y: gy))
        gy += gridStep
      }
      cg.strokePath()

      // Draw walls
      cg.setLineCap(.round)
      for seg in segments where seg.kind == .wall {
        let a = toCanvas(seg.start)
        let b = toCanvas(seg.end)
        cg.setStrokeColor(UIColor(red: 0.07, green: 0.09, blue: 0.15, alpha: 1).cgColor)
        cg.setLineWidth(10)
        cg.move(to: a)
        cg.addLine(to: b)
        cg.strokePath()

        if seg.lengthMeters >= 0.8 {
          let mid = CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 14)
          let label = String(format: "%.1fm", seg.lengthMeters)
          let attrs: [NSAttributedString.Key: Any] = [
            .font: UIFont.systemFont(ofSize: 20, weight: .medium),
            .foregroundColor: UIColor(red: 0.35, green: 0.40, blue: 0.47, alpha: 1),
          ]
          let size = label.size(withAttributes: attrs)
          label.draw(at: CGPoint(x: mid.x - size.width / 2, y: mid.y - size.height / 2), withAttributes: attrs)
        }
      }

      // Draw doors (warm pink-dark accent) and windows (cool slate accent)
      for seg in segments where seg.kind != .wall {
        let a = toCanvas(seg.start)
        let b = toCanvas(seg.end)
        cg.setStrokeColor(
          seg.kind == .door
            ? UIColor(red: 0.75, green: 0.09, blue: 0.36, alpha: 1).cgColor
            : UIColor(red: 0.22, green: 0.45, blue: 0.72, alpha: 1).cgColor
        )
        cg.setLineWidth(6)
        cg.move(to: a)
        cg.addLine(to: b)
        cg.strokePath()
      }

      // Footer scale + area readout
      let footer = String(format: "LiDAR scan, %.1f m × %.1f m (approx. %.0f sqm)", spanX, spanY, areaSqm)
      let footerAttrs: [NSAttributedString.Key: Any] = [
        .font: UIFont.systemFont(ofSize: 22, weight: .semibold),
        .foregroundColor: UIColor(red: 0.22, green: 0.25, blue: 0.32, alpha: 1),
      ]
      footer.draw(at: CGPoint(x: 48, y: canvasSize.height - 56), withAttributes: footerAttrs)
    }

    guard let pngData = image.pngData() else {
      throw NSError(domain: "RoomPlanProjector", code: 1, userInfo: [
        NSLocalizedDescriptionKey: "Could not render the scanned floor plan.",
      ])
    }

    let fileUrl = FileManager.default.temporaryDirectory
      .appendingPathComponent("kivilo-lidar-\(UUID().uuidString).png")
    try pngData.write(to: fileUrl, options: .atomic)

    // Deterministic room pin hint from detected RoomPlan fixture categories (zero AI).
    let guessedLabel = inferRoomLabel(from: room.objects)
    let centerCanvas = toCanvas(CGPoint(x: (minX + maxX) / 2, y: (minY + maxY) / 2))
    let pinX = min(0.95, max(0.05, Double(centerCanvas.x / canvasSize.width)))
    let pinY = min(0.95, max(0.05, Double(centerCanvas.y / canvasSize.height)))

    return [
      "imagePath": fileUrl.path,
      "width": Int(canvasSize.width),
      "height": Int(canvasSize.height),
      "areaSqm": (areaSqm * 10).rounded() / 10,
      "label": guessedLabel,
      "pins": [
        [
          "label": guessedLabel,
          "x": pinX,
          "y": pinY,
        ],
      ],
    ]
  }

  private static func inferRoomLabel(from objects: [CapturedRoom.Object]) -> String {
    let categories = Set(objects.map(\.category))
    if categories.contains(.bed) { return "Master bedroom" }
    if categories.contains(.refrigerator) || categories.contains(.stove) || categories.contains(.oven) {
      return "Kitchen"
    }
    if categories.contains(.toilet) || categories.contains(.bathtub) {
      return "Bathroom"
    }
    if categories.contains(.sofa) || categories.contains(.television) {
      return "Living room"
    }
    return "Scanned floor plan"
  }
}
#endif
