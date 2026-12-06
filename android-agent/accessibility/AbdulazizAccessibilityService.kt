package uz.abdulaziz.ai.agent.accessibility

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import uz.abdulaziz.ai.agent.automation.ActionExecutor

class AbdulazizAccessibilityService : AccessibilityService() {

    companion object {
        @Volatile
        var instance: AbdulazizAccessibilityService? = null
            private set
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Only observe UI hierarchy when authorized and not emergency-stopped
        if (ActionExecutor.isEmergencyStopped()) return
    }

    override fun onInterrupt() {
        ActionExecutor.triggerEmergencyStop()
    }

    override fun onDestroy() {
        instance = null
        super.onDestroy()
    }

    fun collectVisibleUiTexts(): List<String> {
        val root = rootInActiveWindow ?: return emptyList()
        val texts = mutableListOf<String>()
        traverseNodes(root, texts)
        return texts.take(80)
    }

    private fun traverseNodes(node: AccessibilityNodeInfo?, out: MutableList<String>) {
        if (node == null) return
        val label = node.text?.toString() ?: node.contentDescription?.toString()
        if (!label.isNullOrBlank()) {
            out.add(label)
        }
        for (i in 0 until node.childCount) {
            traverseNodes(node.getChild(i), out)
        }
    }

    fun performTap(x: Float, y: Float): Boolean {
        if (ActionExecutor.isEmergencyStopped()) return false
        val path = Path().apply { moveTo(x, y) }
        val stroke = GestureDescription.StrokeDescription(path, 0, 80)
        return dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), null, null)
    }

    fun performScrollForward(): Boolean {
        if (ActionExecutor.isEmergencyStopped()) return false
        val root = rootInActiveWindow ?: return false
        return root.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD)
    }

    fun performBackNavigation(): Boolean {
        if (ActionExecutor.isEmergencyStopped()) return false
        return performGlobalAction(GLOBAL_ACTION_BACK)
    }

    fun performTextInput(targetNode: AccessibilityNodeInfo?, value: String): Boolean {
        if (ActionExecutor.isEmergencyStopped() || targetNode == null) return false
        val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, value)
        }
        return targetNode.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
    }
}
