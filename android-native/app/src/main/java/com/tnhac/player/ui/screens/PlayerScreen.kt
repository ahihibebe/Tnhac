package com.tnhac.player.ui.screens

import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bedtime
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Lyrics
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Repeat
import androidx.compose.material.icons.rounded.RepeatOne
import androidx.compose.material.icons.rounded.Shuffle
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.SkipPrevious
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tnhac.player.model.RepeatMode
import com.tnhac.player.player.PlayerUiState
import com.tnhac.player.player.VisualizerFrame
import com.tnhac.player.ui.components.LyricsView
import com.tnhac.player.ui.components.VisualizerStage
import java.util.Locale

@Composable
fun PlayerScreen(
    state: PlayerUiState,
    visualizerFrame: VisualizerFrame,
    onTogglePlayPause: () -> Unit,
    onNext: () -> Unit,
    onPrev: () -> Unit,
    onSeekMs: (Long) -> Unit,
    onToggleShuffle: () -> Unit,
    onCycleRepeat: () -> Unit,
    onToggleFavorite: (String) -> Unit,
    onSaveLyrics: (String) -> Unit,
    onOpenSettings: () -> Unit,
    onStartMinutesSleep: (Int) -> Unit,
    onStartTracksSleep: (Int) -> Unit,
    onCancelSleep: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var showLyricsInPortrait by remember { mutableStateOf(false) }
    var showSleepDialog by remember { mutableStateOf(false) }
    var isScrubbing by remember { mutableStateOf(false) }
    var scrubFraction by remember { mutableFloatStateOf(0f) }

    val track = state.currentTrack
    val durationMs = state.durationMs.coerceAtLeast(1L)
    val liveFraction = (state.positionMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f)
    val sliderValue = if (isScrubbing) scrubFraction else liveFraction
    val displayedPosMs = if (isScrubbing) (scrubFraction * durationMs).toLong() else state.positionMs
    val isFavorite = track != null && state.favoriteIds.contains(track.id)

    BoxWithConstraints(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp, vertical = 8.dp),
    ) {
        val isWide = maxWidth >= 640.dp
        if (isWide) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(20.dp),
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxSize(),
            ) {
                Column(
                    verticalArrangement = Arrangement.SpaceBetween,
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                ) {
                    VisualizerStage(
                        track = track,
                        mode = state.appearance.visualizerMode,
                        barColorHex = state.appearance.barColorHex,
                        isPlaying = state.isPlaying,
                        visualizerFrame = visualizerFrame,
                        onSwipeNext = onNext,
                        onSwipePrev = onPrev,
                        modifier = Modifier
                            .weight(1f)
                            .widthIn(max = 360.dp),
                    )
                    Spacer(Modifier.height(10.dp))
                    PlayerTransportBlock(
                        state = state,
                        isFavorite = isFavorite,
                        sliderValue = sliderValue,
                        displayedPosMs = displayedPosMs,
                        durationMs = state.durationMs,
                        onSliderChange = {
                            isScrubbing = true
                            scrubFraction = it
                        },
                        onSliderFinished = {
                            onSeekMs((scrubFraction * durationMs).toLong())
                            isScrubbing = false
                        },
                        onTogglePlayPause = onTogglePlayPause,
                        onNext = onNext,
                        onPrev = onPrev,
                        onToggleShuffle = onToggleShuffle,
                        onCycleRepeat = onCycleRepeat,
                        onToggleFavorite = { track?.id?.let(onToggleFavorite) },
                        onOpenSleep = { showSleepDialog = true },
                        onOpenSettings = onOpenSettings,
                    )
                }

                LyricsView(
                    lyrics = state.currentLyrics,
                    rawLyrics = state.currentRawLyrics,
                    activeIndex = state.activeLyricIndex,
                    onSeekToSec = { sec -> onSeekMs((sec * 1000.0).toLong()) },
                    onSaveLyrics = onSaveLyrics,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                )
            }
        } else {
            Column(
                verticalArrangement = Arrangement.SpaceBetween,
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.fillMaxSize(),
            ) {
                // Mode switch pill between Visualizer / Lyrics
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    FilterChip(
                        selected = !showLyricsInPortrait,
                        onClick = { showLyricsInPortrait = false },
                        label = { Text(state.appearance.visualizerMode.label, fontSize = 12.sp) },
                        leadingIcon = {
                            Icon(Icons.Rounded.GraphicEq, contentDescription = null, modifier = Modifier.size(16.dp))
                        },
                    )
                    FilterChip(
                        selected = showLyricsInPortrait,
                        onClick = { showLyricsInPortrait = true },
                        label = { Text("Lời bài hát", fontSize = 12.sp) },
                        leadingIcon = {
                            Icon(Icons.Rounded.Lyrics, contentDescription = null, modifier = Modifier.size(16.dp))
                        },
                    )
                    Spacer(Modifier.weight(1f))
                    if (track != null) {
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = MaterialTheme.colorScheme.primaryContainer,
                        ) {
                            Text(
                                text = track.qualityBadge().ifBlank { track.format },
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                            )
                        }
                    }
                }

                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(vertical = 8.dp),
                ) {
                    if (showLyricsInPortrait) {
                        LyricsView(
                            lyrics = state.currentLyrics,
                            rawLyrics = state.currentRawLyrics,
                            activeIndex = state.activeLyricIndex,
                            onSeekToSec = { sec -> onSeekMs((sec * 1000.0).toLong()) },
                            onSaveLyrics = onSaveLyrics,
                        )
                    } else {
                        VisualizerStage(
                            track = track,
                            mode = state.appearance.visualizerMode,
                            barColorHex = state.appearance.barColorHex,
                            isPlaying = state.isPlaying,
                            visualizerFrame = visualizerFrame,
                            onSwipeNext = onNext,
                            onSwipePrev = onPrev,
                            modifier = Modifier.widthIn(max = 350.dp),
                        )
                    }
                }

                PlayerTransportBlock(
                    state = state,
                    isFavorite = isFavorite,
                    sliderValue = sliderValue,
                    displayedPosMs = displayedPosMs,
                    durationMs = state.durationMs,
                    onSliderChange = {
                        isScrubbing = true
                        scrubFraction = it
                    },
                    onSliderFinished = {
                        onSeekMs((scrubFraction * durationMs).toLong())
                        isScrubbing = false
                    },
                    onTogglePlayPause = onTogglePlayPause,
                    onNext = onNext,
                    onPrev = onPrev,
                    onToggleShuffle = onToggleShuffle,
                    onCycleRepeat = onCycleRepeat,
                    onToggleFavorite = { track?.id?.let(onToggleFavorite) },
                    onOpenSleep = { showSleepDialog = true },
                    onOpenSettings = onOpenSettings,
                )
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
}

@Composable
private fun PlayerTransportBlock(
    state: PlayerUiState,
    isFavorite: Boolean,
    sliderValue: Float,
    displayedPosMs: Long,
    durationMs: Long,
    onSliderChange: (Float) -> Unit,
    onSliderFinished: () -> Unit,
    onTogglePlayPause: () -> Unit,
    onNext: () -> Unit,
    onPrev: () -> Unit,
    onToggleShuffle: () -> Unit,
    onCycleRepeat: () -> Unit,
    onToggleFavorite: () -> Unit,
    onOpenSleep: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    val track = state.currentTrack
    val cardAlpha = state.appearance.cardOpacity.coerceIn(0.45f, 0.98f)

    Surface(
        shape = RoundedCornerShape(24.dp),
        color = Color.White.copy(alpha = cardAlpha),
        tonalElevation = 2.dp,
        shadowElevation = 2.dp,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = track?.title ?: "Chưa chọn bài hát",
                        style = MaterialTheme.typography.titleMedium,
                        color = Color(0xFF0F172A),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = track?.artist ?: "Mở thư viện để chọn bài hát",
                        fontSize = 13.sp,
                        color = Color(0xFF64748B),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                IconButton(onClick = onToggleFavorite, enabled = track != null) {
                    Icon(
                        imageVector = if (isFavorite) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                        contentDescription = "Yêu thích",
                        tint = if (isFavorite) Color(0xFFF43F5E) else Color(0xFF64748B),
                    )
                }
                IconButton(onClick = onOpenSleep) {
                    Icon(
                        imageVector = Icons.Rounded.Bedtime,
                        contentDescription = "Hẹn giờ tắt",
                        tint = if (state.sleepTimer.active) MaterialTheme.colorScheme.primary else Color(0xFF64748B),
                    )
                }
                IconButton(onClick = onOpenSettings) {
                    Icon(
                        imageVector = Icons.Rounded.Tune,
                        contentDescription = "Giao diện & EQ",
                        tint = Color(0xFF475569),
                    )
                }
            }

            if (state.sleepTimer.active) {
                Text(
                    text = "Hẹn giờ tắt sau ${state.sleepTimer.remainingLabel}",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.primary,
                )
            }

            Slider(
                value = sliderValue,
                onValueChange = onSliderChange,
                onValueChangeFinished = onSliderFinished,
                colors = SliderDefaults.colors(
                    thumbColor = MaterialTheme.colorScheme.primary,
                    activeTrackColor = MaterialTheme.colorScheme.primary,
                    inactiveTrackColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.2f),
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(28.dp),
            )

            Row(
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = formatDurationMs(displayedPosMs),
                    fontSize = 11.sp,
                    color = Color(0xFF64748B),
                )
                Text(
                    text = formatDurationMs(durationMs),
                    fontSize = 11.sp,
                    color = Color(0xFF64748B),
                )
            }

            Spacer(Modifier.height(4.dp))

            Row(
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth(),
            ) {
                IconButton(onClick = onToggleShuffle) {
                    Icon(
                        imageVector = Icons.Rounded.Shuffle,
                        contentDescription = "Phát ngẫu nhiên",
                        tint = if (state.shuffleEnabled) MaterialTheme.colorScheme.primary else Color(0xFF64748B),
                    )
                }

                IconButton(
                    onClick = onPrev,
                    modifier = Modifier.size(46.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.SkipPrevious,
                        contentDescription = "Bài trước",
                        tint = Color(0xFF0F172A),
                        modifier = Modifier.size(32.dp),
                    )
                }

                FilledIconButton(
                    onClick = onTogglePlayPause,
                    colors = IconButtonDefaults.filledIconButtonColors(
                        containerColor = MaterialTheme.colorScheme.primary,
                        contentColor = Color.White,
                    ),
                    modifier = Modifier.size(58.dp),
                ) {
                    Icon(
                        imageVector = if (state.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                        contentDescription = if (state.isPlaying) "Tạm dừng" else "Phát",
                        modifier = Modifier.size(32.dp),
                    )
                }

                IconButton(
                    onClick = onNext,
                    modifier = Modifier.size(46.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.SkipNext,
                        contentDescription = "Bài tiếp",
                        tint = Color(0xFF0F172A),
                        modifier = Modifier.size(32.dp),
                    )
                }

                IconButton(onClick = onCycleRepeat) {
                    val icon = if (state.repeatMode == RepeatMode.ONE) {
                        Icons.Rounded.RepeatOne
                    } else {
                        Icons.Rounded.Repeat
                    }
                    val tint = if (state.repeatMode == RepeatMode.OFF) {
                        Color(0xFF94A3B8)
                    } else {
                        MaterialTheme.colorScheme.primary
                    }
                    Icon(
                        imageVector = icon,
                        contentDescription = state.repeatMode.label,
                        tint = tint,
                    )
                }
            }
        }
    }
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
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Hẹn giờ tắt nhạc") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (active) {
                    Text(
                        text = "Đang bật: còn $currentLabel",
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                Text("Theo thời gian:", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(10, 20, 30, 60).forEach { min ->
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .background(MaterialTheme.colorScheme.primaryContainer)
                                .clickable { onSelectMinutes(min) }
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                        ) {
                            Text("${min}p", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
                Spacer(Modifier.height(4.dp))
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
                            Text("$cnt bài", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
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
        }
    )
}

fun formatDurationMs(ms: Long): String {
    val totalSec = (ms / 1000L).coerceAtLeast(0L)
    val min = totalSec / 60L
    val sec = totalSec % 60L
    return String.format(Locale.US, "%d:%02d", min, sec)
}
