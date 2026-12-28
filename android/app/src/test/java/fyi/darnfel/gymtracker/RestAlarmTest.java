package fyi.darnfel.gymtracker;

import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35,packageName="fyi.darnfel.gymtracker")
public class RestAlarmTest {
 @Test public void schedulesFallbackAndExactAlarmsAndPostsOnlyCurrentAlert() throws Exception {
  var a=Robolectric.buildActivity(MainActivity.class).setup().get();
  var model=new androidx.lifecycle.ViewModelProvider(a).get(Account.class);
  model.local();
  Assert.assertTrue(model.getData().getJSONArray("exercises").length()>0);
  var alarms = (android.app.AlarmManager)a.getSystemService("alarm");
  org.robolectric.shadows.ShadowAlarmManager.setCanScheduleExactAlarms(false);
  long deadline = System.currentTimeMillis()+120000;
  model.rest(deadline,"",-1);
  Assert.assertNotNull(Shadows.shadowOf(alarms).peekNextScheduledAlarm());
  model.rest(0,"",-1);
  org.robolectric.shadows.ShadowAlarmManager.setCanScheduleExactAlarms(true);
  model.rest(deadline,"",-1);
  var nm=(android.app.NotificationManager)a.getSystemService("notification");
  model.getAlarms().fire(deadline-1);
  Assert.assertEquals(0,nm.getActiveNotifications().length);
  model.getAlarms().fire(deadline);
  Assert.assertEquals(1,nm.getActiveNotifications().length);
  Assert.assertNotNull(nm.getNotificationChannel("rest-alarm").getSound());
  Assert.assertTrue(nm.getNotificationChannel("rest-alarm").shouldVibrate());
  Assert.assertNotNull(alarms.getNextAlarmClock());
  model.rest(0,"",-1);
  Assert.assertNull(alarms.getNextAlarmClock());
 }
}
