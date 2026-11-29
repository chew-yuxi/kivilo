package one.kivilo.kivilo

import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.install.model.UpdateAvailability
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val updates = AppUpdateManagerFactory.create(applicationContext)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "one.kivilo.kivilo/store_update")
            .setMethodCallHandler { call, result ->
                if (call.method == "available") {
                    updates.appUpdateInfo
                        .addOnSuccessListener { info ->
                            result.success(info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE)
                        }
                        .addOnFailureListener { result.error("unavailable", it.message, null) }
                } else {
                    result.notImplemented()
                }
            }
    }
}
