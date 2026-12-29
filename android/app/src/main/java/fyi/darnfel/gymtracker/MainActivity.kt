package fyi.darnfel.gymtracker

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.*
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import androidx.activity.compose.*
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import kotlinx.coroutines.delay

val blue = Color(0xff2244f5)
val ink = Color(0xff111b3d)
val pale = Color(0xffeaf0ff)
val mint = Color(0xffd8f7ea)
val orange = Color(0xffff6630)

class MainActivity : ComponentActivity() {
    private val account by viewModels<Account>()
    private var resume by mutableIntStateOf(0)
    override fun onResume() {
        super.onResume()
        resume++
        account.alarms.restore()
        if (account.pending) account.refresh()
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.action == "openWorkout") account.tab = 1
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MaterialTheme(colorScheme = lightColorScheme(primary = blue, onSurface = ink,
                background = Color(0xfff5f7ff), surface = Color.White, secondaryContainer = pale)) {
                Tracker(account, resume)
            }
        }
    }
}

@Composable fun Panel(content: @Composable ColumnScope.() -> Unit) {
    Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(22.dp), border = BorderStroke(1.dp, Color(0xffced7ff))) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp), content = content)
    }
}
@Composable fun Heading(text: String) = Text(text, fontSize = 20.sp, fontWeight = FontWeight.Bold)
@Composable fun Hint(text: String) = Text(text, color = Color(0xff48587f), fontSize = 14.sp)
@Composable fun Action(label: String, enabled: Boolean = true, click: () -> Unit) {
    Button(onClick = click, enabled = enabled, modifier = Modifier.fillMaxWidth()) { Text(label) }
}
@Composable fun Link(label: String, click: () -> Unit) {
    TextButton(onClick = click) { Text(label) }
}
@Composable fun Field(label: String, value: String, change: (String) -> Unit) {
    OutlinedTextField(value, change, singleLine = true, modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp), label = { Text(label) })
}
@Composable fun Choices(selected: String, values: List<String>, choose: (String) -> Unit) {
    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        values.forEach { v -> FilterChip(selected == v, { choose(v) }, { Text(v) }) }
    }
}
@Composable fun Confirm(label: String, prompt: String, action: () -> Unit) {
    var show by remember { mutableStateOf(false) }
    Link(label) { show = true }
    if (show) AlertDialog(onDismissRequest = { show = false }, title = { Heading(label) },
        text = { Text(prompt) }, confirmButton = { Link(label) { show = false; action() } },
        dismissButton = { Link("Cancel") { show = false } })
}

@Composable private fun Tracker(a: Account, resume: Int) {
    val activity = LocalContext.current as Activity
    val data = a.data
    val accountKey = data?.optJSONObject("user")?.str("id") ?: "local"
    var journal by remember(a.mode, a.tab, accountKey) { mutableStateOf("") }
    val tabs = listOf("Plan", "Workout", "History", "Social", "Profile")
    val icons = listOf(Icons.Default.DateRange, Icons.Default.PlayArrow, Icons.AutoMirrored.Filled.List, Icons.Default.AccountCircle, Icons.Default.Person)
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        a.notice = if (it) "Rest alerts enabled" else "Enable notifications in Android settings for audible alerts."
    }
    fun ask() {
        if (Build.VERSION.SDK_INT >= 33) permission.launch(android.Manifest.permission.POST_NOTIFICATIONS)
        else activity.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName))
    }
    LaunchedEffect(a.mode) {
        if (a.mode.isNotBlank() && !a.alarms.enabled && Build.VERSION.SDK_INT >= 33) ask()
    }
    Scaffold(bottomBar = {
        if (data != null) NavigationBar(containerColor = Color.White) {
            tabs.forEachIndexed { i, title ->
                NavigationBarItem(a.tab == i, { a.tab = i }, icon = { Icon(icons[i], null) }, label = { Text(title) })
            }
        }
    }) { padding ->
        Column(Modifier.padding(padding).imePadding().fillMaxSize()) {
            Row(Modifier.fillMaxWidth().background(Color.White).padding(horizontal = 16.dp).heightIn(min = 58.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                Image(painterResource(R.drawable.gym), null, Modifier.size(34.dp))
                Heading("GymTracker")
                Spacer(Modifier.weight(1f))
                if (journal.isNotEmpty()) Link("Profile") { journal = "" }
                else if (a.tab == 3 && a.mode == "cloud") Link("Refresh") { a.friends() }
                else if (a.mode == "cloud") Link(if (a.pending) "Sync edits" else "Refresh") { a.refresh() }
                else if (data != null) Hint("On device")
            }
            if (a.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (a.notice.isNotBlank()) Surface(color = Color(0xffffeadc)) {
                Row(Modifier.padding(start = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(a.notice, Modifier.weight(1f), fontSize = 14.sp)
                    Link("Close") { a.notice = "" }
                }
            }
            if (data != null && data.endTime() > 0) Countdown(a, data)
            key(a.mode, a.tab, accountKey, journal) {
                val scroll = rememberScrollState()
                Column(Modifier.fillMaxSize().verticalScroll(scroll).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    if (data == null) {
                        Banner("Track your lifts.\nSee your progress.", "Plan your days. Log each set. See what changed.")
                        Panel {
                            Heading("Ready to train?")
                            Action("Sign in with Google", !a.busy) { a.login(activity) }
                            Hint("Use your GymTracker plans and history from the web.")
                            OutlinedButton({ a.local() }, Modifier.fillMaxWidth(), enabled = !a.busy) {
                                Text("Train on this phone")
                            }
                            Hint("Local workouts stay separate from your Google account. Try the 10-second alarm in Profile.")
                        }
                    } else when (a.tab) {
                        0 -> Plans(a, data)
                        1 -> Workout(a, data)
                        2 -> History(data)
                        3 -> Friends(a, resume)
                        4 -> if (journal.isEmpty()) Profile(a, data, resume, { journal = it }) { ask() }
                        else Journal(journal, accountKey, resume, scroll, { journal = it }) { journal = "" }
                    }
                }
            }
        }
    }
}

@Composable fun Banner(title: String, detail: String) {
    Box(Modifier.fillMaxWidth().background(blue, RoundedCornerShape(22.dp))) {
        Canvas(Modifier.matchParentSize()) {
            for (i in 1..4) drawCircle(Color.White.copy(alpha = .12f), size.height * (.4f + i * .2f),
                androidx.compose.ui.geometry.Offset(size.width, size.height),
                style = androidx.compose.ui.graphics.drawscope.Stroke(8.dp.toPx()))
        }
        Column(Modifier.padding(20.dp)) {
            Text(title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 27.sp, lineHeight = 31.sp)
            Spacer(Modifier.height(6.dp))
            Text(detail, color = Color.White, fontSize = 15.sp)
        }
    }
}

@Composable private fun Countdown(a: Account, data: Obj) {
    val end = data.endTime()
    var now by remember(end) { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(end) {
        while (now < end) { delay(250); now = System.currentTimeMillis() }
    }
    val left = (end - now + 999) / 1000
    val timer = data.getJSONObject("phoneRest")
    Row(Modifier.fillMaxWidth().background(if (left > 0) pale else mint).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Text(if (left > 0) "Rest  %d:%02d".format(left/60, left%60) else "Rest complete",
            fontWeight = FontWeight.Bold, color = blue, modifier = Modifier.weight(1f))
        if (left > 0) Link("+30 s") { a.rest(end + 30000, timer.str("key"), timer.optInt("index")) }
        Link(if (left > 0) "Stop" else "Done") { a.rest(0) }
    }
}

@Composable private fun Profile(a: Account, data: Obj, resume: Int, open: (String) -> Unit, ask: () -> Unit) {
    val activity = LocalContext.current as Activity
    val user = data.optJSONObject("user")
    Banner(user?.str("name") ?: "On this phone", user?.str("email") ?: "Local workouts • No cloud sync")
    Panel {
        Heading("Daily health")
        Hint("Private on this phone")
        Action("MyFitnessPal nutrition") { open("Nutrition") }
        Link("Log weight & view trend") { open("Weight") }
    }
    Panel {
        Heading("Rest alerts")
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Start after each set", Modifier.weight(1f))
            Switch(a.auto, { a.changeAuto(it) })
        }
        val enabled = remember(resume, a.notice) { a.alarms.enabled }
        val exact = remember(resume) { a.alarms.exact }
        if (!enabled) Link("Enable notifications", ask)
        if (!exact) {
            Hint("Android may delay your alarm. Allow alarms & reminders for precise timing.")
            Link("Allow precise alarms") {
                activity.startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                    Uri.parse("package:" + activity.packageName)))
            }
        }
        Hint("Uses alarm volume and vibration. Check Do Not Disturb and channel settings if it’s silent.")
        Action("Test alarm in 10 seconds", data.endTime() == 0L) { a.rest(System.currentTimeMillis() + 10000) }
        Link("Sound and vibration settings") {
            activity.startActivity(Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
                .putExtra(Settings.EXTRA_CHANNEL_ID, "rest-alarm"))
        }
    }
    Panel {
        val profile = data.getJSONObject("profile")
        var unit by remember { mutableStateOf(profile.str("unit")) }
        var step by remember { mutableStateOf(profile.str("step")) }
        var goal by remember { mutableStateOf(profile.str("goal")) }
        Heading("Training preferences")
        Choices(unit, listOf("kg", "lb")) { unit = it }
        Field("Weight step", step) { step = it }
        Choices(goal, listOf("muscle", "strength", "fitness")) { goal = it }
        Action("Save preferences", !a.busy && valid(step, .01, 1000.0)) {
            a.send(obj("action" to "save-profile", "profile" to obj("unit" to unit,
                "step" to step.toDouble(), "goal" to goal))) { a.notice = "Preferences saved" }
        }
    }
    if (a.mode == "cloud") {
        if (a.pending) Confirm("Reload server copy", "Discard unsynced set edits on this phone?") { a.refresh(true) }
        Link("Reconnect Google account") { a.login(activity) }
    }
    Link(if (user == null) "Leave local mode" else "Sign out") { a.logout() }
}
