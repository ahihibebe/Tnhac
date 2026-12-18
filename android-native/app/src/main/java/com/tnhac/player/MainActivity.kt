package com.tnhac.player

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.LibraryMusic
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.tnhac.player.player.AudioFxEngine
import com.tnhac.player.player.PlayerController
import com.tnhac.player.ui.components.TrackCoverImage
import com.tnhac.player.ui.screens.LibraryScreen
import com.tnhac.player.ui.screens.PlayerScreen
import com.tnhac.player.ui.screens.SettingsSheet
import com.tnhac.player.ui.theme.TnhacTheme
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private lateinit var playerController: PlayerController

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        playerController = PlayerController(applicationContext)
        playerController.connect()
        playerController.scanOfflineLibrary()
        playerController.refreshOnlineTracks()

        setContent {
            val uiState by playerController.uiState.collectAsStateWithLifecycle()
            val visFrame by AudioFxEngine.frame.collectAsStateWithLifecycle()

            TnhacTheme(accentHex = uiState.appearance.themeColorHex) {
                TnhacNativeRoot(
                    controller = playerController,
                    uiState = uiState,
                    visualizerFrame = visFrame,
                )
            }
        }
    }

    override fun onStart() {
        super.onStart()
        playerController.connect()
        playerController.setUiVisibility(true)
    }

    override fun onStop() {
        playerController.setUiVisibility(false)
        super.onStop()
    }

    override fun onDestroy() {
        playerController.disconnect()
        super.onDestroy()
    }
}

@Composable
private fun TnhacNativeRoot(
    controller: PlayerController,
    uiState: com.tnhac.player.player.PlayerUiState,
    visualizerFrame: com.tnhac.player.player.VisualizerFrame,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val pagerState = rememberPagerState(initialPage = 0, pageCount = { 2 })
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

    Box(modifier = Modifier.fillMaxSize()) {
        if (uiState.appearance.wallpaperUri.isNotBlank()) {
            AsyncImage(
                model = uiState.appearance.wallpaperUri,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxSize()
                    .blur(uiState.appearance.blurRadiusDp.dp),
            )
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.White.copy(alpha = uiState.appearance.whiteVeilOpacity))
            )
        } else {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xFFF8FAFC))
            )
        }

        Scaffold(
            containerColor = Color.Transparent,
            topBar = {
                Surface(
                    color = Color.White.copy(alpha = 0.78f),
                    shadowElevation = 1.dp,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .windowInsetsPadding(WindowInsets.safeDrawing)
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                    ) {
                        Image(
                            painter = painterResource(id = R.drawable.widget_knitted_default_icon),
                            contentDescription = "TNhac",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .size(32.dp)
                                .clip(CircleShape),
                        )
                        Spacer(Modifier.width(10.dp))
                        Text(
                            text = "Trình Phát TNhạc",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.weight(1f),
                        )
                        IconButton(onClick = { settingsOpen = true }) {
                            Icon(Icons.Rounded.Tune, contentDescription = "Cài đặt")
                        }
                    }
                }
            },
            bottomBar = {
                Column(modifier = Modifier.fillMaxWidth()) {
                    if (pagerState.currentPage == 1 && uiState.currentTrack != null) {
                        Surface(
                            color = Color.White.copy(alpha = 0.94f),
                            shadowElevation = 4.dp,
                            shape = RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    scope.launch { pagerState.animateScrollToPage(0) }
                                },
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                            ) {
                                TrackCoverImage(
                                    coverUri = uiState.currentTrack.coverUri,
                                    contentDescription = uiState.currentTrack.title,
                                    modifier = Modifier
                                        .size(40.dp)
                                        .clip(RoundedCornerShape(10.dp)),
                                )
                                Spacer(Modifier.width(10.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = uiState.currentTrack.title,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Bold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        text = uiState.currentTrack.artist,
                                        fontSize = 11.sp,
                                        color = Color(0xFF64748B),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                IconButton(onClick = { controller.togglePlayPause() }) {
                                    Icon(
                                        imageVector = if (uiState.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                        contentDescription = "Phát / Tạm dừng",
                                    )
                                }
                                IconButton(onClick = { controller.nextTrack() }) {
                                    Icon(Icons.Rounded.SkipNext, contentDescription = "Bài tiếp")
                                }
                            }
                        }
                    }

                    NavigationBar(containerColor = Color.White.copy(alpha = 0.92f)) {
                        NavigationBarItem(
                            selected = pagerState.currentPage == 0,
                            onClick = {
                                controller.triggerUiTapHaptic()
                                scope.launch { pagerState.animateScrollToPage(0) }
                            },
                            icon = { Icon(Icons.Rounded.MusicNote, contentDescription = null) },
                            label = { Text("Trình phát") },
                        )
                        NavigationBarItem(
                            selected = pagerState.currentPage == 1,
                            onClick = {
                                controller.triggerUiTapHaptic()
                                scope.launch { pagerState.animateScrollToPage(1) }
                            },
                            icon = { Icon(Icons.Rounded.LibraryMusic, contentDescription = null) },
                            label = { Text("Thư viện") },
                        )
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
                        onSeekMs = controller::seekToMs,
                        onToggleShuffle = controller::toggleShuffle,
                        onCycleRepeat = controller::cycleRepeatMode,
                        onToggleFavorite = controller::toggleFavorite,
                        onSaveLyrics = controller::saveLyricsForCurrentTrack,
                        onOpenSettings = { settingsOpen = true },
                        onStartMinutesSleep = controller::startMinutesSleepTimer,
                        onStartTracksSleep = controller::startTrackSleepTimer,
                        onCancelSleep = controller::cancelSleepTimer,
                    )

                    1 -> LibraryScreen(
                        state = uiState,
                        onSelectSourceTab = controller::setActiveSourceTab,
                        onSearchChange = controller::setSearchQuery,
                        onSelectFormatFilter = controller::setFormatFilter,
                        onScanOffline = controller::scanOfflineLibrary,
                        onPickFolder = { folderPickerLauncher.launch(null) },
                        onRefreshOnline = { controller.refreshOnlineTracks() },
                        onPlayTrack = { track, queue ->
                            controller.playTrackFromQueue(track, queue)
                        },
                        onToggleFavorite = controller::toggleFavorite,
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
            onSaveServerUrl = { url -> controller.refreshOnlineTracks(url) },
        )
    }
}
