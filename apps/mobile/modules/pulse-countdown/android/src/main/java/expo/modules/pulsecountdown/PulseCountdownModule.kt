package expo.modules.pulsecountdown

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class CountdownProps : Record {
  @Field val promptId: String = ""
  @Field val label: String = ""
  @Field val showAtDevice: Double = 0.0
  @Field val expiresAtDevice: Double = 0.0
  /** False when the app is open: the Prompt screen gives its own haptics. */
  @Field val vibrate: Boolean = true
}

/** The countdown shown to the user always runs from this many seconds to zero. */
const val COUNTDOWN_SECONDS = 10

/** Notifications for one prompt, in three phases (design spec 8). */
object CountdownNotifier {
  // Same id as the channel the JS side creates. A channel cannot change after
  // it is created, so change the id if these settings change.
  const val CHANNEL_ID = "pulse_prompt"
  const val NOTIFICATION_ID = 4711
  private const val ACCENT = 0xFFFF93D9.toInt()
  private val CHANNEL_VIBRATION = longArrayOf(0, 120, 120, 120, 120, 500)

  enum class Phase { WAITING, COUNTING, FILM_NOW }

  fun ensureChannel(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(CHANNEL_ID) != null) return
    val ch = NotificationChannel(CHANNEL_ID, "Pulse prompts", NotificationManager.IMPORTANCE_HIGH)
    ch.enableVibration(true)
    ch.vibrationPattern = CHANNEL_VIBRATION
    ch.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    nm.createNotificationChannel(ch)
  }

  private fun smallIcon(ctx: Context): Int {
    // White swirl from the expo-notifications plugin's "icon" option.
    val id = ctx.resources.getIdentifier("notification_icon", "drawable", ctx.packageName)
    return if (id != 0) id else ctx.applicationInfo.icon
  }

  private fun openIntent(ctx: Context, promptId: String): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("pulse://prompt/$promptId"))
      .setPackage(ctx.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(
      ctx, promptId.hashCode(), intent,
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
  }

  fun build(ctx: Context, p: Countdown, phase: Phase): Notification {
    ensureChannel(ctx)
    val now = System.currentTimeMillis()
    val showAt = p.showAtDevice
    val expiresAt = p.expiresAtDevice
    val stage = p.label.ifBlank { "Pulse" }
    val b = NotificationCompat.Builder(ctx, CHANNEL_ID)
      .setSmallIcon(smallIcon(ctx))
      .setColor(ACCENT)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOnlyAlertOnce(true)
      // Android 12+ holds a foreground service's notification back for up to 10 s, which is the whole
      // countdown: the buzzes ran with nothing on screen until "Film now". Show it at once.
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setContentIntent(openIntent(ctx, p.promptId))
      // Step C: ask for promotion to a Live Update (Android 16+). Ignored elsewhere.
      .setRequestPromotedOngoing(true)
    when (phase) {
      Phase.WAITING -> b
        .setContentTitle("Pulse · $stage")
        .setContentText("Get ready. Phone up soon.")
        .setOngoing(true)
        .setShowWhen(false)
      Phase.COUNTING -> b
        .setContentTitle("Pulse · $stage")
        .setContentText("Phone up. Filming in…")
        .setOngoing(true)
        .setWhen(showAt)
        .setShowWhen(true)
        .setUsesChronometer(true)
        .setChronometerCountDown(true)
      Phase.FILM_NOW -> b
        .setContentTitle("Film now")
        .setContentText("Tap and hold to record")
        .setOngoing(false)
        .setAutoCancel(true)
        .setShowWhen(false)
    }
    // NIBIRU look (design spec 8, mockups): a black card with PULSE and the stage pill, a large pink
    // timer and a muted line. The standard title and text above stay for screen readers and fallbacks.
    val card = card(ctx, stage, phase, showAt - now)
    b.setStyle(NotificationCompat.DecoratedCustomViewStyle())
      .setCustomContentView(card)
      .setCustomBigContentView(card)
      .setCustomHeadsUpContentView(card)
      .setColorized(true)
      .setColor(0xFF000000.toInt())
    if (expiresAt > now) b.setTimeoutAfter(expiresAt - now)
    return b.build()
  }

  private fun card(ctx: Context, stage: String, phase: Phase, msToZero: Long): RemoteViews {
    val v = RemoteViews(ctx.packageName, R.layout.pulse_countdown)
    v.setTextViewText(R.id.pulse_stage, stage)
    val counting = phase == Phase.COUNTING
    v.setViewVisibility(R.id.pulse_timer, if (counting) View.VISIBLE else View.GONE)
    v.setViewVisibility(R.id.pulse_big, if (counting) View.GONE else View.VISIBLE)
    when (phase) {
      Phase.WAITING -> {
        v.setTextViewText(R.id.pulse_big, "Get ready")
        v.setTextViewText(R.id.pulse_text, "Phone up soon.")
      }
      Phase.COUNTING -> {
        v.setChronometer(R.id.pulse_timer, SystemClock.elapsedRealtime() + msToZero, null, true)
        v.setChronometerCountDown(R.id.pulse_timer, true)
        v.setTextViewText(R.id.pulse_text, "Phone up. Filming in…")
      }
      Phase.FILM_NOW -> {
        v.setTextViewText(R.id.pulse_big, "Film now")
        v.setTextViewText(R.id.pulse_text, "Tap and hold to record")
      }
    }
    return v
  }

  // One prompt at a time, so one id and no tag: the service notification uses the same id.
  fun post(ctx: Context, p: Countdown, phase: Phase) {
    try {
      NotificationManagerCompat.from(ctx).notify(NOTIFICATION_ID, build(ctx, p, phase))
    } catch (e: SecurityException) {
      // Notification permission missing: the in-app countdown still runs.
    }
  }

  /** Step A: a plain notification, used when the service cannot start. */
  fun showWithoutService(ctx: Context, p: Countdown) {
    val phase = if (p.showAtDevice - System.currentTimeMillis() > 0) Phase.COUNTING else Phase.FILM_NOW
    post(ctx, p, phase)
  }

  fun cancel(ctx: Context) {
    NotificationManagerCompat.from(ctx).cancel(NOTIFICATION_ID)
  }

  fun canPromote(ctx: Context): Boolean {
    if (Build.VERSION.SDK_INT < 36) return false
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    return try { nm.canPostPromotedNotifications() } catch (e: Throwable) { false }
  }

  fun openPromotionSettings(ctx: Context) {
    val action = if (Build.VERSION.SDK_INT >= 36) {
      "android.settings.APP_NOTIFICATION_PROMOTION_SETTINGS"
    } else {
      Settings.ACTION_APP_NOTIFICATION_SETTINGS
    }
    val intent = Intent(action)
      .putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    try {
      ctx.startActivity(intent)
    } catch (e: Throwable) {
      ctx.startActivity(
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
          .putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    }
  }
}

/** Buzzes with alarm usage, so it still works with the phone on silent. */
object Buzzer {
  private fun vibrator(ctx: Context): Vibrator =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      (ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      ctx.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
    }

  fun buzz(ctx: Context, ms: Long) {
    try {
      val v = vibrator(ctx)
      val effect = VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        v.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
      } else {
        @Suppress("DEPRECATION")
        v.vibrate(effect, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
      }
    } catch (e: Throwable) {
      // No vibrator or not allowed: the countdown still shows.
    }
  }
}

class PulseCountdownModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not ready" }

  override fun definition() = ModuleDefinition {
    Name("PulseCountdown")

    Function("showCountdown") { props: CountdownProps -> PulseCountdownService.start(context, props.toCountdown()) }
    Function("cancel") { promptId: String ->
      PulseCountdownService.stop(context, promptId)
      CountdownNotifier.cancel(context)
    }
    Function("canPromote") { CountdownNotifier.canPromote(context) }
    Function("openPromotionSettings") { CountdownNotifier.openPromotionSettings(context) }
  }
}
