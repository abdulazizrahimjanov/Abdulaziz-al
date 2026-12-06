package uz.abdulaziz.ai.agent

import android.app.Activity
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.os.Bundle
import android.provider.Settings
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import uz.abdulaziz.ai.agent.automation.ActionExecutor
import uz.abdulaziz.ai.agent.screencapture.ScreenCaptureService

class MainActivity : AppCompatActivity() {

    private val projectionLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val intent = Intent(this, ScreenCaptureService::class.java).apply {
                putExtra("resultCode", result.resultCode)
                putExtra("data", result.data)
            }
            startForegroundService(intent)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val statusLabel = TextView(this).apply {
            text = "ABDULAZIZ AI Android Agent\nEkran boshqaruvi faqat ruxsatingiz bilan ishlaydi."
            textSize = 16f
            setPadding(32, 48, 32, 32)
        }

        val btnAccessibility = Button(this).apply {
            text = "1. Accessibility xizmatini qo'lda yoqish"
            setOnClickListener {
                startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            }
        }

        val btnMediaProjection = Button(this).apply {
            text = "2. Ekran ulashish (MediaProjection) ruxsati"
            setOnClickListener {
                val mgr = getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
                projectionLauncher.launch(mgr.createScreenCaptureIntent())
            }
        }

        val btnEmergencyStop = Button(this).apply {
            text = "FAVQULODDA TO'XTATISH"
            setOnClickListener {
                ActionExecutor.triggerEmergencyStop()
                stopService(Intent(this@MainActivity, ScreenCaptureService::class.java))
                statusLabel.text = "Barcha ekran boshqaruvi va ulashish to'xtatildi."
            }
        }

        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(32, 32, 32, 32)
            addView(statusLabel)
            addView(btnAccessibility)
            addView(btnMediaProjection)
            addView(btnEmergencyStop)
        }

        setContentView(layout)
    }
}
