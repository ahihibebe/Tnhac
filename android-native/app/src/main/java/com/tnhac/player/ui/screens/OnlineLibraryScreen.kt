package com.tnhac.player.ui.screens

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Cloud
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.PhoneAndroid
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.QueueMusic
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.ui.window.Dialog
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tnhac.player.model.FormatFilter
import com.tnhac.player.model.Track
import com.tnhac.player.model.TrackSource
import com.tnhac.player.player.LibrarySourceFilter
import com.tnhac.player.player.PlayerUiState
import com.tnhac.player.ui.components.LocalTapEffects
import com.tnhac.player.ui.components.MiniPlayerWaveform
import com.tnhac.player.ui.components.TnhacSongRowContainer
import com.tnhac.player.ui.components.TrackCoverImage
import com.tnhac.player.ui.components.rememberSpringPressScale
import com.tnhac.player.ui.theme.LocalTnhacPalette
import com.tnhac.player.ui.theme.tnhacGlassPanel
import com.tnhac.player.ui.theme.tnhacGlassSub
import java.util.Locale

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun OnlineLibraryScreen(
    state: PlayerUiState,
    onSelectSourceFilter: (LibrarySourceFilter) -> Unit,
    onSearchChange: (String) -> Unit,
    onSelectFormatFilter: (FormatFilter) -> Unit,
    onScanOffline: () -> Unit,
    onClearOffline: () -> Unit,
    onRefreshOnline: () -> Unit,
    onPlayTrack: (Track, List<Track>) -> Unit,
    onToggleFavorite: (String) -> Unit,
    onDeleteTrack: (Track) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val tapEffects = LocalTapEffects.current
    val appearance = state.appearance
    val allTracksCount = state.onlineTracks.size + state.offlineTracks.size
    var menuTrack by remember { mutableStateOf<Track?>(null) }
    var pendingDeleteTrack by remember { mutableStateOf<Track?>(null) }

    val rawPool = remember(state.librarySourceFilter, state.onlineTracks, state.offlineTracks) {
        when (state.librarySourceFilter) {
            LibrarySourceFilter.ALL -> state.onlineTracks + state.offlineTracks
            LibrarySourceFilter.ONLINE -> state.onlineTracks
            LibrarySourceFilter.OFFLINE -> state.offlineTracks
        }
    }

    val filteredTracks = remember(rawPool, state.searchQuery, state.onlineFormatFilter, state.favoriteIds) {
        val q = state.searchQuery.trim().lowercase()
        rawPool.filter { track ->
            val matchQuery = q.isEmpty() ||
                track.title.lowercase().contains(q) ||
                track.artist.lowercase().contains(q) ||
                track.album.lowercase().contains(q) ||
                track.fileName.lowercase().contains(q)
            matchQuery && track.matchesFilter(state.onlineFormatFilter, state.favoriteIds)
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 10.dp, vertical = 6.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .tnhacGlassPanel(
                    shape = RoundedCornerShape(20.dp),
                    alpha = appearance.cardOpacity,
                    glass3d = appearance.glass3dEnabled,
                    cornerRadius = 20.dp,
                ),
        ) {
            // Header + Source Switcher + Search + Format Filter Chips
            Column(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 12.dp),
            ) {
                Row(
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Kho nhạc cá nhân",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Bold,
                            color = palette.heading,
                        )
                        Text(
                            text = "Nhạc Online: ${state.onlineTracks.size} bài · Nhạc Offline: ${state.offlineTracks.size} bài",
                            fontSize = 11.sp,
                            color = palette.muted,
                        )
                    }

                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .size(34.dp)
                            .tnhacGlassSub(RoundedCornerShape(10.dp), appearance.glass3dEnabled)
                            .clickable(enabled = !state.isLoadingOnline) { onRefreshOnline() },
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Refresh,
                            contentDescription = "Làm mới Nhạc Online",
                            tint = palette.accent,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }

                // Segmented Source Tabs: Tất cả | Online | Offline
                Row(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .tnhacGlassSub(RoundedCornerShape(12.dp), appearance.glass3dEnabled)
                        .padding(4.dp),
                ) {
                    SourcePill(
                        selected = state.librarySourceFilter == LibrarySourceFilter.ALL,
                        label = "Tất cả ($allTracksCount)",
                        icon = null,
                        onClick = { onSelectSourceFilter(LibrarySourceFilter.ALL) },
                        modifier = Modifier.weight(1f),
                    )
                    SourcePill(
                        selected = state.librarySourceFilter == LibrarySourceFilter.ONLINE,
                        label = "Online (${state.onlineTracks.size})",
                        icon = Icons.Rounded.Cloud,
                        onClick = { onSelectSourceFilter(LibrarySourceFilter.ONLINE) },
                        modifier = Modifier.weight(1f),
                    )
                    SourcePill(
                        selected = state.librarySourceFilter == LibrarySourceFilter.OFFLINE,
                        label = "Offline (${state.offlineTracks.size})",
                        icon = Icons.Rounded.PhoneAndroid,
                        onClick = { onSelectSourceFilter(LibrarySourceFilter.OFFLINE) },
                        modifier = Modifier.weight(1f),
                    )
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(38.dp)
                        .clip(RoundedCornerShape(11.dp))
                        .background(Color.White.copy(alpha = 0.86f))
                        .border(1.dp, Color(0xFFE2E8F0), RoundedCornerShape(11.dp))
                        .padding(horizontal = 10.dp),
                ) {
                    Icon(Icons.Rounded.Search, contentDescription = null, tint = palette.accent, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(7.dp))
                    Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                        if (state.searchQuery.isEmpty()) {
                            Text(
                                text = "Tìm kiếm bài hát, ca sĩ, album...",
                                fontSize = 12.sp,
                                color = palette.muted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        BasicTextField(
                            value = state.searchQuery,
                            onValueChange = onSearchChange,
                            singleLine = true,
                            textStyle = TextStyle(fontSize = 12.5.sp, color = palette.heading),
                            cursorBrush = SolidColor(palette.accent),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    if (state.searchQuery.isNotEmpty()) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .size(22.dp)
                                .clip(RoundedCornerShape(6.dp))
                                .clickable { onSearchChange("") },
                        ) {
                            Icon(Icons.Rounded.Close, contentDescription = "Xóa", tint = palette.muted, modifier = Modifier.size(14.dp))
                        }
                    }
                }

                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    val options = listOf(
                        FormatFilter.ALL,
                        FormatFilter.HIRES,
                        FormatFilter.LOSSLESS,
                        FormatFilter.FLAC,
                        FormatFilter.WAV,
                        FormatFilter.MP3,
                        FormatFilter.M4A,
                        FormatFilter.OGG,
                        FormatFilter.K320,
                        FormatFilter.K128,
                        FormatFilter.FAVORITES,
                    )
                    options.forEach { fmt ->
                        val active = state.onlineFormatFilter == fmt
                        val isBadgeIcon = fmt == FormatFilter.HIRES || fmt == FormatFilter.LOSSLESS
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .height(30.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .then(
                                    if (active) {
                                        Modifier
                                            .background(palette.chipActiveBg)
                                            .border(1.2.dp, palette.chipActiveBorder, RoundedCornerShape(8.dp))
                                    } else {
                                        Modifier.tnhacGlassSub(RoundedCornerShape(8.dp), appearance.glass3dEnabled)
                                    }
                                )
                                .clickable { onSelectFormatFilter(fmt) }
                                .padding(horizontal = if (isBadgeIcon) 5.dp else 9.dp),
                        ) {
                            when (fmt) {
                                FormatFilter.ALL -> Icon(
                                    imageVector = Icons.Rounded.QueueMusic,
                                    contentDescription = "Tất cả",
                                    tint = if (active) palette.accent else palette.subtitle,
                                    modifier = Modifier.size(16.dp),
                                )
                                FormatFilter.HIRES -> HiResBadgeIcon()
                                FormatFilter.LOSSLESS -> LosslessBadgeIcon()
                                FormatFilter.FAVORITES -> Icon(
                                    imageVector = if (active) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                                    contentDescription = "Yêu thích",
                                    tint = if (active) Color(0xFFE11D48) else palette.subtitle,
                                    modifier = Modifier.size(16.dp),
                                )
                                else -> Text(
                                    text = fmt.label,
                                    fontSize = 11.sp,
                                    fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                                    color = if (active) palette.accent else palette.subtitle,
                                )
                            }
                        }
                    }
                }

                // Offline Scanner Quick Strip (shown when Offline selected)
                if (state.librarySourceFilter == LibrarySourceFilter.OFFLINE) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier
                            .fillMaxWidth()
                            .tnhacGlassSub(RoundedCornerShape(12.dp), appearance.glass3dEnabled)
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Quét nhạc Offline trên máy", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = palette.heading)
                            Text(
                                text = state.statusMessage.ifBlank { "Phát trực tiếp từ bộ nhớ máy." },
                                fontSize = 10.5.sp,
                                color = palette.muted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(palette.accent)
                                    .clickable { onScanOffline() }
                                    .padding(horizontal = 10.dp, vertical = 6.dp),
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Icon(Icons.Rounded.FolderOpen, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                                    Text("Quét", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                                }
                            }
                            if (state.offlineTracks.isNotEmpty()) {
                                Box(
                                    contentAlignment = Alignment.Center,
                                    modifier = Modifier
                                        .size(28.dp)
                                        .clip(RoundedCornerShape(9.dp))
                                        .background(Color.White)
                                        .border(1.dp, Color(0xFFE2E8F0), RoundedCornerShape(9.dp))
                                        .clickable { onClearOffline() },
                                ) {
                                    Icon(Icons.Rounded.DeleteOutline, contentDescription = "Xóa", tint = Color(0xFFDC2626), modifier = Modifier.size(15.dp))
                                }
                            }
                        }
                    }
                }
            }

            HorizontalDivider(color = Color.White.copy(alpha = 0.6f))

            if (filteredTracks.isEmpty()) {
                Column(
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f)
                        .padding(24.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.MusicNote,
                        contentDescription = null,
                        tint = palette.accentBorder,
                        modifier = Modifier.size(36.dp),
                    )
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = if (state.serverUrl.isBlank() && state.librarySourceFilter == LibrarySourceFilter.ONLINE) {
                            "Chưa cấu hình máy chủ Nhạc Online (vào Cài đặt → Quản trị)."
                        } else {
                            "Không tìm thấy bài hát phù hợp."
                        },
                        fontSize = 13.sp,
                        color = palette.muted,
                    )
                }
            } else {
                LazyColumn(
                    contentPadding = PaddingValues(bottom = 16.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f),
                ) {
                    itemsIndexed(filteredTracks, key = { idx, it -> "${it.source}_${it.id}_$idx" }) { idx, track ->
                        val isCurrent = state.currentTrack?.id == track.id
                        val isFav = state.favoriteIds.contains(track.id)
                        val sourceLabel = if (track.source == TrackSource.OFFLINE) "Em nặng" else "Backblaze B2"
                        val bitKhz = track.bitAndKhzShort()
                        val metaParts = listOfNotNull(
                            formatCleanArtist(track.artist),
                            track.format.uppercase(Locale.ROOT).takeIf { it.isNotBlank() },
                            bitKhz.takeIf { it.isNotBlank() },
                            sourceLabel,
                        ).joinToString(" · ")
                        var coverRect by remember(track.id) { mutableStateOf<Rect?>(null) }

                        TnhacSongRowContainer(
                            isActive = isCurrent,
                            accentColor = palette.accent,
                            activeBgColor = palette.activeRowBg,
                            horizontalPadding = 12.dp,
                            verticalPadding = 8.dp,
                            onClick = {
                                coverRect?.let { rect ->
                                    tapEffects?.launchCoverFlight(
                                        srcRect = rect,
                                        coverUri = track.coverUri,
                                        accentColor = palette.accent,
                                    )
                                }
                                onPlayTrack(track, filteredTracks)
                            },
                            onLongClick = { menuTrack = track },
                        ) {
                            Text(
                                text = String.format(Locale.US, "%02d", idx + 1),
                                fontSize = 10.5.sp,
                                fontFamily = FontFamily.Monospace,
                                fontWeight = if (isCurrent) FontWeight.Bold else FontWeight.Normal,
                                color = if (isCurrent) palette.accent else palette.muted,
                                modifier = Modifier.width(20.dp),
                            )
                            Spacer(Modifier.width(4.dp))
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .size(36.dp)
                                    .onGloballyPositioned { coords ->
                                        coverRect = coords.boundsInRoot()
                                    }
                                    .clip(RoundedCornerShape(8.dp))
                                    .border(
                                        width = if (isCurrent) 1.5.dp else 1.dp,
                                        color = if (isCurrent) palette.accent.copy(alpha = 0.85f) else Color.White.copy(alpha = 0.8f),
                                        shape = RoundedCornerShape(8.dp),
                                    ),
                            ) {
                                TrackCoverImage(
                                    coverUri = track.coverUri,
                                    contentDescription = track.title,
                                    modifier = Modifier.fillMaxSize(),
                                )
                                if (isCurrent) {
                                    Box(
                                        contentAlignment = Alignment.Center,
                                        modifier = Modifier
                                            .fillMaxSize()
                                            .background(Color.Black.copy(alpha = 0.40f)),
                                    ) {
                                        MiniPlayerWaveform(
                                            active = state.isPlaying,
                                            accentColor = Color.White,
                                        )
                                    }
                                }
                            }
                            Spacer(Modifier.width(9.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = track.title,
                                    fontSize = 13.sp,
                                    fontWeight = if (isCurrent) FontWeight.Bold else FontWeight.SemiBold,
                                    color = if (isCurrent) palette.accent else palette.heading,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = if (isCurrent) Modifier.basicMarquee(iterations = Int.MAX_VALUE) else Modifier,
                                )
                                Text(
                                    text = metaParts,
                                    fontSize = 10.5.sp,
                                    color = palette.muted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Text(
                                text = formatFileSizeMb(track.fileSizeBytes),
                                fontSize = 10.5.sp,
                                fontFamily = FontFamily.Monospace,
                                color = if (isCurrent) palette.accent else palette.muted,
                                modifier = Modifier.padding(horizontal = 4.dp),
                            )
                            IconButton(onClick = { onToggleFavorite(track.id) }, modifier = Modifier.size(28.dp)) {
                                Icon(
                                    imageVector = if (isFav) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                                    contentDescription = "Yêu thích",
                                    tint = if (isFav) Color(0xFFF43F5E) else palette.muted,
                                    modifier = Modifier.size(15.dp),
                                )
                            }
                        }
                        HorizontalDivider(color = Color.White.copy(alpha = 0.4f))
                    }
                }
            }
        }
    }

    menuTrack?.let { selected ->
        val isFav = state.favoriteIds.contains(selected.id)
        Dialog(onDismissRequest = { menuTrack = null }) {
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = Color.White,
                tonalElevation = 0.dp,
                shadowElevation = 8.dp,
                modifier = Modifier
                    .widthIn(min = 210.dp, max = 264.dp)
                    .fillMaxWidth()
                    .border(1.dp, palette.accentBorder.copy(alpha = 0.55f), RoundedCornerShape(18.dp)),
            ) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.padding(12.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = selected.title,
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.Bold,
                            color = palette.heading,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .size(24.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .clickable { menuTrack = null },
                        ) {
                            Icon(
                                Icons.Rounded.Close,
                                contentDescription = "Đóng",
                                tint = palette.muted,
                                modifier = Modifier.size(15.dp),
                            )
                        }
                    }
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.accentSoftBg)
                            .clickable {
                                menuTrack = null
                                onPlayTrack(selected, filteredTracks)
                            }
                            .padding(horizontal = 11.dp, vertical = 8.dp),
                    ) {
                        Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = palette.accent, modifier = Modifier.size(17.dp))
                        Text("Phát bài này", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = palette.heading)
                    }
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(Color(0xFFFDF2F8))
                            .clickable {
                                menuTrack = null
                                onToggleFavorite(selected.id)
                            }
                            .padding(horizontal = 11.dp, vertical = 8.dp),
                    ) {
                        Icon(
                            imageVector = if (isFav) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                            contentDescription = null,
                            tint = Color(0xFFE11D48),
                            modifier = Modifier.size(16.dp),
                        )
                        Text(
                            text = if (isFav) "Bỏ yêu thích" else "Yêu thích",
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Color(0xFFBE123C),
                        )
                    }
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(Color(0xFFFEE2E2))
                            .clickable {
                                menuTrack = null
                                pendingDeleteTrack = selected
                            }
                            .padding(horizontal = 11.dp, vertical = 8.dp),
                    ) {
                        Icon(Icons.Rounded.DeleteOutline, contentDescription = null, tint = Color(0xFFDC2626), modifier = Modifier.size(16.dp))
                        Text("Xóa bài hát", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFFDC2626))
                    }
                }
            }
        }
    }

    pendingDeleteTrack?.let { target ->
        AlertDialog(
            onDismissRequest = { pendingDeleteTrack = null },
            title = {
                Text("Xóa bài hát?", fontSize = 15.5.sp, fontWeight = FontWeight.Bold)
            },
            text = {
                Text(
                    text = if (target.source == TrackSource.OFFLINE) {
                        "Bạn có chắc muốn xóa \"${target.title}\" khỏi thiết bị?"
                    } else {
                        "Bạn có chắc muốn xóa \"${target.title}\" khỏi danh sách?"
                    },
                    fontSize = 13.sp,
                )
            },
            dismissButton = {
                TextButton(onClick = { pendingDeleteTrack = null }) {
                    Text("Hủy")
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        pendingDeleteTrack = null
                        onDeleteTrack(target)
                    },
                    colors = ButtonDefaults.textButtonColors(contentColor = Color(0xFFDC2626)),
                ) {
                    Text("Xóa", fontWeight = FontWeight.Bold)
                }
            },
        )
    }
}

@Composable
private fun SourcePill(
    selected: Boolean,
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val interactionSource = remember { MutableInteractionSource() }
    val pressScale = rememberSpringPressScale(interactionSource, pressedScale = 0.94f)
    val bgColor by animateColorAsState(
        targetValue = if (selected) Color.White.copy(alpha = 0.94f) else Color.Transparent,
        animationSpec = tween(220),
        label = "sourcePillBg",
    )
    val contentTint by animateColorAsState(
        targetValue = if (selected) palette.accent else palette.muted,
        animationSpec = tween(220),
        label = "sourcePillTint",
    )
    Row(
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier
            .graphicsLayer {
                scaleX = pressScale
                scaleY = pressScale
            }
            .clip(RoundedCornerShape(9.dp))
            .background(bgColor)
            .then(
                if (selected) {
                    Modifier.border(1.dp, palette.accentBorder.copy(alpha = 0.7f), RoundedCornerShape(9.dp))
                } else Modifier
            )
            .clickable(
                interactionSource = interactionSource,
                indication = null,
                onClick = onClick,
            )
            .padding(vertical = 6.dp, horizontal = 4.dp),
    ) {
        if (icon != null) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = contentTint,
                modifier = Modifier.size(13.dp),
            )
            Spacer(Modifier.width(4.dp))
        }
        Text(
            text = label,
            fontSize = 11.5.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            color = contentTint,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}
