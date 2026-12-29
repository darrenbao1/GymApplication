package fyi.darnfel.gymtracker

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.unit.dp

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import java.time.LocalDate
import java.time.format.DateTimeFormatter

private val weightDate = DateTimeFormatter.ofPattern("d MMM yyyy")

@Composable fun WeighIn(account: String, day: LocalDate, today: LocalDate, select: (LocalDate) -> Unit) {
    val context = LocalContext.current
    val prefs = remember(account) { context.getSharedPreferences("weights_$account", 0) }
    var entries by remember(prefs) { mutableStateOf(weightHistory(prefs.all)) }
    var unit by remember(prefs) { mutableStateOf(prefs.getString("unit", "kg") ?: "kg") }
    val pounds = unit == "lb"
    val saved = entries[day]
    var input by remember(day, saved, unit) { mutableStateOf(saved?.let { weightText(it, pounds) }.orEmpty()) }
    var status by remember(day, unit) { mutableStateOf("") }
    var count by remember { mutableIntStateOf(10) }
    fun display(kg: Double) = weightText(kg, pounds) + " " + unit
    fun save(date: LocalDate, kg: Double?) {
        val edit = prefs.edit()
        if (kg == null) edit.remove(date.toString()) else edit.putString(date.toString(), kg.toString())
        edit.apply()
        entries = weightHistory(prefs.all)
        status = (if (kg == null) "Deleted · " else "Saved · ") + date.format(weightDate)
    }
    Banner(saved?.let { display(it) } ?: "Log weight", day.format(weightDate))
    Panel {
        Choices(unit, listOf("kg", "lb")) {
            prefs.edit().putString("unit", it).apply()
            unit = it
        }
        val kg = readWeight(input, pounds)
        OutlinedTextField(input, { input = it; status = "" }, label = { Text("Weight ($unit)") },
            modifier = Modifier.fillMaxWidth(), singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            isError = input.isNotEmpty() && kg == null)
        if (input.isNotEmpty() && kg == null) Hint("Enter a positive weight up to 1,000 kg with at most two decimal places.")
        Action(if (saved == null) "Save weight" else "Update weight", kg != null) {
            if (kg != null) save(day, kg)
        }
        if (status.isNotBlank()) Text(status, color = blue)
        Hint("One entry per day. Saved only on this phone for this profile. Uninstalling clears your log.")
    }
    val start = today.minusDays(13)
    val recent = entries.filterKeys { it >= start && it <= today }.toList().reversed()
    Panel {
        Heading("14-day trend")
        if (recent.size < 2) Hint("Log on two days in the last two weeks to see a trend.")
        else {
            val low = recent.minOf { it.second }
            val high = recent.maxOf { it.second }
            Hint("Low " + display(low) + " · High " + display(high))
            Canvas(Modifier.fillMaxWidth().height(126.dp).padding(6.dp)) {
                for (i in 0..4) {
                    val y = size.height * i / 4
                    drawLine(pale, Offset(0f, y), Offset(size.width, y))
                }
                var last: Offset? = null
                recent.forEach { (date, value) ->
                    val x = size.width * (date.toEpochDay() - start.toEpochDay()).toFloat() / 13f
                    val y = if (high == low) size.height / 2 else size.height * ((high - value) / (high - low)).toFloat()
                    val point = Offset(x, y)
                    last?.let { drawLine(blue, it, point, 2.dp.toPx()) }
                    drawCircle(blue, 4.dp.toPx(), point)
                    last = point
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Hint(start.format(DateTimeFormatter.ofPattern("d MMM")))
                Hint("Today")
            }
        }
    }
    Heading("Weight history")
    if (entries.isEmpty()) Hint("Your weigh-ins will appear here.")
    entries.entries.take(count).forEach { (date, value) ->
        key(date) {
            Panel {
                Text(date.format(weightDate))
                Heading(display(value))
                Row {
                    Link("Edit") { select(date) }
                    Confirm("Delete", "Delete the entry for " + date.format(weightDate) + "?") { save(date, null) }
                }
            }
        }
    }
    if (entries.size > count) Link("Show more") { count += 10 }
}
