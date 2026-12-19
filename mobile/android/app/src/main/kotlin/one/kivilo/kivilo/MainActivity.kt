package one.kivilo.kivilo

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.install.model.UpdateAvailability
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.io.FileOutputStream
import java.util.Locale
import java.util.UUID

class MainActivity : FlutterActivity() {
    companion object {
        private const val SHARE_CHANNEL = "one.kivilo.kivilo/share_intake"
        private const val MAX_FILES_PER_SHARE = 6
        private const val MAX_BYTES_PER_FILE = 12L * 1024L * 1024L
        private const val STALE_RETENTION_MS = 24L * 60L * 60L * 1000L
        private val ALLOWED_EXTENSIONS = setOf("pdf", "jpg", "jpeg", "png", "heic", "heif", "webp")
    }

    private var shareChannel: MethodChannel? = null
    private val pendingLock = Any()
    private var pendingSharedFiles: List<Map<String, Any>> = emptyList()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        purgeStaleSharedInbox()
        handleIncomingShareIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingShareIntent(intent)
    }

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

        val channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, SHARE_CHANNEL)
        shareChannel = channel
        channel.setMethodCallHandler { call, result ->
            when (call.method) {
                "consumePendingFiles" -> {
                    val items = synchronized(pendingLock) {
                        val copy = pendingSharedFiles
                        pendingSharedFiles = emptyList()
                        copy
                    }
                    result.success(items)
                }
                else -> result.notImplemented()
            }
        }
        val hasPending = synchronized(pendingLock) { pendingSharedFiles.isNotEmpty() }
        if (hasPending) {
            runOnUiThread { shareChannel?.invokeMethod("onSharedFilesAvailable", null) }
        }
    }

    private fun handleIncomingShareIntent(intent: Intent?) {
        if (intent == null) return
        val action = intent.action ?: return
        val uris = mutableListOf<Uri>()

        when (action) {
            Intent.ACTION_SEND -> {
                val uri = getStreamUri(intent)
                if (uri != null) uris.add(uri)
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                uris.addAll(getStreamUriList(intent))
            }
            Intent.ACTION_VIEW -> {
                val data = intent.data
                if (data != null) uris.add(data)
            }
            else -> return
        }

        if (uris.isEmpty()) return

        val copied = mutableListOf<Map<String, Any>>()
        for (uri in uris.take(MAX_FILES_PER_SHARE)) {
            val item = copySharedUri(uri, intent.type)
            if (item != null) copied.add(item)
        }
        if (copied.isEmpty()) return

        synchronized(pendingLock) {
            pendingSharedFiles = copied
        }
        runOnUiThread {
            shareChannel?.invokeMethod("onSharedFilesAvailable", null)
        }
    }

    @Suppress("DEPRECATION")
    private fun getStreamUri(intent: Intent): Uri? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
            intent.getParcelableExtra(Intent.EXTRA_STREAM)
        }
    }

    @Suppress("DEPRECATION")
    private fun getStreamUriList(intent: Intent): List<Uri> {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java) ?: emptyList()
        } else {
            intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM) ?: emptyList()
        }
    }

    private fun copySharedUri(uri: Uri, fallbackMime: String?): Map<String, Any>? {
        val resolver = applicationContext.contentResolver
        val detectedMime = resolver.getType(uri) ?: fallbackMime ?: ""
        val displayName = queryDisplayName(uri) ?: uri.lastPathSegment ?: ""
        val ext = resolveExtension(displayName, detectedMime)
        if (ext !in ALLOWED_EXTENSIONS) return null

        val safeName = sanitizeFilename(displayName, ext)
        val batchDir = File(File(cacheDir, "shared_inbox"), UUID.randomUUID().toString())
        val dest = File(batchDir, safeName)

        return try {
            if (!batchDir.mkdirs() && !batchDir.isDirectory) return null
            var totalBytes = 0L
            resolver.openInputStream(uri)?.use { input ->
                FileOutputStream(dest).use { output ->
                    val buffer = ByteArray(16 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        totalBytes += read
                        if (totalBytes > MAX_BYTES_PER_FILE) {
                            dest.delete()
                            batchDir.deleteRecursively()
                            return null
                        }
                        output.write(buffer, 0, read)
                    }
                }
            } ?: run {
                batchDir.deleteRecursively()
                return null
            }

            if (totalBytes <= 0L) {
                batchDir.deleteRecursively()
                return null
            }

            mapOf(
                "path" to dest.absolutePath,
                "name" to safeName,
                "mimeType" to mimeForExtension(ext),
                "sizeBytes" to totalBytes.toInt(),
            )
        } catch (_: Exception) {
            batchDir.deleteRecursively()
            null
        }
    }

    private fun queryDisplayName(uri: Uri): String? {
        return try {
            applicationContext.contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME),
                null,
                null,
                null,
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) cursor.getString(idx) else null
                } else {
                    null
                }
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun resolveExtension(displayName: String, mime: String): String {
        val dot = displayName.lastIndexOf('.')
        if (dot >= 0 && dot + 1 < displayName.length) {
            val fromName = displayName.substring(dot + 1).lowercase(Locale.US)
            if (fromName in ALLOWED_EXTENSIONS) return fromName
        }
        val lowerMime = mime.lowercase(Locale.US)
        return when {
            lowerMime == "application/pdf" -> "pdf"
            lowerMime == "image/png" -> "png"
            lowerMime == "image/heic" -> "heic"
            lowerMime == "image/heif" -> "heif"
            lowerMime == "image/webp" -> "webp"
            lowerMime.startsWith("image/") -> "jpg"
            else -> ""
        }
    }

    private fun mimeForExtension(ext: String): String = when (ext) {
        "pdf" -> "application/pdf"
        "png" -> "image/png"
        "heic" -> "image/heic"
        "heif" -> "image/heif"
        "webp" -> "image/webp"
        else -> "image/jpeg"
    }

    private fun sanitizeFilename(raw: String, fallbackExt: String): String {
        val cleaned = raw.trim().replace(Regex("[^A-Za-z0-9._ -]"), "_").trim('.', ' ')
        if (cleaned.isEmpty()) return "shared_document.$fallbackExt"
        val truncated = if (cleaned.length > 120) cleaned.substring(0, 120) else cleaned
        return if (truncated.contains('.')) truncated else "$truncated.$fallbackExt"
    }

    private fun purgeStaleSharedInbox() {
        val root = File(cacheDir, "shared_inbox")
        val entries = root.listFiles() ?: return
        val cutoff = System.currentTimeMillis() - STALE_RETENTION_MS
        for (entry in entries) {
            if (entry.lastModified() < cutoff) {
                entry.deleteRecursively()
            }
        }
    }
}
