package app.hunter.system

import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Descanso entre series. Se guarda la hora a la que termina y Android despierta la aplicación entonces,
 * así que sigue contando con la pantalla apagada o con la aplicación cerrada.
 */
class Rest(private val context: Context) {
    data class Running(val end: Long, val totalSec: Int) { fun left(now: Long) = ((end - now + 999) / 1000).coerceAtLeast(0).toInt() }

    private val prefs = context.getSharedPreferences("descanso", Context.MODE_PRIVATE)
    private val alarms = context.getSystemService(AlarmManager::class.java)
    private val notices = context.getSystemService(NotificationManager::class.java)
    private val _state = MutableStateFlow(read())
    val state = _state.asStateFlow()

    init {
        notices.createNotificationChannel(NotificationChannel(COUNTING, "Cuenta del descanso", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
        // La vibración la pone la aplicación. El sonido, la notificación: Android 17 silencia a las aplicaciones en segundo plano.
        notices.createNotificationChannel(NotificationChannel(OVER_LOUD, "Fin del descanso, con sonido", NotificationManager.IMPORTANCE_HIGH).apply { enableVibration(false); setShowBadge(false) })
        notices.createNotificationChannel(NotificationChannel(OVER, "Fin del descanso, sin sonido", NotificationManager.IMPORTANCE_HIGH).apply { setSound(null, null); enableVibration(false); setShowBadge(false) })
    }

    fun start(seconds: Int, sound: Boolean, vibrate: Boolean) {
        if (seconds <= 0) return stop()
        prefs.edit().putBoolean("sound", sound).putBoolean("vibrate", vibrate).apply()
        run(Running(System.currentTimeMillis() + seconds * 1000L, seconds))
    }
    fun add(seconds: Int) { read()?.let { run(Running(it.end + seconds * 1000L, it.totalSec + seconds)) } }
    /** Tras conceder el permiso, la cuenta en marcha aparece también como notificación. */
    fun show() { read()?.let(::run) }
    fun stop() {
        prefs.edit().remove("end").remove("total").apply()
        _state.value = null
        alarms.cancel(alarm()); clear()
    }

    /** Ha llegado la hora. `done` se llama cuando termina de sonar. */
    fun over(done: () -> Unit) {
        val r = prefs.getLong("end", 0); val late = System.currentTimeMillis() - r
        if (r == 0L || late < -1000) return done() // Se saltó o se alargó mientras llegaba el aviso.
        stop()
        // Si termina muy tarde, por ejemplo con el teléfono apagado, no tiene sentido sonar.
        val alert = late <= 15_000; val sound = alert && prefs.getBoolean("sound", true); val visible = context.app.visible
        if (!visible && notices.areNotificationsEnabled()) notices.notify(OVER_NOTICE, notice(if (sound) OVER_LOUD else OVER, "Descanso terminado", "Toca la siguiente serie.").setAutoCancel(true).setTimeoutAfter(10 * 60_000).build())
        if (alert && prefs.getBoolean("vibrate", true)) vibrate()
        if (visible && sound) beep(done) else done()
    }

    @SuppressLint("MissingPermission", "ScheduleExactAlarm")
    private fun run(r: Running) {
        prefs.edit().putLong("end", r.end).putInt("total", r.totalSec).apply()
        _state.value = r; notices.cancel(OVER_NOTICE)
        if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) alarms.setAlarmClock(AlarmManager.AlarmClockInfo(r.end, open()), alarm())
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, r.end, alarm())
        if (notices.areNotificationsEnabled()) notices.notify(NOTICE, notice(COUNTING, "Descanso", "Te avisaré cuando termine.")
            .setOngoing(true).setOnlyAlertOnce(true).setWhen(r.end).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true).setTimeoutAfter((r.end - System.currentTimeMillis() + 2000).coerceAtLeast(1000))
            .addAction(action("+15 s", ADD, 2)).addAction(action("Saltar", SKIP, 3)).build())
    }
    /** Quita las notificaciones. El aviso de fin usa otra: si no, Android no la haría sonar al cambiarla. */
    fun clear() { notices.cancel(NOTICE); notices.cancel(OVER_NOTICE) }
    private fun read(): Running? = prefs.getLong("end", 0).takeIf { it > System.currentTimeMillis() }?.let { Running(it, prefs.getInt("total", 1).coerceAtLeast(1)) }

    private fun notice(channel: String, title: String, text: String) = Notification.Builder(context, channel).setSmallIcon(R.drawable.ic_rest).setColor(0xFF38B6FF.toInt())
        .setContentTitle(title).setContentText(text).setContentIntent(open()).setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC)
    private fun open() = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), FLAGS)
    private fun alarm() = send(OVER_ACTION, 1)
    private fun send(action: String, code: Int) = PendingIntent.getBroadcast(context, code, Intent(context, RestReceiver::class.java).setAction(action), FLAGS)
    private fun action(label: String, action: String, code: Int) = Notification.Action.Builder(null, label, send(action, code)).build()

    private fun vibrate() {
        val vibrator = context.getSystemService(Vibrator::class.java); val effect = VibrationEffect.createWaveform(longArrayOf(0, 250, 120, 250, 120, 400), -1)
        // Como alarma: con la aplicación en segundo plano, Android descarta las demás vibraciones.
        if (Build.VERSION.SDK_INT >= 33) vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
        else @Suppress("DEPRECATION") vibrator.vibrate(effect, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
    }
    /** Respeta el modo silencio y no interrumpe la música. */
    private fun beep(done: () -> Unit) {
        val tone = try { ToneGenerator(AudioManager.STREAM_NOTIFICATION, 90) } catch (_: RuntimeException) { return done() }
        val main = Handler(Looper.getMainLooper())
        tone.startTone(ToneGenerator.TONE_PROP_BEEP2, 250)
        main.postDelayed({ tone.startTone(ToneGenerator.TONE_PROP_ACK, 400) }, 350)
        main.postDelayed({ tone.release(); done() }, 900)
    }

    companion object {
        private const val COUNTING = "descanso"; private const val OVER = "descanso-fin"; private const val OVER_LOUD = "descanso-fin-sonido"; private const val NOTICE = 1; private const val OVER_NOTICE = 2
        private const val FLAGS = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        const val OVER_ACTION = "app.hunter.FIN"; const val ADD = "app.hunter.MAS"; const val SKIP = "app.hunter.SALTAR"
    }
}

class RestReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val rest = context.app.rest
        when (intent.action) {
            Rest.ADD -> rest.add(15)
            Rest.SKIP -> rest.stop()
            Rest.OVER_ACTION -> { val pending = goAsync(); rest.over(pending::finish) }
        }
    }
}
