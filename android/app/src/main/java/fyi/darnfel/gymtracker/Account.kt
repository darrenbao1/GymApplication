package fyi.darnfel.gymtracker

import android.app.Activity
import android.app.Application
import android.content.Context
import androidx.compose.runtime.*
import androidx.credentials.*
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.google.android.libraries.identity.googleid.*
import kotlinx.coroutines.*
import java.net.URL
import java.time.*
import java.time.format.DateTimeFormatterBuilder
import javax.net.ssl.HttpsURLConnection

private const val origin = "https://app.darnfel.fyi"

private class Api(context: Context) {
    private val storage = context.getSharedPreferences("session", Context.MODE_PRIVATE)
    fun clear() { storage.edit().clear().commit() }

    fun request(body: Obj? = null, path: String = "training"): Obj {
        val connection = URL("$origin/api/$path").openConnection() as HttpsURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 8000
            connection.readTimeout = 15000
            connection.setRequestProperty("Origin", origin)
            storage.getString("cookie", null)?.let { connection.setRequestProperty("Cookie", it) }
            if (body != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            if (connection.responseCode !in 200..299) {
                val raw = connection.errorStream?.bufferedReader()?.use { it.readText() }
                val message = runCatching { Obj(raw ?: "").str("error") }.getOrNull()
                error(message?.takeIf { it.isNotBlank() } ?: "Request failed (${connection.responseCode})")
            }
            val result = Obj(connection.inputStream.bufferedReader().use { it.readText() })
            val session = connection.headerFields.entries.filter { it.key.equals("Set-Cookie", true) }
                .flatMap { it.value }.map { it.substringBefore(';') }
                .firstOrNull { it.substringBefore('=').endsWith(".session_token") }
            if (session != null) storage.edit().putString("cookie", session).commit()
            if (path == "auth/sign-in/social") require(session != null) { "No Google session returned" }
            return result
        } finally { connection.disconnect() }
    }
}

class Account(app: Application) : AndroidViewModel(app) {
    val alarms = RestAlarms(app)
    private val prefs = app.getSharedPreferences("training", Context.MODE_PRIVATE)
    private val api = Api(app)
    var mode by mutableStateOf(prefs.getString("mode", "")!!)
        private set
    var data by mutableStateOf(read(mode))
        private set
    var busy by mutableStateOf(false)
    var syncing by mutableStateOf(false)
        private set
    var notice by mutableStateOf("")
    var tab by mutableIntStateOf(1)
    var auto by mutableStateOf(prefs.getBoolean("auto", true))
        private set
    val pending get() = data?.optBoolean("pending") == true
    private var debounce: Job? = null

    private fun read(key: String) = prefs.getString(key, null)?.let { Obj(it) }

    private fun store(value: Obj) {
        val old = data?.endTime()
        prefs.edit().putString("mode", mode).putString(mode, value.toString()).commit()
        data = value
        if (old != value.endTime()) alarms.schedule(value.endTime())
    }

    fun local() {
        mode = "local"
        store(read(mode) ?: fresh(getApplication<Application>().assets.open("exercises.json")
            .bufferedReader().use { it.readText() }))
    }

    private fun task(block: suspend () -> Unit) {
        if (busy) return
        busy = true
        notice = ""
        viewModelScope.launch {
            try { block() }
            catch (e: Exception) {
                notice = (e.message ?: "Unable to connect").take(170) +
                    if (pending) " • Changes saved on phone. Retry sync." else ""
            } finally { busy = false }
        }
    }

    fun login(activity: Activity) = task {
        social = null
        val client = BuildConfig.GOOGLE_CLIENT
        require(client.isNotBlank()) { "Configure googleWebClientId before building for sign-in." }
        val nonce = uid()
        val option = GetSignInWithGoogleOption.Builder(client).setNonce(nonce).build()
        val result = CredentialManager.create(activity).getCredential(activity,
            GetCredentialRequest.Builder().addCredentialOption(option).build())
        val token = GoogleIdTokenCredential.createFrom(result.credential.data).idToken
        val remote = withContext(Dispatchers.IO) {
            api.clear()
            api.request(obj("provider" to "google", "idToken" to obj("token" to token, "nonce" to nonce)),
                "auth/sign-in/social")
            api.request()
        }
        if (pending) {
            require(remote.getJSONObject("user").str("id") == data!!.getJSONObject("user").str("id")) {
                api.clear()
                "Sign in with the account that owns this draft"
            }
            syncDraft()
        } else {
            mode = "cloud"
            store(remote)
        }
    }

    var social by mutableStateOf<Obj?>(null)
        private set

    fun friends(command: Obj? = null, after: () -> Unit = {}) = task {
        require(mode == "cloud") { "Sign in to connect with friends." }
        try {
            social = withContext(Dispatchers.IO) { api.request(command, "friends") }
        } catch (e: Exception) {
            social = null
            throw e
        }
        after()
    }

    fun logout() = task {
        social = null
        debounce?.cancel()
        require(!pending) { "Sync your workout before signing out" }
        if (mode == "cloud") {
            withContext(Dispatchers.IO) { runCatching { api.request(obj(), "auth/sign-out") }.onFailure { notice = "Signed out locally. Server session could not be revoked." } }
            api.clear()
            prefs.edit().remove(mode).commit()
        }
        alarms.schedule(0)
        mode = ""
        data = null
        prefs.edit().remove("mode").commit()
        tab = 1
    }

    fun changeAuto(value: Boolean) {
        auto = value
        prefs.edit().putBoolean("auto", value).apply()
        if (!value) rest(0)
    }

    fun rest(time: Long, key: String = "", index: Int = -1) {
        val snapshot = data!!.copyJson()
        if (time == 0L) snapshot.remove("phoneRest")
        else snapshot.put("phoneRest", obj("end" to time, "key" to key, "index" to index))
        store(snapshot)
    }

    fun edit(lifts: List<Obj>, completed: Obj? = null, index: Int = -1) {
        if (busy && !syncing) {
            notice = "Please wait for sync to finish"
            return
        }
        val state = data!!.copyJson()
        val draft = state.getJSONObject("draft").put("exercises", org.json.JSONArray(lifts))
        val timer = state.optJSONObject("phoneRest")
        val stillDone = timer?.let { t -> lifts.find { it.str("key") == t.str("key") }
            ?.rows("sets")?.getOrNull(t.optInt("index"))?.optBoolean("done") == true }
        if (draft.allDone() || stillDone == false || completed != null) state.remove("phoneRest")
        if (auto && completed != null && !draft.allDone() && completed.optInt("rest") > 0) {
            state.put("phoneRest", obj("key" to completed.str("key"), "index" to index,
                "end" to System.currentTimeMillis() + completed.getLong("rest") * 1000))
        }
        if (mode == "cloud") state.put("pending", true)
        store(state)
        debounce?.cancel()
        if (pending) debounce = viewModelScope.launch {
            delay(1200)
            if (!busy) refresh()
        }
    }

    // Keep the latest snapshot durable until acknowledged. A version mismatch
    // leaves the phone copy in place for explicit reconciliation.
    private suspend fun syncDraft() {
        val snapshot = data!!
        if (!pending) return
        val draft = snapshot.getJSONObject("draft")
        val result = withContext(Dispatchers.IO) {
            api.request(obj("action" to "save-draft", "draftId" to draft.str("id"),
                "expectedVersion" to draft.getInt("version"), "exercises" to draft.getJSONArray("exercises"),
                "timer" to obj("autoRest" to false)))
        }
        val current = data!!
        if (current.getJSONObject("draft").toString() != draft.toString()) {
            val newer = current.copyJson()
            newer.getJSONObject("draft").put("version", result.getJSONObject("draft").getInt("version"))
            store(newer)
            syncDraft()
        } else store(result.put("phoneRest", current.optJSONObject("phoneRest")))
    }

    fun refresh(replace: Boolean = false) = task {
        if (mode != "cloud") return@task
        if (pending && !replace) {
            syncing = true
            try { syncDraft() } finally { syncing = false }
        }
        else {
            val result = withContext(Dispatchers.IO) { api.request() }
            val current = data!!
            if (!replace && pending) return@task
            if (!replace && current.optJSONObject("draft")?.str("id") == result.optJSONObject("draft")?.str("id"))
                result.put("phoneRest", current.optJSONObject("phoneRest"))
            store(result)
        }
    }

    fun send(cmd: Obj, success: () -> Unit = {}) = task {
        debounce?.cancel()
        cmd.put("timeZone", ZoneId.systemDefault().id)
        val action = cmd.str("action")
        if (action == "finish-workout" || action == "discard-draft") rest(0)
        if (action == "finish-workout") {
            val format = DateTimeFormatterBuilder().appendInstant(3).toFormatter()
            cmd.put("finishedAt", format.format(Instant.now()))
        }
        val result = if (mode == "local") localCommand(data!!, cmd) else {
            syncDraft()
            if (cmd.has("draftId")) cmd.put("expectedVersion", data!!.getJSONObject("draft").getInt("version"))
            withContext(Dispatchers.IO) { api.request(cmd) }
        }
        if (result.optJSONObject("draft") != null) result.put("phoneRest", data!!.optJSONObject("phoneRest"))
        else result.remove("phoneRest")
        store(result)
        success()
    }
}
