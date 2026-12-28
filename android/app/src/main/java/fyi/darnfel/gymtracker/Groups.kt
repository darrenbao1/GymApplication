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

fun Account.group(g: Obj, action: String, vararg args: Pair<String, Any?>, after: () -> Unit = {}) {
    friends(obj("action" to "group.$action", "groupId" to g.str("id"), *args), after)
}

@Composable fun GroupPrivacy(label: String, shared: Boolean, enabled: Boolean, change: (Boolean) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(label)
            Text(if (shared) "Visible to group" else "Hidden from group",
                color = if (shared) Color(0xff146c2e) else Color(0xff444656))
        }
        Switch(shared, change, enabled = enabled, colors = SwitchDefaults.colors(checkedTrackColor = Color(0xff2444ee)))
    }
}

@Composable fun Groups(a: Account, social: Obj?, back: () -> Unit) {
    var selected by remember { mutableStateOf("") }
    var creating by remember { mutableStateOf(false) }
    var page by remember(selected) { mutableStateOf("Overview") }
    fun close() { selected = ""; creating = false }
    BackHandler { if (creating || selected.isNotEmpty()) close() else back() }
    val all = social?.rows("groups").orEmpty()
    val g = all.find { it.str("id") == selected && it.optBoolean("joined") }
    if (selected.isNotEmpty() || creating) Link("‹ All groups") { close() }
    if (creating) {
        Panel {
            Heading("Create group")
            var name by remember { mutableStateOf("") }
            Field("Group name", name) { name = it.take(48) }
            Hint("Invite accepted friends after creating your group. Health sharing starts off.")
            Action("Create group", !a.busy && name.isNotBlank()) {
                a.friends(obj("action" to "group.create", "name" to name.trim())) { close() }
            }
        }
    } else if (selected.isEmpty()) {
        all.filterNot { it.optBoolean("joined") }.forEach { invite ->
            Panel {
                Hint("Invitation from " + invite.str("host"))
                Heading(invite.str("name"))
                Hint("Members can see your name. You choose which totals to share.")
                Row {
                    Link("Join group") { a.group(invite, "join") { selected = invite.str("id") } }
                    Link("Decline") { a.group(invite, "decline") }
                }
            }
        }
        val joined = all.filter { it.optBoolean("joined") }
        Heading("My groups · " + joined.size)
        if (joined.isEmpty()) Hint("Create a private group to compare activity with friends.")
        joined.forEach { item ->
            Panel {
                Heading(item.str("name"))
                Hint(item.rows("members").count { it.optBoolean("joined") }.toString() +
                    " joined · " + if (item.optBoolean("owner")) "You host" else "Hosted by " + item.str("host"))
                Link("Open group") { selected = item.str("id") }
            }
        }
        Action("+ Create group", !a.busy) { creating = true }
    } else if (g == null) {
        Hint(if (a.busy) "Updating…" else "Group unavailable. Refresh or return to all groups.")
    } else {
        val owner = g.optBoolean("owner")
        val members = g.rows("members")
        Heading(g.str("name"))
        Choices(page, listOf("Overview", "Compare", "Activity")) { page = it }
        if (page == "Activity") {
            GroupFeed(a, g) { page = "Compare" }
            return
        }
        if (page == "Compare") Compare(g)
        Panel {
            Heading("Your sharing")
            Hint("Sync shares selected totals with current and future members. Days with 10,000 steps earn feed posts. Turning a metric off deletes its group history and achievements. Friend updates are separate.")
            val steps = g.optBoolean("steps")
            val sleep = g.optBoolean("sleep")
            fun save(s: Boolean, z: Boolean) = a.group(g, "privacy", "steps" to s, "sleep" to z)
            GroupPrivacy("Steps", steps, !a.busy) { save(it, sleep) }
            GroupPrivacy("Sleep", sleep, !a.busy) { save(steps, it) }
            if (steps || sleep) SyncGroup(a, g)
        }
        if (page == "Compare") return
        Panel {
            Heading("Members")
            members.forEach { m ->
                val name = m.str("name")
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(40.dp).background(Color(0xfff1effd), CircleShape), Alignment.Center) {
                        Text(name.take(1).uppercase(), color = Color(0xff2444ee))
                    }
                    Column(Modifier.weight(1f).padding(start = 10.dp)) {
                        Text(if (m.optBoolean("self")) "You" else name)
                        when {
                            m.optBoolean("host") -> Hint("Owner")
                            !m.optBoolean("joined") -> Text("Invited", color = Color(0xff8f4e00))
                        }
                    }
                    if (owner && !m.optBoolean("self")) Confirm("Remove", "Remove $name from this group?") {
                        a.group(g, "remove", "memberId" to m.str("id"))
                    }
                }
            }
        }
        if (owner) Panel {
            Heading("Invite friends")
            val friends = social?.rows("friends").orEmpty()
            if (friends.isEmpty()) Hint("Add a friend in Social first.")
            friends.forEach { friend ->
                Link("Invite " + friend.str("name")) {
                    a.group(g, "invite", "friendId" to friend.str("id")) { a.notice = "Check the members list for invite status." }
                }
            }
        }
        Confirm(if (owner) "Delete group" else "Leave group",
            if (owner) "Permanently delete this group and its shared data for everyone?" else "Leave and delete your group data?") {
            a.group(g, if (owner) "delete" else "leave") { close() }
        }
    }
}
