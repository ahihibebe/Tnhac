package com.tnhac.player.player

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.net.Uri
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import androidx.compose.runtime.Immutable
import com.tnhac.player.model.Track
import com.tnhac.player.model.TrackSource
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.nio.charset.StandardCharsets
import java.security.SecureRandom
import java.security.cert.X509Certificate
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager

@Immutable
data class CastDeviceUi(
    val id: String,
    val name: String,
    val modelName: String = "",
    val ip: String = "",
    val port: Int = 8009,
    val isConnected: Boolean = false,
)

@Immutable
data class LanSyncRoomUi(
    val roomCode: String,
    val hostName: String,
    val hostIp: String,
    val port: Int,
)

@Immutable
data class SyncPeerUi(
    val clientId: String,
    val deviceName: String,
    val role: String, // "host" | "guest"
)

@Immutable
data class AudioOutputDeviceUi(
    val name: String,
    val typeLabel: String,
    val isBluetooth: Boolean,
)

@Immutable
data class CastUiState(
    val devices: List<CastDeviceUi> = emptyList(),
    val isScanning: Boolean = false,
    val isSending: Boolean = false,
    val activeDevice: CastDeviceUi? = null,
    val playbackState: String = "idle", // idle | buffering | playing | paused
    val castVolume: Float = 0.7f,
    val castAutoNext: Boolean = true,
    val message: String = "",
    val error: String = "",
    val outputDevices: List<AudioOutputDeviceUi> = emptyList(),
    // Multi-device LAN sync
    val deviceName: String = defaultDeviceLabel(),
    val syncConnected: Boolean = false,
    val syncConnecting: Boolean = false,
    val syncRoomCode: String = "TNHAC1",
    val syncRole: String = "guest",
    val syncPeers: List<SyncPeerUi> = emptyList(),
    val discoveredRooms: List<LanSyncRoomUi> = emptyList(),
    val isScanningRooms: Boolean = false,
    val hasScannedRooms: Boolean = false,
    val syncError: String = "",
)

private fun defaultDeviceLabel(): String {
    val model = Build.MODEL?.trim().orEmpty()
    val brand = Build.MANUFACTURER?.trim().orEmpty()
    return when {
        model.isNotEmpty() && brand.isNotEmpty() && !model.startsWith(brand, ignoreCase = true) ->
            "${brand.replaceFirstChar { it.uppercaseChar() }} $model"
        model.isNotEmpty() -> model
        else -> "Thiết bị Android"
    }
}

/**
 * Zero-dependency Chromecast discovery (Android NSD `_googlecast._tcp.`),
 * minimal Google Cast v2 TLS/Protobuf client, local HTTP Range audio server,
 * and Wi-Fi LAN multi-device room discovery (`_tnhac-sync._tcp.`).
 */
class ChromecastManager(
    context: Context,
    private val onAutoAdvanceRequested: () -> Unit,
    private val onCastStateChanged: (state: String, positionSec: Double?) -> Unit = { _, _ -> },
) {
    private val appContext = context.applicationContext
    private val nsdManager = appContext.getSystemService(Context.NSD_SERVICE) as? NsdManager
    private val wifiManager = appContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
    private val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val _state = MutableStateFlow(CastUiState())
    val state: StateFlow<CastUiState> = _state.asStateFlow()

    private val discoveredMap = ConcurrentHashMap<String, CastDeviceUi>()
    private val discoveredRoomsMap = ConcurrentHashMap<String, LanSyncRoomUi>()
    private var multicastLock: WifiManager.MulticastLock? = null
    private var castDiscoveryListener: NsdManager.DiscoveryListener? = null
    private var roomDiscoveryListener: NsdManager.DiscoveryListener? = null
    private var roomRegListener: NsdManager.RegistrationListener? = null
    private var castScanStopJob: Job? = null
    private var roomScanStopJob: Job? = null

    private var httpServer: LocalTrackHttpServer? = null
    private var castClient: MinimalCastV2Client? = null
    private var syncServerSocket: ServerSocket? = null
    private var syncClientSocket: Socket? = null
    private var syncJob: Job? = null
    private val clientId = UUID.randomUUID().toString().take(8)
    @Volatile
    private var currentStreamTrack: Track? = null
    @Volatile
    private var lastAutoAdvanceTrackId: String? = null
    @Volatile
    private var hasStartedCurrentMedia: Boolean = false
    @Volatile
    private var isLoadingNewTrack: Boolean = false
    private var castPollJob: Job? = null

    fun isCasting(): Boolean = _state.value.activeDevice != null && castClient?.isAlive() == true

    fun syncTrackIfCasting(track: Track) {
        val activeDev = _state.value.activeDevice ?: return
        if (castClient?.isAlive() != true) return
        if (currentStreamTrack?.id == track.id && !isLoadingNewTrack) return
        castTrackToDevice(activeDev, track)
    }

    fun syncPlayPauseIfCasting(play: Boolean) {
        if (!isCasting()) return
        controlCast(if (play) "resume" else "pause")
    }

    fun seekCast(positionSec: Double) {
        val client = castClient ?: return
        if (!isCasting()) return
        scope.launch {
            runCatching { client.seek(positionSec.coerceAtLeast(0.0)) }
        }
    }

    fun refreshOutputDevices() {
        val list = mutableListOf<AudioOutputDeviceUi>()
        runCatching {
            val outputs = audioManager?.getDevices(AudioManager.GET_DEVICES_OUTPUTS).orEmpty()
            val seen = HashSet<String>()
            outputs.forEach { dev ->
                val isBt = dev.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
                    (dev.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO && runCatching { audioManager?.isBluetoothScoOn == true }.getOrDefault(false)) ||
                    (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                        (dev.type == AudioDeviceInfo.TYPE_BLE_HEADSET || dev.type == AudioDeviceInfo.TYPE_BLE_SPEAKER))
                val typeLabel = when {
                    isBt -> "Bluetooth"
                    dev.type == AudioDeviceInfo.TYPE_WIRED_HEADSET || dev.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES -> "Tai nghe dây"
                    dev.type == AudioDeviceInfo.TYPE_USB_HEADSET || dev.type == AudioDeviceInfo.TYPE_USB_DEVICE -> "USB Audio"
                    dev.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> "Loa máy"
                    else -> null
                } ?: return@forEach
                val devName = dev.productName?.toString()?.trim().orEmpty().ifBlank { typeLabel }
                val key = "$typeLabel:$devName"
                if (seen.add(key)) {
                    list += AudioOutputDeviceUi(name = devName, typeLabel = typeLabel, isBluetooth = isBt)
                }
            }
        }
        _state.update { it.copy(outputDevices = list.sortedByDescending { d -> d.isBluetooth }) }
    }

    fun setCastAutoNext(enabled: Boolean) {
        _state.update { it.copy(castAutoNext = enabled) }
    }

    fun setDeviceName(name: String) {
        _state.update { it.copy(deviceName = name.take(40)) }
    }

    fun startCastScan() {
        refreshOutputDevices()
        val nsd = nsdManager ?: run {
            _state.update { it.copy(error = "Thiết bị không hỗ trợ quét NSD Chromecast.") }
            return
        }
        val hadPreviousScan = castDiscoveryListener != null
        stopCastScan()
        acquireMulticastLock()
        _state.update { it.copy(isScanning = true, error = "", message = "") }

        castScanStopJob = scope.launch {
            if (hadPreviousScan) {
                delay(180L)
            }
            lateinit var listener: NsdManager.DiscoveryListener
            listener = object : NsdManager.DiscoveryListener {
                override fun onDiscoveryStarted(serviceType: String) = Unit

                override fun onServiceFound(serviceInfo: NsdServiceInfo) {
                    if (castDiscoveryListener !== listener) return
                    if (!serviceInfo.serviceType.contains("_googlecast")) return
                    runCatching {
                        nsd.resolveService(serviceInfo, object : NsdManager.ResolveListener {
                            override fun onResolveFailed(info: NsdServiceInfo, errorCode: Int) = Unit

                            override fun onServiceResolved(resolved: NsdServiceInfo) {
                                val hostIp = resolved.host?.hostAddress?.takeIf { it.isNotBlank() } ?: return
                                val attrs = resolved.attributes
                                val friendly = attrs["fn"]?.let { String(it, StandardCharsets.UTF_8) }?.trim()
                                    .orEmpty().ifBlank { resolved.serviceName }
                                val model = attrs["md"]?.let { String(it, StandardCharsets.UTF_8) }?.trim().orEmpty()
                                val id = attrs["id"]?.let { String(it, StandardCharsets.UTF_8) }?.trim()
                                    .orEmpty().ifBlank { "$hostIp:${resolved.port}" }
                                val activeId = _state.value.activeDevice?.id
                                val dev = CastDeviceUi(
                                    id = id,
                                    name = friendly,
                                    modelName = model,
                                    ip = hostIp,
                                    port = if (resolved.port > 0) resolved.port else 8009,
                                    isConnected = activeId == id,
                                )
                                discoveredMap[id] = dev
                                _state.update { s ->
                                    s.copy(
                                        devices = discoveredMap.values.sortedBy { it.name.lowercase() },
                                        error = "",
                                    )
                                }
                            }
                        })
                    }
                }

                override fun onServiceLost(serviceInfo: NsdServiceInfo) = Unit

                override fun onDiscoveryStopped(serviceType: String) {
                    if (castDiscoveryListener === listener) {
                        castDiscoveryListener = null
                        _state.update { it.copy(isScanning = false) }
                    }
                }

                override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
                    if (castDiscoveryListener === listener) {
                        castDiscoveryListener = null
                        if (errorCode == NsdManager.FAILURE_ALREADY_ACTIVE) {
                            _state.update { it.copy(isScanning = false) }
                        } else {
                            _state.update { it.copy(isScanning = false, error = "Không thể quét Wi-Fi (mã $errorCode).") }
                        }
                    }
                }

                override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {
                    if (castDiscoveryListener === listener) {
                        castDiscoveryListener = null
                        _state.update { it.copy(isScanning = false) }
                    }
                }
            }

            castDiscoveryListener = listener
            val started = runCatching {
                nsd.discoverServices("_googlecast._tcp.", NsdManager.PROTOCOL_DNS_SD, listener)
            }.onFailure { err ->
                if (castDiscoveryListener === listener) {
                    castDiscoveryListener = null
                }
                _state.update { it.copy(isScanning = false, error = "Không khởi tạo được quét Chromecast: ${err.message ?: ""}") }
            }.isSuccess

            if (!started) return@launch
            delay(8_000L)
            if (castDiscoveryListener === listener) {
                stopCastScan()
            }
        }
    }

    fun stopCastScan() {
        castScanStopJob?.cancel()
        castScanStopJob = null
        val l = castDiscoveryListener
        castDiscoveryListener = null
        if (l != null) {
            runCatching { nsdManager?.stopServiceDiscovery(l) }
        }
        _state.update { it.copy(isScanning = false) }
    }

    fun castTrackToDevice(device: CastDeviceUi, track: Track?) {
        if (track == null) {
            _state.update { it.copy(error = "Chưa có bài hát đang chọn để phát.") }
            return
        }
        currentStreamTrack = track
        lastAutoAdvanceTrackId = null
        hasStartedCurrentMedia = false
        isLoadingNewTrack = true
        scope.launch {
            _state.update { it.copy(isSending = true, error = "", message = "Đang kết nối ${device.name}...") }
            try {
                val streamUrl = prepareStreamUrl(track)
                val contentType = guessMimeType(track)
                val existing = castClient?.takeIf { it.host == device.ip && it.port == device.port && it.isAlive() }
                val client = existing ?: run {
                    castClient?.close()
                    lateinit var created: MinimalCastV2Client
                    created = MinimalCastV2Client(
                        host = device.ip,
                        port = device.port,
                        onStatus = { st, vol, idleReason, currentTimeSec ->
                            if (castClient !== created) return@MinimalCastV2Client
                            _state.update { cur ->
                                cur.copy(
                                    playbackState = st ?: cur.playbackState,
                                    castVolume = vol ?: cur.castVolume,
                                )
                            }
                            if (st != null) {
                                if (st == "playing" || st == "buffering") {
                                    hasStartedCurrentMedia = true
                                }
                                onCastStateChanged(st, currentTimeSec)
                                val finishedNaturally = idleReason.equals("FINISHED", ignoreCase = true) ||
                                    (hasStartedCurrentMedia &&
                                        !idleReason.equals("INTERRUPTED", ignoreCase = true) &&
                                        !idleReason.equals("CANCELLED", ignoreCase = true))
                                if (st == "idle" &&
                                    !isLoadingNewTrack &&
                                    _state.value.castAutoNext &&
                                    finishedNaturally
                                ) {
                                    val tId = currentStreamTrack?.id
                                    if (tId != null && tId != lastAutoAdvanceTrackId) {
                                        lastAutoAdvanceTrackId = tId
                                        hasStartedCurrentMedia = false
                                        onAutoAdvanceRequested()
                                    }
                                }
                            }
                        },
                        onClosed = {
                            if (castClient === created) {
                                castPollJob?.cancel()
                                castPollJob = null
                                castClient = null
                                hasStartedCurrentMedia = false
                                isLoadingNewTrack = false
                                _state.update { cur ->
                                    cur.copy(
                                        activeDevice = null,
                                        playbackState = "idle",
                                        devices = cur.devices.map { it.copy(isConnected = false) },
                                    )
                                }
                                onCastStateChanged("idle", null)
                            }
                        },
                    )
                    created.connect()
                    castClient = created
                    created
                }

                client.loadMedia(
                    mediaUrl = streamUrl,
                    contentType = contentType,
                    title = track.title,
                    artist = track.artist,
                )
                isLoadingNewTrack = false
                startCastStatusPolling(client)
                val connectedDev = device.copy(isConnected = true)
                discoveredMap[device.id] = connectedDev
                _state.update { s ->
                    s.copy(
                        isSending = false,
                        activeDevice = connectedDev,
                        playbackState = "buffering",
                        devices = discoveredMap.values.map { it.copy(isConnected = it.id == device.id) }
                            .sortedBy { it.name.lowercase() },
                        message = "Đang truyền \"${track.title}\" tới ${device.name}",
                        error = "",
                    )
                }
                onCastStateChanged("buffering", 0.0)
            } catch (t: Throwable) {
                isLoadingNewTrack = false
                _state.update {
                    it.copy(
                        isSending = false,
                        error = "Không kết nối được ${device.name}: ${t.message ?: "Lỗi mạng"}",
                        message = "",
                    )
                }
            }
        }
    }

    private fun startCastStatusPolling(client: MinimalCastV2Client) {
        castPollJob?.cancel()
        castPollJob = scope.launch {
            while (isActive && castClient === client && client.isAlive()) {
                delay(3_000L)
                if (castClient === client && client.isAlive()) {
                    runCatching { client.requestMediaStatus() }
                }
            }
        }
    }

    fun controlCast(action: String, volume01: Float? = null) {
        val client = castClient ?: return
        scope.launch {
            runCatching {
                when (action) {
                    "resume" -> {
                        client.play()
                        _state.update { it.copy(playbackState = "playing") }
                        onCastStateChanged("playing", null)
                    }
                    "pause" -> {
                        client.pause()
                        _state.update { it.copy(playbackState = "paused") }
                        onCastStateChanged("paused", null)
                    }
                    "stop" -> {
                        castPollJob?.cancel()
                        castPollJob = null
                        hasStartedCurrentMedia = false
                        isLoadingNewTrack = false
                        client.stopAndClose()
                        castClient = null
                        _state.update { s ->
                            s.copy(
                                activeDevice = null,
                                playbackState = "idle",
                                message = "Đã ngắt kết nối Chromecast.",
                                devices = s.devices.map { it.copy(isConnected = false) },
                            )
                        }
                        onCastStateChanged("idle", null)
                    }
                    "volume" -> {
                        val v = (volume01 ?: _state.value.castVolume).coerceIn(0f, 1f)
                        client.setVolume(v)
                        _state.update { it.copy(castVolume = v) }
                    }
                }
            }.onFailure { err ->
                _state.update { it.copy(error = "Lỗi điều khiển Cast: ${err.message ?: ""}") }
            }
        }
    }

    // --- LAN Multi-Device Rooms (`_tnhac-sync._tcp.`) ---

    fun scanWifiRooms() {
        val nsd = nsdManager ?: return
        stopRoomScan()
        acquireMulticastLock()
        _state.update { it.copy(isScanningRooms = true, syncError = "") }

        val listener = object : NsdManager.DiscoveryListener {
            override fun onDiscoveryStarted(serviceType: String) = Unit

            override fun onServiceFound(serviceInfo: NsdServiceInfo) {
                if (!serviceInfo.serviceType.contains("_tnhac-sync")) return
                runCatching {
                    nsd.resolveService(serviceInfo, object : NsdManager.ResolveListener {
                        override fun onResolveFailed(info: NsdServiceInfo, errorCode: Int) = Unit

                        override fun onServiceResolved(resolved: NsdServiceInfo) {
                            val ip = resolved.host?.hostAddress?.takeIf { it.isNotBlank() } ?: return
                            val attrs = resolved.attributes
                            val code = attrs["code"]?.let { String(it, StandardCharsets.UTF_8) }?.trim()
                                .orEmpty().ifBlank { resolved.serviceName.removePrefix("TNhac-") }
                            val hostName = attrs["host"]?.let { String(it, StandardCharsets.UTF_8) }?.trim()
                                .orEmpty().ifBlank { ip }
                            val room = LanSyncRoomUi(
                                roomCode = code.uppercase(),
                                hostName = hostName,
                                hostIp = ip,
                                port = if (resolved.port > 0) resolved.port else 38123,
                            )
                            discoveredRoomsMap["${room.roomCode}:${room.hostIp}"] = room
                            _state.update { it.copy(discoveredRooms = discoveredRoomsMap.values.toList()) }
                        }
                    })
                }
            }

            override fun onServiceLost(serviceInfo: NsdServiceInfo) = Unit
            override fun onDiscoveryStopped(serviceType: String) = Unit
            override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
                _state.update { it.copy(isScanningRooms = false) }
            }
            override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) = Unit
        }

        roomDiscoveryListener = listener
        runCatching {
            nsd.discoverServices("_tnhac-sync._tcp.", NsdManager.PROTOCOL_DNS_SD, listener)
        }.onFailure {
            _state.update { it.copy(isScanningRooms = false) }
        }

        roomScanStopJob = scope.launch {
            delay(5_000L)
            stopRoomScan()
            _state.update { it.copy(hasScannedRooms = true) }
        }
    }

    private fun stopRoomScan() {
        roomScanStopJob?.cancel()
        roomScanStopJob = null
        val l = roomDiscoveryListener
        roomDiscoveryListener = null
        if (l != null) {
            runCatching { nsdManager?.stopServiceDiscovery(l) }
        }
        _state.update { it.copy(isScanningRooms = false) }
    }

    fun joinOrCreateRoom(rawCode: String, role: String) {
        val code = rawCode.uppercase().replace(Regex("[^A-Z0-9]"), "").take(12).ifBlank { "TNHAC1" }
        leaveRoom()
        scope.launch {
            _state.update { it.copy(syncConnecting = true, syncError = "", syncRoomCode = code, syncRole = role) }
            if (role == "host") {
                try {
                    val server = ServerSocket(0)
                    syncServerSocket = server
                    registerLanRoom(code, server.localPort)
                    val selfPeer = SyncPeerUi(clientId, _state.value.deviceName, "host")
                    _state.update {
                        it.copy(
                            syncConnected = true,
                            syncConnecting = false,
                            syncPeers = listOf(selfPeer),
                        )
                    }
                    syncJob = scope.launch {
                        while (isActive && !server.isClosed) {
                            val accepted = runCatching { server.accept() }.getOrNull() ?: break
                            val peerLine = runCatching {
                                accepted.soTimeout = 4000
                                accepted.getInputStream().bufferedReader().readLine().orEmpty()
                            }.getOrDefault("Máy nghe")
                            val peer = SyncPeerUi(
                                clientId = accepted.inetAddress?.hostAddress ?: UUID.randomUUID().toString().take(6),
                                deviceName = peerLine.ifBlank { "Máy nghe" }.take(32),
                                role = "guest",
                            )
                            _state.update { s ->
                                val others = s.syncPeers.filterNot { p -> p.clientId == peer.clientId }
                                s.copy(syncPeers = others + peer)
                            }
                            runCatching { accepted.close() }
                        }
                    }
                } catch (t: Throwable) {
                    _state.update {
                        it.copy(syncConnecting = false, syncError = "Không tạo được phòng: ${t.message ?: ""}")
                    }
                }
            } else {
                val room = discoveredRoomsMap.values.firstOrNull { it.roomCode == code }
                if (room == null) {
                    _state.update {
                        it.copy(
                            syncConnecting = false,
                            syncError = "Chưa tìm thấy phòng $code trên Wi-Fi. Hãy bấm \"Quét phòng Wi-Fi\" hoặc \"Tạo phòng mới\".",
                        )
                    }
                    return@launch
                }
                try {
                    val socket = Socket(room.hostIp, room.port)
                    syncClientSocket = socket
                    socket.getOutputStream().write((_state.value.deviceName + "\n").toByteArray(Charsets.UTF_8))
                    socket.getOutputStream().flush()
                    _state.update {
                        it.copy(
                            syncConnected = true,
                            syncConnecting = false,
                            syncPeers = listOf(
                                SyncPeerUi("host", room.hostName, "host"),
                                SyncPeerUi(clientId, it.deviceName, "guest"),
                            ),
                        )
                    }
                    runCatching { socket.close() }
                } catch (t: Throwable) {
                    _state.update {
                        it.copy(syncConnecting = false, syncError = "Không kết nối được phòng $code: ${t.message ?: ""}")
                    }
                }
            }
        }
    }

    fun leaveRoom() {
        syncJob?.cancel()
        syncJob = null
        runCatching { syncServerSocket?.close() }
        syncServerSocket = null
        runCatching { syncClientSocket?.close() }
        syncClientSocket = null
        val reg = roomRegListener
        roomRegListener = null
        if (reg != null) {
            runCatching { nsdManager?.unregisterService(reg) }
        }
        _state.update {
            it.copy(
                syncConnected = false,
                syncConnecting = false,
                syncPeers = emptyList(),
                syncError = "",
            )
        }
    }

    private fun registerLanRoom(code: String, port: Int) {
        val nsd = nsdManager ?: return
        val info = NsdServiceInfo().apply {
            serviceName = "TNhac-$code"
            serviceType = "_tnhac-sync._tcp."
            setPort(port)
            setAttribute("code", code)
            setAttribute("host", _state.value.deviceName)
        }
        val listener = object : NsdManager.RegistrationListener {
            override fun onServiceRegistered(serviceInfo: NsdServiceInfo) = Unit
            override fun onRegistrationFailed(serviceInfo: NsdServiceInfo, errorCode: Int) = Unit
            override fun onServiceUnregistered(serviceInfo: NsdServiceInfo) = Unit
            override fun onUnregistrationFailed(serviceInfo: NsdServiceInfo, errorCode: Int) = Unit
        }
        roomRegListener = listener
        runCatching { nsd.registerService(info, NsdManager.PROTOCOL_DNS_SD, listener) }
    }

    fun release() {
        stopCastScan()
        stopRoomScan()
        leaveRoom()
        castPollJob?.cancel()
        castPollJob = null
        runCatching { castClient?.close() }
        castClient = null
        runCatching { httpServer?.stop() }
        httpServer = null
        runCatching {
            if (multicastLock?.isHeld == true) multicastLock?.release()
        }
        multicastLock = null
    }

    private fun acquireMulticastLock() {
        runCatching {
            if (multicastLock == null) {
                multicastLock = wifiManager?.createMulticastLock("tnhac_cast_lock")?.apply {
                    setReferenceCounted(false)
                }
            }
            if (multicastLock?.isHeld == false) {
                multicastLock?.acquire()
            }
        }
    }

    private fun prepareStreamUrl(track: Track): String {
        if (track.source == TrackSource.ONLINE &&
            (track.streamUri.startsWith("http://") || track.streamUri.startsWith("https://"))
        ) {
            return track.streamUri
        }
        val server = httpServer ?: LocalTrackHttpServer(appContext).also {
            it.start()
            httpServer = it
        }
        val mime = guessMimeType(track)
        val ip = findLocalIpv4() ?: throw IllegalStateException("Chưa kết nối mạng Wi-Fi nội bộ")
        return server.registerTrack(track.id, Uri.parse(track.streamUri), mime, ip)
    }

    private fun guessMimeType(track: Track): String = when (track.format.uppercase()) {
        "FLAC" -> "audio/flac"
        "WAV" -> "audio/wav"
        "M4A", "AAC", "ALAC" -> "audio/mp4"
        "OGG" -> "audio/ogg"
        "OPUS" -> "audio/opus"
        else -> "audio/mpeg"
    }

    private fun findLocalIpv4(): String? {
        return runCatching {
            val interfaces = NetworkInterface.getNetworkInterfaces()
            while (interfaces.hasMoreElements()) {
                val iface = interfaces.nextElement()
                if (!iface.isUp || iface.isLoopback) continue
                val addrs = iface.inetAddresses
                while (addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (addr is Inet4Address && !addr.isLoopbackAddress) {
                        return addr.hostAddress
                    }
                }
            }
            null
        }.getOrNull()
    }
}

/** Minimal single-track HTTP/1.1 Range server for streaming local content:// tracks to Chromecast. */
private class LocalTrackHttpServer(private val context: Context) {
    private var serverSocket: ServerSocket? = null
    private var thread: Thread? = null

    @Volatile
    private var activeId: String = ""
    @Volatile
    private var activeUri: Uri? = null
    @Volatile
    private var activeMime: String = "audio/mpeg"

    fun start() {
        val sock = ServerSocket(0)
        serverSocket = sock
        thread = Thread {
            while (!sock.isClosed) {
                val client = runCatching { sock.accept() }.getOrNull() ?: break
                Thread { handleClient(client) }.start()
            }
        }.apply {
            isDaemon = true
            start()
        }
    }

    fun registerTrack(trackId: String, uri: Uri, mimeType: String, localIp: String): String {
        activeId = trackId
        activeUri = uri
        activeMime = mimeType
        val port = serverSocket?.localPort ?: 8080
        return "http://$localIp:$port/track/${Uri.encode(trackId)}"
    }

    private fun handleClient(socket: Socket) {
        try {
            socket.soTimeout = 15_000
            val reader = socket.getInputStream().bufferedReader()
            val reqLine = reader.readLine() ?: return
            var rangeHeader: String? = null
            while (true) {
                val line = reader.readLine() ?: break
                if (line.isEmpty()) break
                if (line.startsWith("Range:", ignoreCase = true)) {
                    rangeHeader = line.substringAfter(':').trim()
                }
            }
            val uri = activeUri ?: run {
                socket.getOutputStream().write("HTTP/1.1 404 Not Found\r\n\r\n".toByteArray())
                return
            }
            val afd = context.contentResolver.openAssetFileDescriptor(uri, "r")
            val totalLen = afd?.length?.takeIf { it > 0L } ?: -1L
            afd?.close()

            val out = BufferedOutputStream(socket.getOutputStream())
            val startByte: Long
            val endByte: Long
            val isPartial: Boolean

            if (totalLen > 0L && rangeHeader != null && rangeHeader.startsWith("bytes=")) {
                val spec = rangeHeader.removePrefix("bytes=").substringBefore(',')
                val parts = spec.split('-')
                startByte = parts.getOrNull(0)?.toLongOrNull() ?: 0L
                endByte = parts.getOrNull(1)?.toLongOrNull()?.coerceAtMost(totalLen - 1L) ?: (totalLen - 1L)
                isPartial = true
            } else {
                startByte = 0L
                endByte = if (totalLen > 0L) totalLen - 1L else -1L
                isPartial = false
            }

            val headers = StringBuilder()
            headers.append(if (isPartial) "HTTP/1.1 206 Partial Content\r\n" else "HTTP/1.1 200 OK\r\n")
            headers.append("Content-Type: $activeMime\r\n")
            headers.append("Accept-Ranges: bytes\r\n")
            headers.append("Connection: close\r\n")
            headers.append("Access-Control-Allow-Origin: *\r\n")
            if (totalLen > 0L && endByte >= startByte) {
                val contentLen = endByte - startByte + 1L
                headers.append("Content-Length: $contentLen\r\n")
                if (isPartial) {
                    headers.append("Content-Range: bytes $startByte-$endByte/$totalLen\r\n")
                }
            }
            headers.append("\r\n")
            out.write(headers.toString().toByteArray(Charsets.US_ASCII))
            out.flush()

            if (!reqLine.startsWith("HEAD", ignoreCase = true)) {
                context.contentResolver.openInputStream(uri)?.use { input ->
                    if (startByte > 0L) skipFully(input, startByte)
                    val buf = ByteArray(16 * 1024)
                    var remaining = if (endByte >= startByte) endByte - startByte + 1L else Long.MAX_VALUE
                    while (remaining > 0L) {
                        val toRead = minOf(buf.size.toLong(), remaining).toInt()
                        val n = input.read(buf, 0, toRead)
                        if (n <= 0) break
                        out.write(buf, 0, n)
                        if (remaining != Long.MAX_VALUE) remaining -= n
                    }
                    out.flush()
                }
            }
        } catch (_: Throwable) {
        } finally {
            runCatching { socket.close() }
        }
    }

    private fun skipFully(input: InputStream, bytesToSkip: Long) {
        var left = bytesToSkip
        while (left > 0L) {
            val s = input.skip(left)
            if (s <= 0L) {
                if (input.read() < 0) break
                left -= 1L
            } else {
                left -= s
            }
        }
    }

    fun stop() {
        runCatching { serverSocket?.close() }
        serverSocket = null
        thread = null
    }
}

/**
 * Minimal pure-Kotlin Google Cast v2 TLS/Protobuf client supporting
 * CONNECT, PING/PONG, LAUNCH Default Media Receiver (CC1AD845), LOAD, PLAY, PAUSE, STOP, SET_VOLUME.
 */
private class MinimalCastV2Client(
    val host: String,
    val port: Int,
    private val onStatus: (state: String?, volume: Float?, idleReason: String?, currentTimeSec: Double?) -> Unit,
    private val onClosed: () -> Unit,
) {
    private val reqCounter = AtomicInteger(1)
    private var socket: Socket? = null
    private var out: OutputStream? = null
    private var readerThread: Thread? = null
    @Volatile
    private var alive = false
    @Volatile
    private var receiverTransportId: String? = null
    @Volatile
    private var mediaSessionId: Int? = null
    private val writeLock = Any()

    private val NS_CONN = "urn:x-cast:com.google.cast.tp.connection"
    private val NS_HB = "urn:x-cast:com.google.cast.tp.heartbeat"
    private val NS_RX = "urn:x-cast:com.google.cast.receiver"
    private val NS_MEDIA = "urn:x-cast:com.google.cast.media"
    private val SRC_ID = "sender-tnhac"
    private val RX_DEST = "receiver-0"
    private val APP_DEFAULT_MEDIA = "CC1AD845"

    fun isAlive(): Boolean = alive

    fun connect() {
        val trustAll = arrayOf<TrustManager>(object : X509TrustManager {
            override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) = Unit
            override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) = Unit
            override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
        })
        val ctx = SSLContext.getInstance("TLS")
        ctx.init(null, trustAll, SecureRandom())
        val ssl = ctx.socketFactory.createSocket(host, port)
        ssl.soTimeout = 0
        socket = ssl
        out = BufferedOutputStream(ssl.getOutputStream())
        alive = true

        sendJson(NS_CONN, RX_DEST, JSONObject().put("type", "CONNECT"))
        sendJson(NS_RX, RX_DEST, JSONObject().put("type", "GET_STATUS").put("requestId", reqCounter.getAndIncrement()))

        val input = DataInputStream(BufferedInputStream(ssl.getInputStream()))
        readerThread = Thread {
            try {
                while (alive) {
                    val len = input.readInt()
                    if (len <= 0 || len > 512_000) break
                    val frame = ByteArray(len)
                    input.readFully(frame)
                    handleProtoFrame(frame)
                }
            } catch (_: Throwable) {
            } finally {
                alive = false
                onClosed()
            }
        }.apply {
            isDaemon = true
            start()
        }
    }

    fun loadMedia(mediaUrl: String, contentType: String, title: String, artist: String) {
        if (receiverTransportId == null) {
            sendJson(
                NS_RX,
                RX_DEST,
                JSONObject()
                    .put("type", "LAUNCH")
                    .put("appId", APP_DEFAULT_MEDIA)
                    .put("requestId", reqCounter.getAndIncrement()),
            )
            var waited = 0
            while (receiverTransportId == null && waited < 4500 && alive) {
                Thread.sleep(150)
                waited += 150
            }
        }
        val dest = receiverTransportId ?: throw IllegalStateException("Chưa mở được trình phát trên thiết bị Cast")
        sendJson(NS_CONN, dest, JSONObject().put("type", "CONNECT"))
        val mediaObj = JSONObject()
            .put("contentId", mediaUrl)
            .put("streamType", "BUFFERED")
            .put("contentType", contentType)
            .put(
                "metadata",
                JSONObject()
                    .put("metadataType", 3)
                    .put("title", title)
                    .put("artist", artist),
            )
        sendJson(
            NS_MEDIA,
            dest,
            JSONObject()
                .put("type", "LOAD")
                .put("autoplay", true)
                .put("media", mediaObj)
                .put("requestId", reqCounter.getAndIncrement()),
        )
    }

    fun play() {
        val dest = receiverTransportId ?: return
        val sid = mediaSessionId ?: return
        sendJson(
            NS_MEDIA,
            dest,
            JSONObject().put("type", "PLAY").put("mediaSessionId", sid).put("requestId", reqCounter.getAndIncrement()),
        )
    }

    fun pause() {
        val dest = receiverTransportId ?: return
        val sid = mediaSessionId ?: return
        sendJson(
            NS_MEDIA,
            dest,
            JSONObject().put("type", "PAUSE").put("mediaSessionId", sid).put("requestId", reqCounter.getAndIncrement()),
        )
    }

    fun seek(positionSec: Double) {
        val dest = receiverTransportId ?: return
        val sid = mediaSessionId ?: return
        sendJson(
            NS_MEDIA,
            dest,
            JSONObject()
                .put("type", "SEEK")
                .put("mediaSessionId", sid)
                .put("currentTime", positionSec.coerceAtLeast(0.0))
                .put("requestId", reqCounter.getAndIncrement()),
        )
    }

    fun requestMediaStatus() {
        val dest = receiverTransportId ?: return
        sendJson(
            NS_MEDIA,
            dest,
            JSONObject()
                .put("type", "GET_STATUS")
                .put("requestId", reqCounter.getAndIncrement()),
        )
    }

    fun setVolume(level01: Float) {
        sendJson(
            NS_RX,
            RX_DEST,
            JSONObject()
                .put("type", "SET_VOLUME")
                .put("volume", JSONObject().put("level", level01.coerceIn(0f, 1f).toDouble()))
                .put("requestId", reqCounter.getAndIncrement()),
        )
    }

    fun stopAndClose() {
        runCatching {
            val dest = receiverTransportId
            if (dest != null && mediaSessionId != null) {
                sendJson(
                    NS_MEDIA,
                    dest,
                    JSONObject()
                        .put("type", "STOP")
                        .put("mediaSessionId", mediaSessionId)
                        .put("requestId", reqCounter.getAndIncrement()),
                )
            }
            sendJson(NS_RX, RX_DEST, JSONObject().put("type", "STOP").put("requestId", reqCounter.getAndIncrement()))
        }
        close()
    }

    fun close() {
        alive = false
        runCatching { socket?.close() }
        socket = null
        out = null
    }

    private fun handleProtoFrame(frame: ByteArray) {
        var idx = 0
        var namespace = ""
        var payload = ""
        while (idx < frame.size) {
            val key = frame[idx++].toInt() and 0xFF
            val fieldNum = key ushr 3
            val wireType = key and 0x07
            when (wireType) {
                0 -> { // varint
                    while (idx < frame.size && (frame[idx++].toInt() and 0x80) != 0) {}
                }
                2 -> { // length-delimited
                    val (len, nextIdx) = readVarint(frame, idx)
                    idx = nextIdx
                    if (len < 0 || idx + len > frame.size) return
                    val str = String(frame, idx, len, StandardCharsets.UTF_8)
                    idx += len
                    if (fieldNum == 4) namespace = str
                    else if (fieldNum == 6) payload = str
                }
                else -> return
            }
        }
        if (payload.isEmpty()) return
        val json = runCatching { JSONObject(payload) }.getOrNull() ?: return
        when (namespace) {
            NS_HB -> {
                if (json.optString("type") == "PING") {
                    runCatching { sendJson(NS_HB, RX_DEST, JSONObject().put("type", "PONG")) }
                }
            }
            NS_RX -> {
                val status = json.optJSONObject("status") ?: return
                val volObj = status.optJSONObject("volume")
                val vol = if (volObj != null && volObj.has("level")) volObj.optDouble("level").toFloat() else null
                val apps = status.optJSONArray("applications")
                if (apps != null && apps.length() > 0) {
                    val app0 = apps.optJSONObject(0)
                    val appId = app0?.optString("appId")
                    if (appId == APP_DEFAULT_MEDIA) {
                        receiverTransportId = app0.optString("transportId").takeIf { it.isNotBlank() }
                    }
                }
                if (vol != null) onStatus(null, vol, null, null)
            }
            NS_MEDIA -> {
                val arr = json.optJSONArray("status") ?: return
                if (arr.length() > 0) {
                    val st0 = arr.optJSONObject(0) ?: return
                    if (st0.has("mediaSessionId")) {
                        mediaSessionId = st0.optInt("mediaSessionId")
                    }
                    val pState = st0.optString("playerState").lowercase()
                    val idleReason = st0.optString("idleReason").takeIf { it.isNotBlank() }
                    val curTime = if (st0.has("currentTime")) st0.optDouble("currentTime") else null
                    val mapped = when (pState) {
                        "playing" -> "playing"
                        "paused" -> "paused"
                        "buffering" -> "buffering"
                        else -> "idle"
                    }
                    onStatus(mapped, null, idleReason, curTime)
                }
            }
        }
    }

    private fun sendJson(namespace: String, destinationId: String, json: JSONObject) {
        val proto = ByteArrayOutputStream()
        // field 1: protocol_version = 0 (CASTV2_1_0)
        proto.write(0x08); proto.write(0x00)
        // field 2: source_id
        writeProtoString(proto, 2, SRC_ID)
        // field 3: destination_id
        writeProtoString(proto, 3, destinationId)
        // field 4: namespace
        writeProtoString(proto, 4, namespace)
        // field 5: payload_type = 0 (STRING)
        proto.write(0x28); proto.write(0x00)
        // field 6: payload_utf8
        writeProtoString(proto, 6, json.toString())

        val bytes = proto.toByteArray()
        val lenHeader = byteArrayOf(
            ((bytes.size ushr 24) and 0xFF).toByte(),
            ((bytes.size ushr 16) and 0xFF).toByte(),
            ((bytes.size ushr 8) and 0xFF).toByte(),
            (bytes.size and 0xFF).toByte(),
        )
        synchronized(writeLock) {
            val stream = out ?: return
            stream.write(lenHeader)
            stream.write(bytes)
            stream.flush()
        }
    }

    private fun writeProtoString(out: ByteArrayOutputStream, fieldNum: Int, value: String) {
        val bytes = value.toByteArray(StandardCharsets.UTF_8)
        out.write((fieldNum shl 3) or 2)
        writeVarint(out, bytes.size)
        out.write(bytes)
    }

    private fun writeVarint(out: ByteArrayOutputStream, value: Int) {
        var v = value
        while ((v and 0x7F.inv()) != 0) {
            out.write((v and 0x7F) or 0x80)
            v = v ushr 7
        }
        out.write(v)
    }

    private fun readVarint(buf: ByteArray, startIdx: Int): Pair<Int, Int> {
        var idx = startIdx
        var result = 0
        var shift = 0
        while (idx < buf.size && shift < 32) {
            val b = buf[idx++].toInt() and 0xFF
            result = result or ((b and 0x7F) shl shift)
            if ((b and 0x80) == 0) return result to idx
            shift += 7
        }
        return -1 to idx
    }
}
