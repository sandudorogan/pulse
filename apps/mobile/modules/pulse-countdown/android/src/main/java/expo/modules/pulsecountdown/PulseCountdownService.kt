package expo.modules.pulsecountdown

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/** A prompt as the service needs it. Times are on this phone's clock. */
data class Countdown(
  val promptId: String,
  val label: String,
  val showAtDevice: Long,
  val expiresAtDevice: Long,
  val vibrate: Boolean,
)

fun CountdownProps.toCountdown() =
  Countdown(promptId, label, showAtDevice.toLong(), expiresAtDevice.toLong(), vibrate)

/**
 * Tech spec 7, step B. Started from the FCM task (a high-priority message
 * allows this from the background). It owns the notification until zero:
 * - until 10 s before zero: "Get ready", no timer
 * - from 10 s: the system timer counts 10 to 0, with a short buzz every second
 * - at zero: a long buzz, then "Film now", and the service stops
 * A shortService may run for about 3 minutes; the lead is at most 60 s.
 */
class PulseCountdownService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var current: Countdown? = null
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    instance = this
  }

  override fun onDestroy() {
    handler.removeCallbacksAndMessages(null)
    releaseWakeLock()
    if (instance === this) instance = null
    super.onDestroy()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val c = intent?.let { readExtras(it) }
    if (c == null) {
      stopSelf()
      return START_NOT_STICKY
    }
    handler.removeCallbacksAndMessages(null)
    current = c
    val now = System.currentTimeMillis()
    val countFrom = c.showAtDevice - COUNTDOWN_SECONDS * 1000L
    val firstPhase = when {
      now >= c.showAtDevice -> CountdownNotifier.Phase.FILM_NOW
      now >= countFrom -> CountdownNotifier.Phase.COUNTING
      else -> CountdownNotifier.Phase.WAITING
    }
    try {
      val type = if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE else 0
      ServiceCompat.startForeground(
        this, CountdownNotifier.NOTIFICATION_ID, CountdownNotifier.build(this, c, firstPhase), type,
      )
    } catch (e: Throwable) {
      // Refused (for example FCM lowered the priority): step A only.
      CountdownNotifier.showWithoutService(this, c)
      stopSelf()
      return START_NOT_STICKY
    }
    if (firstPhase == CountdownNotifier.Phase.FILM_NOW) {
      finishAtZero(c)
      return START_NOT_STICKY
    }
    acquireWakeLock(c.showAtDevice - now + 5_000)

    at(countFrom) { CountdownNotifier.post(this, c, CountdownNotifier.Phase.COUNTING) }
    if (c.vibrate) {
      for (k in COUNTDOWN_SECONDS downTo 1) {
        val t = c.showAtDevice - k * 1000L
        if (t >= now) at(t) { Buzzer.buzz(this, 90) }
      }
    }
    at(c.showAtDevice) { finishAtZero(c) }
    return START_NOT_STICKY
  }

  override fun onTimeout(startId: Int, fgsType: Int) {
    // The shortService time is up. Leave whatever notification is showing.
    stopNow(removeNotification = false)
  }

  private fun at(timeMs: Long, block: () -> Unit) {
    val delay = timeMs - System.currentTimeMillis()
    if (delay <= 0) block() else handler.postDelayed({ block() }, delay)
  }

  private fun finishAtZero(c: Countdown) {
    if (c.vibrate) Buzzer.buzz(this, 600)
    CountdownNotifier.post(this, c, CountdownNotifier.Phase.FILM_NOW)
    stopNow(removeNotification = false)
  }

  fun cancelPrompt(promptId: String) {
    if (current?.promptId != promptId && promptId.isNotEmpty()) return
    stopNow(removeNotification = true)
  }

  private fun stopNow(removeNotification: Boolean) {
    handler.removeCallbacksAndMessages(null)
    releaseWakeLock()
    ServiceCompat.stopForeground(
      this,
      if (removeNotification) ServiceCompat.STOP_FOREGROUND_REMOVE else ServiceCompat.STOP_FOREGROUND_DETACH,
    )
    if (removeNotification) CountdownNotifier.cancel(this)
    current = null
    stopSelf()
  }

  private fun acquireWakeLock(timeoutMs: Long) {
    // Keeps the CPU awake so the per-second buzzes stay on time with the screen off.
    val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
    releaseWakeLock()
    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "pulse:countdown").apply {
      setReferenceCounted(false)
      acquire(timeoutMs.coerceIn(1_000, 120_000))
    }
  }

  private fun releaseWakeLock() {
    try { wakeLock?.takeIf { it.isHeld }?.release() } catch (e: Throwable) { }
    wakeLock = null
  }

  companion object {
    @Volatile private var instance: PulseCountdownService? = null

    fun start(ctx: Context, c: Countdown) {
      val i = Intent(ctx, PulseCountdownService::class.java)
        .putExtra("promptId", c.promptId)
        .putExtra("label", c.label)
        .putExtra("showAtDevice", c.showAtDevice)
        .putExtra("expiresAtDevice", c.expiresAtDevice)
        .putExtra("vibrate", c.vibrate)
      try {
        ContextCompat.startForegroundService(ctx, i)
      } catch (e: Throwable) {
        CountdownNotifier.showWithoutService(ctx, c)
        if (c.vibrate) Buzzer.buzz(ctx, 400)
      }
    }

    fun stop(ctx: Context, promptId: String) {
      instance?.let { s -> Handler(Looper.getMainLooper()).post { s.cancelPrompt(promptId) } }
    }

    private fun readExtras(i: Intent): Countdown? {
      val id = i.getStringExtra("promptId") ?: return null
      return Countdown(
        id,
        i.getStringExtra("label") ?: "",
        i.getLongExtra("showAtDevice", 0),
        i.getLongExtra("expiresAtDevice", 0),
        i.getBooleanExtra("vibrate", true),
      )
    }
  }
}
