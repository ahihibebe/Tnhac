package com.tnhac.player.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Album
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.BarChart
import androidx.compose.material.icons.rounded.Bedtime
import androidx.compose.material.icons.rounded.Bluetooth
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Equalizer
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Lyrics
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.PowerSettingsNew
import androidx.compose.material.icons.rounded.QueueMusic
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Repeat
import androidx.compose.material.icons.rounded.RepeatOne
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Shuffle
import androidx.compose.material.icons.rounded.Speaker
import androidx.compose.material.icons.rounded.Subtitles
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.Undo
import androidx.compose.material.icons.rounded.VolumeOff
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupProperties
import com.tnhac.player.model.AppearanceSettings
import com.tnhac.player.model.EqPreset
import com.tnhac.player.model.RepeatMode
import com.tnhac.player.model.SleepTimerUiState
import com.tnhac.player.model.Track
import com.tnhac.player.model.TrackSource
import com.tnhac.player.model.VisualizerMode
import com.tnhac.player.player.PlayerUiState
import com.tnhac.player.player.VisualizerFrame
import com.tnhac.player.ui.components.MarioSeekbar
import com.tnhac.player.ui.components.TTPodDiceIcon
import com.tnhac.player.ui.components.TnhacPlayButton
import com.tnhac.player.ui.components.TnhacSleekSlider
import com.tnhac.player.ui.components.TnhacStepButton
import com.tnhac.player.ui.components.TrackCoverImage
import com.tnhac.player.ui.components.VisualizerStage
import com.tnhac.player.ui.theme.LocalTnhacPalette
import com.tnhac.player.ui.theme.tnhacGlassInner
import com.tnhac.player.ui.theme.tnhacGlassPanel
import com.tnhac.player.ui.theme.tnhacGlassSub
import java.util.Calendar
import java.util.Locale

@Composable
fun PlayerScreen(
    state: PlayerUiState,
    visualizerFrame: VisualizerFrame,
    onTogglePlayPause: () -> Unit,
    onNext: () -> Unit,
    onPrev: () -> Unit,
    onShakeRandomNext: () -> Unit,
    onSeekMs: (Long) -> Unit,
    onToggleShuffle: () -> Unit,
    onCycleRepeat: () -> Unit,
    onToggleFavorite: (String) -> Unit,
    onJumpToList: () -> Unit,
    onUpdateAppearance: ((AppearanceSettings) -> AppearanceSettings, Boolean) -> Unit,
    onSearchLyricsOnline: (String?, String?) -> Unit,
    onSaveLyrics: (String) -> Unit,
    onDeleteLyrics: () -> Unit,
    onUpdateTrackTag: (String, String, String) -> Unit,
    onPickTrackCover: () -> Unit,
    onUpdateTrackCoverUri: (String?) -> Unit,
    onStartMinutesSleep: (Int) -> Unit,
    onStartClockSleep: (Int, Int) -> Unit,
    onStartTracksSleep: (Int) -> Unit,
    onCancelSleep: () -> Unit,
    onSetSystemVolume: (Float) -> Unit,
    onToggleMute: () -> Unit,
    onRefreshSystemAudio: () -> Unit = {},
    onCloseApp: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val appearance = state.appearance
    val track = state.currentTrack
    val isFavorite = track != null && state.favoriteIds.contains(track.id)

    var visMenuOpen by remember { mutableStateOf(false) }
    var eqMenuOpen by remember { mutableStateOf(false) }
    var moreMenuOpen by remember { mutableStateOf(false) }
    var volumePopupOpen by remember { mutableStateOf(false) }
    var showSleepDialog by remember { mutableStateOf(false) }
    var editModalInitialTab by remember { mutableStateOf<Int?>(null) }
    var openLyricsEditorSeq by remember { mutableIntStateOf(0) }

    val cardShakeX = remember { Animatable(0f) }
    val pullDownY = remember { Animatable(0f) }
    var pullDownRaw by remember { mutableFloatStateOf(0f) }
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    val dismissThresholdPx = with(density) { 80.dp.toPx() }
    val maxPullPx = with(density) { 120.dp.toPx() }
    val allowCardSwipeDown = appearance.visualizerMode != VisualizerMode.LYRICS

    LaunchedEffect(state.diceShakeSeq) {
        if (state.diceShakeSeq > 0) {
            cardShakeX.animateTo(-10f, tween(55))
            cardShakeX.animateTo(10f, tween(65))
            cardShakeX.animateTo(-6f, tween(60))
            cardShakeX.animateTo(6f, tween(60))
            cardShakeX.animateTo(0f, tween(70))
        }
    }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 10.dp, vertical = 6.dp),
    ) {
        val isWide = maxWidth >= 640.dp
        val glassCorner = 20.dp

        Box(
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer {
                    translationX = cardShakeX.value
                    translationY = pullDownY.value
                }
                .then(
                    if (allowCardSwipeDown) {
                        Modifier.pointerInput(Unit) {
                            detectVerticalDragGestures(
                                onDragStart = { pullDownRaw = 0f },
                                onVerticalDrag = { _, dragAmount ->
                                    val next = (pullDownRaw + dragAmount).coerceAtLeast(0f)
                                    pullDownRaw = next
                                    if (next > 0f) {
                                        scope.launch {
                                            pullDownY.snapTo((next * 0.55f).coerceAtMost(maxPullPx))
                                        }
                                    }
                                },
                                onDragEnd = {
                                    val shouldJump = pullDownRaw >= dismissThresholdPx
                                    pullDownRaw = 0f
                                    if (shouldJump) {
                                        onJumpToList()
                                    }
                                    scope.launch { pullDownY.animateTo(0f, tween(220)) }
                                },
                                onDragCancel = {
                                    pullDownRaw = 0f
                                    scope.launch { pullDownY.animateTo(0f, tween(200)) }
                                },
                            )
                        }
                    } else Modifier
                )
                .tnhacGlassPanel(
                    shape = RoundedCornerShape(glassCorner),
                    alpha = appearance.cardOpacity,
                    glass3d = appearance.glass3dEnabled,
                    cornerRadius = glassCorner,
                )
                .padding(horizontal = 12.dp, vertical = 8.dp),
        ) {
            Column(
                verticalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxSize(),
            ) {
                // Subtle swipe-down handle pill (also clickable & draggable even in LYRICS mode)
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(14.dp)
                        .clickable { onJumpToList() }
                        .pointerInput(Unit) {
                            detectVerticalDragGestures(
                                onDragStart = { pullDownRaw = 0f },
                                onVerticalDrag = { _, dragAmount ->
                                    val next = (pullDownRaw + dragAmount).coerceAtLeast(0f)
                                    pullDownRaw = next
                                    scope.launch {
                                        pullDownY.snapTo((next * 0.55f).coerceAtMost(maxPullPx))
                                    }
                                },
                                onDragEnd = {
                                    val shouldJump = pullDownRaw >= dismissThresholdPx * 0.65f
                                    pullDownRaw = 0f
                                    if (shouldJump) onJumpToList()
                                    scope.launch { pullDownY.animateTo(0f, tween(220)) }
                                },
                                onDragCancel = {
                                    pullDownRaw = 0f
                                    scope.launch { pullDownY.animateTo(0f, tween(200)) }
                                },
                            )
                        },
                ) {
                    Box(
                        modifier = Modifier
                            .width(36.dp)
                            .height(3.5.dp)
                            .clip(RoundedCornerShape(2.dp))
                            .background(Color(0xFF94A3B8).copy(alpha = 0.45f))
                    )
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .size(32.dp)
                                .tnhacGlassSub(RoundedCornerShape(10.dp), appearance.glass3dEnabled)
                                .clickable { onShakeRandomNext() },
                        ) {
                            TTPodDiceIcon(
                                tint = palette.accent,
                                shakeSeq = state.diceShakeSeq,
                            )
                        }

                        Box {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                                modifier = Modifier
                                    .height(32.dp)
                                    .tnhacGlassSub(RoundedCornerShape(10.dp), appearance.glass3dEnabled)
                                    .then(
                                        if (visMenuOpen) {
                                            Modifier.border(1.dp, palette.accent, RoundedCornerShape(10.dp))
                                        } else Modifier
                                    )
                                    .clickable { visMenuOpen = true }
                                    .padding(horizontal = 9.dp),
                            ) {
                                Icon(
                                    imageVector = visualizerIcon(appearance.visualizerMode),
                                    contentDescription = null,
                                    tint = palette.accent,
                                    modifier = Modifier.size(15.dp),
                                )
                                Text(
                                    text = appearance.visualizerMode.label,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (visMenuOpen) palette.accent else palette.heading,
                                )
                                Icon(
                                    imageVector = Icons.Rounded.KeyboardArrowDown,
                                    contentDescription = null,
                                    tint = if (visMenuOpen) palette.accent else palette.muted,
                                    modifier = Modifier.size(14.dp),
                                )
                            }

                            DropdownMenu(
                                expanded = visMenuOpen,
                                onDismissRequest = { visMenuOpen = false },
                            ) {
                                VisualizerMode.entries.forEach { mode ->
                                    val selected = appearance.visualizerMode == mode
                                    DropdownMenuItem(
                                        text = {
                                            Text(
                                                text = mode.label,
                                                fontSize = 13.sp,
                                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                                                color = if (selected) palette.accent else Color(0xFF334155),
                                            )
                                        },
                                        leadingIcon = {
                                            Icon(
                                                imageVector = visualizerIcon(mode),
                                                contentDescription = null,
                                                tint = if (selected) palette.accent else Color(0xFF64748B),
                                                modifier = Modifier.size(16.dp),
                                            )
                                        },
                                        trailingIcon = {
                                            if (selected) {
                                                Icon(
                                                    imageVector = Icons.Rounded.Check,
                                                    contentDescription = null,
                                                    tint = palette.accent,
                                                    modifier = Modifier.size(16.dp),
                                                )
                                            }
                                        },
                                        onClick = {
                                            onUpdateAppearance({ it.copy(visualizerMode = mode) }, false)
                                            visMenuOpen = false
                                        },
                                    )
                                }
                            }
                        }
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        if (state.sleepTimer.active) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                modifier = Modifier
                                    .height(28.dp)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(Color(0xFFE0E7FF))
                                    .border(1.dp, Color(0xFFA5B4FC), RoundedCornerShape(8.dp))
                                    .clickable { showSleepDialog = true }
                                    .padding(horizontal = 7.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Bedtime,
                                    contentDescription = null,
                                    tint = Color(0xFF4F46E5),
                                    modifier = Modifier.size(13.dp),
                                )
                                Text(
                                    text = state.sleepTimer.remainingLabel,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    fontFamily = FontFamily.Monospace,
                                    color = Color(0xFF4338CA),
                                )
                            }
                        }

                        Box {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                modifier = Modifier
                                    .height(32.dp)
                                    .tnhacGlassSub(RoundedCornerShape(10.dp), appearance.glass3dEnabled)
                                    .then(
                                        if (eqMenuOpen) {
                                            Modifier.border(1.dp, palette.accent, RoundedCornerShape(10.dp))
                                        } else Modifier
                                    )
                                    .clickable { eqMenuOpen = true }
                                    .padding(horizontal = 8.dp),
                            ) {
                                Icon(
                                    imageVector = eqPresetIcon(appearance.eqPreset),
                                    contentDescription = null,
                                    tint = if (appearance.eqPreset == EqPreset.FLAT) palette.muted else palette.accent,
                                    modifier = Modifier.size(15.dp),
                                )
                                Text(
                                    text = appearance.eqPreset.label,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (eqMenuOpen) palette.accent else palette.heading,
                                )
                                Icon(
                                    imageVector = Icons.Rounded.KeyboardArrowDown,
                                    contentDescription = null,
                                    tint = if (eqMenuOpen) palette.accent else palette.muted,
                                    modifier = Modifier.size(14.dp),
                                )
                            }

                            DropdownMenu(
                                expanded = eqMenuOpen,
                                onDismissRequest = { eqMenuOpen = false },
                            ) {
                                EqPreset.entries.forEach { preset ->
                                    val selected = appearance.eqPreset == preset
                                    DropdownMenuItem(
                                        text = {
                                            Text(
                                                text = preset.label,
                                                fontSize = 13.sp,
                                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                                                color = if (selected) palette.accent else Color(0xFF334155),
                                            )
                                        },
                                        leadingIcon = {
                                            Icon(
                                                imageVector = eqPresetIcon(preset),
                                                contentDescription = null,
                                                tint = if (selected) palette.accent else Color(0xFF64748B),
                                                modifier = Modifier.size(16.dp),
                                            )
                                        },
                                        trailingIcon = {
                                            if (selected) {
                                                Icon(
                                                    imageVector = Icons.Rounded.Check,
                                                    contentDescription = null,
                                                    tint = palette.accent,
                                                    modifier = Modifier.size(16.dp),
                                                )
                                            }
                                        },
                                        onClick = {
                                            onUpdateAppearance({ it.copy(eqPreset = preset) }, false)
                                            eqMenuOpen = false
                                        },
                                    )
                                }
                            }
                        }

                        Box {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .size(32.dp)
                                    .tnhacGlassSub(RoundedCornerShape(10.dp), appearance.glass3dEnabled)
                                    .clickable { moreMenuOpen = true },
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.MoreVert,
                                    contentDescription = "Tùy chọn trình phát",
                                    tint = palette.heading,
                                    modifier = Modifier.size(17.dp),
                                )
                            }

                            DropdownMenu(
                                expanded = moreMenuOpen,
                                onDismissRequest = { moreMenuOpen = false },
                            ) {
                                DropdownMenuItem(
                                    text = { Text("Edit tag", fontSize = 13.sp) },
                                    leadingIcon = { Icon(Icons.Rounded.Edit, contentDescription = null, tint = palette.accent, modifier = Modifier.size(16.dp)) },
                                    enabled = track != null,
                                    onClick = {
                                        moreMenuOpen = false
                                        editModalInitialTab = 0
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text("Ảnh cover bài hát", fontSize = 13.sp) },
                                    leadingIcon = { Icon(Icons.Rounded.Image, contentDescription = null, tint = palette.accent, modifier = Modifier.size(16.dp)) },
                                    enabled = track != null,
                                    onClick = {
                                        moreMenuOpen = false
                                        editModalInitialTab = 1
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text("Tự tạo lời (offline)", fontSize = 13.sp) },
                                    leadingIcon = { Icon(Icons.Rounded.Subtitles, contentDescription = null, tint = Color(0xFF059669), modifier = Modifier.size(16.dp)) },
                                    enabled = track != null,
                                    onClick = {
                                        moreMenuOpen = false
                                        onUpdateAppearance({ it.copy(visualizerMode = VisualizerMode.LYRICS) }, false)
                                        openLyricsEditorSeq++
                                    },
                                )
                                HorizontalDivider(modifier = Modifier.padding(vertical = 2.dp))
                                DropdownMenuItem(
                                    text = {
                                        Row(
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            modifier = Modifier.fillMaxWidth(),
                                        ) {
                                            Text("Hẹn giờ ngủ", fontSize = 13.sp)
                                            if (state.sleepTimer.active) {
                                                Spacer(Modifier.width(8.dp))
                                                Text(
                                                    text = state.sleepTimer.remainingLabel,
                                                    fontSize = 11.sp,
                                                    color = Color(0xFF4F46E5),
                                                    fontWeight = FontWeight.Bold,
                                                )
                                            }
                                        }
                                    },
                                    leadingIcon = { Icon(Icons.Rounded.Bedtime, contentDescription = null, tint = Color(0xFF4F46E5), modifier = Modifier.size(16.dp)) },
                                    onClick = {
                                        moreMenuOpen = false
                                        showSleepDialog = true
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text("Đóng ứng dụng", fontSize = 13.sp, color = Color(0xFFE11D48)) },
                                    leadingIcon = { Icon(Icons.Rounded.PowerSettingsNew, contentDescription = null, tint = Color(0xFFE11D48), modifier = Modifier.size(16.dp)) },
                                    onClick = {
                                        moreMenuOpen = false
                                        onCloseApp()
                                    },
                                )
                            }
                        }
                    }
                }

                Spacer(Modifier.height(8.dp))

                if (isWide) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth(),
                    ) {
                        Box(
                            modifier = Modifier
                                .weight(1.05f)
                                .fillMaxHeight()
                                .tnhacGlassInner(RoundedCornerShape(18.dp), appearance.glass3dEnabled)
                        ) {
                            VisualizerStage(
                                track = track,
                                mode = appearance.visualizerMode,
                                barColorHex = appearance.barColorHex,
                                barOpacity = appearance.visualizerBarOpacity,
                                defaultCoverUri = appearance.defaultCoverUri,
                                defaultCoverOpacity = appearance.defaultCoverOpacity,
                                defaultCoverScale = appearance.defaultCoverScale,
                                defaultCoverOffsetX = appearance.defaultCoverOffsetX,
                                defaultCoverOffsetY = appearance.defaultCoverOffsetY,
                                isPlaying = state.isPlaying,
                                visualizerFrame = visualizerFrame,
                                lyrics = state.currentLyrics,
                                rawLyrics = state.currentRawLyrics,
                                activeLyricIndex = state.activeLyricIndex,
                                positionMs = state.positionMs,
                                durationMs = state.durationMs,
                                isSearchingLyrics = state.isSearchingLyrics,
                                lyricsSearchError = state.lyricsSearchError,
                                openLyricsEditorSeq = openLyricsEditorSeq,
                                onSeekToSec = { sec -> onSeekMs((sec * 1000.0).toLong()) },
                                onTogglePlayPause = onTogglePlayPause,
                                onSearchLyricsOnline = onSearchLyricsOnline,
                                onSaveLyrics = onSaveLyrics,
                                onDeleteLyrics = onDeleteLyrics,
                                onSwipeNext = onNext,
                                onSwipePrev = onPrev,
                                modifier = Modifier.fillMaxSize(),
                            )
                        }

                        Column(
                            verticalArrangement = Arrangement.Center,
                            modifier = Modifier.weight(1f),
                        ) {
                            PlayerControlsSection(
                                state = state,
                                track = track,
                                isFavorite = isFavorite,
                                volumePopupOpen = volumePopupOpen,
                                onToggleVolumePopup = {
                                    val opening = !volumePopupOpen
                                    if (opening) onRefreshSystemAudio()
                                    volumePopupOpen = opening
                                },
                                onDismissVolumePopup = { volumePopupOpen = false },
                                onSetSystemVolume = onSetSystemVolume,
                                onToggleMute = onToggleMute,
                                onSeekMs = onSeekMs,
                                onToggleShuffle = onToggleShuffle,
                                onCycleRepeat = onCycleRepeat,
                                onPrev = onPrev,
                                onTogglePlayPause = onTogglePlayPause,
                                onNext = onNext,
                                onToggleFavorite = { track?.id?.let(onToggleFavorite) },
                                onJumpToList = onJumpToList,
                            )
                        }
                    }
                } else {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth()
                            .tnhacGlassInner(RoundedCornerShape(18.dp), appearance.glass3dEnabled)
                    ) {
                        VisualizerStage(
                            track = track,
                            mode = appearance.visualizerMode,
                            barColorHex = appearance.barColorHex,
                            barOpacity = appearance.visualizerBarOpacity,
                            defaultCoverUri = appearance.defaultCoverUri,
                            defaultCoverOpacity = appearance.defaultCoverOpacity,
                            defaultCoverScale = appearance.defaultCoverScale,
                            defaultCoverOffsetX = appearance.defaultCoverOffsetX,
                            defaultCoverOffsetY = appearance.defaultCoverOffsetY,
                            isPlaying = state.isPlaying,
                            visualizerFrame = visualizerFrame,
                            lyrics = state.currentLyrics,
                            rawLyrics = state.currentRawLyrics,
                            activeLyricIndex = state.activeLyricIndex,
                            positionMs = state.positionMs,
                            durationMs = state.durationMs,
                            isSearchingLyrics = state.isSearchingLyrics,
                            lyricsSearchError = state.lyricsSearchError,
                            openLyricsEditorSeq = openLyricsEditorSeq,
                            onSeekToSec = { sec -> onSeekMs((sec * 1000.0).toLong()) },
                            onTogglePlayPause = onTogglePlayPause,
                            onSearchLyricsOnline = onSearchLyricsOnline,
                            onSaveLyrics = onSaveLyrics,
                            onDeleteLyrics = onDeleteLyrics,
                            onSwipeNext = onNext,
                            onSwipePrev = onPrev,
                            modifier = Modifier.fillMaxSize(),
                        )
                    }

                    Spacer(Modifier.height(10.dp))

                    PlayerControlsSection(
                        state = state,
                        track = track,
                        isFavorite = isFavorite,
                        volumePopupOpen = volumePopupOpen,
                        onToggleVolumePopup = {
                            val opening = !volumePopupOpen
                            if (opening) onRefreshSystemAudio()
                            volumePopupOpen = opening
                        },
                        onDismissVolumePopup = { volumePopupOpen = false },
                        onSetSystemVolume = onSetSystemVolume,
                        onToggleMute = onToggleMute,
                        onSeekMs = onSeekMs,
                        onToggleShuffle = onToggleShuffle,
                        onCycleRepeat = onCycleRepeat,
                        onPrev = onPrev,
                        onTogglePlayPause = onTogglePlayPause,
                        onNext = onNext,
                        onToggleFavorite = { track?.id?.let(onToggleFavorite) },
                        onJumpToList = onJumpToList,
                    )
                }
            }
        }
    }

    if (showSleepDialog) {
        SleepTimerDialogV168(
            sleepState = state.sleepTimer,
            onSelectMinutes = {
                onStartMinutesSleep(it)
                showSleepDialog = false
            },
            onSelectClock = { h, m ->
                onStartClockSleep(h, m)
                showSleepDialog = false
            },
            onSelectTracks = {
                onStartTracksSleep(it)
                showSleepDialog = false
            },
            onCancelTimer = {
                onCancelSleep()
                showSleepDialog = false
            },
            onDismiss = { showSleepDialog = false },
        )
    }

    val activeEditTab = editModalInitialTab
    if (activeEditTab != null && track != null) {
        TrackEditModalV168(
            track = track,
            initialTab = activeEditTab,
            onSaveTag = { title, artist, album ->
                onUpdateTrackTag(title, artist, album)
                editModalInitialTab = null
            },
            onPickCoverFile = {
                editModalInitialTab = null
                onPickTrackCover()
            },
            onApplyCoverUri = { uriOrNull ->
                onUpdateTrackCoverUri(uriOrNull)
                editModalInitialTab = null
            },
            onDismiss = { editModalInitialTab = null },
        )
    }
}

@Composable
private fun PlayerControlsSection(
    state: PlayerUiState,
    track: Track?,
    isFavorite: Boolean,
    volumePopupOpen: Boolean,
    onToggleVolumePopup: () -> Unit,
    onDismissVolumePopup: () -> Unit,
    onSetSystemVolume: (Float) -> Unit,
    onToggleMute: () -> Unit,
    onSeekMs: (Long) -> Unit,
    onToggleShuffle: () -> Unit,
    onCycleRepeat: () -> Unit,
    onPrev: () -> Unit,
    onTogglePlayPause: () -> Unit,
    onNext: () -> Unit,
    onToggleFavorite: () -> Unit,
    onJumpToList: () -> Unit,
) {
    val palette = LocalTnhacPalette.current
    val appearance = state.appearance
    val sysAudio = state.systemAudio

    Column(
        verticalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        HorizontalDivider(color = Color(0xFFE2E8F0).copy(alpha = 0.7f))

        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 2.dp),
        ) {
            Box(modifier = Modifier.width(34.dp), contentAlignment = Alignment.CenterStart) {
                var isDraggingVolume by remember { mutableStateOf(false) }
                var autoHideSeq by remember { mutableIntStateOf(0) }
                LaunchedEffect(volumePopupOpen, autoHideSeq, isDraggingVolume) {
                    if (volumePopupOpen && autoHideSeq > 0 && !isDraggingVolume) {
                        kotlinx.coroutines.delay(550L)
                        onDismissVolumePopup()
                    }
                }
                LaunchedEffect(volumePopupOpen) {
                    if (!volumePopupOpen) {
                        isDraggingVolume = false
                        autoHideSeq = 0
                    }
                }

                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(30.dp)
                        .clip(RoundedCornerShape(9.dp))
                        .background(
                            if (volumePopupOpen || sysAudio.isMuted) palette.accentSoftBg else Color.Transparent
                        )
                        .clickable { onToggleVolumePopup() },
                ) {
                    Icon(
                        imageVector = when {
                            sysAudio.isMuted || sysAudio.volumeFraction <= 0.01f -> Icons.Rounded.VolumeOff
                            sysAudio.isBluetooth -> Icons.Rounded.Bluetooth
                            else -> Icons.Rounded.VolumeUp
                        },
                        contentDescription = "Âm lượng",
                        tint = palette.accent,
                        modifier = Modifier.size(17.dp),
                    )
                }

                if (volumePopupOpen) {
                    val volDensity = LocalDensity.current
                    val popupYOffsetPx = with(volDensity) { (if (sysAudio.isBluetooth) -68 else -46).dp.roundToPx() }
                    val popupXOffsetPx = with(volDensity) { (-4).dp.roundToPx() }
                    val volumePercentText = "${(if (sysAudio.isMuted) 0 else (sysAudio.volumeFraction * 100).toInt())}%"
                    Popup(
                        alignment = Alignment.TopStart,
                        offset = IntOffset(popupXOffsetPx, popupYOffsetPx),
                        onDismissRequest = onDismissVolumePopup,
                        properties = PopupProperties(focusable = true, clippingEnabled = true),
                    ) {
                        Box(
                            modifier = Modifier
                                .width(if (sysAudio.isBluetooth) 210.dp else 184.dp)
                                .tnhacGlassPanel(
                                    shape = RoundedCornerShape(13.dp),
                                    alpha = appearance.cardOpacity.coerceAtLeast(0.88f),
                                    glass3d = appearance.glass3dEnabled,
                                    cornerRadius = 13.dp,
                                )
                                .border(1.dp, palette.accentBorder.copy(alpha = 0.72f), RoundedCornerShape(13.dp))
                                .padding(horizontal = 9.dp, vertical = 7.dp),
                        ) {
                            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                if (sysAudio.isBluetooth) {
                                    Row(
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                                            modifier = Modifier.weight(1f),
                                        ) {
                                            Icon(
                                                imageVector = Icons.Rounded.Bluetooth,
                                                contentDescription = null,
                                                tint = palette.accent,
                                                modifier = Modifier.size(12.dp),
                                            )
                                            Text(
                                                text = sysAudio.deviceName.ifBlank { "Thiết bị Bluetooth" },
                                                fontSize = 10.5.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = palette.heading,
                                                maxLines = 1,
                                                softWrap = false,
                                                overflow = TextOverflow.Clip,
                                                modifier = Modifier.basicMarquee(iterations = Int.MAX_VALUE),
                                            )
                                        }
                                        Spacer(Modifier.width(4.dp))
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(5.dp))
                                                .background(palette.accentSoftBg)
                                                .padding(horizontal = 4.dp, vertical = 0.5.dp),
                                        ) {
                                            Text(
                                                text = volumePercentText,
                                                fontSize = 9.5.sp,
                                                fontWeight = FontWeight.Bold,
                                                fontFamily = FontFamily.Monospace,
                                                color = palette.accentStrong,
                                                maxLines = 1,
                                                softWrap = false,
                                            )
                                        }
                                    }
                                }
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Box(
                                        contentAlignment = Alignment.Center,
                                        modifier = Modifier
                                            .size(22.dp)
                                            .clip(RoundedCornerShape(7.dp))
                                            .background(
                                                if (sysAudio.isMuted) palette.accentSoftBg else Color.Transparent
                                            )
                                            .clickable {
                                                onToggleMute()
                                                autoHideSeq += 1
                                            },
                                    ) {
                                        Icon(
                                            imageVector = when {
                                                sysAudio.isMuted || sysAudio.volumeFraction <= 0.01f -> Icons.Rounded.VolumeOff
                                                sysAudio.isBluetooth -> Icons.Rounded.Bluetooth
                                                else -> Icons.Rounded.VolumeUp
                                            },
                                            contentDescription = "Tắt/bật tiếng",
                                            tint = palette.accent,
                                            modifier = Modifier.size(14.dp),
                                        )
                                    }
                                    TnhacSleekSlider(
                                        value = if (sysAudio.isMuted) 0f else sysAudio.volumeFraction,
                                        valueRange = 0f..1f,
                                        onValueChange = onSetSystemVolume,
                                        onValueChangeStart = { isDraggingVolume = true },
                                        onValueChangeFinished = {
                                            isDraggingVolume = false
                                            autoHideSeq += 1
                                        },
                                        accentColor = palette.accent,
                                        modifier = Modifier.weight(1f),
                                    )
                                    if (!sysAudio.isBluetooth) {
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(5.dp))
                                                .background(palette.accentSoftBg)
                                                .padding(horizontal = 4.dp, vertical = 0.5.dp),
                                        ) {
                                            Text(
                                                text = volumePercentText,
                                                fontSize = 9.5.sp,
                                                fontWeight = FontWeight.Bold,
                                                fontFamily = FontFamily.Monospace,
                                                color = palette.accentStrong,
                                                maxLines = 1,
                                                softWrap = false,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (track != null) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .weight(1f)
                        .padding(horizontal = 4.dp),
                ) {
                    Text(
                        text = track.title,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                        color = palette.heading,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                        modifier = Modifier
                            .fillMaxWidth()
                            .basicMarquee(iterations = Int.MAX_VALUE),
                    )
                    val cleanArtist = formatCleanArtist(track.artist)
                    val showArtist = cleanArtist == "Nghệ sĩ chưa xác định" ||
                        !cleanArtist.equals(track.title.trim(), ignoreCase = true)
                    if (showArtist) {
                        Text(
                            text = cleanArtist,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Medium,
                            color = palette.subtitle,
                            textAlign = TextAlign.Center,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    val srcLabel = if (track.source == TrackSource.OFFLINE) "Em nặng" else "Backblaze B2"
                    Text(
                        text = "$srcLabel · ${formatFileSizeMb(track.fileSizeBytes)}",
                        fontSize = 11.sp,
                        color = palette.muted,
                        maxLines = 1,
                    )
                }
            } else {
                Text(
                    text = "Chưa có bài hát nào trong thư viện.",
                    fontSize = 13.sp,
                    color = palette.muted,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.weight(1f),
                )
            }

            Spacer(Modifier.width(38.dp))
        }

        Row(
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(
                text = formatDurationMs(state.positionMs),
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.SemiBold,
                color = palette.subtitle,
                textAlign = TextAlign.End,
                modifier = Modifier
                    .width(40.dp)
                    .padding(bottom = 3.dp),
            )
            MarioSeekbar(
                currentPositionMs = state.positionMs,
                durationMs = state.durationMs,
                isPlaying = state.isPlaying,
                hasTrack = track != null,
                seekbarStyle = appearance.seekbarStyle,
                onSeekMs = onSeekMs,
                modifier = Modifier.weight(1f),
            )
            Text(
                text = formatDurationMs(state.durationMs),
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.SemiBold,
                color = palette.subtitle,
                modifier = Modifier
                    .width(40.dp)
                    .padding(bottom = 3.dp),
            )
        }

        val isCatPaw = appearance.playButtonStyle == com.tnhac.player.model.PlayButtonStyle.CAT_PAW
        val stepSize = if (isCatPaw) 38.dp else 36.dp
        val playSize = if (isCatPaw) 50.dp else 46.dp

        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 2.dp),
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(32.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .then(
                            if (state.shuffleEnabled) {
                                Modifier
                                    .background(palette.accentSoftBg)
                                    .border(1.dp, palette.accentBorder.copy(alpha = 0.7f), RoundedCornerShape(12.dp))
                            } else Modifier
                        )
                        .clickable { onToggleShuffle() },
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Shuffle,
                        contentDescription = "Phát ngẫu nhiên",
                        tint = if (state.shuffleEnabled) palette.accent else palette.muted,
                        modifier = Modifier.size(17.dp),
                    )
                }

                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(32.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .then(
                            if (state.repeatMode != RepeatMode.OFF) {
                                Modifier
                                    .background(palette.accentSoftBg)
                                    .border(1.dp, palette.accentBorder.copy(alpha = 0.7f), RoundedCornerShape(12.dp))
                            } else Modifier
                        )
                        .clickable { onCycleRepeat() },
                ) {
                    Icon(
                        imageVector = if (state.repeatMode == RepeatMode.ONE) Icons.Rounded.RepeatOne else Icons.Rounded.Repeat,
                        contentDescription = state.repeatMode.label,
                        tint = if (state.repeatMode != RepeatMode.OFF) palette.accent else palette.muted,
                        modifier = Modifier.size(17.dp),
                    )
                }
            }

            Spacer(Modifier.weight(1f))

            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                TnhacStepButton(
                    style = appearance.playButtonStyle,
                    isNext = false,
                    sizeDp = stepSize,
                    onClick = onPrev,
                )

                TnhacPlayButton(
                    style = appearance.playButtonStyle,
                    isPlaying = state.isPlaying,
                    enabled = track != null,
                    sizeDp = playSize,
                    onClick = onTogglePlayPause,
                )

                TnhacStepButton(
                    style = appearance.playButtonStyle,
                    isNext = true,
                    sizeDp = stepSize,
                    onClick = onNext,
                )
            }

            Spacer(Modifier.weight(1f))

            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(32.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .then(
                            if (isFavorite) {
                                Modifier
                                    .background(Color(0xFFFFF1F2))
                                    .border(1.dp, Color(0xFFFECDD3), RoundedCornerShape(12.dp))
                            } else Modifier
                        )
                        .clickable(enabled = track != null) { onToggleFavorite() },
                ) {
                    Icon(
                        imageVector = if (isFavorite) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                        contentDescription = "Yêu thích",
                        tint = if (isFavorite) Color(0xFFF43F5E) else palette.muted,
                        modifier = Modifier.size(17.dp),
                    )
                }

                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(32.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .clickable { onJumpToList() },
                ) {
                    Icon(
                        imageVector = Icons.Rounded.QueueMusic,
                        contentDescription = "Danh sách đang phát",
                        tint = palette.muted,
                        modifier = Modifier.size(17.dp),
                    )
                }
            }
        }
    }
}

private fun visualizerIcon(mode: VisualizerMode): ImageVector = when (mode) {
    VisualizerMode.BARS -> Icons.Rounded.BarChart
    VisualizerMode.WAVE -> Icons.Rounded.GraphicEq
    VisualizerMode.DISC -> Icons.Rounded.Album
    VisualizerMode.COVER -> Icons.Rounded.Image
    VisualizerMode.LYRICS -> Icons.Rounded.Lyrics
}

private fun eqPresetIcon(preset: EqPreset): ImageVector = when (preset) {
    EqPreset.FLAT -> Icons.Rounded.Tune
    EqPreset.WARM_BASS -> Icons.Rounded.Speaker
    EqPreset.CRYSTAL -> Icons.Rounded.AutoAwesome
    EqPreset.ACOUSTIC -> Icons.Rounded.MusicNote
    EqPreset.VOCAL -> Icons.Rounded.Mic
}

@Composable
private fun SleepTimerDialogV168(
    sleepState: SleepTimerUiState,
    onSelectMinutes: (Int) -> Unit,
    onSelectClock: (Int, Int) -> Unit,
    onSelectTracks: (Int) -> Unit,
    onCancelTimer: () -> Unit,
    onDismiss: () -> Unit,
) {
    val palette = LocalTnhacPalette.current
    var modeTab by remember { mutableIntStateOf(if (sleepState.active && sleepState.remainingTracks == null) 1 else 0) }
    var trackCount by remember { mutableIntStateOf(sleepState.remainingTracks ?: 3) }

    val initCal = remember {
        Calendar.getInstance().apply { add(Calendar.MINUTE, 30) }
    }
    var targetHour by remember { mutableIntStateOf(initCal.get(Calendar.HOUR_OF_DAY)) }
    var targetMin by remember { mutableIntStateOf(initCal.get(Calendar.MINUTE)) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(Icons.Rounded.Bedtime, contentDescription = null, tint = Color(0xFF4F46E5), modifier = Modifier.size(20.dp))
                Text("Hẹn giờ tắt nhạc", fontWeight = FontWeight.Bold, fontSize = 16.sp)
            }
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (sleepState.active) {
                    Row(
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(Color(0xFFE0E7FF))
                            .border(1.dp, Color(0xFFA5B4FC), RoundedCornerShape(12.dp))
                            .padding(horizontal = 12.dp, vertical = 9.dp),
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = if (sleepState.remainingTracks != null) {
                                    "Còn ${sleepState.remainingTracks} bài hát"
                                } else {
                                    val tm = if (sleepState.isTomorrow) " (ngày mai)" else ""
                                    "Dừng lúc ${sleepState.targetTimeLabel}$tm"
                                },
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color(0xFF4338CA),
                            )
                            Text(
                                text = sleepState.remainingLabel,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.ExtraBold,
                                fontFamily = FontFamily.Monospace,
                                color = Color(0xFF312E81),
                            )
                        }
                        TextButton(onClick = onCancelTimer) {
                            Text("Tắt", fontWeight = FontWeight.Bold, color = Color(0xFFDC2626))
                        }
                    }
                }

                // 2 Tabs matching v1.68 SleepTimerModal
                Row(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(11.dp))
                        .background(Color(0xFFF1F5F9))
                        .padding(3.dp),
                ) {
                    listOf("Theo số bài", "Đến giờ").forEachIndexed { idx, label ->
                        val sel = modeTab == idx
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(8.dp))
                                .background(if (sel) Color.White else Color.Transparent)
                                .clickable { modeTab = idx }
                                .padding(vertical = 7.dp),
                        ) {
                            Text(
                                text = label,
                                fontSize = 12.sp,
                                fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                                color = if (sel) palette.accent else Color(0xFF64748B),
                            )
                        }
                    }
                }

                if (modeTab == 0) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        listOf(1, 2, 3, 5, 10).forEach { cnt ->
                            val sel = trackCount == cnt
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(9.dp))
                                    .background(if (sel) palette.chipActiveBg else Color(0xFFF1F5F9))
                                    .border(1.dp, if (sel) palette.accent else Color.Transparent, RoundedCornerShape(9.dp))
                                    .clickable { trackCount = cnt }
                                    .padding(vertical = 7.dp),
                            ) {
                                Text("$cnt", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = if (sel) palette.accent else Color(0xFF334155))
                            }
                        }
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        IconButton(
                            onClick = { trackCount = (trackCount - 1).coerceIn(1, 99) },
                            modifier = Modifier.size(36.dp).clip(RoundedCornerShape(9.dp)).background(Color(0xFFF1F5F9)),
                        ) {
                            Icon(Icons.Rounded.Remove, contentDescription = "Giảm")
                        }
                        Text(
                            text = "$trackCount bài",
                            fontSize = 16.sp,
                            fontWeight = FontWeight.ExtraBold,
                            fontFamily = FontFamily.Monospace,
                            modifier = Modifier.padding(horizontal = 20.dp),
                        )
                        IconButton(
                            onClick = { trackCount = (trackCount + 1).coerceIn(1, 99) },
                            modifier = Modifier.size(36.dp).clip(RoundedCornerShape(9.dp)).background(Color(0xFFF1F5F9)),
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = "Tăng")
                        }
                    }

                    Button(
                        onClick = { onSelectTracks(trackCount) },
                        colors = ButtonDefaults.buttonColors(containerColor = palette.accent),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Dừng sau $trackCount bài hát", fontWeight = FontWeight.Bold)
                    }
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        listOf(15, 30, 45, 60).forEach { mins ->
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(9.dp))
                                    .background(palette.accentSoftBg)
                                    .border(1.dp, palette.accentBorder, RoundedCornerShape(9.dp))
                                    .clickable { onSelectMinutes(mins) }
                                    .padding(vertical = 7.dp),
                            ) {
                                Text("+${mins}p", fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = palette.accent)
                            }
                        }
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            IconButton(onClick = { targetHour = (targetHour + 1) % 24 }, modifier = Modifier.size(30.dp)) {
                                Icon(Icons.Rounded.Add, contentDescription = null)
                            }
                            Text(String.format(Locale.US, "%02d", targetHour), fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, fontFamily = FontFamily.Monospace)
                            IconButton(onClick = { targetHour = (targetHour + 23) % 24 }, modifier = Modifier.size(30.dp)) {
                                Icon(Icons.Rounded.Remove, contentDescription = null)
                            }
                        }
                        Text(":", fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.padding(horizontal = 10.dp))
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            IconButton(onClick = { targetMin = (targetMin + 5) % 60 }, modifier = Modifier.size(30.dp)) {
                                Icon(Icons.Rounded.Add, contentDescription = null)
                            }
                            Text(String.format(Locale.US, "%02d", targetMin), fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, fontFamily = FontFamily.Monospace)
                            IconButton(onClick = { targetMin = (targetMin + 55) % 60 }, modifier = Modifier.size(30.dp)) {
                                Icon(Icons.Rounded.Remove, contentDescription = null)
                            }
                        }
                    }

                    val targetStr = String.format(Locale.US, "%02d:%02d", targetHour, targetMin)
                    Button(
                        onClick = { onSelectClock(targetHour, targetMin) },
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF4F46E5)),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(Icons.Rounded.Schedule, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Hẹn dừng lúc $targetStr", fontWeight = FontWeight.Bold)
                    }
                }
            }
        },
        confirmButton = {
            if (sleepState.active) {
                TextButton(onClick = onCancelTimer) {
                    Text("Tắt hẹn giờ", color = Color(0xFFDC2626), fontWeight = FontWeight.Bold)
                }
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Đóng") }
        },
    )
}

@Composable
private fun TrackEditModalV168(
    track: Track,
    initialTab: Int,
    onSaveTag: (String, String, String) -> Unit,
    onPickCoverFile: () -> Unit,
    onApplyCoverUri: (String?) -> Unit,
    onDismiss: () -> Unit,
) {
    val palette = LocalTnhacPalette.current
    var activeTab by remember(track.id, initialTab) { mutableIntStateOf(initialTab.coerceIn(0, 1)) }
    var titleDraft by remember(track.id) { mutableStateOf(track.title) }
    var artistDraft by remember(track.id) { mutableStateOf(track.artist) }
    var albumDraft by remember(track.id) { mutableStateOf(track.album) }
    var coverUrlDraft by remember(track.id) { mutableStateOf(track.coverUri ?: "") }
    val originalCover = remember(track.id) { track.coverUri }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Chỉnh sửa thông tin bài hát", fontWeight = FontWeight.Bold, fontSize = 15.5.sp)
                Row(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color(0xFFF1F5F9))
                        .padding(3.dp),
                ) {
                    listOf("Edit tag", "Ảnh cover bài hát").forEachIndexed { idx, label ->
                        val sel = activeTab == idx
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(8.dp))
                                .background(if (sel) Color.White else Color.Transparent)
                                .clickable { activeTab = idx }
                                .padding(vertical = 6.dp),
                        ) {
                            Text(
                                text = label,
                                fontSize = 12.sp,
                                fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                                color = if (sel) palette.accent else Color(0xFF64748B),
                            )
                        }
                    }
                }
            }
        },
        text = {
            if (activeTab == 0) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = titleDraft,
                        onValueChange = { titleDraft = it },
                        label = { Text("Tên bài hát") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = artistDraft,
                        onValueChange = { artistDraft = it },
                        label = { Text("Ca sĩ") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = albumDraft,
                        onValueChange = { albumDraft = it },
                        label = { Text("Album") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            } else {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    TrackCoverImage(
                        coverUri = coverUrlDraft.ifBlank { null },
                        contentDescription = track.title,
                        modifier = Modifier
                            .size(124.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .border(1.dp, Color(0xFFE2E8F0), RoundedCornerShape(14.dp)),
                    )
                    OutlinedTextField(
                        value = coverUrlDraft,
                        onValueChange = { coverUrlDraft = it },
                        label = { Text("Link ảnh cover (https://...)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(onClick = onPickCoverFile, modifier = Modifier.weight(1f)) {
                            Icon(Icons.Rounded.Image, contentDescription = null, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Chọn từ máy", fontSize = 11.sp)
                        }
                        OutlinedButton(
                            onClick = { coverUrlDraft = "" },
                            modifier = Modifier.weight(1f),
                        ) {
                            Icon(Icons.Rounded.DeleteOutline, contentDescription = null, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Xóa cover", fontSize = 11.sp)
                        }
                    }
                    if (coverUrlDraft != (originalCover ?: "")) {
                        TextButton(onClick = { coverUrlDraft = originalCover ?: "" }) {
                            Icon(Icons.Rounded.Undo, contentDescription = null, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Hoàn tác", fontSize = 11.5.sp)
                        }
                    }
                }
            }
        },
        confirmButton = {
            if (activeTab == 0) {
                Button(onClick = { onSaveTag(titleDraft, artistDraft, albumDraft) }) { Text("Lưu") }
            } else {
                Button(onClick = { onApplyCoverUri(coverUrlDraft.trim().takeIf { it.isNotEmpty() }) }) { Text("Áp dụng") }
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Đóng") }
        },
    )
}

fun formatDurationMs(ms: Long): String {
    val totalSec = (ms / 1000L).coerceAtLeast(0L)
    val min = totalSec / 60L
    val sec = totalSec % 60L
    return String.format(Locale.US, "%d:%02d", min, sec)
}

fun formatFileSizeMb(bytes: Long): String {
    if (bytes <= 0L) return "—"
    val mb = bytes / (1024.0 * 1024.0)
    return if (mb >= 100.0) {
        String.format(Locale.US, "%.0f MB", mb)
    } else {
        String.format(Locale.US, "%.1f MB", mb)
    }
}

fun formatCleanArtist(raw: String?): String {
    val trimmed = raw?.trim().orEmpty()
    if (trimmed.isEmpty()) return "Nghệ sĩ chưa xác định"
    val lower = trimmed.lowercase(Locale.ROOT)
    return if (lower in setOf("nhạc trên máy", "nghệ sĩ", "nghệ sĩ chưa rõ", "nghệ sĩ chưa xác định", "không rõ", "unknown", "unknown artist", "thư mục download", "tệp trên máy")) {
        "Nghệ sĩ chưa xác định"
    } else {
        trimmed
    }
}
