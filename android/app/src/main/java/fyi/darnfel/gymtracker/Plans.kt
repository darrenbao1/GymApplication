package fyi.darnfel.gymtracker

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.unit.dp
import org.json.JSONArray

fun valid(text: String, min: Double, max: Double, integer: Boolean = false): Boolean =
    text.toDoubleOrNull()?.let { it in min..max && text.matches(
        if (integer) Regex("[0-9]+") else Regex("[0-9]+([.][0-9]{1,2})?")) } == true

@Composable fun Plans(a: Account, data: Obj) {
    val plan = data.optJSONObject("activePlan")
    var editor by remember { mutableStateOf<Obj?>(null) }
    val editing = editor
    if (editing != null) {
        PlanEditor(a, data, editing) { editor = null }
        return
    }
    Banner(plan?.str("name") ?: "Build your split", plan?.let {
        "${it.rows("days").size} days • Cycle ${data.activeCycle()?.optInt("number") ?: 1}"
    } ?: "Choose your training days, lifts and rest times.")
    if (data.isNull("draft")) {
        if (plan != null) Action("Edit plan") { editor = plan.copyJson() }
        Link("Create a new plan") {
            editor = obj("name" to "", "days" to JSONArray().put(blankDay()))
        }
    } else Action("Resume workout") { a.tab = 1 }
    plan?.let { PlanDetails(it) }
}

private fun blankDay() = obj("type" to "Rest", "exercises" to JSONArray())

@Composable fun PlanDetails(plan: Obj) {
    val days = plan.rows("days")
    days.forEachIndexed { i, day ->
        Panel {
            Heading(dayName(i, days.size) + " • " + day.str("type"))
            day.rows("exercises").forEach { lift ->
                Text(lift.str("name"))
                Hint(liftSummary(lift))
            }
        }
    }
}

private fun liftSummary(e: Obj) = "${e.str("sets")} × ${e.str("reps")} • ${e.str("load")} ${e.str("unit")}" +
    (if (e.str("kind") == "assistance") " support" else "") + " • ${e.str("rest")} s rest"

@Composable private fun PlanEditor(a: Account, data: Obj, seed: Obj, close: () -> Unit) {
    val current = remember { data.optJSONObject("activePlan") }
    var name by remember { mutableStateOf(seed.str("name")) }
    var days by remember { mutableStateOf(seed.rows("days")) }
    var index by remember { mutableIntStateOf(0) }
    var lift by remember { mutableStateOf<Obj?>(null) }
    var choosing by remember { mutableStateOf(false) }
    val day = days[index]
    val lifts = day.rows("exercises")
    fun update(next: Obj) { days = days.toMutableList().apply { set(index, next) } }
    fun replace(rows: List<Obj>) {
        val next = day.copyJson().put("exercises", JSONArray(rows))
        if (rows.isEmpty()) next.put("type", "Rest")
        else if (day.str("type") == "Rest") next.put("type", "Training")
        update(next)
    }
    BackHandler { if (lift != null) lift = null else if (choosing) choosing = false else close() }
    if (lift != null) {
        LiftEditor(lift!!, { lift = null }) { updated ->
            replace(lifts.toMutableList().apply {
                val i = indexOfFirst { it.str("key") == updated.str("key") }
                if (i < 0) add(updated) else set(i, updated)
            })
            lift = null
            choosing = false
        }
        return
    }
    if (choosing) {
        Panel {
            Heading("Add exercise")
            Link("Back to day") { choosing = false }
            var query by remember { mutableStateOf("") }
            Field("Search or name a custom exercise", query) { query = it }
            if (query.isNotBlank() && query.trim().length <= 80 &&
                data.rows("exercises").none { it.str("name").equals(query.trim(), true) }) {
                Action("Create “${query.trim()}”", !a.busy) {
                    a.send(obj("action" to "create-exercise", "name" to query.trim()))
                }
            }
            data.rows("exercises").filter { it.str("name").contains(query.trim(), true) }.forEach { e ->
                Link(e.str("name")) {
                    val p = data.getJSONObject("profile")
                    lift = obj("key" to uid(), "exerciseId" to e.str("id"), "name" to e.str("name"),
                        "group" to e.str("group"), "kind" to if (e.str("id").startsWith("assisted")) "assistance" else "resistance",
                        "unit" to p.str("unit"), "step" to p.getDouble("step"), "sets" to 3,
                        "reps" to 8, "load" to 0, "rest" to 120)
                }
            }
        }
        return
    }
    Panel {
        Heading(if (seed.has("id")) "Edit plan" else "New plan")
        Field("Plan name", name) { name = it.take(70) }
        Row {
            Link("Add day") { if (days.size < 31) { days = days + blankDay(); index = days.lastIndex } }
            if (days.size > 1) Confirm("Remove day", "Remove this day and its lifts?") {
                days = days.filterIndexed { i, _ -> i != index }
                index = minOf(index, days.lastIndex)
            }
        }
        val labels = days.indices.map { dayName(it, days.size) }
        Choices(labels[index], labels) { index = labels.indexOf(it) }
        Field("Day type", day.str("type")) { update(day.copyJson().put("type", it.take(40))) }
        Hint("Days without exercises are rest days. Seven days follow Monday to Sunday.")
    }
    lifts.forEachIndexed { i, e ->
        key(e.str("key")) {
            Panel {
                Heading(e.str("name"))
                Hint(liftSummary(e))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    fun move(to: Int) = replace(lifts.toMutableList().apply { add(to, removeAt(i)) })
                    if (i > 0) Link("Up") { move(i-1) }
                    if (i < lifts.lastIndex) Link("Down") { move(i+1) }
                    Link("Edit") { lift = e }
                    Confirm("Remove", "Remove this lift?") { replace(lifts - e) }
                }
            }
        }
    }
    if (lifts.size < 20) Link("+ Add exercise") { choosing = true }
    val replacing = current != null && !seed.has("id")
    if (replacing) Hint("Saving archives your current plan. Past workouts stay in History.")
    Action(if (replacing) "Archive current and save" else "Save plan", !a.busy && name.isNotBlank() &&
        days.all { it.str("type").isNotBlank() } && days.any { it.rows("exercises").isNotEmpty() }) {
        a.send(obj("action" to "save-plan", "name" to name.trim(), "days" to JSONArray(days),
            "planId" to seed.opt("id"), "expectedActiveId" to current?.opt("id"),
            "expectedVersion" to current?.opt("version")), close)
    }
    Link("Cancel", close)
}

@Composable private fun LiftEditor(e: Obj, cancel: () -> Unit, save: (Obj) -> Unit) {
    var kind by remember { mutableStateOf(e.str("kind")) }
    var unit by remember { mutableStateOf(e.str("unit")) }
    var sets by remember { mutableStateOf(e.str("sets")) }
    var reps by remember { mutableStateOf(e.str("reps")) }
    var load by remember { mutableStateOf(e.str("load")) }
    var step by remember { mutableStateOf(e.str("step")) }
    var rest by remember { mutableStateOf(e.str("rest")) }
    val level = unit == "level"
    Panel {
        Heading(e.str("name"))
        Choices(kind, listOf("resistance", "assistance")) {
            kind = it
            if (it == "resistance" && level) unit = "kg"
        }
        Choices(unit, if (kind == "assistance") listOf("kg","lb","level") else listOf("kg","lb")) {
            unit = it
            if (it == "level") step = "1"
        }
        Field("Sets • 1–20", sets) { sets = it }
        Field("Reps • 1–999", reps) { reps = it }
        Field(if (kind == "assistance") "Support ($unit)" else "Weight ($unit)", load) { load = it }
        Field("Step ($unit)", step) { step = it }
        Field("Rest in seconds • 0–3600", rest) { rest = it }
        Action("Save exercise", valid(sets,1.0,20.0,true) && valid(reps,1.0,999.0,true) &&
            valid(load,0.0,100000.0,level) && valid(step,if (level) 1.0 else .01,1000.0,level) &&
            valid(rest,0.0,3600.0,true)) {
            save(e.copyJson().put("kind",kind).put("unit",unit).put("sets",sets.toInt())
                .put("reps",reps.toInt()).put("load",load.toDouble()).put("step",step.toDouble()).put("rest",rest.toInt()))
        }
        Link("Cancel",cancel)
    }
}
