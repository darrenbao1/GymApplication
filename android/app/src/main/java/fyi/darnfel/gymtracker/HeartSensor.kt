package fyi.darnfel.gymtracker

import android.annotation.SuppressLint
import android.bluetooth.*
import android.bluetooth.le.*
import android.content.Context
import com.garmin.android.connectiq.IQDevice
import android.os.*
import androidx.compose.runtime.*
import java.util.UUID

private fun standardId(code: String) = UUID.fromString("0000$code-0000-1000-8000-00805f9b34fb")
private val heartService = standardId("180d")
private val heartMeasurement = standardId("2a37")
private val notifications = standardId("2902")

data class Sensor(val device: BluetoothDevice, val label: String)

// One page owns one session. Binder callbacks are serialized with user actions on main.
@SuppressLint("MissingPermission")
class HeartSensor(private val context: Context) {
    private val main = Handler(Looper.getMainLooper())
    private var garmin: GarminLink? = null
    val watches = mutableStateListOf<IQDevice>()
    val usingGarmin get() = garmin != null
    private var scanCallback: ScanCallback? = null
    private var scanner: BluetoothLeScanner? = null
    private var gatt: BluetoothGatt? = null
    private var deadline: Runnable? = null
    val devices = mutableStateListOf<Sensor>()
    var message by mutableStateOf("Ready to scan")
        private set
    var scanning by mutableStateOf(false)
        private set
    var selected by mutableStateOf<String?>(null)
        private set
    var samples by mutableStateOf(listOf<Int>())
        private set
    var bpm by mutableStateOf<Int?>(null)
        private set

    private fun timeout(ms: Long, block: () -> Unit) {
        deadline?.let { main.removeCallbacks(it) }
        deadline = Runnable { block() }.also { main.postDelayed(it, ms) }
    }

    private fun stopScan() {
        val callback = scanCallback
        scanCallback = null
        scanning = false
        if (callback != null) runCatching { scanner?.stopScan(callback) }
        scanner = null
    }

    fun stop(reason: String = "Disconnected") {
        deadline?.let { main.removeCallbacks(it) }
        deadline = null
        stopScan()
        garmin?.close()
        garmin = null
        watches.clear()
        val old = gatt
        gatt = null
        runCatching { old?.disconnect() }
        runCatching { old?.close() }
        devices.clear()
        selected = null
        samples = emptyList()
        bpm = null
        message = reason
    }

    fun findWatches() {
        stop("Checking Garmin Connect…")
        scanning = true
        val link = GarminLink(context, { found ->
            deadline?.let { main.removeCallbacks(it) }
            scanning = false
            if (found.isEmpty()) stop("No connected watches. Sync your Venu in Garmin Connect and retry.")
            else {
                watches.addAll(found)
                message = "Choose your connected watch"
            }
        }, { updateReading(it) }, { stop(it) })
        garmin = link
        timeout(15000) { stop("Garmin Connect did not respond. Open it and sync your watch.") }
        link.start()
    }

    fun listen(watch: IQDevice) {
        val link = garmin ?: return
        selected = watch.friendlyName ?: "Garmin watch"
        watches.clear()
        message = "Open GymTracker on your watch"
        timeout(45000) { stop("No readings. Open the GymTracker watch app and check your watch clock.") }
        link.listen(watch)
    }

    fun scan() {
        stop("Looking for heart rate sensors…")
        try {
            val adapter = context.getSystemService(BluetoothManager::class.java)?.adapter
                ?: return stop("This phone has no Bluetooth adapter.")
            if (!adapter.isEnabled) return stop("Turn on Bluetooth and try again.")
            if (Build.VERSION.SDK_INT < 31 &&
                context.getSystemService(android.location.LocationManager::class.java)?.isLocationEnabled != true)
                return stop("This Android version requires Location to be on for Bluetooth scans.")
            val radio = adapter.bluetoothLeScanner ?: return stop("Bluetooth scanning is unavailable.")
            val callback = object : ScanCallback() {
                override fun onScanResult(type: Int, result: ScanResult) {
                    if (scanCallback !== this || devices.any { it.device == result.device }) return
                    val name = result.scanRecord?.deviceName ?: runCatching { result.device.name }.getOrNull()
                    devices.add(Sensor(result.device, (name ?: "Heart rate sensor") + " · " + result.device.address.takeLast(5)))
                }
                override fun onScanFailed(errorCode: Int) {
                    if (scanCallback === this) stop("Couldn’t scan ($errorCode). Wait a moment and retry.")
                }
            }
            scanner = radio
            scanCallback = callback
            scanning = true
            val filter = ScanFilter.Builder().setServiceUuid(ParcelUuid(heartService)).build()
            radio.startScan(listOf(filter), ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), callback)
            timeout(15000) {
                stopScan()
                message = if (devices.isEmpty()) "No heart rate broadcasts found. Check the watch and try again." else "Choose your sensor"
            }
        } catch (_: RuntimeException) { stop("Check Bluetooth and Nearby devices access.") }
    }

    fun connect(sensor: Sensor) {
        stop("Connecting…")
        selected = sensor.label
        try {
            gatt = sensor.device.connectGatt(context, false, callbacks, BluetoothDevice.TRANSPORT_LE)
            if (gatt == null) return stop("Couldn’t connect. Try scanning again.")
            timeout(20000) { stop("No reading received. Check the broadcast and retry.") }
        } catch (_: RuntimeException) { stop("Bluetooth connection unavailable.") }
    }

    private fun active(device: BluetoothGatt, operation: () -> Unit) {
        main.post {
            if (gatt === device) try { operation() }
            catch (_: RuntimeException) { stop("Bluetooth access lost. Check permissions.") }
        }
    }

    private fun receive(device: BluetoothGatt, data: ByteArray) = active(device) {
        updateReading(decodeBpm(data))
    }

    private fun updateReading(value: Int?) {
        bpm = value
        if (value == null) {
            message = "Waiting for a valid reading"
            samples = emptyList()
            return
        }
        samples = (samples + value).takeLast(60)
        message = "Live"
        timeout(10000) {
            bpm = null
            samples = emptyList()
            message = "Signal lost • waiting for watch"
            timeout(20000) { stop("Signal lost. Start a new scan.") }
        }
    }

    private val callbacks = object : BluetoothGattCallback() {
        override fun onConnectionStateChange(device: BluetoothGatt, status: Int, state: Int) = active(device) {
            if (status != BluetoothGatt.GATT_SUCCESS || state == BluetoothProfile.STATE_DISCONNECTED)
                stop("Disconnected. Check the watch broadcast.")
            else if (state == BluetoothProfile.STATE_CONNECTED && !device.discoverServices())
                stop("Couldn’t discover services.")
        }

        @Suppress("DEPRECATION")
        override fun onServicesDiscovered(device: BluetoothGatt, status: Int) = active(device) {
            val sensor = device.getService(heartService)?.getCharacteristic(heartMeasurement)
            val descriptor = sensor?.getDescriptor(notifications)
            if (status != BluetoothGatt.GATT_SUCCESS || sensor == null || descriptor == null ||
                !device.setCharacteristicNotification(sensor, true))
                return@active stop("This device has no available heart rate stream.")
            val enable = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
            val started = if (Build.VERSION.SDK_INT >= 33) device.writeDescriptor(descriptor, enable) == BluetoothStatusCodes.SUCCESS
            else { descriptor.value = enable; device.writeDescriptor(descriptor) }
            if (!started) stop("Couldn’t subscribe to heart rate.")
        }

        override fun onDescriptorWrite(device: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) = active(device) {
            if (status != BluetoothGatt.GATT_SUCCESS) stop("The watch declined the connection.")
            else if (bpm == null) message = "Connected • waiting for heart rate"
        }

        override fun onCharacteristicChanged(device: BluetoothGatt, c: BluetoothGattCharacteristic, value: ByteArray) {
            if (c.uuid == heartMeasurement) receive(device, value.copyOf())
        }

        @Deprecated("For Android 12 and earlier")
        @Suppress("DEPRECATION")
        override fun onCharacteristicChanged(device: BluetoothGatt, c: BluetoothGattCharacteristic) {
            if (c.uuid == heartMeasurement) c.value?.let { receive(device, it.copyOf()) }
        }
    }
}
