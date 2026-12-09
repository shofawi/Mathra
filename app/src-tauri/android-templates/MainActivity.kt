package app.mathra.board

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import java.io.File

class AndroidClipboardBridge(private val context: Context) {
  @JavascriptInterface
  fun readText(): String {
    return try {
      val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
      val clip = cm?.primaryClip
      if (clip != null && clip.itemCount > 0) {
        clip.getItemAt(0).coerceToText(context)?.toString() ?: ""
      } else {
        ""
      }
    } catch (_: Throwable) {
      ""
    }
  }

  @JavascriptInterface
  fun writeText(text: String): Boolean {
    return try {
      val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        ?: return false
      val clip = ClipData.newPlainText("Mathra", text)
      cm.setPrimaryClip(clip)
      true
    } catch (_: Throwable) {
      false
    }
  }
}

class AndroidStorageBridge(private val context: Context) {
  private fun sanitizeName(raw: String, ext: String): String {
    val base = raw.trim().substringAfterLast('/').substringAfterLast('\\')
    var cleaned = base.replace(Regex("[^A-Za-z0-9._-]"), "-").replace("..", ".").trim('.', '-')
    if (cleaned.isEmpty()) cleaned = "mathra-export.$ext"
    if (!cleaned.lowercase().endsWith(".$ext")) cleaned = "$cleaned.$ext"
    return cleaned
  }

  /**
   * Saves a PNG image directly into Android MediaStore Pictures/Mathra (visible immediately
   * in Gallery / Google Photos without needing storage permissions on Android 10+).
   * Returns "OK:<displayPath>" on success or "ERR:<reason>" on failure.
   */
  @JavascriptInterface
  fun savePngBase64(fileName: String, base64Data: String): String {
    return try {
      val safeName = sanitizeName(fileName, "png")
      val pureB64 = base64Data.substringAfter(",", base64Data)
      val bytes = Base64.decode(pureB64, Base64.DEFAULT)
      if (bytes.isEmpty()) return "ERR:Data PNG kosong"

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val values = ContentValues().apply {
          put(MediaStore.Images.Media.DISPLAY_NAME, safeName)
          put(MediaStore.Images.Media.MIME_TYPE, "image/png")
          put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Mathra")
          put(MediaStore.Images.Media.IS_PENDING, 1)
        }
        val resolver = context.contentResolver
        val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
          ?: return "ERR:MediaStore tidak dapat membuat file gambar"
        resolver.openOutputStream(uri)?.use { it.write(bytes) }
          ?: return "ERR:Gagal membuka stream gambar"
        values.clear()
        values.put(MediaStore.Images.Media.IS_PENDING, 0)
        resolver.update(uri, values, null, null)
        "OK:Pictures/Mathra/$safeName"
      } else {
        val dir = File(context.getExternalFilesDir(Environment.DIRECTORY_PICTURES), "Mathra")
        dir.mkdirs()
        val outFile = File(dir, safeName)
        outFile.writeBytes(bytes)
        "OK:${outFile.absolutePath}"
      }
    } catch (e: Throwable) {
      "ERR:${e.message ?: "Gagal menyimpan PNG"}"
    }
  }

  /**
   * Saves a .mathra JSON document directly into Android MediaStore Download/Mathra
   * (visible immediately in Android File Manager without needing storage permissions on Android 10+).
   * Returns "OK:<displayPath>" on success or "ERR:<reason>" on failure.
   */
  @JavascriptInterface
  fun saveMathraText(fileName: String, content: String): String {
    return try {
      val safeName = sanitizeName(fileName, "mathra")
      val bytes = content.toByteArray(Charsets.UTF_8)

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val values = ContentValues().apply {
          put(MediaStore.Downloads.DISPLAY_NAME, safeName)
          put(MediaStore.Downloads.MIME_TYPE, "application/json")
          put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Mathra")
          put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val resolver = context.contentResolver
        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
          ?: return "ERR:MediaStore tidak dapat membuat file .mathra"
        resolver.openOutputStream(uri)?.use { it.write(bytes) }
          ?: return "ERR:Gagal membuka stream .mathra"
        values.clear()
        values.put(MediaStore.Downloads.IS_PENDING, 0)
        resolver.update(uri, values, null, null)
        "OK:Download/Mathra/$safeName"
      } else {
        val dir = File(context.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS), "Mathra")
        dir.mkdirs()
        val outFile = File(dir, safeName)
        outFile.writeBytes(bytes)
        "OK:${outFile.absolutePath}"
      }
    } catch (e: Throwable) {
      "ERR:${e.message ?: "Gagal menyimpan .mathra"}"
    }
  }
}

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webView.addJavascriptInterface(AndroidClipboardBridge(this), "MathraAndroidClipboard")
    webView.addJavascriptInterface(AndroidStorageBridge(this), "MathraAndroidStorage")
  }
}
