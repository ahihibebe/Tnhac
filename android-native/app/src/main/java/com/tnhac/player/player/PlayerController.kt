package com.tnhac.player.player

import android.content.ComponentName
import android.content.Context
import android.net.Uri
import androidx.compose.runtime.Immutable
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.MoreExecutors
import com.tnhac.player.data.LrcParser
import com.tnhac.player.data.OfflineMusicRepository
import com.tnhac.player.data.OnlineMusicRepository
import com.tnhac.player.data.SettingsStore
import com.tnhac.player.model.AppearanceSettings
import com.tnhac.player.model.EqPreset
import com.tnhac.player.model.FormatFilter
import com.tnhac.player.model.HapticStrength
import com.tnhac.player.model.LyricLine
import com.tnhac.player.model.RepeatMode
import com.tnhac.player.model.SleepTimerUiState
import com.tnhac.player.model.Track
import com.tnhac.player.model.TrackSource
import com.tnhac.player.model.VisualizerMode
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
    val formatFilter: FormatFilter = FormatFilter.ALL,
    val searchQuery: String = "",
    val activeSourceTab: TrackSource = TrackSource.OFFLINE,
    val serverUrl: String = "",
    val isScanningOffline: Boolean = false,
    val isLoadingOnline: Boolean = false,
    val statusMessage: String = "",
)

class PlayerController(context: Context) {
    private val appContext = context.applicationContext
    private val settingsStore = SettingsStore(appContext)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private val _uiState = MutableStateFlow(
        PlayerUiState(
            shuffleEnabled = settingsStore.loadShuffle(),
            repeatMode = settingsStore.loadRepeatMode(),
            favoriteIds = settingsStore.loadFavorites(),
            appearance = settingsStore.loadAppearance(),
            serverUrl = settingsStore.loadServerUrl(),
        )
    )
    val uiState: StateFlow<PlayerUiState> = _uiState.asStateFlow()

    private var controllerFuture: ListenableFuture<MediaController>? = null
    private var mediaController: MediaController? = null
    private var progressJob: Job? = null
    private var sleepClockJob: Job? = null
    private var queuedTracks: List<Track> = emptyList()

    private val playerListener = object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) {
            _uiState.update { it.copy(isPlaying = isPlaying) }
            if (isPlaying) startProgressLoop() else progressJob?.cancel()
        }

        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            val id = mediaItem?.mediaId ?: return
            val matched = findTrackById(id) ?: return
            handleSleepTrackTransition(reason)
            onActiveTrackChanged(matched)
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
    }

    fun connect() {
        if (controllerFuture != null) return
        val token = SessionToken(appContext, ComponentName(appContext, TnhacPlaybackService::class.java))
        val future = MediaController.Builder(appContext, token).buildAsync()
        controllerFuture = future
        future.addListener({
            try {
                val ctrl = future.get()
                mediaController = ctrl
                ctrl.addListener(playerListener)
                applyShuffleAndRepeatToController(ctrl)

                val playingId = ctrl.currentMediaItem?.mediaId
                val matched = playingId?.let { findTrackById(it) }
                if (matched != null) {
                    onActiveTrackChanged(matched)
                }
                _uiState.update {
                    it.copy(
                        isPlaying = ctrl.isPlaying,
                        positionMs = ctrl.currentPosition.coerceAtLeast(0L),
                        durationMs = ctrl.duration.takeIf { d -> d > 0 } ?: (matched?.durationSec?.times(1000)?.toLong() ?: 0L),
                    )
                }
                if (ctrl.isPlaying) startProgressLoop()
            } catch (_: Throwable) {
            }
        }, MoreExecutors.directExecutor())
    }

    fun disconnect() {
        progressJob?.cancel()
        mediaController?.removeListener(playerListener)
        controllerFuture?.let { MediaController.releaseFuture(it) }
        controllerFuture = null
        mediaController = null
    }

    fun setUiVisibility(visible: Boolean) {
        val mode = _uiState.value.appearance.visualizerMode
        val wantsVisualizer = mode != VisualizerMode.COVER
        AudioFxEngine.setVisualizerActive(appContext, wantsVisualizer, visible)
    }

    fun scanOfflineLibrary() {
        if (_uiState.value.isScanningOffline) return
        scope.launch {
            _uiState.update { it.copy(isScanningOffline = true, statusMessage = "Đang quét nhạc trên thiết bị...") }
            val mediaTracks = OfflineMusicRepository.scanMediaStore(appContext)
            val treeTracks = settingsStore.loadFolderTreeUri()?.let { rawUri ->
                runCatching { OfflineMusicRepository.scanFolderTree(appContext, Uri.parse(rawUri)) }.getOrDefault(emptyList())
            }.orEmpty()
            val merged = mergeTrackLists(mediaTracks, treeTracks)
            applyLoadedOfflineTracks(merged, "Đã tìm thấy ${merged.size} bài hát offline")
        }
    }

    fun scanPickedFolder(treeUri: Uri) {
        scope.launch {
            settingsStore.saveFolderTreeUri(treeUri.toString())
            _uiState.update { it.copy(isScanningOffline = true, statusMessage = "Đang quét thư mục đã chọn...") }
            val treeTracks = OfflineMusicRepository.scanFolderTree(appContext, treeUri)
            val merged = mergeTrackLists(_uiState.value.offlineTracks, treeTracks)
            applyLoadedOfflineTracks(merged, "Đã quét ${treeTracks.size} bài từ thư mục")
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
            onActiveTrackChanged(resolvedCurrent)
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
                _uiState.update {
                    it.copy(
                        onlineTracks = list,
                        isLoadingOnline = false,
                        statusMessage = if (list.isNotEmpty()) "Đã tải ${list.size} bài Online" else "Kho Online chưa có bài hát",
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

    fun playTrackFromQueue(track: Track, queue: List<Track>) {
        val ctrl = mediaController ?: return
        val safeQueue = if (queue.isEmpty()) listOf(track) else queue
        val targetIdx = safeQueue.indexOfFirst { it.id == track.id }.coerceAtLeast(0)
        queuedTracks = safeQueue

        val mediaItems = safeQueue.map { toMediaItem(it) }
        ctrl.setMediaItems(mediaItems, targetIdx, 0L)
        applyShuffleAndRepeatToController(ctrl)
        ctrl.prepare()
        ctrl.play()
        onActiveTrackChanged(safeQueue[targetIdx])
        haptic(0.9f)
    }

    fun togglePlayPause() {
        val ctrl = mediaController ?: return
        haptic(1.0f)
        if (ctrl.mediaItemCount == 0) {
            val activeList = currentVisiblePool()
            val target = _uiState.value.currentTrack ?: activeList.firstOrNull() ?: return
            playTrackFromQueue(target, activeList)
            return
        }
        if (ctrl.isPlaying) {
            ctrl.pause()
        } else {
            if (ctrl.playbackState == Player.STATE_IDLE || ctrl.playbackState == Player.STATE_ENDED) {
                if (ctrl.playbackState == Player.STATE_ENDED) ctrl.seekTo(0L)
                ctrl.prepare()
            }
            ctrl.play()
        }
    }

    fun nextTrack() {
        val ctrl = mediaController ?: return
        haptic(0.85f)
        if (ctrl.mediaItemCount == 0) {
            val pool = currentVisiblePool()
            val first = pool.firstOrNull() ?: return
            playTrackFromQueue(first, pool)
            return
        }
        if (ctrl.hasNextMediaItem()) {
            ctrl.seekToNextMediaItem()
        } else if (ctrl.mediaItemCount > 0) {
            ctrl.seekToDefaultPosition(0)
        }
        ctrl.play()
    }

    fun previousTrack() {
        val ctrl = mediaController ?: return
        haptic(0.85f)
        if (ctrl.currentPosition > 3000L) {
            ctrl.seekTo(0L)
            return
        }
        if (ctrl.hasPreviousMediaItem()) {
            ctrl.seekToPreviousMediaItem()
        } else if (ctrl.mediaItemCount > 0) {
            ctrl.seekToDefaultPosition(ctrl.mediaItemCount - 1)
        }
        ctrl.play()
    }

    fun seekToMs(positionMs: Long) {
        val ctrl = mediaController ?: return
        val clamped = positionMs.coerceAtLeast(0L)
        ctrl.seekTo(clamped)
        updatePositionAndLyricIndex(clamped)
    }

    fun toggleShuffle() {
        val next = !_uiState.value.shuffleEnabled
        settingsStore.saveShuffle(next)
        _uiState.update { it.copy(shuffleEnabled = next) }
        mediaController?.shuffleModeEnabled = next
        haptic(0.8f)
    }

    fun cycleRepeatMode() {
        val next = _uiState.value.repeatMode.next()
        settingsStore.saveRepeatMode(next)
        _uiState.update { it.copy(repeatMode = next) }
        mediaController?.repeatMode = toMedia3RepeatMode(next)
        haptic(0.8f)
    }

    fun toggleFavorite(trackId: String) {
        val next = _uiState.value.favoriteIds.toMutableSet().apply {
            if (!add(trackId)) remove(trackId)
        }
        settingsStore.saveFavorites(next)
        _uiState.update { it.copy(favoriteIds = next) }
        haptic(0.95f)
    }

    fun setSearchQuery(query: String) {
        _uiState.update { it.copy(searchQuery = query) }
    }

    fun setFormatFilter(filter: FormatFilter) {
        _uiState.update { it.copy(formatFilter = filter) }
        haptic(0.65f)
    }

    fun setActiveSourceTab(source: TrackSource) {
        _uiState.update { it.copy(activeSourceTab = source) }
        if (source == TrackSource.ONLINE && _uiState.value.onlineTracks.isEmpty() && _uiState.value.serverUrl.isNotBlank()) {
            refreshOnlineTracks()
        }
    }

    fun updateAppearance(
        transform: (AppearanceSettings) -> AppearanceSettings,
        forceHaptic: Boolean = false,
    ) {
        val next = transform(_uiState.value.appearance)
        settingsStore.saveAppearance(next)
        _uiState.update { it.copy(appearance = next) }
        AudioFxEngine.setEqPreset(next.eqPreset)
        AudioFxEngine.setVisualizerActive(appContext, next.visualizerMode != VisualizerMode.COVER, true)
        if (forceHaptic) {
            HapticFeedbackHelper.trigger(appContext, next.hapticsEnabled, next.hapticStrength, 1.15f)
        }
    }

    fun previewHaptic(strength: HapticStrength) {
        HapticFeedbackHelper.trigger(appContext, true, strength, 1.15f)
    }

    fun triggerUiTapHaptic() {
        haptic(0.75f)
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
                statusMessage = "Đã lưu lời bài hát",
            )
        }
    }

    fun startMinutesSleepTimer(minutes: Int) {
        sleepClockJob?.cancel()
        val targetMs = System.currentTimeMillis() + minutes.coerceAtLeast(1) * 60_000L
        _uiState.update {
            it.copy(
                sleepTimer = SleepTimerUiState(
                    active = true,
                    remainingLabel = "${minutes}p",
                    targetEpochMs = targetMs,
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
                val remMin = ((remMs + 59_999L) / 60_000L).toInt()
                _uiState.update {
                    it.copy(
                        sleepTimer = it.sleepTimer.copy(
                            active = true,
                            remainingLabel = "${remMin}p",
                        )
                    )
                }
                delay(1000L)
            }
        }
        haptic(0.9f)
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
        haptic(0.9f)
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

    private fun onActiveTrackChanged(track: Track) {
        settingsStore.saveLastTrackId(track.id)
        scope.launch {
            val enriched = if (track.source == TrackSource.OFFLINE && (track.bitDepth == 0 || track.sampleRateHz <= 44100)) {
                OfflineMusicRepository.probeAudioSpec(appContext, track)
            } else {
                track
            }
            val rawLyrics = enriched.lyrics?.takeIf { it.isNotBlank() }
                ?: LrcParser.loadCompanionLrc(appContext, settingsStore, enriched).orEmpty()
            val parsed = LrcParser.parse(rawLyrics)
            val durMs = mediaController?.duration?.takeIf { it > 0L }
                ?: (enriched.durationSec * 1000.0).toLong().coerceAtLeast(0L)
            val posMs = mediaController?.currentPosition?.coerceAtLeast(0L) ?: 0L

            _uiState.update { state ->
                val updatedOffline = if (enriched != track && enriched.source == TrackSource.OFFLINE) {
                    state.offlineTracks.map { if (it.id == enriched.id) enriched else it }
                } else state.offlineTracks
                state.copy(
                    offlineTracks = updatedOffline,
                    currentTrack = enriched,
                    currentRawLyrics = rawLyrics,
                    currentLyrics = parsed,
                    activeLyricIndex = LrcParser.findActiveLineIndex(parsed, posMs / 1000.0),
                    durationMs = durMs,
                    positionMs = posMs,
                )
            }
        }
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
        _uiState.update { state ->
            val idx = LrcParser.findActiveLineIndex(state.currentLyrics, posMs / 1000.0)
            state.copy(
                positionMs = posMs,
                durationMs = durMs ?: state.durationMs,
                activeLyricIndex = idx,
            )
        }
    }

    private fun applyShuffleAndRepeatToController(ctrl: MediaController) {
        ctrl.shuffleModeEnabled = _uiState.value.shuffleEnabled
        ctrl.repeatMode = toMedia3RepeatMode(_uiState.value.repeatMode)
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
        if (_uiState.value.activeSourceTab == TrackSource.ONLINE && _uiState.value.onlineTracks.isNotEmpty()) {
            _uiState.value.onlineTracks
        } else {
            _uiState.value.offlineTracks.ifEmpty { _uiState.value.onlineTracks }
        }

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

    private fun haptic(multiplier: Float) {
        val ap = _uiState.value.appearance
        HapticFeedbackHelper.trigger(appContext, ap.hapticsEnabled, ap.hapticStrength, multiplier)
    }
}
