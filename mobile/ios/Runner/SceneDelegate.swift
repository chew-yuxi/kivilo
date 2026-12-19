import Flutter
import UIKit

class SceneDelegate: FlutterSceneDelegate {
  override func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    super.scene(scene, willConnectTo: session, options: connectionOptions)
    if !connectionOptions.urlContexts.isEmpty {
      ShareIntakeBridge.shared.handleIncomingURLs(connectionOptions.urlContexts.map(\.url))
    }
  }

  override func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    if !URLContexts.isEmpty {
      ShareIntakeBridge.shared.handleIncomingURLs(URLContexts.map(\.url))
    }
    super.scene(scene, openURLContexts: URLContexts)
  }
}
