package fyi.darnfel.gymtracker

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.*
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.*
import androidx.health.connect.client.records.metadata.DataOrigin
import androidx.compose.foundation.selection.selectable
import androidx.compose.ui.semantics.Role
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlinx.coroutines.*
import java.time.*
import java.time.format.DateTimeFormatter

private val readSteps = HealthPermission.getReadPermission(StepsRecord::class)
private val readSleep = HealthPermission.getReadPermission(SleepSessionRecord::class)
private const val disclosure = "GymTracker reads steps since midnight and sleep session duration from yesterday at noon until today at noon or now, whichever comes first. This can include naps. Missing data stays blank. Reading is optional and stays on this phone until you choose to share."
private const val sharing = "Sharing sends only the displayed totals and date to GymTracker. All accepted friends can see your latest update for 24 hours, including anyone you accept in that time. The server keeps one update until replaced or deleted. Stop sharing deletes it. Revoking Health Connect access stops new reads and leaves the previous update unchanged."

class HealthPrivacy : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                Column(Modifier.safeDrawingPadding().verticalScroll(rememberScrollState()).padding(24.dp),
                    verticalArrangement = Arrangement.spacedBy(20.dp)) {
                    Heading("Health Connect privacy")
                    Text(disclosure)
                    Text("Nutrition is optional. GymTracker reads daily calories, protein, fat and carbohydrates from MyFitnessPal through Health Connect. Weight entries are saved on this phone. Neither is shared with friends or groups.")
                    Text("Choose Garmin Connect only or the combined Health Connect total.")
                    Text(sharing)
                    Text("Group sync sends up to 28 days of selected daily totals per sync. Current and future group members can see shared history. Disable each metric in the group to delete its history, or leave the group.")
                    Text("To delete your shared update, go to Friends and choose Stop sharing. Manage read access in Health Connect settings. GymTracker does not write health data.")
                    Action("Close") { finish() }
                }
            }
        }
    }
}

private suspend fun readTotals(client: HealthConnectClient, source: HealthSource): Obj {
    val origins = source.packageName?.let { setOf(DataOrigin(it)) } ?: emptySet()
    val granted = client.permissionController.getGrantedPermissions()
    require(readSteps in granted || readSleep in granted) { "Allow steps or sleep in Health Connect settings." }
    val now = ZonedDateTime.now()
    val day = now.toLocalDate()
    val start = day.atStartOfDay(now.zone)
    val noon = day.atTime(12, 0).atZone(now.zone)
    val steps = if (readSteps !in granted || start == now) null else client.aggregate(
        AggregateRequest(setOf(StepsRecord.COUNT_TOTAL), TimeRangeFilter.between(start.toInstant(), now.toInstant()), dataOriginFilter = origins)
    )[StepsRecord.COUNT_TOTAL]
    val sleep = if (readSleep !in granted) null else client.aggregate(
        AggregateRequest(setOf(SleepSessionRecord.SLEEP_DURATION_TOTAL),
            TimeRangeFilter.between(noon.minusDays(1).toInstant(), minOf(noon, now).toInstant()), dataOriginFilter = origins)
    )[SleepSessionRecord.SLEEP_DURATION_TOTAL]?.toMinutes()
    return obj("localDate" to day.toString(), "steps" to steps, "sleepMinutes" to sleep)
}

@Composable private fun Totals(t: Obj) {
    val sleep = t.optInt("sleepMinutes")
    Hint(t.str("localDate"))
    Row(Modifier.fillMaxWidth()) {
        Column(Modifier.weight(1f)) {
            Hint("Steps")
            Heading(if (t.isNull("steps")) "—" else "%,d".format(t.getLong("steps")))
        }
        Column(Modifier.weight(1f)) {
            Hint("Sleep")
            Heading(if (t.isNull("sleepMinutes")) "—" else "${sleep/60}h ${sleep%60}m")
        }
    }
    if (!t.isNull("updatedAt")) {
        val time = Instant.parse(t.str("updatedAt")).atZone(ZoneId.systemDefault())
        Hint("Shared " + time.format(DateTimeFormatter.ofPattern("d MMM, HH:mm")))
    }
}

@Composable private fun HealthPanel(a: Account, social: Obj?) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val prefs = remember { context.getSharedPreferences("health", 0) }
    val key = "source:" + (a.data?.optJSONObject("user")?.str("id") ?: "local")
    var source by remember(key) {
        mutableStateOf(HealthSource.entries.find { it.name == prefs.getString(key, null) })
    }
    var choosing by remember(key) { mutableStateOf(source == null) }
    var totals by remember(key, source) { mutableStateOf<Obj?>(null) }
    var reading by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("") }
    fun read() {
        val selected = source ?: return
        scope.launch {
            reading = true
            totals = null
            try {
                totals = readTotals(HealthConnectClient.getOrCreate(context), selected)
                status = if (totals!!.isNull("steps") && totals!!.isNull("sleepMinutes"))
                    if (selected == HealthSource.GARMIN)
                        "No Garmin records. Sync the watch in Garmin Connect and enable Health Connect sharing. Other sources were excluded."
                    else "No records found. Sync your device first."
                else ""
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { status = "Couldn’t read totals. Check Health Connect permissions and sync your device." }
            finally { reading = false }
        }
    }
    val launcher = rememberLauncherForActivityResult(PermissionController.createRequestPermissionResultContract()) {
        if (it.isEmpty()) status = "Allow steps or sleep in Health Connect settings." else read()
    }
    Panel {
        Heading("My health totals")
        if (choosing) {
            Text("Choose a data source", fontWeight = FontWeight.Bold)
            HealthSource.entries.forEach { option ->
                Row(Modifier.fillMaxWidth().selectable(selected = source == option, role = Role.RadioButton,
                    enabled = !reading, onClick = {
                        source = option
                        prefs.edit().putString(key, option.name).apply()
                        status = ""
                        choosing = false
                    }).padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    RadioButton(source == option, onClick = null)
                    Spacer(Modifier.width(12.dp))
                    Column {
                        Text(option.title, fontWeight = FontWeight.Bold)
                        Hint(option.detail)
                    }
                }
            }
        } else {
            Text(source!!.title, color = blue, fontWeight = FontWeight.Bold)
            Hint(source!!.detail)
            if (!reading) Link("Change source") { choosing = true; totals = null; status = "" }
        }
        if (social != null && social.optBoolean("stored")) {
            Hint("Changing sources does not replace your last shared update.")
        }
        if (!choosing && source != null) {
            Hint(disclosure)
            totals?.let { Totals(it) }
            if (status.isNotBlank()) Hint(status)
            Action(if (totals == null) "Read my totals" else "Refresh my totals", !reading && !a.busy) {
                if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE)
                    status = "Install or update Health Connect on this phone."
                else scope.launch {
                    try {
                        val granted = HealthConnectClient.getOrCreate(context).permissionController.getGrantedPermissions()
                        if (readSteps in granted || readSleep in granted) read()
                        else launcher.launch(setOf(readSteps,readSleep))
                    } catch (_: Exception) { status = "Check Health Connect in Android settings." }
                }
            }
        }
        if (social != null) {
            social.optJSONObject("mine")?.let { Text("Visible to friends", color = blue); Totals(it) }
            if (social.optBoolean("stored")) Confirm("Stop sharing", "Delete your shared totals from GymTracker?") {
                a.friends(obj("action" to "stop"))
            }
            val t = totals
            if (t != null && (!t.isNull("steps") || !t.isNull("sleepMinutes"))) {
                Confirm("Share my totals", sharing) {
                    if (t.str("localDate") == LocalDate.now().toString())
                        a.friends(t.copyJson().put("action","share"))
                    else status = "Refresh your totals for the new day."
                }
            }
        }
    }
}

@Composable private fun Person(person: Obj) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        val name = person.str("name")
        Box(Modifier.size(44.dp).background(mint, CircleShape), contentAlignment = Alignment.Center) {
            Text(name.split(" ").take(2).joinToString("") { it.take(1) }.uppercase(), fontWeight = FontWeight.Bold)
        }
        Column {
            Text(name, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            if (person.has("email")) Hint(person.str("email"))
        }
    }
}

@Composable fun Friends(a: Account, resume: Int) {
    val cloud = a.mode == "cloud"
    val user = a.data?.optJSONObject("user")?.str("id")
    var adding by remember(user) { mutableStateOf(false) }
    var selected by remember(user) { mutableStateOf("") }
    val social = if (cloud) a.social else null
    LaunchedEffect(user, resume) {
        if (cloud && !adding) {
            while (a.busy) delay(150)
            a.friends()
        }
    }
    BackHandler(adding || selected.isNotEmpty()) { adding = false; selected = "" }
    if (adding) {
        Banner("Add friend", "Send a private request inside GymTracker.")
        Panel {
            var email by remember { mutableStateOf("") }
            Field("Exact Gmail address", email) { email = it.take(254) }
            Hint("Your name and Gmail address will appear in their requests. They must accept before either of you can see shared totals. No email is sent.")
            val input = email.trim().lowercase()
            Action("Send request", !a.busy && input.matches(Regex("[a-z0-9][a-z0-9.]{0,63}@gmail[.]com"))) {
                a.friends(obj("action" to "request","email" to input)) {
                    adding = false
                    a.notice = "If this Gmail address belongs to an eligible account, they’ll see your request."
                }
            }
            Link("Withdraw request for this address") {
                a.friends(obj("action" to "withdraw","email" to input)) { adding = false }
            }
            Link("Cancel") { adding = false }
        }
        return
    }
    val list = social?.rows("friends").orEmpty()
    if (selected.isNotEmpty()) {
        Link("Back to friends") { selected = "" }
        val person = list.find { it.str("id") == selected }
        if (person != null) {
            Banner(person.str("name"), "Accepted friend")
            Panel {
                Heading("Shared totals")
                person.optJSONObject("totals")?.let { Totals(it) } ?: Hint("No recent totals shared.")
                Confirm("Remove friend", "Stop sharing with each other and remove this friendship?") {
                    a.friends(obj("action" to "remove", "id" to selected)) { selected = "" }
                }
            }
        } else if (!a.busy) Hint("Profile unavailable. Refresh your friends list.")
        return
    }
    var groups by remember(user) { mutableStateOf(false) }
    if (cloud) {
        val invites = social?.rows("groups").orEmpty().count { !it.optBoolean("joined") }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(!groups, { groups = false }, { Text("Friends") })
            FilterChip(groups, { groups = true }, { Text(if (invites > 0) "Groups · $invites" else "Groups") })
        }
        if (groups) {
            Groups(a, social) { groups = false }
            return
        }
    }
    Banner("Friends", "Private steps and sleep sharing")
    if (!cloud) {
        Hint("Sign in with Google to add friends. Local mode only previews your own totals.")
        Link("Go to Profile") { a.tab = 4 }
    } else {
        Action("+ Add friend", !a.busy) { adding = true }
        social?.rows("incoming")?.forEach { person ->
            Panel {
                Hint("Friend request")
                Person(person)
                Row {
                    Confirm("Accept", "You’ll see each other’s shared updates, including active ones.") {
                        a.friends(obj("action" to "accept", "id" to person.str("id")))
                    }
                    Link("Decline") { a.friends(obj("action" to "decline", "id" to person.str("id"))) }
                }
            }
        }
        if (social != null) {
            Heading("My friends · ${list.size}")
            if (list.isEmpty()) Hint("Accepted friends will appear here.")
            list.forEach { person ->
                Panel {
                    Person(person)
                    Link("View profile") { selected = person.str("id"); a.friends() }
                }
            }
        }
    }
    HealthPanel(a, social)
}
