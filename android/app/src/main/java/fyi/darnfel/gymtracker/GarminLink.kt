package fyi.darnfel.gymtracker

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.garmin.android.connectiq.ConnectIQ
import com.garmin.android.connectiq.IQApp
import com.garmin.android.connectiq.IQDevice

// This ID also identifies the watch application in garmin/manifest.xml.
private const val WATCH_ID = "1d679dfb065e4e92bc4ffbb4cd5887a1"

class GarminLink(
    private val context: Context,
    private val devices: (List<IQDevice>) -> Unit,
    private val reading: (Int?) -> Unit,
    private val failed: (String) -> Unit
) {
    private val main = Handler(Looper.getMainLooper())
    private var sdk: ConnectIQ? = null
    private val app = IQApp(WATCH_ID)
    private var selected: IQDevice? = null
    private var latest = 0L

    private fun dispatch(block: (ConnectIQ) -> Unit) {
        main.post {
            val client = sdk ?: return@post
            try { block(client) }
            catch (_: Exception) { failed("Check the watch connection in Garmin Connect and try again.") }
        }
    }

    fun start() {
        try {
            val client = ConnectIQ.getInstance(context, ConnectIQ.IQConnectType.WIRELESS)
            sdk = client
            client.initialize(context, false, object : ConnectIQ.ConnectIQListener {
                override fun onSdkReady() = dispatch { devices(it.connectedDevices.orEmpty()) }
                override fun onInitializeError(status: ConnectIQ.IQSdkErrorStatus) = dispatch {
                    failed("Open or update Garmin Connect and sync your watch ($status).")
                }
                override fun onSdkShutDown() = dispatch { failed("Garmin Connect disconnected.") }
            })
        } catch (_: Exception) { failed("Couldn’t start Garmin Connect. Check that it’s installed.") }
    }

    fun listen(device: IQDevice) = dispatch { client ->
        selected = device
        client.registerForAppEvents(device, app) { sender, source, messages, status ->
            if (status == ConnectIQ.IQMessageStatus.SUCCESS &&
                sender?.deviceIdentifier == device.deviceIdentifier &&
                source?.applicationId?.equals(WATCH_ID, ignoreCase = true) == true) {
                dispatch {
                    for (message in messages.orEmpty()) {
                        val sample = parseGarminSample(message, System.currentTimeMillis()/1000, latest) ?: continue
                        latest = sample.second
                        reading(sample.bpm)
                    }
                }
            }
        }
    }

    fun close() {
        val client = sdk ?: return
        sdk = null
        selected?.let { runCatching { client.unregisterForApplicationEvents(it, app) } }
        runCatching { client.shutdown(context) }
    }
}
