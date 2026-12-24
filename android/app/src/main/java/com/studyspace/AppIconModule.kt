package com.studyspace

import android.content.ComponentName
import android.content.pm.PackageManager
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class AppIconModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "AppIcon"

  companion object {
    private val ALIASES = mapOf(
      "default" to "com.studyspace.LauncherDefault",
      "noel" to "com.studyspace.LauncherNoel",
      "tet" to "com.studyspace.LauncherTet",
    )
  }

  private fun isEffectivelyEnabled(pm: PackageManager, component: ComponentName, defaultEnabled: Boolean): Boolean {
    return when (pm.getComponentEnabledSetting(component)) {
      PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
      PackageManager.COMPONENT_ENABLED_STATE_DISABLED -> false
      else -> defaultEnabled
    }
  }

  @ReactMethod
  fun setSeasonIcon(season: String, promise: Promise) {
    val targetClass = ALIASES[season] ?: ALIASES.getValue("default")
    try {
      val pm = reactContext.packageManager
      val pkg = reactContext.packageName

      val alreadySet = ALIASES.all { (key, className) ->
        val component = ComponentName(pkg, className)
        val enabled = isEffectivelyEnabled(pm, component, key == "default")
        if (className == targetClass) enabled else !enabled
      }
      if (alreadySet) {
        promise.resolve(false)
        return
      }

      // Bật alias đích trước để launcher luôn thấy ít nhất 1 icon hợp lệ.
      pm.setComponentEnabledSetting(
        ComponentName(pkg, targetClass),
        PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
        PackageManager.DONT_KILL_APP,
      )
      for ((_, className) in ALIASES) {
        if (className == targetClass) continue
        pm.setComponentEnabledSetting(
          ComponentName(pkg, className),
          PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
          PackageManager.DONT_KILL_APP,
        )
      }
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("APP_ICON_ERROR", e.message, e)
    }
  }
}
