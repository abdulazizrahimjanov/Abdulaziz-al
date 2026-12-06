package uz.abdulaziz.ai.agent.automation

import uz.abdulaziz.ai.agent.accessibility.AbdulazizAccessibilityService
import java.util.concurrent.atomic.AtomicBoolean

data class DeviceActionCommand(
    val action: String,
    val target: String,
    val requiresConfirmation: Boolean,
    val confirmedByUser: Boolean,
    val x: Float? = null,
    val y: Float? = null
)

object ActionExecutor {
    private val emergencyStopped = AtomicBoolean(false)
    private val allowedActions = setOf("tap", "scroll", "back", "type", "launch_app")

    fun triggerEmergencyStop() {
        emergencyStopped.set(true)
    }

    fun resetEmergencyStop() {
        emergencyStopped.set(false)
    }

    fun isEmergencyStopped(): Boolean = emergencyStopped.get()

    fun execute(command: DeviceActionCommand): Boolean {
        if (emergencyStopped.get()) return false
        if (command.action !in allowedActions) return false
        if (command.requiresConfirmation && !command.confirmedByUser) return false

        val service = AbdulazizAccessibilityService.instance ?: return false
        return when (command.action) {
            "tap" -> if (command.x != null && command.y != null) service.performTap(command.x, command.y) else false
            "scroll" -> service.performScrollForward()
            "back" -> service.performBackNavigation()
            else -> false
        }
    }
}
