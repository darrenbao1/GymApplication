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

import android.app.DatePickerDialog
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import kotlin.math.roundToInt

private val palette = listOf(0xff2444ee, 0xff923bb6, 0xff00836f, 0xffbf531a, 0xffb02759, 0xff38536b)
private fun metric(value: Int?, sleep: Boolean) = when {
    value == null -> "—"
    sleep -> "${value / 60}h ${value % 60}m"
    else -> "%,d".format(value)
}

@Composable fun Compare(g: Obj) {
    val context = LocalContext.current
    val today = LocalDate.now()
    var first by remember { mutableStateOf(today.minusDays(6)) }
    var last by remember { mutableStateOf(today) }
    var selected by remember(first, last) { mutableStateOf(last) }
    var sleep by remember { mutableStateOf(false) }
    val key = if (sleep) "sleepMinutes" else "steps"
    val people = g.rows("members").filter { it.optBoolean("joined") }
    val lines = people.map { series(it.rows("days"), key, first, last) }
    val colors = people.indices.map { i ->
        if (i < palette.size) Color(palette[i]) else Color.hsv((i * 137f) % 360, .75f, .65f)
    }
    val peak = lines.flatten().filterNotNull().maxOrNull()
    val count = (last.toEpochDay() - first.toEpochDay()).toInt()
    val index = (selected.toEpochDay() - first.toEpochDay()).toInt()
    val fmt = DateTimeFormatter.ofPattern("d MMM yy")
    fun pick(start: LocalDate, earliest: LocalDate, latest: LocalDate, set: (LocalDate) -> Unit) {
        val zone = java.time.ZoneId.systemDefault()
        DatePickerDialog(context, { _, y, m, d -> set(LocalDate.of(y, m + 1, d)) },
            start.year, start.monthValue - 1, start.dayOfMonth).apply {
            datePicker.minDate = earliest.atStartOfDay(zone).toInstant().toEpochMilli()
            datePicker.maxDate = latest.atStartOfDay(zone).toInstant().toEpochMilli()
        }.show()
    }
    Panel {
        Heading("Compare")
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(!sleep, { sleep = false }, { Text("Steps") })
            FilterChip(sleep, { sleep = true }, { Text("Sleep") })
        }
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf(7, 30, 90, 365).forEach { days ->
                FilterChip(last == today && count == days - 1, {
                    first = today.minusDays(days - 1L)
                    last = today
                    selected = today
                }, { Text("${days}D") })
            }
            Link("Custom") {
                pick(first, today.minusDays(364), today) { from ->
                    pick(maxOf(last, from), from, today) { to -> first = from; last = to; selected = to }
                }
            }
        }
        if (peak == null) Hint("No shared data in this range. Each member can sync below.")
        else {
            Hint("Peak " + metric(peak, sleep) + if (sleep) "" else " steps")
            Canvas(Modifier.fillMaxWidth().height(155.dp).padding(6.dp).pointerInput(first, last) {
                detectTapGestures {
                    selected = first.plusDays((it.x / size.width * count).roundToInt().coerceIn(0, count).toLong())
                }
            }) {
                fun x(i: Int) = if (count == 0) size.width / 2 else size.width * i / count
                for (i in 0..4) {
                    val y = size.height * i / 4
                    drawLine(Color(0xffdedff2), Offset(0f, y), Offset(size.width, y))
                }
                drawLine(Color.Gray, Offset(x(index), 0f), Offset(x(index), size.height))
                lines.forEachIndexed { i, values ->
                    var previous: Offset? = null
                    values.forEachIndexed { j, n ->
                        val point = n?.let { Offset(x(j), size.height * (1f - it.toFloat() / maxOf(1, peak))) }
                        if (point != null) {
                            previous?.let { drawLine(colors[i], it, point, 2.dp.toPx()) }
                            drawCircle(colors[i], (if (j == index) 5 else if (count < 31) 3 else 1).dp.toPx(), point)
                        }
                        previous = point
                    }
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Hint(first.format(fmt))
                Hint(last.format(fmt))
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Link("‹") { selected = maxOf(first, selected.minusDays(1)) }
                Text(selected.format(fmt))
                Link("›") { selected = minOf(last, selected.plusDays(1)) }
            }
            people.forEachIndexed { i, m ->
                val values = lines[i]
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(12.dp).background(colors[i], CircleShape))
                    Text(if (m.optBoolean("self")) "You" else m.str("name"), Modifier.weight(1f).padding(start = 8.dp))
                    Text(metric(values[index], sleep))
                }
                Hint("Daily avg " + metric(mean(values), sleep) + " · Weekly avg " + metric(weekly(values), sleep))
            }
            Hint("Tap a day to inspect it. Daily averages skip gaps. Weekly averages use complete 7-day totals from the start of this range.")
        }
    }
}
