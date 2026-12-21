package com.tnhac.player.player

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.IntentSender
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.util.Log
import android.widget.Toast
import androidx.compose.runtime.Immutable
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import com.tnhac.player.data.LrcParser
import com.tnhac.player.data.OfflineMusicRepository
import com.tnhac.player.data.OnlineMusicRepository
import com.tnhac.player.data.SettingsStore
import com.tnhac.player.model.AppearanceSettings
import com.tnhac.player.model.FormatFilter
import com.tnhac.player.model.HapticStrength
import com.tnhac.player.model.LyricLine
import com.tnhac.player.model.OfflineSortBy
import com.tnhac.player.model.RepeatMode
import com.tnhac.player.model.SleepTimerUiState
import com.tnhac.player.model.Track
import com.tnhac.player.model.TrackSource
import com.tnhac.player.model.VisualizerMode
import com.tnhac.player.widget.TnhacAppWidgetProvider
import com.tnhac.player.widget.TnhacLyricsWidgetProvider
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
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt
import kotlin.random.Random

enum class LibrarySourceFilter {
    ALL,
    ONLINE,
    OFFLINE,
}

@Immutable
data class SystemAudioRouteState(
    val volumeFraction: Float = 0.7f,
    val isMuted: Boolean = false,
    val isBluetooth: Boolean = false,
    val deviceName: String = "",
)

@Immutable
data class PlayerUiState(
    val offlineTracks: List<Track> = emptyList(),
    val onlineTracks: List<Track> = emptyList(),
    val currentTrack: Track? = null,
    val currentLyrics: List<LyricLine> = emptyList(),
    val currentRawLyrics: String = "",
    val activeLyricIndex: Int = -1,
    val isPlaying: Boolean = false,
    val positionMs: Long = 0L,
    val durationMs: Long = 0L,
    val shuffleEnabled: Boolean = false,
    val repeatMode: RepeatMode = RepeatMode.ALL,
    val favoriteIds: Set<String> = emptySet(),
    val appearance: AppearanceSettings = AppearanceSettings(),
    val sleepTimer: SleepTimerUiState = SleepTimerUiState(),
    val onlineFormatFilter: FormatFilter = FormatFilter.ALL,
    val offlineFormatFilter: FormatFilter = FormatFilter.ALL,
    val offlineSortBy: OfflineSortBy = OfflineSortBy.NAME,
    val searchQuery: String = "",
    val librarySourceFilter: LibrarySourceFilter = LibrarySourceFilter.ALL,
    val serverUrl: String = "",
    val isScanningOffline: Boolean = false,
    val isLoadingOnline: Boolean = false,
    val isSearchingLyrics: Boolean = false,
    val lyricsSearchError: String = "",
    val statusMessage: String = "",
    val systemAudio: SystemAudioRouteState = SystemAudioRouteState(),
    val diceShakeSeq: Int = 0,
    val jumpToListSeq: Int = 0,
)

class PlayerController(context: Context) {
    private val appContext = context.applicationContext
    private val settingsStore = SettingsStore(appContext)
    private val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private val _uiState = MutableStateFlow(
        PlayerUiState(
            shuffleEnabled = settingsStore.loadShuffle(),
            repeatMode = settingsStore.loadRepeatMode(),
            favoriteIds = settingsStore.loadFavorites(),
            appearance = settingsStore.loadAppearance(),
            offlineSortBy = settingsStore.loadOfflineSort(),
            serverUrl = settingsStore.loadServerUrl(),
            systemAudio = readSystemAudioState(),
        )
    )
    val uiState: StateFlow<PlayerUiState> = _uiState.asStateFlow()

    val chromecastManager: ChromecastManager = ChromecastManager(
        context = appContext,
        onAutoAdvanceRequested = {
            mainHandler.post { nextTrack() }
        },
        onCastStateChanged = { st, posSec ->
            mainHandler.post {
                if (st == "playing" || st == "buffering") {
                    runCatching {
                        if (mediaController?.isPlaying == true) mediaController?.pause()
                    }
                    _uiState.update { cur ->
                        val nextPos = posSec?.let { (it * 1000.0).toLong().coerceAtLeast(0L) } ?: cur.positionMs
                        cur.copy(isPlaying = true, positionMs = nextPos)
                    }
                    if (posSec != null) {
                        updatePositionAndLyricIndex((posSec * 1000.0).toLong().coerceAtLeast(0L))
                    }
                } else if (st == "paused") {
                    _uiState.update { cur ->
                        val nextPos = posSec?.let { (it * 1000.0).toLong().coerceAtLeast(0L) } ?: cur.positionMs
                        cur.copy(isPlaying = false, positionMs = nextPos)
                    }
                    if (posSec != null) {
                        updatePositionAndLyricIndex((posSec * 1000.0).toLong().coerceAtLeast(0L))
                    }
                } else if (st == "idle" && !chromecastManager.isCasting()) {
                    _uiState.update { it.copy(isPlaying = mediaController?.isPlaying == true) }
                }
            }
        },
    )
    val castState: StateFlow<CastUiState> = chromecastManager.state

    private var controllerFuture: ListenableFuture<MediaController>? = null
    private var mediaController: MediaController? = null
    private var isConnecting: Boolean = false
    private var pendingPlayAction: (() -> Unit)? = null
    private var connectTimeoutJob: Job? = null
    private var progressJob: Job? = null
    private var sleepClockJob: Job? = null
    private var enrichSpecJob: Job? = null
    private var widgetPushJob: Job? = null
    private var queuedTracks: List<Track> = emptyList()
    private var unmutedVolumeFraction: Float = 0.7f
    private var lastShakeAtMs: Long = 0L
    private var lastWidgetLyricKey: String = ""
    private var lastWidgetProgressSec: Long = -1L
    private var lastLyricsKaraokePushMs: Long = 0L
    private var lastLyricsKaraokeProgress: Float = -1f
    private var receiversRegistered: Boolean = false
    private val mainHandler = Handler(Looper.getMainLooper())
    private var lastErrorToastAtMs: Long = 0L
    private var lastErrorToastText: String = ""

    private fun showPlaybackErrorToast(message: String) {
        val clean = message.trim().take(140)
        if (clean.isEmpty()) return
        val now = System.currentTimeMillis()
        if (clean == lastErrorToastText && now - lastErrorToastAtMs < 2500L) return
        lastErrorToastText = clean
        lastErrorToastAtMs = now
        mainHandler.post {
            runCatching { Toast.makeText(appContext, clean, Toast.LENGTH_LONG).show() }
        }
    }

    private val volumeChangeReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == "android.media.VOLUME_CHANGED_ACTION") {
                refreshSystemAudio()
            }
        }
    }

    private val audioDeviceCallback = object : AudioDeviceCallback() {
        override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>?) {
            refreshSystemAudio()
            chromecastManager.refreshOutputDevices()
        }

        override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>?) {
            refreshSystemAudio()
            chromecastManager.refreshOutputDevices()
        }
    }

    private val playerListener = object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) {
            if (chromecastManager.isCasting()) {
                _uiState.update { it.copy(systemAudio = readSystemAudioState()) }
                return
            }
            _uiState.update { it.copy(isPlaying = isPlaying, systemAudio = readSystemAudioState()) }
            TnhacAppWidgetProvider.updateAllWidgets(appContext, isPlaying = isPlaying)
            if (isPlaying) startProgressLoop() else progressJob?.cancel()
        }

        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            val id = mediaItem?.mediaId ?: return
            val matched = findTrackById(id) ?: return
            handleSleepTrackTransition(reason)
            onActiveTrackChanged(matched, countPlay = true)
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            val ctrl = mediaController ?: return
            val dur = ctrl.duration.takeIf { it > 0 } ?: 0L
            if (dur > 0L) {
                _uiState.update { it.copy(durationMs = dur) }
            }
            if (playbackState == Player.STATE_ENDED) {
                _uiState.update { it.copy(isPlaying = false, positionMs = dur) }
            }
        }

        override fun onPlayerError(error: PlaybackException) {
            Log.e("PlayerController", "Playback error (${error.errorCodeName}): ${error.message}", error)
            val rootCause = error.cause?.message?.takeIf { it.isNotBlank() }
            val detail = rootCause ?: error.message?.takeIf { it.isNotBlank() } ?: error.errorCodeName
            val userMsg = "Lỗi phát nhạc (${error.errorCodeName}): $detail"
            _uiState.update {
                it.copy(
                    isPlaying = false,
                    statusMessage = userMsg,
                )
            }
            showPlaybackErrorToast(userMsg)
        }
    }

    private val controllerListener = object : MediaController.Listener {
        override fun onDisconnected(controller: MediaController) {
            Log.w("PlayerController", "MediaController disconnected; clearing stale handle")
            if (mediaController === controller) {
                controller.removeListener(playerListener)
                mediaController = null
            }
            controllerFuture?.let { runCatching { MediaController.releaseFuture(it) } }
            controllerFuture = null
            connectTimeoutJob?.cancel()
            connectTimeoutJob = null
            isConnecting = false
            progressJob?.cancel()
            _uiState.update { it.copy(isPlaying = false) }
        }
    }

    fun connect(forceRetry: Boolean = false) {
        registerAudioCallbacksIfNeeded()
        refreshSystemAudio()
        val currentCtrl = mediaController
        if (currentCtrl != null && currentCtrl.isConnected && !forceRetry) return
        if (isConnecting) return
        if (currentCtrl != null && !currentCtrl.isConnected) {
            runCatching { currentCtrl.removeListener(playerListener) }
            mediaController = null
            controllerFuture?.let { runCatching { MediaController.releaseFuture(it) } }
            controllerFuture = null
        } else if (controllerFuture != null && !isConnecting && mediaController == null) {
            controllerFuture?.let { runCatching { MediaController.releaseFuture(it) } }
            controllerFuture = null
        } else if (controllerFuture != null && !forceRetry) {
            return
        }

        isConnecting = true
        val token = try {
            SessionToken(appContext, ComponentName(appContext, TnhacPlaybackService::class.java))
        } catch (t: Throwable) {
            isConnecting = false
            val msg = "Không tạo được phiên phát: ${t.javaClass.simpleName}: ${t.message ?: ""}"
            Log.e("PlayerController", msg, t)
            _uiState.update { it.copy(isPlaying = false, statusMessage = msg) }
            showPlaybackErrorToast(msg)
            return
        }
        val future = try {
            MediaController.Builder(appContext, token)
                .setListener(controllerListener)
                .buildAsync()
        } catch (t: Throwable) {
            isConnecting = false
            val msg = "Không khởi tạo được trình phát: ${t.javaClass.simpleName}: ${t.message ?: ""}"
            Log.e("PlayerController", msg, t)
            _uiState.update { it.copy(isPlaying = false, statusMessage = msg) }
            showPlaybackErrorToast(msg)
            return
        }
        controllerFuture = future
        connectTimeoutJob?.cancel()
        connectTimeoutJob = scope.launch {
            delay(4500L)
            if (controllerFuture === future && isConnecting && mediaController == null) {
                Log.e("PlayerController", "Timed out connecting to TnhacPlaybackService")
                isConnecting = false
                controllerFuture = null
                val hadPendingPlay = pendingPlayAction != null
                pendingPlayAction = null
                runCatching { MediaController.releaseFuture(future) }
                val msg = "Không kết nối được dịch vụ phát nhạc (hết thời gian chờ)"
                _uiState.update { it.copy(isPlaying = false, statusMessage = msg) }
                if (hadPendingPlay) {
                    showPlaybackErrorToast(msg)
                }
            }
        }
        future.addListener({
            if (controllerFuture !== future) return@addListener
            connectTimeoutJob?.cancel()
            connectTimeoutJob = null
            isConnecting = false
            try {
                val ctrl = future.get()
                if (!ctrl.isConnected) {
                    throw IllegalStateException("MediaController returned disconnected")
                }
                mediaController = ctrl
                ctrl.addListener(playerListener)
                applyShuffleAndRepeatToController(ctrl)

                val playingId = ctrl.currentMediaItem?.mediaId
                val matched = playingId?.let { findTrackById(it) }
                if (matched != null) {
                    onActiveTrackChanged(matched, countPlay = false)
                }
                _uiState.update {
                    it.copy(
                        isPlaying = ctrl.isPlaying,
                        positionMs = ctrl.currentPosition.coerceAtLeast(0L),
                        durationMs = ctrl.duration.takeIf { d -> d > 0 } ?: (matched?.durationSec?.times(1000)?.toLong() ?: 0L),
                        systemAudio = readSystemAudioState(),
                        statusMessage = if (it.statusMessage == "Đang kết nối trình phát...") "" else it.statusMessage,
                    )
                }
                if (ctrl.isPlaying) startProgressLoop()

                val pending = pendingPlayAction
                pendingPlayAction = null
                pending?.invoke()
            } catch (t: Throwable) {
                Log.e("PlayerController", "Failed to connect to TnhacPlaybackService", t)
                controllerFuture = null
                mediaController = null
                val hadPendingPlay = pendingPlayAction != null
                pendingPlayAction = null
                runCatching { MediaController.releaseFuture(future) }
                val msg = "Không kết nối được trình phát: ${t.javaClass.simpleName}: ${t.message ?: "Vui lòng thử lại"}"
                _uiState.update {
                    it.copy(
                        isPlaying = false,
                        statusMessage = msg,
                    )
                }
                if (hadPendingPlay) {
                    showPlaybackErrorToast(msg)
                }
            }
        }, ContextCompat.getMainExecutor(appContext))
    }

    fun disconnect() {
        unregisterAudioCallbacks()
        connectTimeoutJob?.cancel()
        connectTimeoutJob = null
        progressJob?.cancel()
        pendingPlayAction = null
        isConnecting = false
        mediaController?.removeListener(playerListener)
        controllerFuture?.let { runCatching { MediaController.releaseFuture(it) } }
        controllerFuture = null
        mediaController = null
    }

    fun stopAndPrepareExit() {
        cancelSleepTimer()
        progressJob?.cancel()
        unregisterAudioCallbacks()
        runCatching { chromecastManager.release() }
        mediaController?.stop()
        AudioFxEngine.release()
        runCatching {
            appContext.stopService(Intent(appContext, TnhacPlaybackService::class.java))
        }
    }

    private fun registerAudioCallbacksIfNeeded() {
        if (receiversRegistered) return
        receiversRegistered = true
        runCatching {
            val filter = IntentFilter("android.media.VOLUME_CHANGED_ACTION")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                appContext.registerReceiver(volumeChangeReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                appContext.registerReceiver(volumeChangeReceiver, filter)
            }
        }
        runCatching {
            audioManager?.registerAudioDeviceCallback(audioDeviceCallback, Handler(Looper.getMainLooper()))
        }
    }

    private fun unregisterAudioCallbacks() {
        if (!receiversRegistered) return
        receiversRegistered = false
        runCatching { appContext.unregisterReceiver(volumeChangeReceiver) }
        runCatching { audioManager?.unregisterAudioDeviceCallback(audioDeviceCallback) }
    }

    fun setUiVisibility(visible: Boolean) {
        val mode = _uiState.value.appearance.visualizerMode
        val wantsVisualizer = mode == VisualizerMode.BARS || mode == VisualizerMode.WAVE || mode == VisualizerMode.DISC
        AudioFxEngine.setVisualizerActive(appContext, wantsVisualizer, visible)
        if (visible) refreshSystemAudio()
    }

    fun refreshSystemAudio() {
        _uiState.update { it.copy(systemAudio = readSystemAudioState()) }
    }

    fun setSystemVolumeFraction(fraction: Float) {
        val am = audioManager ?: return
        val clamped = fraction.coerceIn(0f, 1f)
        if (clamped > 0f) unmutedVolumeFraction = clamped
        val maxVol = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val targetVol = (clamped * maxVol).roundToInt().coerceIn(0, maxVol)
        runCatching {
            am.setStreamVolume(AudioManager.STREAM_MUSIC, targetVol, 0)
        }
        _uiState.update {
            it.copy(
                systemAudio = readSystemAudioState().copy(
                    volumeFraction = clamped,
                    isMuted = clamped <= 0.001f,
                )
            )
        }
    }

    fun toggleMuteSystemVolume() {
        val current = readSystemAudioState()
        if (current.isMuted || current.volumeFraction <= 0.01f) {
            setSystemVolumeFraction(unmutedVolumeFraction.coerceAtLeast(0.45f))
        } else {
            unmutedVolumeFraction = current.volumeFraction
            setSystemVolumeFraction(0f)
        }
        menuHaptic(0.8f)
    }

    private fun readSystemAudioState(): SystemAudioRouteState {
        val am = audioManager ?: return SystemAudioRouteState()
        val maxVol = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val curVol = am.getStreamVolume(AudioManager.STREAM_MUSIC).coerceIn(0, maxVol)
        val frac = curVol.toFloat() / maxVol.toFloat()
        if (frac > 0.02f) unmutedVolumeFraction = frac

        var isBt = false
        var btName = ""
        runCatching {
            val outputs = am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
            val btDevices = outputs.filter { dev ->
                dev.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
                    (dev.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO && runCatching { am.isBluetoothScoOn }.getOrDefault(false)) ||
                    (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                        (dev.type == AudioDeviceInfo.TYPE_BLE_HEADSET || dev.type == AudioDeviceInfo.TYPE_BLE_SPEAKER))
            }
            if (btDevices.isNotEmpty()) {
                isBt = true
                val preferred = btDevices
                    .sortedByDescending { dev ->
                        val hasName = if (!dev.productName?.toString()?.trim().isNullOrEmpty()) 10 else 0
                        val typeScore = when {
                            dev.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP -> 4
                            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                                (dev.type == AudioDeviceInfo.TYPE_BLE_HEADSET || dev.type == AudioDeviceInfo.TYPE_BLE_SPEAKER) -> 3
                            else -> 1
                        }
                        hasName + typeScore
                    }
                    .first()
                btName = preferred.productName?.toString()?.trim().orEmpty()
            }
        }
        return SystemAudioRouteState(
            volumeFraction = frac,
            isMuted = curVol == 0,
            isBluetooth = isBt,
            deviceName = btName,
        )
    }

    fun scanOfflineLibrary() {
        if (_uiState.value.isScanningOffline) return
        scope.launch {
            _uiState.update { it.copy(isScanningOffline = true, statusMessage = "Đang quét nhạc trên thiết bị...") }
            val mediaTracks = OfflineMusicRepository.scanMediaStore(appContext)
            val treeTracks = settingsStore.loadFolderTreeUri()?.let { rawUri ->
                runCatching { OfflineMusicRepository.scanFolderTree(appContext, Uri.parse(rawUri)) }.getOrDefault(emptyList())
            }.orEmpty()
            val merged = mergeTrackLists(mediaTracks, treeTracks).map { applyLocalOverrides(it) }
            applyLoadedOfflineTracks(merged, "Đã tìm thấy ${merged.size} bài hát offline")
        }
    }

    fun scanPickedFolder(treeUri: Uri) {
        scope.launch {
            settingsStore.saveFolderTreeUri(treeUri.toString())
            _uiState.update { it.copy(isScanningOffline = true, statusMessage = "Đang quét thư mục đã chọn...") }
            val treeTracks = OfflineMusicRepository.scanFolderTree(appContext, treeUri)
            val merged = mergeTrackLists(_uiState.value.offlineTracks, treeTracks).map { applyLocalOverrides(it) }
            applyLoadedOfflineTracks(merged, "Đã quét ${treeTracks.size} bài từ thư mục")
        }
    }

    fun clearOfflineLibrary() {
        settingsStore.saveFolderTreeUri(null)
        _uiState.update {
            it.copy(
                offlineTracks = emptyList(),
                statusMessage = "Đã xóa danh sách Offline đã quét",
            )
        }
    }

    private fun applyLoadedOfflineTracks(merged: List<Track>, msg: String) {
        val current = _uiState.value.currentTrack
        val lastId = settingsStore.loadLastTrackId()
        val resolvedCurrent = current
            ?: lastId?.let { id -> merged.firstOrNull { it.id == id } }
            ?: merged.firstOrNull()

        _uiState.update {
            it.copy(
                offlineTracks = merged,
                isScanningOffline = false,
                statusMessage = msg,
            )
        }
        if (resolvedCurrent != null && _uiState.value.currentTrack == null) {
            onActiveTrackChanged(resolvedCurrent, countPlay = false)
        }
        enrichOfflineLosslessSpecs(merged)
    }

    private fun enrichOfflineLosslessSpecs(tracks: List<Track>) {
        enrichSpecJob?.cancel()
        val candidates = tracks.filter {
            it.source == TrackSource.OFFLINE &&
                it.isHiFi &&
                it.bitDepth <= 16 &&
                it.sampleRateHz <= 48_000
        }
        if (candidates.isEmpty()) return
        enrichSpecJob = scope.launch(Dispatchers.IO) {
            val updates = HashMap<String, Track>()
            var batchCount = 0
            for (track in candidates) {
                if (!isActive) break
                val probed = runCatching { OfflineMusicRepository.probeAudioSpec(appContext, track) }.getOrDefault(track)
                if (probed.sampleRateHz != track.sampleRateHz ||
                    probed.bitDepth != track.bitDepth ||
                    probed.isLossless != track.isLossless
                ) {
                    updates[probed.id] = probed
                    batchCount++
                    if (batchCount >= 6) {
                        val snapshot = HashMap(updates)
                        updates.clear()
                        batchCount = 0
                        withContext(Dispatchers.Main.immediate) {
                            applySpecUpdates(snapshot)
                        }
                    }
                }
            }
            if (updates.isNotEmpty() && isActive) {
                withContext(Dispatchers.Main.immediate) {
                    applySpecUpdates(updates)
                }
            }
        }
    }

    private fun applySpecUpdates(updates: Map<String, Track>) {
        queuedTracks = queuedTracks.map { updates[it.id] ?: it }
        _uiState.update { state ->
            val cur = state.currentTrack
            state.copy(
                offlineTracks = state.offlineTracks.map { updates[it.id] ?: it },
                currentTrack = if (cur != null) updates[cur.id] ?: cur else null,
            )
        }
    }

    fun refreshOnlineTracks(customUrl: String? = null) {
        val targetUrl = (customUrl ?: _uiState.value.serverUrl).trim().trimEnd('/')
        if (customUrl != null) {
            settingsStore.saveServerUrl(targetUrl)
            _uiState.update { it.copy(serverUrl = targetUrl) }
        }
        if (targetUrl.isEmpty()) {
            _uiState.update { it.copy(onlineTracks = emptyList(), statusMessage = "") }
            return
        }
        scope.launch {
            _uiState.update { it.copy(isLoadingOnline = true) }
            val res = OnlineMusicRepository.fetchTracks(targetUrl)
            res.onSuccess { list ->
                val hiddenIds = settingsStore.loadHiddenOnlineIds()
                val enriched = list
                    .filterNot { hiddenIds.contains(it.id) }
                    .map { applyLocalOverrides(it) }
                _uiState.update {
                    it.copy(
                        onlineTracks = enriched,
                        isLoadingOnline = false,
                        statusMessage = if (enriched.isNotEmpty()) "Đã tải ${enriched.size} bài Online" else "Kho Online chưa có bài hát",
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isLoadingOnline = false,
                        statusMessage = "Không kết nối được máy chủ: ${err.message ?: "Lỗi mạng"}",
                    )
                }
            }
        }
    }

    fun deleteTrack(track: Track, onNeedOsDelete: ((IntentSender) -> Unit)? = null) {
        if (track.source == TrackSource.ONLINE) {
            settingsStore.addHiddenOnlineId(track.id)
            finalizeDeletedTrack(track)
            return
        }
        scope.launch(Dispatchers.IO) {
            val uri = runCatching { Uri.parse(track.streamUri) }.getOrNull()
            if (uri == null) {
                withContext(Dispatchers.Main.immediate) {
                    finalizeDeletedTrack(track)
                }
                return@launch
            }
            var deleted = false
            var pendingSender: IntentSender? = null
            try {
                deleted = if (uri.scheme == "content") {
                    val rows = appContext.contentResolver.delete(uri, null, null)
                    if (rows > 0) true else runCatching {
                        DocumentsContract.deleteDocument(appContext.contentResolver, uri)
                    }.getOrDefault(false)
                } else {
                    val path = uri.path
                    if (!path.isNullOrBlank()) java.io.File(path).delete() else false
                }
            } catch (sec: SecurityException) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && uri.scheme == "content") {
                    pendingSender = runCatching {
                        MediaStore.createDeleteRequest(appContext.contentResolver, listOf(uri)).intentSender
                    }.getOrNull()
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
                    sec is android.app.RecoverableSecurityException
                ) {
                    pendingSender = sec.userAction.actionIntent.intentSender
                }
            } catch (_: Throwable) {
                deleted = false
            }

            withContext(Dispatchers.Main.immediate) {
                when {
                    pendingSender != null && onNeedOsDelete != null -> onNeedOsDelete(pendingSender)
                    deleted -> finalizeDeletedTrack(track)
                    else -> _uiState.update {
                        it.copy(statusMessage = "Không thể xóa bài hát \"${track.title}\" trên thiết bị.")
                    }
                }
            }
        }
    }

    fun finalizeDeletedTrack(track: Track) {
        val wasCurrent = _uiState.value.currentTrack?.id == track.id
        queuedTracks = queuedTracks.filterNot { it.id == track.id }
        val nextFavs = _uiState.value.favoriteIds.toMutableSet().apply { remove(track.id) }
        settingsStore.saveFavorites(nextFavs)

        _uiState.update { state ->
            val newOffline = state.offlineTracks.filterNot { it.id == track.id }
            val newOnline = state.onlineTracks.filterNot { it.id == track.id }
            val nextCurrent = if (wasCurrent) {
                queuedTracks.firstOrNull() ?: newOffline.firstOrNull() ?: newOnline.firstOrNull()
            } else {
                state.currentTrack
            }
            state.copy(
                offlineTracks = newOffline,
                onlineTracks = newOnline,
                favoriteIds = nextFavs,
                currentTrack = nextCurrent,
                currentLyrics = if (wasCurrent) emptyList() else state.currentLyrics,
                currentRawLyrics = if (wasCurrent) "" else state.currentRawLyrics,
                activeLyricIndex = if (wasCurrent) -1 else state.activeLyricIndex,
                statusMessage = "Đã xóa \"${track.title}\"",
            )
        }

        val ctrl = mediaController
        if (wasCurrent && ctrl != null) {
            val pool = queuedTracks.ifEmpty { currentVisiblePool() }
            if (pool.isNotEmpty()) {
                val shouldPlay = ctrl.isPlaying
                val (windowPool, windowIdx) = buildBinderSafeQueueWindow(pool, 0)
                val mediaItems = windowPool.map { toMediaItem(it) }
                ctrl.setMediaItems(mediaItems, windowIdx, 0L)
                ctrl.prepare()
                if (shouldPlay) ctrl.play() else ctrl.pause()
                onActiveTrackChanged(pool[0], countPlay = false)
            } else {
                ctrl.stop()
                ctrl.clearMediaItems()
                TnhacAppWidgetProvider.updateAllWidgets(
                    context = appContext,
                    title = "Nhạc",
                    artist = "",
                    isPlaying = false,
                )
                TnhacLyricsWidgetProvider.updateLyrics(appContext, "", "", "", "", "", 0f)
            }
        }
        feedback(HapticEvent.SELECT, isMenu = true)
    }

    private fun buildBinderSafeQueueWindow(queue: List<Track>, targetIdx: Int): Pair<List<Track>, Int> {
        val maxItems = 120
        if (queue.size <= maxItems) return queue to targetIdx
        val half = maxItems / 2
        val start = (targetIdx - half).coerceIn(0, (queue.size - maxItems).coerceAtLeast(0))
        val end = (start + maxItems).coerceAtMost(queue.size)
        return queue.subList(start, end) to (targetIdx - start).coerceIn(0, end - start - 1)
    }

    private fun ensureControllerReady(actionName: String, action: (MediaController) -> Unit) {
        val ctrl = mediaController
        if (ctrl != null && ctrl.isConnected) {
            try {
                action(ctrl)
            } catch (t: Throwable) {
                Log.w("PlayerController", "Controller call '$actionName' failed; reconnecting", t)
                runCatching { ctrl.removeListener(playerListener) }
                mediaController = null
                controllerFuture?.let { runCatching { MediaController.releaseFuture(it) } }
                controllerFuture = null
                connectTimeoutJob?.cancel()
                connectTimeoutJob = null
                isConnecting = false
                pendingPlayAction = {
                    val fresh = mediaController
                    if (fresh != null && fresh.isConnected) {
                        runCatching { action(fresh) }.onFailure { err ->
                            Log.e("PlayerController", "Retry '$actionName' failed", err)
                            val msg = "Không phát được bài hát: ${err.javaClass.simpleName}: ${err.message ?: "Lỗi trình phát"}"
                            _uiState.update { it.copy(statusMessage = msg) }
                            showPlaybackErrorToast(msg)
                        }
                    }
                }
                connect(forceRetry = true)
            }
            return
        }
        pendingPlayAction = {
            val fresh = mediaController
            if (fresh != null && fresh.isConnected) {
                runCatching { action(fresh) }.onFailure { err ->
                    Log.e("PlayerController", "Deferred '$actionName' failed", err)
                    val msg = "Không phát được bài hát: ${err.javaClass.simpleName}: ${err.message ?: "Lỗi trình phát"}"
                    _uiState.update { it.copy(statusMessage = msg) }
                    showPlaybackErrorToast(msg)
                }
            }
        }
        _uiState.update { it.copy(statusMessage = "Đang kết nối trình phát...") }
        connect(forceRetry = true)
    }

    fun playTrackFromQueue(track: Track, queue: List<Track>) {
        if (track.streamUri.isBlank()) {
            val msg = "Đường dẫn bài hát không hợp lệ"
            _uiState.update { it.copy(isPlaying = false, statusMessage = msg) }
            showPlaybackErrorToast(msg)
            return
        }
        val safeQueue = if (queue.isEmpty()) listOf(track) else queue
        val targetIdx = safeQueue.indexOfFirst { it.id == track.id }.coerceAtLeast(0)
        val (windowQueue, windowIdx) = buildBinderSafeQueueWindow(safeQueue, targetIdx)
        queuedTracks = safeQueue
        onActiveTrackChanged(safeQueue[targetIdx], countPlay = true)
        feedback(HapticEvent.PLAY, isMenu = false)

        ensureControllerReady("playTrackFromQueue") { ctrl ->
            val canSetItems = ctrl.isCommandAvailable(Player.COMMAND_CHANGE_MEDIA_ITEMS) ||
                ctrl.isCommandAvailable(Player.COMMAND_SET_MEDIA_ITEM)
            if (!canSetItems ||
                !ctrl.isCommandAvailable(Player.COMMAND_PREPARE) ||
                !ctrl.isCommandAvailable(Player.COMMAND_PLAY_PAUSE)
            ) {
                val msg = "Trình phát chưa được cấp quyền điều khiển phát nhạc"
                Log.e("PlayerController", "$msg: availableCommands=${ctrl.availableCommands}")
                _uiState.update { it.copy(isPlaying = false, statusMessage = msg) }
                showPlaybackErrorToast(msg)
                return@ensureControllerReady
            }
            val mediaItems = windowQueue.map { toMediaItem(it) }
            if (!ctrl.isCommandAvailable(Player.COMMAND_CHANGE_MEDIA_ITEMS)) {
                ctrl.setMediaItem(mediaItems[windowIdx], 0L)
            } else {
                ctrl.setMediaItems(mediaItems, windowIdx, 0L)
            }
            applyShuffleAndRepeatToController(ctrl)
            ctrl.prepare()
            if (chromecastManager.isCasting()) {
                ctrl.pause()
            } else {
                ctrl.play()
            }
        }
    }

    fun togglePlayPause() {
        if (chromecastManager.isCasting()) {
            val wantPlay = !_uiState.value.isPlaying
            feedback(if (wantPlay) HapticEvent.PLAY else HapticEvent.PAUSE, isMenu = false)
            runCatching {
                if (mediaController?.isPlaying == true) mediaController?.pause()
            }
            chromecastManager.syncPlayPauseIfCasting(wantPlay)
            _uiState.update { it.copy(isPlaying = wantPlay) }
            return
        }
        val ctrl = mediaController
        if (ctrl == null || !ctrl.isConnected) {
            val activeList = currentVisiblePool()
            val target = _uiState.value.currentTrack ?: activeList.firstOrNull()
            if (target != null) {
                playTrackFromQueue(target, activeList)
            } else {
                ensureControllerReady("togglePlayPause") { fresh ->
                    if (fresh.isPlaying) fresh.pause() else fresh.play()
                }
            }
            return
        }
        if (ctrl.mediaItemCount == 0) {
            val activeList = currentVisiblePool()
            val target = _uiState.value.currentTrack ?: activeList.firstOrNull() ?: return
            playTrackFromQueue(target, activeList)
            return
        }
        ensureControllerReady("togglePlayPause") { ready ->
            if (ready.isPlaying) {
                feedback(HapticEvent.PAUSE, isMenu = false)
                ready.pause()
            } else {
                feedback(HapticEvent.PLAY, isMenu = false)
                if (ready.playbackState == Player.STATE_IDLE ||
                    ready.playbackState == Player.STATE_ENDED ||
                    ready.playerError != null
                ) {
                    if (ready.playbackState == Player.STATE_ENDED) ready.seekTo(0L)
                    ready.prepare()
                }
                ready.play()
            }
        }
    }

    fun nextTrack() {
        feedback(HapticEvent.NEXT, isMenu = false)
        val casting = chromecastManager.isCasting()
        ensureControllerReady("nextTrack") { ctrl ->
            if (ctrl.mediaItemCount == 0) {
                val pool = currentVisiblePool()
                val first = pool.firstOrNull() ?: return@ensureControllerReady
                playTrackFromQueue(first, pool)
                return@ensureControllerReady
            }
            if (ctrl.hasNextMediaItem()) {
                ctrl.seekToNextMediaItem()
            } else if (ctrl.mediaItemCount > 0) {
                ctrl.seekToDefaultPosition(0)
            }
            if (casting) {
                ctrl.pause()
            } else {
                ctrl.play()
            }
        }
    }

    fun previousTrack() {
        feedback(HapticEvent.PREV, isMenu = false)
        val casting = chromecastManager.isCasting()
        ensureControllerReady("previousTrack") { ctrl ->
            if (ctrl.mediaItemCount == 0) {
                val pool = currentVisiblePool()
                val first = pool.firstOrNull() ?: return@ensureControllerReady
                playTrackFromQueue(first, pool)
                return@ensureControllerReady
            }
            if (ctrl.currentPosition > 3000L) {
                if (casting) {
                    chromecastManager.seekCast(0.0)
                    updatePositionAndLyricIndex(0L)
                } else {
                    ctrl.seekTo(0L)
                }
                return@ensureControllerReady
            }
            if (ctrl.hasPreviousMediaItem()) {
                ctrl.seekToPreviousMediaItem()
            } else if (ctrl.mediaItemCount > 0) {
                ctrl.seekToDefaultPosition(ctrl.mediaItemCount - 1)
            }
            if (casting) {
                ctrl.pause()
            } else {
                ctrl.play()
            }
        }
    }

    fun shakeRandomNext(fromSensor: Boolean = false) {
        if (fromSensor && !_uiState.value.appearance.shakeToNextEnabled) return
        val now = System.currentTimeMillis()
        if (fromSensor && now - lastShakeAtMs < 1300L) return
        lastShakeAtMs = now

        val pool = queuedTracks.ifEmpty { currentVisiblePool() }
        if (pool.isEmpty()) return
        feedback(HapticEvent.DICE, isMenu = false)
        _uiState.update { it.copy(diceShakeSeq = it.diceShakeSeq + 1) }

        val currentId = _uiState.value.currentTrack?.id
        val candidates = if (pool.size > 1) pool.filter { it.id != currentId } else pool
        val picked = candidates[Random.nextInt(candidates.size)]
        playTrackFromQueue(picked, pool)
    }

    fun seekToMs(positionMs: Long) {
        val clamped = positionMs.coerceAtLeast(0L)
        if (chromecastManager.isCasting()) {
            chromecastManager.seekCast(clamped / 1000.0)
            updatePositionAndLyricIndex(clamped)
            return
        }
        val ctrl = mediaController ?: return
        if (!ctrl.isConnected) return
        runCatching { ctrl.seekTo(clamped) }
        updatePositionAndLyricIndex(clamped)
    }

    fun toggleShuffle() {
        val next = !_uiState.value.shuffleEnabled
        settingsStore.saveShuffle(next)
        _uiState.update { it.copy(shuffleEnabled = next) }
        mediaController?.shuffleModeEnabled = next
        feedback(HapticEvent.TOGGLE, isMenu = false)
    }

    fun cycleRepeatMode() {
        val next = _uiState.value.repeatMode.next()
        settingsStore.saveRepeatMode(next)
        _uiState.update { it.copy(repeatMode = next) }
        mediaController?.repeatMode = toMedia3RepeatMode(next)
        feedback(HapticEvent.SELECT, isMenu = false)
    }

    fun toggleFavorite(trackId: String) {
        val next = _uiState.value.favoriteIds.toMutableSet().apply {
            if (!add(trackId)) remove(trackId)
        }
        settingsStore.saveFavorites(next)
        _uiState.update { it.copy(favoriteIds = next) }
        feedback(HapticEvent.FAVORITE, isMenu = false)
    }

    fun setSearchQuery(query: String) {
        _uiState.update { it.copy(searchQuery = query) }
    }

    fun setOnlineFormatFilter(filter: FormatFilter) {
        _uiState.update { it.copy(onlineFormatFilter = filter) }
        feedback(HapticEvent.SELECT, isMenu = true)
    }

    fun setOfflineFormatFilter(filter: FormatFilter) {
        _uiState.update { it.copy(offlineFormatFilter = filter) }
        feedback(HapticEvent.SELECT, isMenu = true)
    }

    fun setOfflineSortBy(sortBy: OfflineSortBy) {
        settingsStore.saveOfflineSort(sortBy)
        _uiState.update { it.copy(offlineSortBy = sortBy) }
        feedback(HapticEvent.SELECT, isMenu = true)
    }

    fun setLibrarySourceFilter(source: LibrarySourceFilter) {
        _uiState.update { it.copy(librarySourceFilter = source) }
        feedback(HapticEvent.SELECT, isMenu = true)
        if ((source == LibrarySourceFilter.ONLINE || source == LibrarySourceFilter.ALL) &&
            _uiState.value.onlineTracks.isEmpty() && _uiState.value.serverUrl.isNotBlank()
        ) {
            refreshOnlineTracks()
        }
    }

    fun requestJumpToList() {
        _uiState.update { it.copy(jumpToListSeq = it.jumpToListSeq + 1) }
        feedback(HapticEvent.TAP, isMenu = true)
    }

    fun updateCurrentTrackTag(title: String, artist: String, album: String) {
        val track = _uiState.value.currentTrack ?: return
        val cleanTitle = title.trim().ifBlank { track.title }
        val cleanArtist = artist.trim().ifBlank { track.artist }
        val cleanAlbum = album.trim().ifBlank { track.album }
        settingsStore.saveTrackTagOverrides(track.id, cleanTitle, cleanArtist, cleanAlbum)
        val updatedTrack = track.copy(title = cleanTitle, artist = cleanArtist, album = cleanAlbum)
        replaceTrackInState(updatedTrack)
        feedback(HapticEvent.SELECT, isMenu = true)
    }

    fun updateCurrentTrackCover(coverUri: String?) {
        val track = _uiState.value.currentTrack ?: return
        settingsStore.saveTrackCoverOverride(track.id, coverUri)
        val updatedTrack = track.copy(coverUri = coverUri)
        replaceTrackInState(updatedTrack)
        feedback(HapticEvent.SELECT, isMenu = true)
    }

    private fun replaceTrackInState(updated: Track) {
        queuedTracks = queuedTracks.map { if (it.id == updated.id) updated else it }
        var isCurrent = false
        _uiState.update { state ->
            isCurrent = state.currentTrack?.id == updated.id
            state.copy(
                currentTrack = if (isCurrent) updated else state.currentTrack,
                offlineTracks = state.offlineTracks.map { if (it.id == updated.id) updated else it },
                onlineTracks = state.onlineTracks.map { if (it.id == updated.id) updated else it },
            )
        }
        if (isCurrent) {
            TnhacAppWidgetProvider.updateAllWidgets(
                context = appContext,
                title = updated.title,
                artist = updated.artist,
                coverUri = updated.coverUri,
                updateCover = true,
            )
        }
    }

    fun updateAppearance(
        transform: (AppearanceSettings) -> AppearanceSettings,
        forceHaptic: Boolean = false,
    ) {
        val prev = _uiState.value.appearance
        val next = transform(prev)
        settingsStore.saveAppearance(next)
        _uiState.update { it.copy(appearance = next) }
        AudioFxEngine.setEqPreset(next.eqPreset)
        val wantsVis = next.visualizerMode == VisualizerMode.BARS ||
            next.visualizerMode == VisualizerMode.WAVE ||
            next.visualizerMode == VisualizerMode.DISC
        AudioFxEngine.setVisualizerActive(appContext, wantsVis, true)
        val opacityChanged = kotlin.math.abs(next.widgetGlassOpacity - prev.widgetGlassOpacity) > 0.002f
        val styleChanged = next.glass3dEnabled != prev.glass3dEnabled ||
            next.uiThemeColor != prev.uiThemeColor ||
            next.playButtonStyle != prev.playButtonStyle
        if (opacityChanged || styleChanged) {
            TnhacAppWidgetProvider.persistAppearance(
                context = appContext,
                glassOpacity = next.widgetGlassOpacity,
                glass3dEnabled = next.glass3dEnabled,
                themeColorId = next.uiThemeColor.id,
                playStyleId = next.playButtonStyle.id,
            )
            widgetPushJob?.cancel()
            val debounceMs = if (opacityChanged && !styleChanged) 90L else 16L
            widgetPushJob = scope.launch(Dispatchers.Default) {
                delay(debounceMs)
                TnhacAppWidgetProvider.refreshExistingWidgets(appContext)
                TnhacLyricsWidgetProvider.refreshExistingWidgets(appContext)
            }
        }
        if (forceHaptic) {
            HapticFeedbackHelper.trigger(appContext, next.hapticsEnabled, next.hapticStrength, HapticEvent.DICE, force = true)
        }
    }

    fun previewHaptic(strength: HapticStrength) {
        HapticFeedbackHelper.trigger(appContext, true, strength, HapticEvent.DICE, force = true)
    }

    fun triggerUiTapHaptic(event: HapticEvent = HapticEvent.TAP) {
        feedback(event, isMenu = true)
    }

    fun importMarqueeFromTxtUri(uri: Uri) {
        scope.launch(Dispatchers.IO) {
            runCatching {
                val content = appContext.contentResolver.openInputStream(uri)
                    ?.bufferedReader(Charsets.UTF_8)
                    ?.use { it.readText() }
                    .orEmpty()
                val parsed = content.split('\n', '\r')
                    .map { it.trim() }
                    .filter { it.isNotEmpty() }
                if (parsed.isNotEmpty()) {
                    val fileName = runCatching {
                        androidx.documentfile.provider.DocumentFile.fromSingleUri(appContext, uri)?.name
                    }.getOrNull().orEmpty().ifBlank { "marquee.txt" }
                    updateAppearance({ it.copy(marqueeLines = parsed, marqueeFileName = fileName) }, false)
                    _uiState.update { it.copy(statusMessage = "Đã nạp ${parsed.size} dòng chữ chạy từ $fileName") }
                }
            }
        }
    }

    fun searchLyricsOnline(overrideTitle: String? = null, overrideArtist: String? = null) {
        val track = _uiState.value.currentTrack ?: return
        if (_uiState.value.isSearchingLyrics) return
        val searchTitle = overrideTitle?.trim()?.takeIf { it.isNotEmpty() } ?: track.title
        val searchArtist = overrideArtist?.trim() ?: track.artist
        scope.launch {
            _uiState.update { it.copy(isSearchingLyrics = true, lyricsSearchError = "") }
            val result = OnlineMusicRepository.searchOnlineLyrics(
                rawTitle = searchTitle,
                rawArtist = searchArtist,
                durationSec = track.durationSec,
                fileName = track.fileName,
                serverBaseUrl = _uiState.value.serverUrl,
            )
            result.onSuccess { found ->
                LrcParser.saveLrcToStorage(appContext, settingsStore, track, found.lyrics)
                val parsed = LrcParser.parse(found.lyrics)
                val activeIdx = LrcParser.findActiveLineIndex(parsed, _uiState.value.positionMs / 1000.0)
                _uiState.update {
                    it.copy(
                        isSearchingLyrics = false,
                        lyricsSearchError = "",
                        currentRawLyrics = found.lyrics,
                        currentLyrics = parsed,
                        activeLyricIndex = activeIdx,
                        statusMessage = if (found.synced) "Đã tải lời đồng bộ karaoke" else "Đã tải lời bài hát",
                    )
                }
                syncLyricsWidgetNow(parsed, activeIdx, posMs = _uiState.value.positionMs, durMs = _uiState.value.durationMs, force = true)
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isSearchingLyrics = false,
                        lyricsSearchError = err.message ?: "Không tìm thấy lời bài hát.",
                    )
                }
            }
        }
    }

    fun saveLyricsForCurrentTrack(lrcText: String) {
        val track = _uiState.value.currentTrack ?: return
        LrcParser.saveLrcToStorage(appContext, settingsStore, track, lrcText)
        val parsed = LrcParser.parse(lrcText)
        val activeIdx = LrcParser.findActiveLineIndex(parsed, _uiState.value.positionMs / 1000.0)
        _uiState.update {
            it.copy(
                currentRawLyrics = lrcText,
                currentLyrics = parsed,
                activeLyricIndex = activeIdx,
                lyricsSearchError = "",
                statusMessage = if (lrcText.isBlank()) "Đã xóa lời bài hát" else "Đã lưu lời bài hát",
            )
        }
        syncLyricsWidgetNow(parsed, activeIdx, posMs = _uiState.value.positionMs, durMs = _uiState.value.durationMs, force = true)
    }

    fun deleteLyricsForCurrentTrack() {
        saveLyricsForCurrentTrack("")
    }

    fun startMinutesSleepTimer(minutes: Int) {
        val targetMs = System.currentTimeMillis() + minutes.coerceAtLeast(1) * 60_000L
        val cal = java.util.Calendar.getInstance().apply { timeInMillis = targetMs }
        val hhmm = String.format(java.util.Locale.US, "%02d:%02d", cal.get(java.util.Calendar.HOUR_OF_DAY), cal.get(java.util.Calendar.MINUTE))
        startEpochSleepTimer(targetMs, isClock = false, targetTimeLabel = hhmm, isTomorrow = false)
    }

    fun startClockSleepTimer(hour: Int, minute: Int) {
        val now = java.util.Calendar.getInstance()
        val target = java.util.Calendar.getInstance().apply {
            set(java.util.Calendar.HOUR_OF_DAY, hour.coerceIn(0, 23))
            set(java.util.Calendar.MINUTE, minute.coerceIn(0, 59))
            set(java.util.Calendar.SECOND, 0)
            set(java.util.Calendar.MILLISECOND, 0)
        }
        var tomorrow = false
        if (target.timeInMillis <= now.timeInMillis) {
            target.add(java.util.Calendar.DAY_OF_YEAR, 1)
            tomorrow = true
        }
        val hhmm = String.format(java.util.Locale.US, "%02d:%02d", hour.coerceIn(0, 23), minute.coerceIn(0, 59))
        startEpochSleepTimer(target.timeInMillis, isClock = true, targetTimeLabel = hhmm, isTomorrow = tomorrow)
    }

    private fun startEpochSleepTimer(targetMs: Long, isClock: Boolean, targetTimeLabel: String, isTomorrow: Boolean) {
        sleepClockJob?.cancel()
        fun formatRemaining(remMs: Long): String {
            val totalSec = ((remMs + 999L) / 1000L).toInt().coerceAtLeast(0)
            val h = totalSec / 3600
            val m = (totalSec % 3600) / 60
            val s = totalSec % 60
            return String.format(java.util.Locale.US, "%02d:%02d:%02d", h, m, s)
        }
        _uiState.update {
            it.copy(
                sleepTimer = SleepTimerUiState(
                    active = true,
                    remainingLabel = formatRemaining(targetMs - System.currentTimeMillis()),
                    targetEpochMs = targetMs,
                    isClockTimer = isClock,
                    targetTimeLabel = targetTimeLabel,
                    isTomorrow = isTomorrow,
                )
            )
        }
        sleepClockJob = scope.launch {
            while (isActive) {
                val remMs = targetMs - System.currentTimeMillis()
                if (remMs <= 0L) {
                    mediaController?.pause()
                    cancelSleepTimer()
                    break
                }
                _uiState.update {
                    it.copy(
                        sleepTimer = it.sleepTimer.copy(
                            active = true,
                            remainingLabel = formatRemaining(remMs),
                        )
                    )
                }
                delay(1000L)
            }
        }
        feedback(HapticEvent.SELECT, isMenu = false)
    }

    fun startTrackSleepTimer(trackCount: Int) {
        sleepClockJob?.cancel()
        val safeCount = trackCount.coerceIn(1, 99)
        _uiState.update {
            it.copy(
                sleepTimer = SleepTimerUiState(
                    active = true,
                    remainingLabel = "$safeCount bài",
                    remainingTracks = safeCount,
                )
            )
        }
        feedback(HapticEvent.SELECT, isMenu = false)
    }

    fun cancelSleepTimer() {
        sleepClockJob?.cancel()
        sleepClockJob = null
        _uiState.update { it.copy(sleepTimer = SleepTimerUiState()) }
    }

    private fun handleSleepTrackTransition(reason: Int) {
        if (reason != Player.MEDIA_ITEM_TRANSITION_REASON_AUTO) return
        val timer = _uiState.value.sleepTimer
        val rem = timer.remainingTracks ?: return
        if (rem <= 1) {
            mediaController?.pause()
            cancelSleepTimer()
        } else {
            val nextRem = rem - 1
            _uiState.update {
                it.copy(
                    sleepTimer = SleepTimerUiState(
                        active = true,
                        remainingLabel = "$nextRem bài",
                        remainingTracks = nextRem,
                    )
                )
            }
        }
    }

    private fun onActiveTrackChanged(track: Track, countPlay: Boolean) {
        settingsStore.saveLastTrackId(track.id)
        val newCount = if (countPlay) settingsStore.incrementPlayCount(track.id) else settingsStore.getPlayCount(track.id)
        val trackWithMeta = applyLocalOverrides(track).copy(playCount = newCount)
        scope.launch {
            val enriched = if (trackWithMeta.source == TrackSource.OFFLINE && (trackWithMeta.bitDepth == 0 || trackWithMeta.sampleRateHz <= 44100)) {
                OfflineMusicRepository.probeAudioSpec(appContext, trackWithMeta)
            } else {
                trackWithMeta
            }
            val rawLyrics = enriched.lyrics?.takeIf { it.isNotBlank() }
                ?: LrcParser.loadCompanionLrc(appContext, settingsStore, enriched).orEmpty()
            val parsed = LrcParser.parse(rawLyrics)
            val durMs = mediaController?.duration?.takeIf { it > 0L }
                ?: (enriched.durationSec * 1000.0).toLong().coerceAtLeast(0L)
            val posMs = mediaController?.currentPosition?.coerceAtLeast(0L) ?: 0L

            _uiState.update { state ->
                val updatedOffline = if (enriched.source == TrackSource.OFFLINE) {
                    state.offlineTracks.map { if (it.id == enriched.id) enriched else it }
                } else state.offlineTracks
                state.copy(
                    offlineTracks = updatedOffline,
                    currentTrack = enriched,
                    currentRawLyrics = rawLyrics,
                    currentLyrics = parsed,
                    activeLyricIndex = LrcParser.findActiveLineIndex(parsed, posMs / 1000.0),
                    isSearchingLyrics = false,
                    lyricsSearchError = "",
                    durationMs = durMs,
                    positionMs = posMs,
                )
            }
            val activeIdxNow = LrcParser.findActiveLineIndex(parsed, posMs / 1000.0)
            if (countPlay && chromecastManager.isCasting()) {
                runCatching {
                    if (mediaController?.isPlaying == true) mediaController?.pause()
                }
                chromecastManager.syncTrackIfCasting(enriched)
            }
            val ap = _uiState.value.appearance
            TnhacAppWidgetProvider.updateAllWidgets(
                context = appContext,
                title = enriched.title,
                artist = enriched.artist,
                coverUri = enriched.coverUri,
                updateCover = true,
                isPlaying = mediaController?.isPlaying ?: _uiState.value.isPlaying,
                positionMs = posMs,
                durationMs = durMs,
                glassOpacity = ap.widgetGlassOpacity,
                glass3dEnabled = ap.glass3dEnabled,
                themeColorId = ap.uiThemeColor.id,
                playStyleId = ap.playButtonStyle.id,
                alsoRefreshLyricsWidget = false,
            )
            syncLyricsWidgetNow(parsed, activeIdxNow, posMs = posMs, durMs = durMs, force = true)
        }
    }

    private fun applyLocalOverrides(track: Track): Track {
        val titleOv = settingsStore.loadTrackTitleOverride(track.id)
        val artistOv = settingsStore.loadTrackArtistOverride(track.id)
        val albumOv = settingsStore.loadTrackAlbumOverride(track.id)
        val coverOv = settingsStore.loadTrackCoverOverride(track.id)
        val plays = settingsStore.getPlayCount(track.id)
        return track.copy(
            title = titleOv ?: track.title,
            artist = artistOv ?: track.artist,
            album = albumOv ?: track.album,
            coverUri = coverOv ?: track.coverUri,
            playCount = plays,
        )
    }

    private fun startProgressLoop() {
        progressJob?.cancel()
        progressJob = scope.launch {
            while (isActive) {
                val ctrl = mediaController
                if (ctrl != null && ctrl.isPlaying) {
                    val pos = ctrl.currentPosition.coerceAtLeast(0L)
                    val dur = ctrl.duration.takeIf { it > 0L } ?: _uiState.value.durationMs
                    updatePositionAndLyricIndex(pos, dur)
                }
                delay(200L)
            }
        }
    }

    private fun updatePositionAndLyricIndex(posMs: Long, durMs: Long? = null) {
        var lyricsList: List<LyricLine> = emptyList()
        var activeIdx = -1
        var effectiveDur = durMs ?: 0L
        _uiState.update { state ->
            val idx = LrcParser.findActiveLineIndex(state.currentLyrics, posMs / 1000.0)
            lyricsList = state.currentLyrics
            activeIdx = idx
            effectiveDur = durMs ?: state.durationMs
            state.copy(
                positionMs = posMs,
                durationMs = effectiveDur,
                activeLyricIndex = idx,
            )
        }
        val secNow = posMs / 1000L
        if (secNow != lastWidgetProgressSec) {
            lastWidgetProgressSec = secNow
            TnhacAppWidgetProvider.updateAllWidgets(
                context = appContext,
                positionMs = posMs,
                durationMs = effectiveDur,
                alsoRefreshLyricsWidget = false,
            )
        }
        syncLyricsWidgetNow(lyricsList, activeIdx, posMs = posMs, durMs = effectiveDur, force = false)
    }

    private fun computeActiveLyricProgress(
        lyrics: List<LyricLine>,
        activeIdx: Int,
        posMs: Long,
        durMs: Long,
    ): Float {
        if (activeIdx !in lyrics.indices) return 0f
        val curTimeSec = lyrics[activeIdx].timeSec ?: return 0f
        val startMs = (curTimeSec * 1000.0).toLong().coerceAtLeast(0L)
        val nextStartMs = lyrics.getOrNull(activeIdx + 1)?.timeSec?.let { (it * 1000.0).toLong() }
            ?: if (durMs > startMs) minOf(durMs, startMs + 6000L) else (startMs + 4200L)
        val span = (nextStartMs - startMs).coerceAtLeast(600L)
        return ((posMs - startMs).toFloat() / span.toFloat()).coerceIn(0f, 1f)
    }

    private fun syncLyricsWidgetNow(
        lyrics: List<LyricLine>,
        activeIdx: Int,
        posMs: Long = _uiState.value.positionMs,
        durMs: Long = _uiState.value.durationMs,
        force: Boolean,
    ) {
        if (!force && !TnhacLyricsWidgetProvider.hasAnyWidgets(appContext)) return
        val prev = if (activeIdx > 0 && activeIdx - 1 < lyrics.size) lyrics[activeIdx - 1].text else ""
        val active = if (activeIdx in lyrics.indices) {
            lyrics[activeIdx].text
        } else if (lyrics.isNotEmpty()) {
            lyrics[0].text
        } else {
            ""
        }
        val nextBase = if (activeIdx in lyrics.indices) activeIdx else 0
        val next1 = lyrics.getOrNull(nextBase + 1)?.text.orEmpty()
        val next2 = lyrics.getOrNull(nextBase + 2)?.text.orEmpty()
        val next3 = lyrics.getOrNull(nextBase + 3)?.text.orEmpty()
        val key = "$prev|$active|$next1|$next2|$next3"
        val progress = computeActiveLyricProgress(lyrics, activeIdx, posMs, durMs)
        val nowMs = System.currentTimeMillis()
        val lineChanged = key != lastWidgetLyricKey
        val shouldPushKaraoke = _uiState.value.isPlaying &&
            lyrics.isNotEmpty() &&
            activeIdx in lyrics.indices &&
            (nowMs - lastLyricsKaraokePushMs >= 420L ||
                kotlin.math.abs(progress - lastLyricsKaraokeProgress) >= 0.08f)

        if (!force && !lineChanged && !shouldPushKaraoke) return
        lastWidgetLyricKey = key
        lastLyricsKaraokePushMs = nowMs
        lastLyricsKaraokeProgress = progress
        TnhacLyricsWidgetProvider.updateLyrics(
            context = appContext,
            prevLine = prev,
            activeLine = active,
            nextLine1 = next1,
            nextLine2 = next2,
            nextLine3 = next3,
            activeProgress = progress,
        )
    }

    private fun applyShuffleAndRepeatToController(ctrl: MediaController) {
        runCatching { ctrl.shuffleModeEnabled = _uiState.value.shuffleEnabled }
        runCatching { ctrl.repeatMode = toMedia3RepeatMode(_uiState.value.repeatMode) }
    }

    private fun toMedia3RepeatMode(mode: RepeatMode): Int = when (mode) {
        RepeatMode.ALL -> Player.REPEAT_MODE_ALL
        RepeatMode.ONE -> Player.REPEAT_MODE_ONE
        RepeatMode.OFF -> Player.REPEAT_MODE_OFF
    }

    private fun toMediaItem(track: Track): MediaItem {
        val metaBuilder = MediaMetadata.Builder()
            .setTitle(track.title)
            .setArtist(track.artist)
            .setAlbumTitle(track.album)
        track.coverUri?.takeIf { it.isNotBlank() }?.let {
            metaBuilder.setArtworkUri(Uri.parse(it))
        }
        return MediaItem.Builder()
            .setMediaId(track.id)
            .setUri(Uri.parse(track.streamUri))
            .setMediaMetadata(metaBuilder.build())
            .build()
    }

    private fun findTrackById(id: String): Track? =
        queuedTracks.firstOrNull { it.id == id }
            ?: _uiState.value.offlineTracks.firstOrNull { it.id == id }
            ?: _uiState.value.onlineTracks.firstOrNull { it.id == id }

    private fun currentVisiblePool(): List<Track> =
        _uiState.value.offlineTracks.ifEmpty { _uiState.value.onlineTracks }

    private fun mergeTrackLists(base: List<Track>, extras: List<Track>): List<Track> {
        if (extras.isEmpty()) return base
        val seen = HashSet<String>(base.size + extras.size)
        val merged = ArrayList<Track>(base.size + extras.size)
        base.forEach { t ->
            val key = "${t.fileName}:${t.fileSizeBytes}"
            if (seen.add(key)) merged += t
        }
        extras.forEach { t ->
            val key = "${t.fileName}:${t.fileSizeBytes}"
            if (seen.add(key)) merged += t
        }
        return merged
    }

    private fun feedback(event: HapticEvent, isMenu: Boolean) {
        val ap = _uiState.value.appearance
        UiSoundHelper.play(ap.buttonSoundsEnabled, event)
        if (!isMenu || ap.menuHapticEnabled) {
            HapticFeedbackHelper.trigger(appContext, ap.hapticsEnabled, ap.hapticStrength, event)
        }
    }

    private fun menuHaptic(multiplier: Float) {
        feedback(HapticEvent.TAP, isMenu = true)
    }
}
