package expo.modules.pulsecountdown

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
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
}

/** Step A of tech spec 7: a system-drawn countdown in an ongoing notification. */
object CountdownNotifier {
  // Same id and settings as the channel the JS side creates. A channel cannot
  // change after it is created, so change the id if these settings change.
  const val CHANNEL_ID = "pulse_prompt"
  private const val NOTIFICATION_ID = 4711
  private val VIBRATION = longArrayOf(0, 400, 200, 400)

  fun ensureChannel(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(CHANNEL_ID) != null) return
    val ch = NotificationChannel(CHANNEL_ID, "Festival Pulse prompts", NotificationManager.IMPORTANCE_HIGH)
    ch.enableVibration(true)
    ch.vibrationPattern = VIBRATION
    ch.lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
    nm.createNotificationChannel(ch)
  }

  fun show(ctx: Context, p: CountdownProps) {
    ensureChannel(ctx)
    val now = System.currentTimeMillis()
    val showAt = p.showAtDevice.toLong()
    val expiresAt = p.expiresAtDevice.toLong()

    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("pulse://prompt/${p.promptId}"))
      .setPackage(ctx.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val pending = PendingIntent.getActivity(
      ctx, p.promptId.hashCode(), intent,
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    val label = p.label.ifBlank { "Get ready to film" }
    val builder = NotificationCompat.Builder(ctx, CHANNEL_ID)
      .setSmallIcon(ctx.applicationInfo.icon)
      .setContentTitle("Festival Pulse")
      .setContentText("$label · Tap to film")
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setAutoCancel(true)
      .setVibrate(VIBRATION)
      .setWhen(showAt)
      .setShowWhen(true)
      .setUsesChronometer(true)
      .setChronometerCountDown(true)
      .setContentIntent(pending)
      // Step C: ask for promotion to a Live Update (Android 16+). Ignored elsewhere.
      .setRequestPromotedOngoing(true)
    if (expiresAt > now) builder.setTimeoutAfter(expiresAt - now)

    try {
      NotificationManagerCompat.from(ctx).notify(p.promptId, NOTIFICATION_ID, builder.build())
    } catch (e: SecurityException) {
      // Notification permission missing: the in-app countdown still runs.
    }
  }

  fun cancel(ctx: Context, promptId: String) {
    NotificationManagerCompat.from(ctx).cancel(promptId, NOTIFICATION_ID)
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

class PulseCountdownModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not ready" }

  override fun definition() = ModuleDefinition {
    Name("PulseCountdown")

    Function("showCountdown") { props: CountdownProps -> CountdownNotifier.show(context, props) }
    Function("cancel") { promptId: String -> CountdownNotifier.cancel(context, promptId) }
    Function("canPromote") { CountdownNotifier.canPromote(context) }
    Function("openPromotionSettings") { CountdownNotifier.openPromotionSettings(context) }
  }
}
