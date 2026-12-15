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

    private companion object {
        const val STATE = "JSON.stringify({ w: innerWidth, h: innerHeight, vis: document.visibilityState, " +
            "main: document.querySelector('main').getBoundingClientRect().height, " +
            "text: document.querySelector('main').innerText.slice(0, 60), tabs: document.querySelectorAll('.tabs a').length })"
    }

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

    /** Hält fest, was die Seite gerade zeigt (landet neben den Screenshots in notes.txt). */
    private fun note(label: String, value: String) {
        val dir = InstrumentationRegistry.getInstrumentation().targetContext.getExternalFilesDir(null) ?: return
        File(dir, "notes.txt").appendText("$label: $value\n")
    }

    @Test
    fun webAppLoadsAndCalculates() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            // vier Reiter und die Brücke zur App
            assertEquals("\"4|object\"", scenario.waitFor("document.querySelectorAll('.tabs a').length + '|' + typeof window.MssAndroid", "\"4|object\""))
            // Der Emulator zeichnet das erste Bild langsam; vorher wäre der Screenshot leer.
            Thread.sleep(4000)
            note("start", scenario.js(STATE))
            screenshot("1-start.png")
            assertEquals("\"false\"", scenario.js("String(document.querySelector('.hero').textContent.includes('Home-Bildschirm'))"))
            assertEquals("\"true\"", scenario.waitFor("String(!!document.querySelector('.hero'))", "\"true\""))

            // Beispiel: der Rechenkern läuft im WebView und kommt auf 2,7
            scenario.js("location.href = 'https://${MainActivity.HOST}/assets/web/index.html?demo#ergebnis'")
            assertEquals("\"2,7\"", scenario.waitFor("(document.querySelector('.grade') || {}).textContent || ''", "\"2,7\""))
            Thread.sleep(500)
            screenshot("2-ergebnis.png")

            // zurück zum Start: wird die Seite jetzt gezeichnet?
            scenario.js("location.href = 'https://${MainActivity.HOST}/assets/web/index.html#faecher'")
            assertEquals("\"true\"", scenario.waitFor("String(!!document.querySelector('.hero'))", "\"true\""))
            Thread.sleep(1000)
            note("wieder start", scenario.js(STATE))
            screenshot("3-start-again.png")

            // Kein Service Worker in der App
            assertEquals("\"none\"", scenario.waitFor(
                "navigator.serviceWorker && navigator.serviceWorker.controller ? 'sw' : 'none'", "\"none\"",
            ))
        }
    }
}
