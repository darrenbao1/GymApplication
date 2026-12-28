package fyi.darnfel.gymtracker

import android.app.*
import android.content.*
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build

class RestReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val alarms = RestAlarms(context)
        if (intent.action == "rest") alarms.fire(intent.getLongExtra("end", 0))
        else alarms.restore()
    }
}

class RestAlarms(private val context: Context) {
    private val prefs = context.getSharedPreferences("alarm", Context.MODE_PRIVATE)
    private val manager = context.getSystemService(AlarmManager::class.java)!!
    private val notifications = context.getSystemService(NotificationManager::class.java)!!
    private val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    private val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java).setAction("openWorkout"), flags)
    private val channel = "rest-alarm"
    private val end get() = prefs.getLong("end", 0)
    val exact get() = Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms()
    val enabled get() = notifications.areNotificationsEnabled() &&
        notifications.getNotificationChannel(channel).importance != NotificationManager.IMPORTANCE_NONE

    init {
        notifications.createNotificationChannel(NotificationChannel(channel, "Rest complete",
            NotificationManager.IMPORTANCE_HIGH).apply {
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 400, 180, 400, 180, 400)
            setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
                AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
        })
    }

    private fun pending(time: Long) = PendingIntent.getBroadcast(context, 1,
        Intent(context, RestReceiver::class.java).setAction("rest").putExtra("end", time), flags)

    fun schedule(time: Long) {
        if (time == end && time > 0) return
        manager.cancel(pending(0))
        notifications.cancel(1)
        prefs.edit().putLong("end", time).commit()
        if (time > 0) restore()
    }

    fun restore() {
        val time = end
        if (time <= System.currentTimeMillis()) return
        // Alarm-clock alarms avoid idle-mode batching between short consecutive sets.
        if (exact) try {
            manager.setAlarmClock(AlarmManager.AlarmClockInfo(time, open), pending(time))
            return
        } catch (_: SecurityException) {
            // Special access can be revoked while the app is running.
        }
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, pending(time))
    }

    fun fire(time: Long) {
        if (time <= 0 || time != end || !enabled) return
        val notification = Notification.Builder(context, channel)
            .setSmallIcon(R.drawable.timer).setContentTitle("Rest complete")
            .setContentText("Ready for your next set?").setCategory(Notification.CATEGORY_ALARM)
            .setContentIntent(open).setAutoCancel(true).setTimeoutAfter(15000).build()
        notifications.notify(1, notification)
    }
}
