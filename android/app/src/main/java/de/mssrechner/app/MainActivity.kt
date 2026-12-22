package de.mssrechner.app

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.MimeTypeMap
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.VisibleForTesting
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat

/**
 * Zeigt die Web-App des MSS-Rechners aus den Assets der APK (offline). Die Seite läuft unter
 * https://appassets.androidplatform.net/assets/web/, damit JavaScript-Module und localStorage
 * wie im Browser funktionieren. Links nach außen öffnen den Browser.
 */
class MainActivity : ComponentActivity() {

    private lateinit var webView: WebView
    private var pendingSave: String? = null
    private var fileCallback: ValueCallback<Array<Uri>>? = null

    private val createDocument = registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        writePending(uri)
    }

    // Eigener Typ, sonst hängt Android an „abitur-termine.ics“ noch „.json“ an.
    private val createCalendar = registerForActivityResult(ActivityResultContracts.CreateDocument("text/calendar")) { uri ->
        writePending(uri)
    }

    private fun writePending(uri: Uri?) {
        val text = pendingSave
        pendingSave = null
        if (uri == null || text == null) return
        val ok = runCatching {
            contentResolver.openOutputStream(uri)?.use { it.write(text.toByteArray(Charsets.UTF_8)) } ?: error("kein Ziel")
        }.isSuccess
        webView.evaluateJavascript("window.mssSaved && window.mssSaved($ok)", null)
    }

    private val openDocument = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        fileCallback?.onReceiveValue(if (uri != null) arrayOf(uri) else null)
        fileCallback = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)

        val root = FrameLayout(this).apply { setBackgroundColor(getColor(R.color.page_background)) }
        webView = WebView(this)
        root.addView(webView, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        setContentView(root)

        // Systemleisten und Tastatur: die Seite rückt ein, der Rand bekommt die Hintergrundfarbe der Seite.
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime(),
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        val night = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = !night
            isAppearanceLightNavigationBars = !night
        }

        val assets = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
        }
        webView.webViewClient = object : WebViewClientCompat() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                assets.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == HOST) return false
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, request.url))
                } catch (_: ActivityNotFoundException) {
                    // kein Browser installiert: Link ignorieren
                }
                return true
            }
        }
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams,
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                openDocument.launch(mimeTypes(params.acceptTypes))
                return true
            }
        }
        webView.addJavascriptInterface(Bridge(), "MssAndroid")

        onBackPressedDispatcher.addCallback(this) {
            if (webView.canGoBack()) webView.goBack() else finish()
        }

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(START_URL)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    @VisibleForTesting
    fun webViewForTest(): WebView = webView

    /**
     * Dateitypen für „Öffnen“ aus dem accept-Attribut der Seite (z. B. ".pdf,application/pdf").
     * Sicherungen (JSON) zeigen manche Dateimanager als Text oder ohne Typ an; die bleiben wählbar.
     */
    private fun mimeTypes(accept: Array<String>?): Array<String> {
        val types = accept.orEmpty()
            .flatMap { it.split(",") }
            .map { it.trim().lowercase() }
            .filter { it.isNotEmpty() }
            .mapNotNull { if (it.startsWith(".")) MimeTypeMap.getSingleton().getMimeTypeFromExtension(it.drop(1)) else it }
            .toMutableSet()
        if ("application/json" in types) types += listOf("text/plain", "application/octet-stream")
        return if (types.isEmpty()) arrayOf("*/*") else types.toTypedArray()
    }

    /** Für die Seite als window.MssAndroid sichtbar. */
    inner class Bridge {
        /** Speichert eine Sicherung; die Seite erfährt das Ergebnis über window.mssSaved(ok). */
        @JavascriptInterface
        fun saveFile(name: String, text: String) {
            runOnUiThread {
                pendingSave = text
                createDocument.launch(name)
            }
        }

        /** Speichert eine Kalenderdatei (.ics); Ergebnis wie bei saveFile über window.mssSaved(ok). */
        @JavascriptInterface
        fun saveCalendar(name: String, text: String) {
            runOnUiThread {
                pendingSave = text
                createCalendar.launch(name)
            }
        }
    }

    companion object {
        const val HOST = "appassets.androidplatform.net"
        const val START_URL = "https://$HOST/assets/web/index.html"
    }
}
