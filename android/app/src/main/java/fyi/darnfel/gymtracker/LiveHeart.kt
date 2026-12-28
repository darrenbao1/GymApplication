package fyi.darnfel.gymtracker

import android.Manifest.permission.*
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import androidx.lifecycle.*

@Composable fun LiveHeart(close: () -> Unit) {
    val activity = LocalContext.current as ComponentActivity
    val sensor = remember { HeartSensor(activity.applicationContext) }
    val permissions = if (Build.VERSION.SDK_INT >= 31) arrayOf(BLUETOOTH_SCAN, BLUETOOTH_CONNECT)
        else arrayOf(ACCESS_FINE_LOCATION)
    fun allowed() = permissions.all { activity.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
    val request = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        if (allowed()) sensor.scan() else sensor.stop("Bluetooth scan permission is required. Check app settings.")
    }
    DisposableEffect(activity) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_STOP) sensor.stop("Paused • scan again to reconnect")
        }
        activity.lifecycle.addObserver(observer)
        onDispose {
            activity.lifecycle.removeObserver(observer)
            sensor.stop()
        }
    }
    BackHandler { close() }
    Link("← Back", close)
    Banner("Live heart rate", "Live readings • Never shared with friends")
    val device = sensor.selected
    if (device != null) {
        Panel {
            Heading(device)
            val bpm = sensor.bpm
            Text(sensor.message, Modifier.background(if (bpm == null) pale else mint, CircleShape)
                .padding(horizontal = 14.dp, vertical = 7.dp), fontWeight = FontWeight.Bold)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(bpm?.toString() ?: "—", fontSize = 64.sp, lineHeight = 72.sp, fontWeight = FontWeight.Bold)
                Text("  bpm", fontSize = 22.sp, color = blue)
            }
            val values = sensor.samples
            if (values.size > 1) {
                val low = values.min()
                val high = values.max()
                Hint("Last ${values.size} readings • $low–$high bpm")
                Canvas(Modifier.fillMaxWidth().height(130.dp).padding(6.dp)) {
                    for (i in 0..3) {
                        val y = i * size.height / 3
                        drawLine(pale, Offset(0f,y), Offset(size.width,y), 1.dp.toPx())
                    }
                    fun point(i: Int) = Offset(size.width*i/values.lastIndex,
                        size.height * (1f - (values[i] - low + 2f)/(high - low + 4f)))
                    val coral = Color(0xffee5947)
                    for (i in 1..values.lastIndex) drawLine(coral,point(i-1),point(i),2.5.dp.toPx())
                    drawCircle(coral,5.dp.toPx(),point(values.lastIndex))
                }
            }
            Action("Disconnect") { sensor.stop() }
        }
    } else {
        Panel {
            Heading("Garmin Connect IQ")
            Hint("Original Venu • Sync with Garmin Connect, choose your watch below, then open the GymTracker companion on the watch.")
            if (sensor.watches.isNotEmpty()) {
                sensor.watches.toList().forEach { watch ->
                    Action("Listen to " + (watch.friendlyName ?: "Garmin watch")) { sensor.listen(watch) }
                }
            }
            if (sensor.usingGarmin) Text(sensor.message, color = blue)
            if (sensor.usingGarmin && sensor.scanning) Link("Cancel") { sensor.stop() }
            else Action("Find Garmin watches", !sensor.scanning) { sensor.findWatches() }
        }
        Panel {
            Heading("Bluetooth broadcast")
            Text("Turn on Broadcast Heart Rate on your watch, then choose it below.")
            Hint("Forerunner 265 • Hold UP → Health & Wellness → Wrist Heart Rate → Broadcast Heart Rate. Start the broadcast.")
            Hint("For Bluetooth watches and chest straps. Use Connect IQ above for the original Venu.")
            if (Build.VERSION.SDK_INT < 31) Hint("Android requires location permission to scan. GymTracker does not read your location.")
            if (!sensor.usingGarmin) Text(sensor.message, color = blue)
            sensor.devices.toList().forEach { device ->
                OutlinedButton(onClick = { sensor.connect(device) }, modifier = Modifier.fillMaxWidth()) {
                    Text("Connect · " + device.label)
                }
            }
            if (sensor.scanning && !sensor.usingGarmin) {
                LinearProgressIndicator(Modifier.fillMaxWidth())
                Link("Stop scan") { sensor.stop("Scan stopped") }
            } else Action("Scan for sensors", !sensor.scanning) {
                if (allowed()) sensor.scan() else request.launch(permissions)
            }
        }
    }
    Hint("Connect IQ routes readings through Garmin Connect. GymTracker clears them when you disconnect, leave this page or background the app.")
}
