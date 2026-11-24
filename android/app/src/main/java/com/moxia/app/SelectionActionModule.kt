package com.moxia.app

import android.view.ActionMode
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.view.ViewGroup
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.views.textinput.ReactEditText
import org.json.JSONArray

/**
 * M0 PoC ①: expose the "selection action" items inside Android's native text
 * selection menu. Wraps the original callback so cut/copy/paste keep working.
 */
class SelectionActionModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx) {

    override fun getName() = "SelectionAction"

    @ReactMethod
    fun install(actionsJson: String) {
        val actions = JSONArray(actionsJson)
        val activity = ctx.currentActivity ?: return
        activity.runOnUiThread {
            val editText = findReactEditText(activity.window.decorView) ?: return@runOnUiThread
            val original = editText.customSelectionActionModeCallback
            editText.customSelectionActionModeCallback = object : ActionMode.Callback {
                override fun onCreateActionMode(mode: ActionMode, menu: Menu): Boolean {
                    original?.onCreateActionMode(mode, menu)
                    for (i in 0 until actions.length()) {
                        val action = actions.optJSONObject(i) ?: continue
                        menu.add(Menu.NONE, MENU_ID_BASE + i, Menu.NONE, action.optString("label"))
                            .setShowAsAction(MenuItem.SHOW_AS_ACTION_IF_ROOM)
                    }
                    return true
                }

                override fun onPrepareActionMode(mode: ActionMode, menu: Menu): Boolean =
                    original?.onPrepareActionMode(mode, menu) ?: false

                override fun onActionItemClicked(mode: ActionMode, item: MenuItem): Boolean {
                    val idx = item.itemId - MENU_ID_BASE
                    if (idx < 0 || idx >= actions.length()) {
                        return original?.onActionItemClicked(mode, item) ?: false
                    }
                    val action = actions.optJSONObject(idx) ?: return false
                    val content = editText.text?.toString() ?: ""
                    val rawStart = editText.selectionStart
                    val rawEnd = editText.selectionEnd
                    val start = minOf(rawStart, rawEnd).coerceIn(0, content.length)
                    val end = maxOf(rawStart, rawEnd).coerceIn(0, content.length)
                    val payload = Arguments.createMap().apply {
                        putString("actionId", action.optString("id"))
                        putString("text", content.substring(start, end))
                        putInt("start", start)
                        putInt("end", end)
                    }
                    ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                        .emit("MoxiaSelection", payload)
                    mode.finish()
                    return true
                }

                override fun onDestroyActionMode(mode: ActionMode) {
                    original?.onDestroyActionMode(mode)
                }
            }
        }
    }

    private fun findReactEditText(view: View): ReactEditText? {
        if (view is ReactEditText) return view
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                val found = findReactEditText(view.getChildAt(i))
                if (found != null) return found
            }
        }
        return null
    }

    companion object {
        private const val MENU_ID_BASE = 0x00FF0000
    }
}
