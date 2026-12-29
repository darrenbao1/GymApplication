package fyi.darnfel.gymtracker

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

import android.app.DatePickerDialog
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.sp
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.NutritionRecord
import androidx.health.connect.client.records.metadata.DataOrigin
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.*
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private val dateLabel = DateTimeFormatter.ofPattern("d MMM yyyy")

@Composable fun Journal(page: String, account: String, resume: Int, scroll: ScrollState, open: (String) -> Unit, back: () -> Unit) {
    val scope = rememberCoroutineScope()
    BackHandler { back() }
    Choices(page, listOf("Nutrition", "Weight"), open)
    val context = LocalContext.current
    val today = LocalDate.now()
    val nutrition = page == "Nutrition"
    val first = if (nutrition) today.minusDays(29) else LocalDate.of(1900, 1, 1)
    var day by remember { mutableStateOf(today) }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically) {
        OutlinedButton({ day = day.minusDays(1) }, enabled = day > first) { Text("‹", fontSize = 20.sp) }
        Link(if (day == today) "Today · " + day.format(DateTimeFormatter.ofPattern("d MMM")) else day.format(dateLabel)) {
            val zone = ZoneId.systemDefault()
            DatePickerDialog(context, { _, y, m, d -> day = LocalDate.of(y, m + 1, d) },
                day.year, day.monthValue - 1, day.dayOfMonth).apply {
                datePicker.minDate = first.atStartOfDay(zone).toInstant().toEpochMilli()
                datePicker.maxDate = System.currentTimeMillis()
            }.show()
        }
        OutlinedButton({ day = day.plusDays(1) }, enabled = day < today) { Text("›", fontSize = 20.sp) }
    }
    if (day != today) Link("Go to today") { day = today }
    if (nutrition) Nutrition(day, resume) else WeighIn(account, day, today) {
        day = it
        scope.launch { scroll.animateScrollTo(0) }
    }
}

private val readFood = HealthPermission.getReadPermission(NutritionRecord::class)

private suspend fun food(client: HealthConnectClient, day: LocalDate): NutritionTotals {
    val (start, end) = foodWindow(day, ZoneId.systemDefault())
    val totals = client.aggregate(AggregateRequest(
        metrics = setOf(NutritionRecord.ENERGY_TOTAL, NutritionRecord.PROTEIN_TOTAL,
            NutritionRecord.TOTAL_FAT_TOTAL, NutritionRecord.TOTAL_CARBOHYDRATE_TOTAL),
        timeRangeFilter = TimeRangeFilter.between(start, end),
        dataOriginFilter = setOf(DataOrigin(FOOD_SOURCE))
    ))
    return NutritionTotals(totals[NutritionRecord.ENERGY_TOTAL]?.inKilocalories,
        totals[NutritionRecord.PROTEIN_TOTAL]?.inGrams,
        totals[NutritionRecord.TOTAL_FAT_TOTAL]?.inGrams,
        totals[NutritionRecord.TOTAL_CARBOHYDRATE_TOTAL]?.inGrams)
}

@Composable private fun Nutrition(day: LocalDate, resume: Int) {
    val context = LocalContext.current
    var refresh by remember { mutableIntStateOf(0) }
    var denied by remember { mutableStateOf(false) }
    val launcher = rememberLauncherForActivityResult(PermissionController.createRequestPermissionResultContract()) {
        denied = readFood !in it
        refresh++
    }
    var result by remember(day, resume, refresh) { mutableStateOf<NutritionTotals?>(null) }
    var state by remember(day, resume, refresh) { mutableStateOf("Loading") }
    LaunchedEffect(day, resume, refresh) {
        try {
            if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) {
                state = "Unavailable"
                return@LaunchedEffect
            }
            val client = HealthConnectClient.getOrCreate(context)
            if (readFood !in client.permissionController.getGrantedPermissions()) {
                state = "Permission"
                return@LaunchedEffect
            }
            val totals = food(client, day)
            result = totals
            state = if (totals.empty) "Empty" else "Ready"
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { state = "Error" }
    }
    MacroSummary(result)
    Panel {
        Heading("MyFitnessPal via Health Connect")
        when (state) {
            "Loading" -> LinearProgressIndicator(Modifier.fillMaxWidth())
            "Unavailable" -> Hint("Install or update Health Connect on this phone.")
            "Permission" -> Hint(if (denied) "Allow GymTracker to read Nutrition in Health Connect settings."
                else "Allow read access to nutrition to see your MyFitnessPal meal totals.")
            "Empty" -> Hint("No MyFitnessPal meals found for this day. Open MyFitnessPal to sync, then refresh.")
            "Error" -> Hint("Couldn’t read nutrition. Check Health Connect access and try again.")
            else -> Hint("Updated for " + day.format(dateLabel))
        }
        if (state != "Ready") Hint("In MyFitnessPal, open Apps & Devices → Health Connect and enable nutrition sharing. Meal sync starts when you link it.")
        if (state == "Permission") Action("Allow nutrition access") {
            try { launcher.launch(setOf(readFood)) } catch (_: RuntimeException) { denied = true }
        } else Action("Refresh nutrition", state != "Loading") { refresh++ }
        Hint("Only MyFitnessPal records on this phone are read. Nutrition stays private.")
    }
}

@Composable fun MacroSummary(result: NutritionTotals?) {
    Banner(nutrient(result?.calories, "kcal"), "Daily calories · MyFitnessPal")
    Panel {
        Heading("Macronutrients")
        val values = listOf(result?.protein, result?.fat, result?.carbs)
        val largest = values.filterNotNull().maxOrNull()?.coerceAtLeast(1.0) ?: 1.0
        listOf("Protein", "Fat", "Carbs").forEachIndexed { i, name ->
            val grams = values[i]
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(name)
                Text(nutrient(grams, "g"))
            }
            LinearProgressIndicator(progress = { ((grams ?: 0.0) / largest).toFloat() },
                modifier = Modifier.fillMaxWidth().height(7.dp),
                color = listOf(blue, orange, Color(0xff078576))[i], trackColor = pale)
        }
        Hint("Bars compare grams for this day. A dash means no value was reported.")
    }
}
