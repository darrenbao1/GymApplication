package fyi.darnfel.gymtracker

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

import androidx.compose.ui.platform.LocalContext
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.*
import androidx.health.connect.client.records.metadata.DataOrigin
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.*
import kotlinx.coroutines.*
import org.json.JSONArray

private suspend fun history(client: HealthConnectClient, source: HealthSource, g: Obj): JSONArray {
    val granted = client.permissionController.getGrantedPermissions()
    val origins = source.packageName?.let { setOf(DataOrigin(it)) } ?: emptySet()
    val now = LocalDateTime.now()
    val today = now.toLocalDate()
    val first = today.minusDays(27)
    val days = sortedMapOf<LocalDate, Obj>()
    fun row(date: LocalDate) = days.getOrPut(date) { obj("localDate" to date.toString()) }
    if (g.optBoolean("steps") && HealthPermission.getReadPermission(StepsRecord::class) in granted) {
        client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(
            setOf(StepsRecord.COUNT_TOTAL), TimeRangeFilter.between(first.atStartOfDay(), now),
            Period.ofDays(1), origins
        )).forEach { bucket ->
            bucket.result[StepsRecord.COUNT_TOTAL]?.let { row(bucket.startTime.toLocalDate()).put("steps", it) }
        }
    }
    if (g.optBoolean("sleep") && HealthPermission.getReadPermission(SleepSessionRecord::class) in granted) {
        val noon = today.atTime(12, 0)
        client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(
            setOf(SleepSessionRecord.SLEEP_DURATION_TOTAL),
            TimeRangeFilter.between(first.minusDays(1).atTime(12, 0), minOf(noon, now)),
            Period.ofDays(1), origins
        )).forEach { bucket ->
            bucket.result[SleepSessionRecord.SLEEP_DURATION_TOTAL]?.let {
                row(bucket.startTime.toLocalDate().plusDays(1)).put("sleepMinutes", it.toMinutes())
            }
        }
    }
    return JSONArray(days.values.toList())
}

@Composable fun SyncGroup(a: Account, g: Obj) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var reading by remember { mutableStateOf(false) }
    val prefs = context.getSharedPreferences("health", 0)
    val key = "source:" + (a.data?.optJSONObject("user")?.str("id") ?: "local")
    val source = HealthSource.entries.find { it.name == prefs.getString(key, null) }
    if (source == null) {
        Hint("Choose a source and allow access in Social → Friends → My health totals.")
        return
    }
    Hint(source.title + " · Up to 28 days per sync. Missing days leave previous values unchanged.")
    Action(if (reading) "Reading…" else "Sync to this group", !reading && !a.busy) {
        scope.launch {
            reading = true
            try {
                val days = history(HealthConnectClient.getOrCreate(context), source, g)
                if (days.length() == 0) a.notice = "No matching data. Check permissions under Friends and sync your watch."
                else if (!a.busy) a.group(g, "sync", "days" to days) {
                    a.notice = "Shared totals for " + days.length() + " days."
                } else a.notice = "Busy. Try syncing again."
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { a.notice = "Check Health Connect access in Social → Friends → My health totals." }
            finally { reading = false }
        }
    }
}
