package com.tnhac.player

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Album
import androidx.compose.material.icons.rounded.Bluetooth
import androidx.compose.material.icons.rounded.FormatListNumbered
import androidx.compose.material.icons.rounded.QueueMusic
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.tnhac.player.model.DEFAULT_MARQUEE_LINES
import com.tnhac.player.player.AudioFxEngine
import com.tnhac.player.player.PlayerController
import com.tnhac.player.player.PlayerUiState
import com.tnhac.player.player.VisualizerFrame
import com.tnhac.player.ui.components.MiniPlayerWaveform
import com.tnhac.player.ui.components.OscillatingKnittedBadge
import com.tnhac.player.ui.components.TnhacPlayButton
import com.tnhac.player.ui.components.TnhacStepButton
import com.tnhac.player.ui.components.TrackCoverImage
import com.tnhac.player.ui.screens.OfflineLibraryScreen
import com.tnhac.player.ui.screens.OnlineLibraryScreen
import com.tnhac.player.ui.screens.PlayerScreen
import com.tnhac.player.ui.screens.SettingsSheet
import com.tnhac.player.ui.screens.formatCleanArtist
import com.tnhac.player.ui.screens.formatDurationMs
import com.tnhac.player.ui.theme.LocalTnhacPalette
import com.tnhac.player.ui.theme.TnhacTheme
import com.tnhac.player.ui.theme.tnhacGlassPanel
import kotlinx.coroutines.launch
import java.util.Locale
import kotlin.math.abs
import kotlin.math.sqrt

class MainActivity : ComponentActivity(), SensorEventListener {
    private lateinit var playerController: PlayerController
    private var sensorManager: SensorManager? = null
    private var accelerometer: Sensor? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        playerController = PlayerController(applicationContext)
        playerController.connect()
        playerController.scanOfflineLibrary()
        playerController.refreshOnlineTracks()

        sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        accelerometer = sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)

        setContent {
            val uiState by playerController.uiState.collectAsStateWithLifecycle()
            val visFrame by AudioFxEngine.frame.collectAsStateWithLifecycle()

            TnhacTheme(appearance = uiState.appearance) {
                TnhacNativeRoot(
                    controller = playerController,
                    uiState = uiState,
                    visualizerFrame = visFrame,
                    onCloseApp = {
                        playerController.stopAndPrepareExit()
                        finishAndRemoveTask()
                    },
                )
            }
        }
    }

    override fun onStart() {
        super.onStart()
        playerController.connect()
        playerController.setUiVisibility(true)
    }

    override fun onResume() {
        super.onResume()
        accelerometer?.let { sensor ->
            sensorManager?.registerListener(this, sensor, SensorManager.SENSOR_DELAY_UI)
        }
    }

    override fun onPause() {
        sensorManager?.unregisterListener(this)
        super.onPause()
    }

    override fun onStop() {
        playerController.setUiVisibility(false)
        super.onStop()
    }

    override fun onDestroy() {
        playerController.disconnect()
        super.onDestroy()
    }

    override fun onSensorChanged(event: SensorEvent?) {
        if (event == null || event.sensor.type != Sensor.TYPE_ACCELEROMETER) return
        val x = event.values[0]
        val y = event.values[1]
        val z = event.values[2]
        val gForceNet = abs(sqrt((x * x + y * y + z * z).toDouble()) - SensorManager.GRAVITY_EARTH)
        if (gForceNet > 14.5) {
            playerController.shakeRandomNext(fromSensor = true)
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
}

@Composable
private fun TnhacNativeRoot(
    controller: PlayerController,
    uiState: PlayerUiState,
    visualizerFrame: VisualizerFrame,
    onCloseApp: () -> Unit,
) {
    val context = LocalContext.current
    val palette = LocalTnhacPalette.current
    val appearance = uiState.appearance
    val scope = rememberCoroutineScope()
    val pagerState = rememberPagerState(initialPage = 0, pageCount = { 3 })
    var settingsOpen by remember { mutableStateOf(false) }

    val audioPerm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        Manifest.permission.READ_MEDIA_AUDIO
    } else {
        Manifest.permission.READ_EXTERNAL_STORAGE
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions()
    ) { grantedMap ->
        if (grantedMap[audioPerm] == true) {
            controller.scanOfflineLibrary()
        }
        controller.setUiVisibility(true)
    }

    val folderPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocumentTree()
    ) { uri: Uri? ->
        if (uri != null) {
            runCatching {
                context.contentResolver.takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION,
                )
            }
            controller.scanPickedFolder(uri)
        }
    }

    val wallpaperPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri != null) {
            runCatching {
                context.contentResolver.takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION,
                )
            }
            controller.updateAppearance({ it.copy(wallpaperUri = uri.toString()) }, false)
        }
    }

    val defaultCoverPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri != null) {
            runCatching {
                context.contentResolver.takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION,
                )
            }
            controller.updateAppearance({ it.copy(defaultCoverUri = uri.toString()) }, false)
        }
    }

    val trackCoverPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri != null) {
            runCatching {
                context.contentResolver.takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION,
                )
            }
            controller.updateCurrentTrackCover(uri.toString())
        }
    }

    LaunchedEffect(Unit) {
        val needed = buildList {
            if (ContextCompat.checkSelfPermission(context, audioPerm) != PackageManager.PERMISSION_GRANTED) {
                add(audioPerm)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            ) {
                add(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
        if (needed.isNotEmpty()) {
            permissionLauncher.launch(needed.toTypedArray())
        }
    }

    LaunchedEffect(uiState.jumpToListSeq) {
        if (uiState.jumpToListSeq > 0) {
            pagerState.animateScrollToPage(2)
        }
    }

    val marqueeText = remember(appearance.marqueeLines, uiState.systemAudio.isBluetooth, uiState.systemAudio.deviceName) {
        val lines = appearance.marqueeLines.ifEmpty { DEFAULT_MARQUEE_LINES }.joinToString("   •   ")
        if (uiState.systemAudio.isBluetooth) {
            val btLabel = uiState.systemAudio.deviceName.ifBlank { "Bluetooth" }
            "Bluetooth · $btLabel   •   $lines"
        } else {
            lines
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        // Wallpaper or pastel gradient shell backdrop
        if (appearance.wallpaperUri.isNotBlank()) {
            AsyncImage(
                model = appearance.wallpaperUri,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxSize()
                    .blur(appearance.blurRadiusDp.dp),
            )
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.White.copy(alpha = appearance.whiteVeilOpacity))
            )
        } else {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.linearGradient(
                            colors = listOf(
                                palette.shellGradientTop,
                                Color.White,
                                palette.shellGradientBottom,
                            )
                        )
                    )
            )
        }

        Scaffold(
            containerColor = Color.Transparent,
            topBar = {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color.White.copy(alpha = appearance.barOpacity.coerceIn(0.25f, 0.96f))),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .windowInsetsPadding(WindowInsets.statusBars)
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 8.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .clickable {
                                    controller.triggerUiTapHaptic()
                                    scope.launch { pagerState.animateScrollToPage(0) }
                                }
                                .padding(end = 6.dp),
                        ) {
                            Image(
                                painter = painterResource(id = R.drawable.widget_knitted_default_icon),
                                contentDescription = "TNhạc",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .size(30.dp)
                                    .clip(CircleShape)
                                    .border(1.dp, Color.White, CircleShape),
                            )
                            Spacer(Modifier.width(8.dp))
                            Text(
                                text = "Trình Phát TNhạc",
                                fontSize = 16.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = palette.heading,
                                maxLines = 1,
                            )
                        }

                        Spacer(Modifier.width(10.dp))

                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                            modifier = Modifier.weight(1f),
                        ) {
                            if (uiState.systemAudio.isBluetooth) {
                                Icon(
                                    imageVector = Icons.Rounded.Bluetooth,
                                    contentDescription = null,
                                    tint = Color(0xFF0284C7),
                                    modifier = Modifier.size(13.dp),
                                )
                            }
                            Text(
                                text = marqueeText,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.Medium,
                                color = palette.muted,
                                maxLines = 1,
                                overflow = TextOverflow.Clip,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .basicMarquee(iterations = Int.MAX_VALUE, velocity = 36.dp),
                            )
                        }
                    }
                    HorizontalDivider(color = Color.White.copy(alpha = 0.72f))
                }
            },
            bottomBar = {
                Column(modifier = Modifier.fillMaxWidth()) {
                    // Docked Mini-Player whenever user is on Library or Playlist tab
                    val currentTrack = uiState.currentTrack
                    if (pagerState.currentPage != 0 && currentTrack != null) {
                        val progressFraction = if (uiState.durationMs > 0L) {
                            (uiState.positionMs.toFloat() / uiState.durationMs.toFloat()).coerceIn(0f, 1f)
                        } else 0f

                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 8.dp, vertical = 4.dp)
                                .tnhacGlassPanel(
                                    shape = RoundedCornerShape(16.dp),
                                    alpha = appearance.miniBarGlassOpacity.coerceAtLeast(0.45f),
                                    glass3d = appearance.glass3dEnabled,
                                    cornerRadius = 16.dp,
                                ),
                        ) {
                            // Top 3.dp progress ribbon
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(3.dp)
                                    .background(palette.seekbarTrack),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxHeight()
                                        .fillMaxWidth(progressFraction)
                                        .background(palette.accent),
                                )
                            }

                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 10.dp, vertical = 7.dp),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier
                                        .weight(1f)
                                        .clickable {
                                            controller.triggerUiTapHaptic()
                                            scope.launch { pagerState.animateScrollToPage(0) }
                                        },
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(42.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                            .border(1.dp, Color.White.copy(alpha = 0.88f), RoundedCornerShape(10.dp)),
                                    ) {
                                        TrackCoverImage(
                                            coverUri = currentTrack.coverUri,
                                            defaultCoverUri = appearance.defaultCoverUri.ifBlank { null },
                                            defaultCoverOpacity = appearance.defaultCoverOpacity,
                                            contentDescription = currentTrack.title,
                                            modifier = Modifier.fillMaxSize(),
                                        )
                                    }

                                    Spacer(Modifier.width(9.dp))

                                    Column(
                                        verticalArrangement = Arrangement.spacedBy(2.dp),
                                        modifier = Modifier.weight(1f),
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                                        ) {
                                            OscillatingKnittedBadge(isPlaying = uiState.isPlaying, sizeDp = 16.dp)
                                            Text(
                                                text = currentTrack.title,
                                                fontSize = 13.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = palette.heading,
                                                maxLines = 1,
                                                overflow = TextOverflow.Clip,
                                                modifier = Modifier
                                                    .weight(1f, fill = false)
                                                    .basicMarquee(iterations = Int.MAX_VALUE),
                                            )
                                            MiniPlayerWaveform(
                                                active = uiState.isPlaying,
                                                accentColor = palette.accent,
                                            )
                                        }
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Text(
                                                text = formatCleanArtist(currentTrack.artist),
                                                fontSize = 11.sp,
                                                color = palette.muted,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f, fill = false),
                                            )
                                            Text(
                                                text = "${formatDurationMs(uiState.positionMs)} / ${formatDurationMs(uiState.durationMs)}",
                                                fontSize = 10.sp,
                                                fontFamily = FontFamily.Monospace,
                                                color = palette.muted,
                                            )
                                        }
                                    }
                                }

                                Spacer(Modifier.width(6.dp))

                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    TnhacStepButton(
                                        style = appearance.playButtonStyle,
                                        isNext = false,
                                        sizeDp = 32.dp,
                                        onClick = controller::previousTrack,
                                    )
                                    TnhacPlayButton(
                                        style = appearance.playButtonStyle,
                                        isPlaying = uiState.isPlaying,
                                        enabled = true,
                                        sizeDp = 38.dp,
                                        onClick = controller::togglePlayPause,
                                    )
                                    TnhacStepButton(
                                        style = appearance.playButtonStyle,
                                        isNext = true,
                                        sizeDp = 32.dp,
                                        onClick = controller::nextTrack,
                                    )
                                }
                            }
                        }
                    }

                    // Bottom 4-Tab Bar with sliding 1/4-width top accent indicator
                    val activeBottomTab = if (settingsOpen) 3 else pagerState.currentPage
                    val spinningTransition = rememberInfiniteTransition(label = "tabDisc")
                    val discAngle by spinningTransition.animateFloat(
                        initialValue = 0f,
                        targetValue = 360f,
                        animationSpec = infiniteRepeatable(tween(4500, easing = LinearEasing), RepeatMode.Restart),
                        label = "tabDiscAngle",
                    )

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Color.White.copy(alpha = appearance.barOpacity.coerceIn(0.30f, 0.96f)))
                            .windowInsetsPadding(WindowInsets.navigationBars),
                    ) {
                        HorizontalDivider(color = Color.White.copy(alpha = 0.72f))
                        BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
                            val tabWidth = maxWidth / 4f
                            val indicatorOffset by animateDpAsState(
                                targetValue = tabWidth * activeBottomTab.toFloat(),
                                animationSpec = tween(220),
                                label = "tabIndicatorOffset",
                            )
                            Box(
                                modifier = Modifier
                                    .offset(x = indicatorOffset + (tabWidth * 0.16f))
                                    .width(tabWidth * 0.68f)
                                    .height(3.dp)
                                    .clip(RoundedCornerShape(bottomStart = 3.dp, bottomEnd = 3.dp))
                                    .background(palette.indicatorColor)
                            )

                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 6.dp, bottom = 6.dp),
                            ) {
                                BottomNavTab(
                                    selected = activeBottomTab == 0,
                                    label = "Đang phát",
                                    accent = palette.accent,
                                    muted = palette.muted,
                                    onClick = {
                                        settingsOpen = false
                                        controller.triggerUiTapHaptic()
                                        scope.launch { pagerState.animateScrollToPage(0) }
                                    },
                                    modifier = Modifier.weight(1f),
                                ) { tint ->
                                    Icon(
                                        imageVector = Icons.Rounded.Album,
                                        contentDescription = null,
                                        tint = tint,
                                        modifier = Modifier
                                            .size(21.dp)
                                            .graphicsLayer { rotationZ = if (uiState.isPlaying) discAngle else 0f },
                                    )
                                }

                                BottomNavTab(
                                    selected = activeBottomTab == 1,
                                    label = "Nhạc Online",
                                    accent = palette.accent,
                                    muted = palette.muted,
                                    onClick = {
                                        settingsOpen = false
                                        controller.triggerUiTapHaptic()
                                        scope.launch { pagerState.animateScrollToPage(1) }
                                    },
                                    modifier = Modifier.weight(1f),
                                ) { tint ->
                                    Icon(Icons.Rounded.QueueMusic, contentDescription = null, tint = tint, modifier = Modifier.size(21.dp))
                                }

                                BottomNavTab(
                                    selected = activeBottomTab == 2,
                                    label = "Danh sách",
                                    accent = palette.accent,
                                    muted = palette.muted,
                                    onClick = {
                                        settingsOpen = false
                                        controller.triggerUiTapHaptic()
                                        scope.launch { pagerState.animateScrollToPage(2) }
                                    },
                                    modifier = Modifier.weight(1f),
                                ) { tint ->
                                    Icon(Icons.Rounded.FormatListNumbered, contentDescription = null, tint = tint, modifier = Modifier.size(21.dp))
                                }

                                BottomNavTab(
                                    selected = activeBottomTab == 3,
                                    label = "Cài đặt",
                                    accent = palette.accent,
                                    muted = palette.muted,
                                    onClick = {
                                        controller.triggerUiTapHaptic()
                                        settingsOpen = true
                                    },
                                    modifier = Modifier.weight(1f),
                                ) { tint ->
                                    Icon(Icons.Rounded.Settings, contentDescription = null, tint = tint, modifier = Modifier.size(21.dp))
                                }
                            }
                        }
                    }
                }
            },
        ) { innerPadding ->
            HorizontalPager(
                state = pagerState,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
            ) { page ->
                when (page) {
                    0 -> PlayerScreen(
                        state = uiState,
                        visualizerFrame = visualizerFrame,
                        onTogglePlayPause = controller::togglePlayPause,
                        onNext = controller::nextTrack,
                        onPrev = controller::previousTrack,
                        onShakeRandomNext = { controller.shakeRandomNext(fromSensor = false) },
                        onSeekMs = controller::seekToMs,
                        onToggleShuffle = controller::toggleShuffle,
                        onCycleRepeat = controller::cycleRepeatMode,
                        onToggleFavorite = controller::toggleFavorite,
                        onJumpToList = controller::requestJumpToList,
                        onUpdateAppearance = controller::updateAppearance,
                        onSaveLyrics = controller::saveLyricsForCurrentTrack,
                        onDeleteLyrics = controller::deleteLyricsForCurrentTrack,
                        onUpdateTrackTag = controller::updateCurrentTrackTag,
                        onPickTrackCover = { trackCoverPickerLauncher.launch(arrayOf("image/*")) },
                        onClearTrackCover = { controller.updateCurrentTrackCover(null) },
                        onStartMinutesSleep = controller::startMinutesSleepTimer,
                        onStartTracksSleep = controller::startTrackSleepTimer,
                        onCancelSleep = controller::cancelSleepTimer,
                        onSetSystemVolume = controller::setSystemVolumeFraction,
                        onToggleMute = controller::toggleMuteSystemVolume,
                        onCloseApp = onCloseApp,
                    )

                    1 -> OnlineLibraryScreen(
                        state = uiState,
                        onSelectSourceFilter = controller::setLibrarySourceFilter,
                        onSearchChange = controller::setSearchQuery,
                        onSelectFormatFilter = controller::setOnlineFormatFilter,
                        onScanOffline = controller::scanOfflineLibrary,
                        onClearOffline = controller::clearOfflineLibrary,
                        onRefreshOnline = { controller.refreshOnlineTracks() },
                        onPlayTrack = { track, queue ->
                            controller.playTrackFromQueue(track, queue)
                        },
                        onToggleFavorite = controller::toggleFavorite,
                    )

                    2 -> OfflineLibraryScreen(
                        state = uiState,
                        onSearchChange = controller::setSearchQuery,
                        onSelectFormatFilter = controller::setOfflineFormatFilter,
                        onSelectSortBy = controller::setOfflineSortBy,
                        onPickFolder = { folderPickerLauncher.launch(null) },
                        onRefreshOffline = controller::scanOfflineLibrary,
                        onPlayTrack = { track, queue ->
                            controller.playTrackFromQueue(track, queue)
                        },
                    )
                }
            }
        }
    }

    if (settingsOpen) {
        SettingsSheet(
            state = uiState,
            onDismiss = { settingsOpen = false },
            onUpdateAppearance = controller::updateAppearance,
            onPreviewHaptic = controller::previewHaptic,
            onPickWallpaper = { wallpaperPickerLauncher.launch(arrayOf("image/*")) },
            onPickDefaultCover = { defaultCoverPickerLauncher.launch(arrayOf("image/*")) },
            onPickOfflineFolder = { folderPickerLauncher.launch(null) },
            onClearOffline = controller::clearOfflineLibrary,
            onSaveServerUrl = { url -> controller.refreshOnlineTracks(url) },
        )
    }
}

@Composable
private fun BottomNavTab(
    selected: Boolean,
    label: String,
    accent: Color,
    muted: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: @Composable (Color) -> Unit,
) {
    val tint = if (selected) accent else muted
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 3.dp),
    ) {
        icon(tint)
        Text(
            text = label,
            fontSize = 11.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            color = tint,
            maxLines = 1,
        )
    }
}
