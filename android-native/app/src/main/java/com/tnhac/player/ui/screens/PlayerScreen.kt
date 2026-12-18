package com.tnhac.player.ui.screens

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
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Album
import androidx.compose.material.icons.rounded.BarChart
import androidx.compose.material.icons.rounded.Bedtime
import androidx.compose.material.icons.rounded.Bluetooth
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Equalizer
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Lyrics
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.PowerSettingsNew
import androidx.compose.material.icons.rounded.QueueMusic
import androidx.compose.material.icons.rounded.Repeat
import androidx.compose.material.icons.rounded.RepeatOne
import androidx.compose.material.icons.rounded.Shuffle
import androidx.compose.material.icons.rounded.Subtitles
import androidx.compose.material.icons.rounded.VolumeOff
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Popup
import com.tnhac.player.model.AppearanceSettings
import com.tnhac.player.model.EqPreset
import com.tnhac.player.model.RepeatMode
import com.tnhac.player.model.Track
import com.tnhac.player.model.TrackSource
import com.tnhac.player.model.VisualizerMode
import com.tnhac.player.player.PlayerUiState
import com.tnhac.player.player.VisualizerFrame
import com.tnhac.player.ui.components.MarioSeekbar
import com.tnhac.player.ui.components.TTPodDiceIcon
import com.tnhac.player.ui.components.TnhacPlayButton
import com.tnhac.player.ui.components.TnhacStepButton
import com.tnhac.player.ui.components.TrackCoverImage
import com.tnhac.player.ui.components.VisualizerStage
import com.tnhac.player.ui.theme.LocalTnhacPalette
import com.tnhac.player.ui.theme.tnhacGlassInner
import com.tnhac.player.ui.theme.tnhacGlassPanel
import com.tnhac.player.ui.theme.tnhacGlassSub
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
    onSaveLyrics: (String) -> Unit,
    onDeleteLyrics: () -> Unit,
    onUpdateTrackTag: (String, String, String) -> Unit,
    onPickTrackCover: () -> Unit,
    onClearTrackCover: () -> Unit,
    onStartMinutesSleep: (Int) -> Unit,
    onStartTracksSleep: (Int) -> Unit,
    onCancelSleep: () -> Unit,
    onSetSystemVolume: (Float) -> Unit,
    onToggleMute: () -> Unit,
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
    var showTagDialog by remember { mutableStateOf(false) }
    var showCoverDialog by remember { mutableStateOf(false) }
    var openLyricsEditorSeq by remember { mutableIntStateOf(0) }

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
                .tnhacGlassPanel(
                    shape = RoundedCornerShape(glassCorner),
                    alpha = appearance.cardOpacity,
                    glass3d = appearance.glass3dEnabled,
                    cornerRadius = glassCorner,
                )
                .padding(horizontal = 12.dp, vertical = 10.dp),
        ) {
            Column(
                verticalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxSize(),
            ) {
                // Single-Row Player Toolbar
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    // Left group: Dice Shake + Visualizer Mode Selector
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

                    // Right group: Active Sleep Badge + 5-Band EQ Selector + 3-Dot More Menu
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
                                    imageVector = Icons.Rounded.Equalizer,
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
                                                imageVector = Icons.Rounded.Equalizer,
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
                                        showTagDialog = true
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text("Ảnh cover bài hát", fontSize = 13.sp) },
                                    leadingIcon = { Icon(Icons.Rounded.Image, contentDescription = null, tint = palette.accent, modifier = Modifier.size(16.dp)) },
                                    enabled = track != null,
                                    onClick = {
                                        moreMenuOpen = false
                                        showCoverDialog = true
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

                // Stage Area (adapts smoothly to portrait and landscape)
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
                                isPlaying = state.isPlaying,
                                visualizerFrame = visualizerFrame,
                                lyrics = state.currentLyrics,
                                rawLyrics = state.currentRawLyrics,
                                activeLyricIndex = state.activeLyricIndex,
                                openLyricsEditorSeq = openLyricsEditorSeq,
                                onSeekToSec = { sec -> onSeekMs((sec * 1000.0).toLong()) },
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
                                onToggleVolumePopup = { volumePopupOpen = !volumePopupOpen },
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
                            isPlaying = state.isPlaying,
                            visualizerFrame = visualizerFrame,
                            lyrics = state.currentLyrics,
                            rawLyrics = state.currentRawLyrics,
                            activeLyricIndex = state.activeLyricIndex,
                            openLyricsEditorSeq = openLyricsEditorSeq,
                            onSeekToSec = { sec -> onSeekMs((sec * 1000.0).toLong()) },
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
                        onToggleVolumePopup = { volumePopupOpen = !volumePopupOpen },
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
        SleepTimerDialog(
            active = state.sleepTimer.active,
            currentLabel = state.sleepTimer.remainingLabel,
            onSelectMinutes = {
                onStartMinutesSleep(it)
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

    if (showTagDialog && track != null) {
        EditTrackTagDialog(
            track = track,
            onSave = { title, artist, album ->
                onUpdateTrackTag(title, artist, album)
                showTagDialog = false
            },
            onDismiss = { showTagDialog = false },
        )
    }

    if (showCoverDialog && track != null) {
        EditTrackCoverDialog(
            track = track,
            onPickCover = {
                showCoverDialog = false
                onPickTrackCover()
            },
            onResetCover = {
                onClearTrackCover()
                showCoverDialog = false
            },
            onDismiss = { showCoverDialog = false },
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

        // 3-column Track Info Row: Volume on Left + Centered Title/Artist/Size + Balancing Spacer
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 2.dp),
        ) {
            Box(modifier = Modifier.width(38.dp), contentAlignment = Alignment.CenterStart) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(34.dp)
                        .clip(RoundedCornerShape(10.dp))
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
                        modifier = Modifier.size(18.dp),
                    )
                }

                if (volumePopupOpen) {
                    Popup(
                        alignment = Alignment.TopStart,
                        offset = IntOffset(0, -195),
                        onDismissRequest = onDismissVolumePopup,
                    ) {
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = Color.White.copy(alpha = 0.96f),
                            shadowElevation = 8.dp,
                            modifier = Modifier
                                .border(1.dp, Color.White, RoundedCornerShape(14.dp))
                                .padding(horizontal = 12.dp, vertical = 10.dp)
                                .width(205.dp),
                        ) {
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Row(
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Text(
                                        text = if (sysAudio.isBluetooth) {
                                            sysAudio.deviceName.ifBlank { "Bluetooth" }
                                        } else {
                                            "Âm lượng máy"
                                        },
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = if (sysAudio.isBluetooth) palette.accent else Color(0xFF475569),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Text(
                                        text = "${(if (sysAudio.isMuted) 0 else (sysAudio.volumeFraction * 100).toInt())}%",
                                        fontSize = 11.sp,
                                        fontFamily = FontFamily.Monospace,
                                        color = Color(0xFF64748B),
                                    )
                                }
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    IconButton(onClick = onToggleMute, modifier = Modifier.size(26.dp)) {
                                        Icon(
                                            imageVector = when {
                                                sysAudio.isMuted || sysAudio.volumeFraction <= 0.01f -> Icons.Rounded.VolumeOff
                                                sysAudio.isBluetooth -> Icons.Rounded.Bluetooth
                                                else -> Icons.Rounded.VolumeUp
                                            },
                                            contentDescription = "Tắt/bật tiếng",
                                            tint = palette.accent,
                                            modifier = Modifier.size(16.dp),
                                        )
                                    }
                                    Slider(
                                        value = if (sysAudio.isMuted) 0f else sysAudio.volumeFraction,
                                        onValueChange = onSetSystemVolume,
                                        colors = SliderDefaults.colors(
                                            thumbColor = palette.accent,
                                            activeTrackColor = palette.accent,
                                        ),
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(24.dp),
                                    )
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
                    Text(
                        text = formatCleanArtist(track.artist),
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.Medium,
                        color = palette.subtitle,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    val srcLabel = if (track.source == TrackSource.OFFLINE) "Em nặng" else "Máy chủ"
                    Text(
                        text = "$srcLabel · ${formatFileSizeMb(track.fileSizeBytes)}",
                        fontSize = 11.sp,
                        color = palette.muted,
                        fontFamily = FontFamily.Monospace,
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

        // Mario / Cat-Yarn Seekbar Row ABOVE Transport Controls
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

        // Single-Row 7 Transport Controls: Shuffle | Repeat | Prev | Play | Next | Favorite | Queue
        Row(
            horizontalArrangement = Arrangement.SpaceEvenly,
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(34.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .then(
                        if (state.shuffleEnabled) {
                            Modifier
                                .background(palette.accentSoftBg)
                                .border(1.dp, palette.accentBorder.copy(alpha = 0.6f), RoundedCornerShape(10.dp))
                        } else Modifier
                    )
                    .clickable { onToggleShuffle() },
            ) {
                Icon(
                    imageVector = Icons.Rounded.Shuffle,
                    contentDescription = "Phát ngẫu nhiên",
                    tint = if (state.shuffleEnabled) palette.accent else palette.muted,
                    modifier = Modifier.size(18.dp),
                )
            }

            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(34.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .then(
                        if (state.repeatMode != RepeatMode.OFF) {
                            Modifier
                                .background(palette.accentSoftBg)
                                .border(1.dp, palette.accentBorder.copy(alpha = 0.6f), RoundedCornerShape(10.dp))
                        } else Modifier
                    )
                    .clickable { onCycleRepeat() },
            ) {
                Icon(
                    imageVector = if (state.repeatMode == RepeatMode.ONE) Icons.Rounded.RepeatOne else Icons.Rounded.Repeat,
                    contentDescription = state.repeatMode.label,
                    tint = if (state.repeatMode != RepeatMode.OFF) palette.accent else palette.muted,
                    modifier = Modifier.size(18.dp),
                )
            }

            TnhacStepButton(
                style = appearance.playButtonStyle,
                isNext = false,
                sizeDp = 38.dp,
                onClick = onPrev,
            )

            TnhacPlayButton(
                style = appearance.playButtonStyle,
                isPlaying = state.isPlaying,
                enabled = track != null,
                sizeDp = 52.dp,
                onClick = onTogglePlayPause,
            )

            TnhacStepButton(
                style = appearance.playButtonStyle,
                isNext = true,
                sizeDp = 38.dp,
                onClick = onNext,
            )

            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(34.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .then(
                        if (isFavorite) {
                            Modifier.background(Color(0xFFFFF1F2))
                        } else Modifier
                    )
                    .clickable(enabled = track != null) { onToggleFavorite() },
            ) {
                Icon(
                    imageVector = if (isFavorite) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                    contentDescription = "Yêu thích",
                    tint = if (isFavorite) Color(0xFFF43F5E) else palette.muted,
                    modifier = Modifier.size(18.dp),
                )
            }

            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(34.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .clickable { onJumpToList() },
            ) {
                Icon(
                    imageVector = Icons.Rounded.QueueMusic,
                    contentDescription = "Danh sách đang phát",
                    tint = palette.muted,
                    modifier = Modifier.size(18.dp),
                )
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

@Composable
private fun SleepTimerDialog(
    active: Boolean,
    currentLabel: String,
    onSelectMinutes: (Int) -> Unit,
    onSelectTracks: (Int) -> Unit,
    onCancelTimer: () -> Unit,
    onDismiss: () -> Unit,
) {
    val palette = LocalTnhacPalette.current
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Hẹn giờ ngủ", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (active) {
                    Text(
                        text = "Đang bật: còn $currentLabel",
                        color = palette.accent,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                Text("Theo thời gian:", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(10, 20, 30, 60).forEach { min ->
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .background(palette.accentSoftBg)
                                .border(1.dp, palette.accentBorder, RoundedCornerShape(10.dp))
                                .clickable { onSelectMinutes(min) }
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                        ) {
                            Text("${min}p", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.accentStrong)
                        }
                    }
                }
                Text("Theo số bài hát:", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(1, 3, 5, 10).forEach { cnt ->
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .background(Color(0xFFF1F5F9))
                                .clickable { onSelectTracks(cnt) }
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                        ) {
                            Text("$cnt bài", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        },
        confirmButton = {
            if (active) {
                Button(onClick = onCancelTimer) { Text("Hủy hẹn giờ") }
            } else {
                TextButton(onClick = onDismiss) { Text("Đóng") }
            }
        },
        dismissButton = {
            if (active) {
                OutlinedButton(onClick = onDismiss) { Text("Đóng") }
            }
        },
    )
}

@Composable
private fun EditTrackTagDialog(
    track: Track,
    onSave: (String, String, String) -> Unit,
    onDismiss: () -> Unit,
) {
    var titleDraft by remember(track.id) { mutableStateOf(track.title) }
    var artistDraft by remember(track.id) { mutableStateOf(track.artist) }
    var albumDraft by remember(track.id) { mutableStateOf(track.album) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Edit tag bài hát", fontWeight = FontWeight.Bold) },
        text = {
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
        },
        confirmButton = {
            Button(onClick = { onSave(titleDraft, artistDraft, albumDraft) }) { Text("Lưu") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Hủy") }
        },
    )
}

@Composable
private fun EditTrackCoverDialog(
    track: Track,
    onPickCover: () -> Unit,
    onResetCover: () -> Unit,
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Ảnh cover bài hát", fontWeight = FontWeight.Bold) },
        text = {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                TrackCoverImage(
                    coverUri = track.coverUri,
                    contentDescription = track.title,
                    modifier = Modifier
                        .size(140.dp)
                        .clip(RoundedCornerShape(16.dp)),
                )
                Text(
                    text = track.title,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    textAlign = TextAlign.Center,
                )
            }
        },
        confirmButton = {
            Button(onClick = onPickCover) { Text("Chọn ảnh từ máy") }
        },
        dismissButton = {
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                TextButton(onClick = onResetCover) { Text("Mặc định") }
                TextButton(onClick = onDismiss) { Text("Đóng") }
            }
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
