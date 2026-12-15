package de.mssrechner.app

import android.graphics.Bitmap
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Startet die App im Emulator und prüft, dass die Web-App aus den Assets lädt, die JavaScript-Module
 * laufen und die Brücke zur App da ist. Screenshots landen im Ordner files/ der App (CI holt sie ab).
 */
@RunWith(AndroidJUnit4::class)
class SmokeTest {

    private fun ActivityScenario<MainActivity>.js(script: String): String {
        var result = ""
        val latch = CountDownLatch(1)
        onActivity { it.webViewForTest().evaluateJavascript(script) { value -> result = value; latch.countDown() } }
        latch.await(5, TimeUnit.SECONDS)
        return result
    }

    private fun ActivityScenario<MainActivity>.waitFor(script: String, expected: String): String {
        val deadline = System.currentTimeMillis() + 30_000
        var last = ""
        while (System.currentTimeMillis() < deadline) {
            last = js(script)
            if (last == expected) return last
            Thread.sleep(500)
        }
        return last
    }

    private fun screenshot(name: String) {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val bitmap = instrumentation.uiAutomation.takeScreenshot() ?: return
        val dir = instrumentation.targetContext.getExternalFilesDir(null) ?: return
        File(dir, name).outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Test
    fun webAppLoadsAndCalculates() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            // vier Reiter und die Brücke zur App
            assertEquals("\"4|object\"", scenario.waitFor("document.querySelectorAll('.tabs a').length + '|' + typeof window.MssAndroid", "\"4|object\""))
            Thread.sleep(1000)
            screenshot("1-start.png")

            // Beispiel: der Rechenkern läuft im WebView und kommt auf 2,7
            scenario.js("location.href = 'https://${MainActivity.HOST}/assets/web/index.html?demo#ergebnis'")
            assertEquals("\"2,7\"", scenario.waitFor("(document.querySelector('.grade') || {}).textContent || ''", "\"2,7\""))
            Thread.sleep(500)
            screenshot("2-ergebnis.png")

            // Kein Service Worker in der App
            assertEquals("\"none\"", scenario.waitFor(
                "navigator.serviceWorker && navigator.serviceWorker.controller ? 'sw' : 'none'", "\"none\"",
            ))
        }
    }
}
