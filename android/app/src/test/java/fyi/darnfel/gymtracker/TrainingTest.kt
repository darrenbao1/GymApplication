package fyi.darnfel.gymtracker

import org.json.JSONArray
import org.junit.Assert.*
import org.junit.Test

class TrainingTest {
    private fun plan() = obj("action" to "save-plan", "name" to "A",
        "days" to JSONArray().put(obj("type" to "Upper", "exercises" to JSONArray().put(
            obj("name" to "Bench", "sets" to 3, "load" to 60, "reps" to 8, "rest" to 120)))))
    private fun initial() = localCommand(fresh("[]"), plan())
    private fun start() = localCommand(initial(), obj("action" to "start-workout", "dayIndex" to 0))

    @Test fun finishLogsOnlyCompletedSetsAndAdvances() {
        val state = start()
        val draft = state.getJSONObject("draft")
        val sets = draft.rows("exercises").single().rows("sets")
        assertEquals(3, sets.size)
        sets.first().put("done", true)
        val next = localCommand(Obj(state.toString()), obj("action" to "finish-workout"))
        assertTrue(next.isNull("draft"))
        assertEquals(1, next.rows("workouts").single().rows("exercises").single().rows("sets").size)
        assertEquals(2, next.activeCycle()!!.getInt("number"))
        assertEquals("completed", next.rows("cycles").last().rows("days").single().str("status"))
    }
    @Test(expected = IllegalArgumentException::class)
    fun noEmptyWorkouts() { localCommand(start(), obj("action" to "finish-workout")) }

    @Test fun discardPreservesCycle() {
        val state = localCommand(start(), obj("action" to "discard-draft"))
        assertTrue(state.rows("workouts").isEmpty())
        assertEquals("pending", state.activeCycle()!!.rows("days").single().str("status"))
    }
    @Test fun skipPreservesReason() {
        val state = initial()
        val id = state.activeCycle()!!.rows("days").single().str("id")
        val updated = localCommand(state, obj("action" to "skip-cycle-day", "dayId" to id, "reason" to "Away"))
        assertEquals("Away", updated.rows("cycles").last().rows("days").single().str("reason"))
        assertEquals(2, updated.activeCycle()!!.getInt("number"))
    }
    @Test fun replacingArchivesOldPlan() {
        val previous = initial()
        val state = localCommand(previous, plan().put("name", "B"))
        assertEquals("A", state.rows("archivedPlans").single().str("name"))
        assertEquals("B", state.getJSONObject("activePlan").str("name"))
        assertEquals(1, state.rows("cycles").count { it.isNull("closedAt") })
    }
    @Test fun progressUsesWebFormula() {
        val sets = listOf(obj("load" to 60, "reps" to 8), obj("load" to 65, "reps" to 1))
        assertEquals(76.0, metric(sets, "Strength estimate")!!, .001)
        assertEquals(545.0, metric(sets, "Total lifted")!!, .001)
        assertEquals(60.0, metric(sets, "Least support")!!, .001)
        assertEquals(65.0, metric(sets, "Heaviest weight")!!, .001)
        assertEquals(65.0, metric(sets.takeLast(1), "Strength estimate")!!, .001)
    }

    @Test fun recordsRespectAssistanceAndUnits() {
        fun entry(date: String, load: Int, reps: Int, unit: String = "kg") =
            obj("completedAt" to date, "exercises" to JSONArray().put(obj(
                "name" to "Assisted pull-up", "unit" to unit, "kind" to "assistance",
                "sets" to JSONArray().put(obj("load" to load, "reps" to reps)))))
        val prior = listOf(entry("2026-12-01", 25, 8))
        fun label(workout: Obj) = record(workout, workout.rows("exercises").single(), prior)
        assertEquals("Least support • 20 kg", label(entry("2026-12-02", 20, 8)))
        assertEquals("Rep best at 25 kg", label(entry("2026-12-02", 25, 10)))
        assertNull(label(entry("2026-12-02", 30, 8)))
        assertNull(label(entry("2026-12-02", 20, 8, "lb")))
    }
    @Test fun editPreservesCycle() {
        val state = initial()
        val updated = localCommand(state, plan().put("planId", state.getJSONObject("activePlan").str("id")))
        assertEquals(state.activeCycle()!!.str("id"), updated.activeCycle()!!.str("id"))
        assertEquals(2, updated.getJSONObject("activePlan").getInt("version"))
        assertTrue(updated.rows("archivedPlans").isEmpty())
    }
}
