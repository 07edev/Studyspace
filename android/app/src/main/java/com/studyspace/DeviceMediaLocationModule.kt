package com.studyspace

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

class DeviceMediaLocationModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

  private var pendingPickerPromise: Promise? = null
  private var pendingMaxCount: Int = 5

  private val activityEventListener = object : BaseActivityEventListener() {
    override fun onActivityResult(
      activity: Activity,
      requestCode: Int,
      resultCode: Int,
      data: Intent?,
    ) {
      if (requestCode != REQUEST_PICK_IMAGES) return
      val promise = pendingPickerPromise ?: return
      pendingPickerPromise = null

      if (resultCode != Activity.RESULT_OK || data == null) {
        promise.resolve(Arguments.createArray())
        return
      }

      val uris = mutableListOf<Uri>()
      val clip = data.clipData
      if (clip != null) {
        val count = minOf(clip.itemCount, pendingMaxCount)
        for (i in 0 until count) {
          clip.getItemAt(i)?.uri?.let { uris.add(it) }
        }
      } else {
        data.data?.let { uris.add(it) }
      }

      try {
        val result = Arguments.createArray()
        val cacheDir = File(reactContext.cacheDir, "picked_images")
        if (!cacheDir.exists()) {
          cacheDir.mkdirs()
        }
        for (uri in uris) {
          val mime = reactContext.contentResolver.getType(uri) ?: "image/jpeg"
          val ext = when (mime.lowercase()) {
            "image/png" -> "png"
            "image/webp" -> "webp"
            else -> "jpg"
          }
          val displayName = resolveDisplayName(uri) ?: "place-${UUID.randomUUID().toString().take(8)}.$ext"
          val outFile = File(cacheDir, "${UUID.randomUUID()}.$ext")
          reactContext.contentResolver.openInputStream(uri)?.use { input ->
            FileOutputStream(outFile).use { output ->
              input.copyTo(output)
            }
          } ?: continue

          val item = Arguments.createMap().apply {
            putString("uri", Uri.fromFile(outFile).toString())
            putString("name", displayName)
            putString("mimeType", mime)
            putDouble("sizeBytes", outFile.length().toDouble())
          }
          result.pushMap(item)
        }
        promise.resolve(result)
      } catch (err: Exception) {
        promise.reject("PICK_IMAGE_ERROR", err.message ?: "Không thể đọc tệp ảnh đã chọn.", err)
      }
    }
  }

  init {
    reactContext.addActivityEventListener(activityEventListener)
  }

  override fun getName(): String = "DeviceMediaLocation"

  private fun resolveDisplayName(uri: Uri): String? {
    return try {
      reactContext.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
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

  @ReactMethod
  fun pickPlaceImages(maxCount: Int, promise: Promise) {
    val activity = reactContext.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "Không thể mở bộ chọn ảnh lúc này.")
      return
    }
    if (pendingPickerPromise != null) {
      promise.reject("PICKER_BUSY", "Bộ chọn ảnh đang mở.")
      return
    }
    pendingPickerPromise = promise
    pendingMaxCount = maxCount.coerceIn(1, 20)

    val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
      type = "image/*"
      addCategory(Intent.CATEGORY_OPENABLE)
      putExtra(Intent.EXTRA_ALLOW_MULTIPLE, pendingMaxCount > 1)
      putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("image/jpeg", "image/png", "image/webp"))
    }
    try {
      activity.startActivityForResult(
        Intent.createChooser(intent, "Chọn ảnh không gian học tập"),
        REQUEST_PICK_IMAGES,
      )
    } catch (err: Exception) {
      pendingPickerPromise = null
      promise.reject("PICKER_FAILED", err.message ?: "Không thể mở thư viện ảnh.", err)
    }
  }

  @SuppressLint("MissingPermission")
  @ReactMethod
  fun getCurrentPosition(promise: Promise) {
    val fine = ContextCompat.checkSelfPermission(reactContext, Manifest.permission.ACCESS_FINE_LOCATION)
    val coarse = ContextCompat.checkSelfPermission(reactContext, Manifest.permission.ACCESS_COARSE_LOCATION)
    if (fine != PackageManager.PERMISSION_GRANTED && coarse != PackageManager.PERMISSION_GRANTED) {
      promise.reject("PERMISSION_DENIED", "Bạn cần cấp quyền vị trí để tự động lấy địa chỉ hiện tại.")
      return
    }

    val manager = reactContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
    if (manager == null) {
      promise.reject("LOCATION_UNAVAILABLE", "Thiết bị không hỗ trợ dịch vụ định vị.")
      return
    }

    val gpsEnabled = runCatching { manager.isProviderEnabled(LocationManager.GPS_PROVIDER) }.getOrDefault(false)
    val netEnabled = runCatching { manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER) }.getOrDefault(false)
    if (!gpsEnabled && !netEnabled) {
      promise.reject("LOCATION_DISABLED", "Vui lòng bật GPS / Vị trí trên điện thoại rồi thử lại.")
      return
    }

    val now = System.currentTimeMillis()
    val lastCandidates = listOfNotNull(
      if (gpsEnabled) runCatching { manager.getLastKnownLocation(LocationManager.GPS_PROVIDER) }.getOrNull() else null,
      if (netEnabled) runCatching { manager.getLastKnownLocation(LocationManager.NETWORK_PROVIDER) }.getOrNull() else null,
    )
    val bestRecent = lastCandidates
      .filter { now - it.time <= 90_000L }
      .minByOrNull { it.accuracy }
    if (bestRecent != null) {
      resolveLocation(promise, bestRecent)
      return
    }

    val mainHandler = Handler(Looper.getMainLooper())
    val settled = AtomicBoolean(false)
    val listeners = mutableListOf<LocationListener>()

    fun cleanup() {
      mainHandler.post {
        for (l in listeners) {
          runCatching { manager.removeUpdates(l) }
        }
        listeners.clear()
      }
    }

    val timeoutRunnable = Runnable {
      if (settled.compareAndSet(false, true)) {
        cleanup()
        val fallback = lastCandidates.maxByOrNull { it.time }
        if (fallback != null) {
          resolveLocation(promise, fallback)
        } else {
          promise.reject("LOCATION_TIMEOUT", "Chưa lấy được tín hiệu vị trí. Hãy kiểm tra GPS và thử lại.")
        }
      }
    }

    mainHandler.post {
      val listener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
          if (settled.compareAndSet(false, true)) {
            mainHandler.removeCallbacks(timeoutRunnable)
            cleanup()
            resolveLocation(promise, location)
          }
        }

        @Deprecated("Deprecated in Java")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
        override fun onProviderEnabled(provider: String) {}
        override fun onProviderDisabled(provider: String) {}
      }
      listeners.add(listener)

      try {
        if (netEnabled) {
          manager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 0L, 0f, listener, Looper.getMainLooper())
        }
        if (gpsEnabled) {
          manager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 0L, 0f, listener, Looper.getMainLooper())
        }
        mainHandler.postDelayed(timeoutRunnable, 12_000L)
      } catch (err: Exception) {
        if (settled.compareAndSet(false, true)) {
          cleanup()
          promise.reject("LOCATION_FAILED", err.message ?: "Không thể lấy vị trí hiện tại.", err)
        }
      }
    }
  }

  private fun resolveLocation(promise: Promise, loc: Location) {
    val map = Arguments.createMap().apply {
      putDouble("lat", loc.latitude)
      putDouble("lng", loc.longitude)
      putDouble("accuracy", loc.accuracy.toDouble())
    }
    promise.resolve(map)
  }

  companion object {
    private const val REQUEST_PICK_IMAGES = 9142
  }
}
