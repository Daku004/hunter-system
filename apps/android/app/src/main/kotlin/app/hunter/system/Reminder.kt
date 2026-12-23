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
import android.os.Build
import android.util.Log
import app.hunter.system.ui.ReminderView
import app.hunter.system.ui.reader
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.decodeFromJsonElement

/**
 * Aviso de los días con entrenamiento. El motor dice qué días tocan; aquí solo se programa el primero que falte.
 * Sin alarma exacta, Android puede retrasarlo hasta una hora.
 */
class Reminder(private val context: Context) {
    private val alarms = context.getSystemService(AlarmManager::class.java)
    private val notices = context.getSystemService(NotificationManager::class.java)
    init { notices.createNotificationChannel(NotificationChannel(CHANNEL, "Recordatorio de entrenamiento", NotificationManager.IMPORTANCE_DEFAULT)) }

    /** Con `due`, además avisa si hoy sigue pendiente. */
    @SuppressLint("MissingPermission", "ScheduleExactAlarm")
    suspend fun sync(due: Boolean = false) {
        val view = try { context.app.hunter.view("reminders").takeIf { it !is JsonNull }?.let { reader.decodeFromJsonElement<ReminderView>(it) } } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { Log.e("Hunter", "Recordatorio", e); return }
        val time = view?.let { LocalTime.parse(it.time) }; val today = LocalDate.now().toString()
        val now = view?.days?.find { it.date == today }
        if (now == null) notices.cancel(NOTICE)
        else if (due && notices.areNotificationsEnabled()) notices.notify(NOTICE, Notification.Builder(context, CHANNEL).setSmallIcon(R.drawable.ic_rest).setColor(0xFF38B6FF.toInt()).setContentTitle("Hunter System").setContentText(now.text).setStyle(Notification.BigTextStyle().bigText(now.text)).setCategory(Notification.CATEGORY_REMINDER).setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), FLAGS)).build())
        val next = view?.days?.map { LocalDateTime.of(LocalDate.parse(it.date), time) }?.firstOrNull { it.isAfter(LocalDateTime.now()) }
        val alarm = PendingIntent.getBroadcast(context, 10, Intent(context, ReminderReceiver::class.java).setAction(DUE), FLAGS)
        if (next == null) return alarms.cancel(alarm)
        val at = next.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm) else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm)
    }
    companion object { const val DUE = "app.hunter.TOCA"; private const val CHANNEL = "entrenamiento"; private const val NOTICE = 3; private const val FLAGS = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE }
}

/** Llega la hora, o Android ha olvidado la alarma: al reiniciar, actualizar o cambiar la hora. */
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync(); context.app.scope.launch { try { context.app.reminder.sync(intent.action == Reminder.DUE) } finally { pending.finish() } }
    }
}
