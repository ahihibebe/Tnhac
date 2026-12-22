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
import android.provider.Settings
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.material.icons.rounded.Cast
import androidx.compose.material.icons.rounded.FormatListNumbered
import androidx.compose.material.icons.rounded.QueueMusic
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Speaker
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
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
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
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
import com.tnhac.player.model.Track
import com.tnhac.player.player.AudioFxEngine
import com.tnhac.player.player.HapticEvent
import com.tnhac.player.player.PlayerController
import com.tnhac.player.player.PlayerUiState
import com.tnhac.player.player.VisualizerFrame
import com.tnhac.player.ui.components.CastModalDialog
import com.tnhac.player.ui.components.FloatingGlassBall
import com.tnhac.player.ui.components.LocalTapEffects
import com.tnhac.player.ui.components.MiniPlayerWaveform
import com.tnhac.player.ui.components.OscillatingKnittedBadge
import com.tnhac.player.ui.components.TapEffectOverlay
import com.tnhac.player.ui.components.TnhacPlayButton
import com.tnhac.player.ui.components.TnhacStepButton
import com.tnhac.player.ui.components.TrackCoverImage
import com.tnhac.player.ui.components.rememberSpringPressScale
import com.tnhac.player.ui.components.rememberTapEffectController
import com.tnhac.player.ui.screens.OfflineLibraryScreen
import com.tnhac.player.ui.screens.OnlineLibraryScreen
import com.tnhac.player.ui.screens.PlayerScreen
import com.tnhac.player.ui.screens.SettingsSheet
import com.tnhac.player.ui.screens.formatCleanArtist
import com.tnhac.player.ui.screens.formatDurationMs
import com.tnhac.player.ui.theme.LocalTnhacPalette
import com.tnhac.player.ui.theme.TnhacTheme
import com.tnhac.player.ui.theme.tnhacGlassBar
import com.tnhac.player.ui.theme.tnhacGlassPanel
import com.tnhac.player.ui.theme.tnhacGlassSub
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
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

private fun resolveBuiltinWallpaperRes(uri: String): Int? = when (uri) {
    "builtin://clouds" -> R.drawable.wallpaper_minimal_clouds
    "builtin://botanical" -> R.drawable.wallpaper_botanical_glass
    "builtin://studio" -> R.drawable.wallpaper_acoustic_studio
    else -> null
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
    var castModalOpen by remember { mutableStateOf(false) }
    var pendingOsDeleteTrack by remember { mutableStateOf<Track?>(null) }
    val castState by controller.castState.collectAsStateWithLifecycle()
    val tapEffects = rememberTapEffectController()
    val density = LocalDensity.current

    val osDeleteLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartIntentSenderForResult()
    ) { result ->
        val target = pendingOsDeleteTrack
        pendingOsDeleteTrack = null
        if (result.resultCode == android.app.Activity.RESULT_OK && target != null) {
            controller.finalizeDeletedTrack(target)
        }
    }

    val handleDeleteTrack: (Track) -> Unit = { track ->
        controller.deleteTrack(track) { intentSender ->
            pendingOsDeleteTrack = track
            runCatching {
                osDeleteLauncher.launch(IntentSenderRequest.Builder(intentSender).build())
            }.onFailure {
                pendingOsDeleteTrack = null
            }
        }
    }

    val activeBottomTab = if (settingsOpen) 3 else pagerState.currentPage
    var prevBottomTab by remember { mutableIntStateOf(activeBottomTab) }
    var tabDir by remember { mutableFloatStateOf(1f) }
    var tabSwitchSeq by remember { mutableIntStateOf(0) }
    LaunchedEffect(activeBottomTab) {
        if (activeBottomTab != prevBottomTab) {
            tabDir = if (activeBottomTab > prevBottomTab) 1f else -1f
            prevBottomTab = activeBottomTab
            tabSwitchSeq += 1
        }
    }

    val miniLandingAnim = remember { Animatable(1f) }
    LaunchedEffect(tapEffects.landingSeq) {
        if (tapEffects.landingSeq > 0) {
            miniLandingAnim.snapTo(0f)
            miniLandingAnim.animateTo(1f, animationSpec = tween(durationMillis = 420, easing = LinearEasing))
        }
    }
    val miniLandT = miniLandingAnim.value
    val isMiniLanding = tapEffects.landingSeq > 0 && miniLandT < 1f
    val miniBarTranslateYPx = if (!isMiniLanding) {
        0f
    } else with(density) {
        val dpVal = when {
            miniLandT < 0.28f -> 3.5f * (miniLandT / 0.28f)
            miniLandT < 0.62f -> 3.5f - 5.5f * ((miniLandT - 0.28f) / 0.34f)
            else -> -2.0f * (1f - (miniLandT - 0.62f) / 0.38f)
        }
        dpVal.dp.toPx()
    }
    val miniBarScale = if (!isMiniLanding) {
        1f
    } else when {
        miniLandT < 0.28f -> 1f - 0.008f * (miniLandT / 0.28f)
        miniLandT < 0.62f -> 0.992f + 0.014f * ((miniLandT - 0.28f) / 0.34f)
        else -> 1.006f - 0.006f * ((miniLandT - 0.62f) / 0.38f)
    }
    val miniBarGlowAlpha = if (!isMiniLanding) {
        0f
    } else when {
        miniLandT < 0.50f -> 0.95f - 0.50f * (miniLandT / 0.50f)
        else -> 0.45f * (1f - (miniLandT - 0.50f) / 0.50f)
    }.coerceIn(0f, 1f)
    val miniCoverPopScale = if (!isMiniLanding) {
        1f
    } else {
        val ct = (miniLandT / (380f / 420f)).coerceIn(0f, 1f)
        when {
            ct < 0.32f -> 1f + 0.24f * (ct / 0.32f)
            ct < 0.68f -> 1.24f - 0.30f * ((ct - 0.32f) / 0.36f)
            else -> 0.94f + 0.06f * ((ct - 0.68f) / 0.32f)
        }
    }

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

    val marqueeTxtPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri != null) {
            controller.importMarqueeFromTxtUri(uri)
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

    val marqueeLinesText = remember(appearance.marqueeLines) {
        appearance.marqueeLines.ifEmpty { DEFAULT_MARQUEE_LINES }.joinToString("   •   ")
    }
    var bubbleReactionText by remember { mutableStateOf<String?>(null) }
    var bubbleReactionSeq by remember { mutableIntStateOf(0) }
    LaunchedEffect(bubbleReactionSeq) {
        if (bubbleReactionSeq == 0) return@LaunchedEffect
        delay(4800L)
        bubbleReactionText = null
    }
    val btDeviceName = uiState.systemAudio.deviceName.ifBlank { "thiết bị Bluetooth" }
    val castActiveDeviceName = castState.activeDevice?.name?.trim().orEmpty()
    val syncRoomCode = castState.syncRoomCode.trim()

    CompositionLocalProvider(LocalTapEffects provides tapEffects) {
    Box(modifier = Modifier.fillMaxSize()) {
        val builtinRes = resolveBuiltinWallpaperRes(appearance.wallpaperUri)
        if (builtinRes != null) {
            Image(
                painter = painterResource(id = builtinRes),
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
        } else if (appearance.wallpaperUri.isNotBlank()) {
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
                    .background(Color.White)
            )
        }

        Scaffold(
            containerColor = Color.Transparent,
            topBar = {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .tnhacGlassBar(
                            alpha = appearance.barOpacity,
                            glass3d = appearance.glass3dEnabled,
                            isTopBar = true,
                        ),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .windowInsetsPadding(WindowInsets.statusBars)
                            .fillMaxWidth()
                            .height(56.dp)
                            .padding(horizontal = 12.dp),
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
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .size(28.dp)
                                    .clip(CircleShape)
                                    .background(Color(0xFFF5EFE2))
                                    .border(1.dp, Color(0xCCFDE68A), CircleShape),
                            ) {
                                Image(
                                    painter = painterResource(id = R.drawable.widget_knitted_default_icon),
                                    contentDescription = "Nhạc",
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.fillMaxSize(),
                                )
                            }
                            Spacer(Modifier.width(8.dp))
                            Text(
                                text = "Nhạc",
                                fontSize = 15.5.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = palette.heading,
                                maxLines = 1,
                            )
                        }

                        Spacer(Modifier.width(8.dp))

                        val activeBubbleMsg = bubbleReactionText
                        val hasStatusSegment = uiState.systemAudio.isBluetooth ||
                            castActiveDeviceName.isNotEmpty() ||
                            (castState.syncConnected && syncRoomCode.isNotEmpty())

                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .weight(1f)
                                .basicMarquee(
                                    iterations = Int.MAX_VALUE,
                                    initialDelayMillis = 0,
                                    repeatDelayMillis = 0,
                                    velocity = 36.dp,
                                ),
                        ) {
                            if (activeBubbleMsg != null) {
                                // Repeat playful bubble reaction message so it always scrolls continuously
                                repeat(4) { copyIdx ->
                                    if (copyIdx > 0) {
                                        Text(
                                            text = "   •   ",
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = palette.accent,
                                            maxLines = 1,
                                            softWrap = false,
                                        )
                                    }
                                    Text(
                                        text = activeBubbleMsg,
                                        fontSize = 11.5.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = palette.accent,
                                        maxLines = 1,
                                        softWrap = false,
                                    )
                                }
                            } else if (hasStatusSegment) {
                                // Repeat status segment so short Bluetooth/Cast/Room names always overflow and scroll smoothly
                                repeat(4) { copyIdx ->
                                    if (copyIdx > 0) {
                                        Text(
                                            text = "   •   ",
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = palette.tickerText,
                                            maxLines = 1,
                                            softWrap = false,
                                        )
                                    }
                                    var printedInCopy = false
                                    if (uiState.systemAudio.isBluetooth) {
                                        printedInCopy = true
                                        Text(
                                            text = "Đã kết nối với $btDeviceName",
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = palette.tickerText,
                                            maxLines = 1,
                                            softWrap = false,
                                        )
                                    }
                                    if (castActiveDeviceName.isNotEmpty()) {
                                        if (printedInCopy) {
                                            Text(
                                                text = "   •   ",
                                                fontSize = 11.5.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = palette.tickerText,
                                                maxLines = 1,
                                                softWrap = false,
                                            )
                                        }
                                        printedInCopy = true
                                        Text(
                                            text = "Đang phát trên $castActiveDeviceName",
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = palette.tickerText,
                                            maxLines = 1,
                                            softWrap = false,
                                        )
                                    }
                                    if (castState.syncConnected && syncRoomCode.isNotEmpty()) {
                                        if (printedInCopy) {
                                            Text(
                                                text = "   •   ",
                                                fontSize = 11.5.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = palette.tickerText,
                                                maxLines = 1,
                                                softWrap = false,
                                            )
                                        }
                                        Text(
                                            text = "Hiện đang nghe chung cùng Wifi ở phòng $syncRoomCode",
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = palette.tickerText,
                                            maxLines = 1,
                                            softWrap = false,
                                        )
                                    }
                                }
                            } else {
                                Text(
                                    text = marqueeLinesText,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = palette.tickerText,
                                    maxLines = 1,
                                    softWrap = false,
                                    overflow = TextOverflow.Clip,
                                )
                            }
                        }

                        Spacer(Modifier.width(6.dp))

                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .size(32.dp)
                                .tnhacGlassSub(RoundedCornerShape(12.dp), appearance.glass3dEnabled)
                                .clickable {
                                    controller.triggerUiTapHaptic()
                                    controller.refreshSystemAudio()
                                    castModalOpen = true
                                },
                        ) {
                            Icon(
                                imageVector = if (uiState.systemAudio.isBluetooth) Icons.Rounded.Bluetooth else Icons.Rounded.Cast,
                                contentDescription = "Phát qua thiết bị ngoài",
                                tint = palette.accent,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                    }
                }
            },
            bottomBar = {
                Column(modifier = Modifier.fillMaxWidth()) {
                    val currentTrack = uiState.currentTrack
                    if (pagerState.currentPage != 0 && currentTrack != null) {
                        DisposableEffect(Unit) {
                            onDispose { tapEffects.miniCoverRect = null }
                        }
                        val progressFraction = if (uiState.durationMs > 0L) {
                            (uiState.positionMs.toFloat() / uiState.durationMs.toFloat()).coerceIn(0f, 1f)
                        } else 0f
                        val miniInfoInteraction = remember { MutableInteractionSource() }
                        val miniInfoPressScale = rememberSpringPressScale(miniInfoInteraction, pressedScale = 0.965f)

                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .graphicsLayer {
                                    translationY = miniBarTranslateYPx
                                    scaleX = miniBarScale
                                    scaleY = miniBarScale
                                }
                                .tnhacGlassBar(
                                    alpha = appearance.miniBarGlassOpacity.coerceIn(0.18f, 0.96f),
                                    glass3d = appearance.glass3dEnabled,
                                    isTopBar = false,
                                ),
                        ) {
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
                                if (miniBarGlowAlpha > 0.01f) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxSize()
                                            .background(tapEffects.landingColor.copy(alpha = miniBarGlowAlpha)),
                                    )
                                }
                            }

                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(56.dp)
                                    .padding(horizontal = 12.dp),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier
                                        .weight(1f)
                                        .graphicsLayer {
                                            scaleX = miniInfoPressScale
                                            scaleY = miniInfoPressScale
                                        }
                                        .clickable(
                                            interactionSource = miniInfoInteraction,
                                            indication = null,
                                        ) {
                                            controller.triggerUiTapHaptic()
                                            scope.launch { pagerState.animateScrollToPage(0) }
                                        },
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(40.dp)
                                            .onGloballyPositioned { coords ->
                                                tapEffects.miniCoverRect = coords.boundsInRoot()
                                            }
                                            .graphicsLayer {
                                                scaleX = miniCoverPopScale
                                                scaleY = miniCoverPopScale
                                            }
                                            .clip(RoundedCornerShape(12.dp))
                                            .border(
                                                width = if (miniBarGlowAlpha > 0.05f) 1.6.dp else 1.dp,
                                                color = if (miniBarGlowAlpha > 0.05f) {
                                                    tapEffects.landingColor.copy(alpha = miniBarGlowAlpha.coerceIn(0.4f, 1f))
                                                } else {
                                                    Color.White.copy(alpha = 0.88f)
                                                },
                                                shape = RoundedCornerShape(12.dp),
                                            ),
                                    ) {
                                        TrackCoverImage(
                                            coverUri = currentTrack.coverUri,
                                            defaultCoverUri = appearance.defaultCoverUri.ifBlank { null },
                                            defaultCoverOpacity = appearance.defaultCoverOpacity,
                                            defaultCoverScale = appearance.defaultCoverScale,
                                            defaultCoverOffsetX = appearance.defaultCoverOffsetX,
                                            defaultCoverOffsetY = appearance.defaultCoverOffsetY,
                                            contentDescription = currentTrack.title,
                                            modifier = Modifier.fillMaxSize(),
                                        )
                                    }

                                    Spacer(Modifier.width(10.dp))

                                    Column(
                                        verticalArrangement = Arrangement.spacedBy(1.dp),
                                        modifier = Modifier.weight(1f),
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                                        ) {
                                            OscillatingKnittedBadge(
                                                isPlaying = uiState.isPlaying,
                                                sizeDp = 16.dp,
                                                spinPopSeq = tapEffects.landingSeq,
                                            )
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
                                                surgeSeq = tapEffects.landingSeq,
                                            )
                                        }
                                        Text(
                                            text = formatCleanArtist(currentTrack.artist),
                                            fontSize = 11.sp,
                                            color = palette.muted,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }

                                Spacer(Modifier.width(6.dp))

                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    TnhacStepButton(
                                        style = appearance.playButtonStyle,
                                        isNext = false,
                                        sizeDp = 34.dp,
                                        onClick = controller::previousTrack,
                                    )
                                    TnhacPlayButton(
                                        style = appearance.playButtonStyle,
                                        isPlaying = uiState.isPlaying,
                                        enabled = true,
                                        sizeDp = 42.dp,
                                        onClick = controller::togglePlayPause,
                                    )
                                    TnhacStepButton(
                                        style = appearance.playButtonStyle,
                                        isNext = true,
                                        sizeDp = 34.dp,
                                        onClick = controller::nextTrack,
                                    )
                                }
                            }
                        }
                    }

                    val spinningTransition = rememberInfiniteTransition(label = "tabDisc")
                    val discAngle by spinningTransition.animateFloat(
                        initialValue = 0f,
                        targetValue = 360f,
                        animationSpec = infiniteRepeatable(tween(5000, easing = LinearEasing), RepeatMode.Restart),
                        label = "tabDiscAngle",
                    )

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .tnhacGlassBar(
                                alpha = appearance.barOpacity,
                                glass3d = appearance.glass3dEnabled,
                                isTopBar = false,
                            )
                            .windowInsetsPadding(WindowInsets.navigationBars),
                    ) {
                        BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
                            val tabWidth = maxWidth / 4f
                            val pillWidth = 40.dp
                            val indicatorOffset by animateDpAsState(
                                targetValue = tabWidth * activeBottomTab.toFloat() + (tabWidth - pillWidth) / 2f,
                                animationSpec = spring(dampingRatio = 0.56f, stiffness = 420f),
                                label = "tabIndicatorOffset",
                            )
                            Box(
                                modifier = Modifier
                                    .offset(x = indicatorOffset)
                                    .width(pillWidth)
                                    .height(2.5.dp)
                                    .clip(RoundedCornerShape(bottomStart = 4.dp, bottomEnd = 4.dp))
                                    .background(palette.indicatorColor)
                            )

                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(56.dp),
                            ) {
                                BottomNavTab(
                                    selected = activeBottomTab == 0,
                                    label = "Đang phát",
                                    accent = palette.accent,
                                    muted = palette.muted,
                                    tabDir = tabDir,
                                    switchSeq = tabSwitchSeq,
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
                                    tabDir = tabDir,
                                    switchSeq = tabSwitchSeq,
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
                                    tabDir = tabDir,
                                    switchSeq = tabSwitchSeq,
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
                                    tabDir = tabDir,
                                    switchSeq = tabSwitchSeq,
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
                        onSearchLyricsOnline = controller::searchLyricsOnline,
                        onSaveLyrics = controller::saveLyricsForCurrentTrack,
                        onDeleteLyrics = controller::deleteLyricsForCurrentTrack,
                        onUpdateTrackTag = controller::updateCurrentTrackTag,
                        onPickTrackCover = { trackCoverPickerLauncher.launch(arrayOf("image/*")) },
                        onUpdateTrackCoverUri = controller::updateCurrentTrackCover,
                        onStartMinutesSleep = controller::startMinutesSleepTimer,
                        onStartClockSleep = controller::startClockSleepTimer,
                        onStartTracksSleep = controller::startTrackSleepTimer,
                        onCancelSleep = controller::cancelSleepTimer,
                        onSetSystemVolume = controller::setSystemVolumeFraction,
                        onToggleMute = controller::toggleMuteSystemVolume,
                        onRefreshSystemAudio = controller::refreshSystemAudio,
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
                        onDeleteTrack = handleDeleteTrack,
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
                        onToggleFavorite = controller::toggleFavorite,
                        onDeleteTrack = handleDeleteTrack,
                    )
                }
            }
        }

        if (appearance.floatingGlassBallEnabled) {
            FloatingGlassBall(
                onNextTrack = controller::nextTrack,
                onReactionMessage = { msg ->
                    bubbleReactionText = msg
                    bubbleReactionSeq += 1
                },
            )
        }

        TapEffectOverlay(
            controller = tapEffects,
            defaultCoverUri = appearance.defaultCoverUri.ifBlank { null },
            defaultCoverOpacity = appearance.defaultCoverOpacity,
        )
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
            onImportMarqueeTxt = { marqueeTxtPickerLauncher.launch(arrayOf("text/plain")) },
            onPickOfflineFolder = { folderPickerLauncher.launch(null) },
            onClearOffline = controller::clearOfflineLibrary,
            onSaveServerUrl = { url -> controller.refreshOnlineTracks(url) },
            onTogglePlayPause = controller::togglePlayPause,
            onPrev = controller::previousTrack,
            onNext = controller::nextTrack,
        )
    }

    if (castModalOpen) {
        CastModalDialog(
            currentTrack = uiState.currentTrack,
            castState = castState,
            systemAudio = uiState.systemAudio,
            glass3d = appearance.glass3dEnabled,
            cardOpacity = appearance.cardOpacity,
            onSetSystemVolume = controller::setSystemVolumeFraction,
            onScanCast = { controller.chromecastManager.startCastScan() },
            onCastDevice = { device ->
                controller.chromecastManager.castTrackToDevice(device, uiState.currentTrack)
            },
            onToggleCastAutoNext = controller.chromecastManager::setCastAutoNext,
            onControlCast = controller.chromecastManager::controlCast,
            onPrevTrack = controller::previousTrack,
            onNextTrack = controller::nextTrack,
            onOpenSystemOutput = {
                val candidates = buildList {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        add(
                            Intent("com.android.settings.panel.action.MEDIA_OUTPUT")
                                .putExtra("com.android.settings.panel.extra.PACKAGE_NAME", context.packageName)
                                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        )
                        add(
                            Intent("android.settings.panel.action.MEDIA_OUTPUT")
                                .putExtra("com.android.settings.panel.extra.PACKAGE_NAME", context.packageName)
                                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        )
                    }
                    add(Intent(Settings.ACTION_CAST_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    add(Intent("android.settings.WIFI_DISPLAY_SETTINGS").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    add(Intent(Settings.ACTION_BLUETOOTH_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    add(Intent(Settings.ACTION_SOUND_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }
                var opened = false
                for (intent in candidates) {
                    if (runCatching { context.startActivity(intent) }.isSuccess) {
                        opened = true
                        break
                    }
                }
                if (!opened) {
                    Toast.makeText(
                        context,
                        "Không mở được hộp thoại Cast hệ thống.",
                        Toast.LENGTH_SHORT,
                    ).show()
                }
            },
            onChangeDeviceName = controller.chromecastManager::setDeviceName,
            onScanWifiRooms = controller.chromecastManager::scanWifiRooms,
            onJoinOrCreateRoom = controller.chromecastManager::joinOrCreateRoom,
            onLeaveRoom = controller.chromecastManager::leaveRoom,
            onDismiss = {
                controller.chromecastManager.stopCastScan()
                castModalOpen = false
            },
        )
    }
}

@Composable
private fun BottomNavTab(
    selected: Boolean,
    label: String,
    accent: Color,
    muted: Color,
    tabDir: Float,
    switchSeq: Int,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: @Composable (Color) -> Unit,
) {
    val density = LocalDensity.current
    val interactionSource = remember { MutableInteractionSource() }
    val pressScale = rememberSpringPressScale(interactionSource, pressedScale = 0.92f)
    val tint = if (selected) accent else muted

    val iconAnim = remember { Animatable(1f) }
    val labelAnim = remember { Animatable(1f) }

    LaunchedEffect(selected, switchSeq) {
        if (selected && switchSeq > 0) {
            iconAnim.snapTo(0f)
            labelAnim.snapTo(0f)
            launch {
                iconAnim.animateTo(1f, animationSpec = tween(durationMillis = 310, easing = LinearEasing))
            }
            launch {
                labelAnim.animateTo(1f, animationSpec = tween(durationMillis = 330, easing = LinearEasing))
            }
        }
    }

    val iconT = iconAnim.value
    val isIconAnimating = selected && switchSeq > 0 && iconT < 1f
    val iconTranslateXPx = if (!isIconAnimating) {
        0f
    } else with(density) {
        val dpShift = if (iconT < 0.62f) {
            -tabDir * 10f + (tabDir * 11.5f) * (iconT / 0.62f)
        } else {
            tabDir * 1.5f * (1f - (iconT - 0.62f) / 0.38f)
        }
        dpShift.dp.toPx()
    }
    val iconScale = if (!selected) {
        1.0f
    } else if (!isIconAnimating) {
        1.05f
    } else when {
        iconT < 0.60f -> 0.84f + 0.32f * (iconT / 0.60f)
        else -> 1.16f - 0.11f * ((iconT - 0.60f) / 0.40f)
    }

    val lt = labelAnim.value
    val isLabelAnimating = selected && switchSeq > 0 && lt < 1f
    val labelTranslateXPx = if (!isLabelAnimating) {
        0f
    } else with(density) {
        val dpShift = if (lt < 0.62f) {
            -tabDir * 20f + (tabDir * 23f) * (lt / 0.62f)
        } else {
            tabDir * 3f * (1f - (lt - 0.62f) / 0.38f)
        }
        dpShift.dp.toPx()
    }
    val labelScale = if (!selected) {
        0.95f
    } else if (!isLabelAnimating) {
        1.06f
    } else when {
        lt < 0.60f -> 0.76f + 0.42f * (lt / 0.60f)
        else -> 1.18f - 0.12f * ((lt - 0.60f) / 0.40f)
    }
    val labelAlpha = if (!isLabelAnimating) {
        1f
    } else {
        (0.35f + 0.65f * (lt / 0.55f)).coerceIn(0.35f, 1f)
    }

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .graphicsLayer {
                scaleX = pressScale
                scaleY = pressScale
            }
            .clickable(
                interactionSource = interactionSource,
                indication = null,
                onClick = onClick,
            )
            .padding(vertical = 3.dp),
    ) {
        Box(
            modifier = Modifier.graphicsLayer {
                translationX = iconTranslateXPx
                scaleX = iconScale
                scaleY = iconScale
            },
        ) {
            icon(tint)
        }
        Text(
            text = label,
            fontSize = 11.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            color = tint,
            maxLines = 1,
            modifier = Modifier.graphicsLayer {
                translationX = labelTranslateXPx
                scaleX = labelScale
                scaleY = labelScale
                alpha = labelAlpha
            },
        )
    }
}
