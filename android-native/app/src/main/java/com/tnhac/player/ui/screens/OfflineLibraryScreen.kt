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
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.BarChart
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.QueueMusic
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SwapVert
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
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
import com.tnhac.player.model.OfflineSortBy
import com.tnhac.player.model.Track
import com.tnhac.player.player.PlayerUiState
import com.tnhac.player.ui.components.LocalTapEffects
import com.tnhac.player.ui.components.MiniPlayerWaveform
import com.tnhac.player.ui.components.PlaylistCuteScrollbar
import com.tnhac.player.ui.components.TnhacSongRowContainer
import com.tnhac.player.ui.components.TrackCoverImage
import com.tnhac.player.ui.components.rememberSpringPressScale
import com.tnhac.player.ui.theme.LocalTnhacPalette
import com.tnhac.player.ui.theme.tnhacGlassPanel
import com.tnhac.player.ui.theme.tnhacGlassSub
import kotlinx.coroutines.launch
import java.util.Locale

private data class FolderGroup(
    val name: String,
    val tracks: List<Track>,
    val coverUri: String?,
)

@Composable
fun OfflineLibraryScreen(
    state: PlayerUiState,
    onSearchChange: (String) -> Unit,
    onSelectFormatFilter: (FormatFilter) -> Unit,
    onSelectSortBy: (OfflineSortBy) -> Unit,
    onPickFolder: () -> Unit,
    onRefreshOffline: () -> Unit,
    onPlayTrack: (Track, List<Track>) -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val appearance = state.appearance
    val scope = rememberCoroutineScope()
    val subPager = rememberPagerState(initialPage = 0, pageCount = { 3 })
    val listState = rememberLazyListState()
    val folderListState = rememberLazyListState()
    var sortMenuOpen by remember { mutableStateOf(false) }

    val filteredTracks = remember(
        state.offlineTracks,
        state.searchQuery,
        state.offlineFormatFilter,
        state.offlineSortBy,
        state.favoriteIds,
    ) {
        val q = state.searchQuery.trim().lowercase()
        val matching = state.offlineTracks.filter { track ->
            val matchQ = q.isEmpty() ||
                track.title.lowercase().contains(q) ||
                track.artist.lowercase().contains(q) ||
                track.folderName.lowercase().contains(q) ||
                track.fileName.lowercase().contains(q)
            matchQ && track.matchesFilter(state.offlineFormatFilter, state.favoriteIds)
        }
        when (state.offlineSortBy) {
            OfflineSortBy.NAME -> matching.sortedBy { it.title.lowercase(Locale.getDefault()) }
            OfflineSortBy.MOST_PLAYED -> matching.sortedWith(
                compareByDescending<Track> { it.playCount }.thenBy { it.title.lowercase(Locale.getDefault()) }
            )
        }
    }

    val folderGroups = remember(filteredTracks) {
        filteredTracks
            .groupBy { it.folderName.ifBlank { "Download" } }
            .entries
            .map { (folder, list) ->
                val cover = list.firstOrNull { !it.coverUri.isNullOrBlank() }?.coverUri
                FolderGroup(name = folder, tracks = list, coverUri = cover)
            }
            .sortedBy { it.name.lowercase(Locale.getDefault()) }
    }

    var selectedFolderName by remember { mutableStateOf("") }
    LaunchedEffect(folderGroups) {
        if (folderGroups.isNotEmpty() && folderGroups.none { it.name == selectedFolderName }) {
            selectedFolderName = folderGroups.first().name
        }
    }
    val activeFolder = folderGroups.firstOrNull { it.name == selectedFolderName } ?: folderGroups.firstOrNull()

    LaunchedEffect(state.jumpToListSeq) {
        if (state.jumpToListSeq > 0) {
            subPager.animateScrollToPage(0)
            val curId = state.currentTrack?.id
            if (curId != null) {
                val idx = filteredTracks.indexOfFirst { it.id == curId }
                if (idx >= 0) {
                    listState.animateScrollToItem((idx - 2).coerceAtLeast(0))
                }
            }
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
            // Fixed Top Header: Title + Scan/Refresh Actions + 3 Sub-Tabs
            Column(
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 10.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = "Danh sách nhạc",
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                        color = palette.heading,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .size(32.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(palette.accent)
                                .clickable(enabled = !state.isScanningOffline) { onPickFolder() },
                        ) {
                            Icon(Icons.Rounded.FolderOpen, contentDescription = "Chọn thư mục nhạc", tint = Color.White, modifier = Modifier.size(16.dp))
                        }

                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .size(32.dp)
                                .tnhacGlassSub(RoundedCornerShape(12.dp), appearance.glass3dEnabled)
                                .clickable(enabled = !state.isScanningOffline) { onRefreshOffline() },
                        ) {
                            if (state.isScanningOffline) {
                                CircularProgressIndicator(modifier = Modifier.size(15.dp), strokeWidth = 2.dp, color = palette.accent)
                            } else {
                                Icon(Icons.Rounded.Refresh, contentDescription = "Làm mới", tint = palette.heading, modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                }

                // 3-Tab Switcher: Tất cả | Thống kê | Thư mục
                Row(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .tnhacGlassSub(RoundedCornerShape(12.dp), appearance.glass3dEnabled)
                        .padding(4.dp),
                ) {
                    val listTabLabel = if (state.offlineFormatFilter == FormatFilter.ALL) {
                        "Tất cả (${filteredTracks.size})"
                    } else {
                        "${state.offlineFormatFilter.label} (${filteredTracks.size})"
                    }
                    OfflineSubTabButton(
                        selected = subPager.currentPage == 0,
                        icon = Icons.Rounded.QueueMusic,
                        label = listTabLabel,
                        onClick = { scope.launch { subPager.animateScrollToPage(0) } },
                        modifier = Modifier.weight(1f),
                    )
                    OfflineSubTabButton(
                        selected = subPager.currentPage == 1,
                        icon = Icons.Rounded.BarChart,
                        label = "Thống kê",
                        onClick = { scope.launch { subPager.animateScrollToPage(1) } },
                        modifier = Modifier.weight(1f),
                    )
                    OfflineSubTabButton(
                        selected = subPager.currentPage == 2,
                        icon = Icons.Rounded.FolderOpen,
                        label = "Thư mục (${folderGroups.size})",
                        onClick = { scope.launch { subPager.animateScrollToPage(2) } },
                        modifier = Modifier.weight(1f),
                    )
                }
            }

            HorizontalDivider(color = Color.White.copy(alpha = 0.6f))

            HorizontalPager(
                state = subPager,
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
            ) { page ->
                when (page) {
                    // Tab 0: Tất cả / Search + Sort + Compact 64dp rows
                    0 -> Column(modifier = Modifier.fillMaxSize()) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                            .background(Color.White.copy(alpha = 0.55f))
                            .padding(horizontal = 12.dp, vertical = 7.dp),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .weight(1f)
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
                                            text = "Tìm bài hát theo tên, ca sĩ...",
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

                            if (state.offlineFormatFilter != FormatFilter.ALL) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                    modifier = Modifier
                                        .height(38.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(palette.chipActiveBg)
                                        .border(1.dp, palette.chipActiveBorder, RoundedCornerShape(10.dp))
                                        .clickable { onSelectFormatFilter(FormatFilter.ALL) }
                                        .padding(horizontal = 8.dp),
                                ) {
                                    Text(state.offlineFormatFilter.label, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = palette.accent)
                                    Icon(Icons.Rounded.Close, contentDescription = "Bỏ lọc", tint = palette.accent, modifier = Modifier.size(12.dp))
                                }
                            }

                            Box {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                                    modifier = Modifier
                                        .height(38.dp)
                                        .tnhacGlassSub(RoundedCornerShape(10.dp), appearance.glass3dEnabled)
                                        .clickable { sortMenuOpen = true }
                                        .padding(horizontal = 9.dp),
                                ) {
                                    Icon(Icons.Rounded.SwapVert, contentDescription = null, tint = palette.accent, modifier = Modifier.size(15.dp))
                                    Text(
                                        text = if (state.offlineSortBy == OfflineSortBy.MOST_PLAYED) "Nghe nhiều" else "Tên",
                                        fontSize = 11.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = palette.heading,
                                    )
                                    Icon(Icons.Rounded.KeyboardArrowDown, contentDescription = null, tint = palette.muted, modifier = Modifier.size(13.dp))
                                }
                                DropdownMenu(expanded = sortMenuOpen, onDismissRequest = { sortMenuOpen = false }) {
                                    OfflineSortBy.entries.forEach { sortOpt ->
                                        val selected = state.offlineSortBy == sortOpt
                                        DropdownMenuItem(
                                            text = {
                                                Text(
                                                    text = sortOpt.label,
                                                    fontSize = 13.sp,
                                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                                                    color = if (selected) palette.accent else Color(0xFF334155),
                                                )
                                            },
                                            trailingIcon = {
                                                if (selected) Icon(Icons.Rounded.Check, contentDescription = null, tint = palette.accent, modifier = Modifier.size(15.dp))
                                            },
                                            onClick = {
                                                onSelectSortBy(sortOpt)
                                                sortMenuOpen = false
                                            },
                                        )
                                    }
                                }
                            }
                        }

                        HorizontalDivider(color = Color.White.copy(alpha = 0.45f))

                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxWidth(),
                        ) {
                            OfflineTrackRowsList(
                                tracks = filteredTracks,
                                currentTrackId = state.currentTrack?.id,
                                isPlaying = state.isPlaying,
                                listState = listState,
                                onPlayTrack = { t -> onPlayTrack(t, filteredTracks) },
                                emptyHint = if (state.offlineTracks.isEmpty()) {
                                    "Danh sách chưa có bài hát nào. Bấm biểu tượng Thư mục hoặc Làm mới ở góc trên phải để quét nhạc."
                                } else {
                                    "Không tìm thấy bài hát phù hợp."
                                },
                                hasRightScrollbar = filteredTracks.size > 6,
                                modifier = Modifier.fillMaxSize(),
                            )
                            PlaylistCuteScrollbar(
                                listState = listState,
                                itemCount = filteredTracks.size,
                                getItemTitle = { idx -> filteredTracks.getOrNull(idx)?.title.orEmpty() },
                                scrollbarStyle = appearance.playlistScrollbarStyle,
                                seekbarStyle = appearance.seekbarStyle,
                                modifier = Modifier.align(Alignment.CenterEnd),
                            )
                        }
                    }

                    // Tab 1: Thống kê
                    1 -> OfflineStatsTab(
                        offlineTracks = state.offlineTracks,
                        activeFormat = state.offlineFormatFilter,
                        favoriteIds = state.favoriteIds,
                        glass3d = appearance.glass3dEnabled,
                        onSelectFormat = onSelectFormatFilter,
                        onJumpToList = { scope.launch { subPager.animateScrollToPage(0) } },
                    )

                    // Tab 2: Thư mục (Horizontal Manila-Tab Folder Strip + Selected Folder List)
                    2 -> Column(modifier = Modifier.fillMaxSize()) {
                        if (folderGroups.isEmpty()) {
                            Box(contentAlignment = Alignment.Center, modifier = Modifier.fillMaxSize().padding(24.dp)) {
                                Text("Chưa có thư mục nhạc nào.", fontSize = 13.sp, color = palette.muted)
                            }
                        } else {
                            LazyRow(
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                items(folderGroups, key = { it.name }) { group ->
                                    val isSel = activeFolder?.name == group.name
                                    val tabColor = if (isSel) palette.folderSelectedBorder else Color(0xE6FBBF24)
                                    Column(
                                        verticalArrangement = Arrangement.spacedBy(5.dp),
                                        modifier = Modifier
                                            .width(112.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                            .then(
                                                if (isSel) {
                                                    Modifier
                                                        .background(palette.accentSoftBg.copy(alpha = 0.92f))
                                                        .border(1.2.dp, palette.folderSelectedBorder, RoundedCornerShape(12.dp))
                                                } else {
                                                    Modifier.tnhacGlassSub(RoundedCornerShape(12.dp), appearance.glass3dEnabled)
                                                }
                                            )
                                            .clickable { selectedFolderName = group.name }
                                            .padding(6.dp),
                                    ) {
                                        // Manila folder tab flap + body cover
                                        Column(modifier = Modifier.fillMaxWidth()) {
                                            Box(
                                                modifier = Modifier
                                                    .fillMaxWidth(0.44f)
                                                    .height(9.dp)
                                                    .clip(RoundedCornerShape(topStart = 5.dp, topEnd = 5.dp))
                                                    .background(tabColor)
                                            )
                                            Box(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .height(84.dp)
                                                    .clip(RoundedCornerShape(topEnd = 8.dp, bottomStart = 8.dp, bottomEnd = 8.dp))
                                                    .border(1.6.dp, tabColor, RoundedCornerShape(topEnd = 8.dp, bottomStart = 8.dp, bottomEnd = 8.dp)),
                                            ) {
                                                TrackCoverImage(
                                                    coverUri = group.coverUri,
                                                    contentDescription = group.name,
                                                    modifier = Modifier.fillMaxSize(),
                                                )
                                                Box(
                                                    modifier = Modifier
                                                        .fillMaxSize()
                                                        .background(
                                                            Brush.verticalGradient(
                                                                colors = listOf(Color.Transparent, Color.Black.copy(alpha = 0.35f))
                                                            )
                                                        )
                                                )
                                                Box(
                                                    contentAlignment = Alignment.Center,
                                                    modifier = Modifier
                                                        .align(Alignment.BottomEnd)
                                                        .padding(4.dp)
                                                        .clip(RoundedCornerShape(5.dp))
                                                        .background(tabColor)
                                                        .padding(3.dp),
                                                ) {
                                                    Icon(
                                                        imageVector = if (isSel) Icons.Rounded.FolderOpen else Icons.Rounded.Folder,
                                                        contentDescription = null,
                                                        tint = Color.White,
                                                        modifier = Modifier.size(11.dp),
                                                    )
                                                }
                                            }
                                        }
                                        Text(
                                            text = group.name,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = if (isSel) palette.accent else palette.heading,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            text = "${group.tracks.size} bài",
                                            fontSize = 10.sp,
                                            fontFamily = FontFamily.Monospace,
                                            color = palette.muted,
                                        )
                                    }
                                }
                            }

                            if (activeFolder != null) {
                                HorizontalDivider(color = Color.White.copy(alpha = 0.5f))
                                Row(
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 14.dp, vertical = 7.dp),
                                ) {
                                    Text(
                                        text = activeFolder.name,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = palette.heading,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Text(
                                        text = "${activeFolder.tracks.size} bài",
                                        fontSize = 11.sp,
                                        fontFamily = FontFamily.Monospace,
                                        color = palette.muted,
                                    )
                                }
                                HorizontalDivider(color = Color.White.copy(alpha = 0.45f))
                                OfflineTrackRowsList(
                                    tracks = activeFolder.tracks,
                                    currentTrackId = state.currentTrack?.id,
                                    isPlaying = state.isPlaying,
                                    listState = folderListState,
                                    onPlayTrack = { t -> onPlayTrack(t, activeFolder.tracks) },
                                    emptyHint = "Thư mục trống.",
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun OfflineSubTabButton(
    selected: Boolean,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val interactionSource = remember { MutableInteractionSource() }
    val pressScale = rememberSpringPressScale(interactionSource, pressedScale = 0.94f)
    val bgColor by animateColorAsState(
        targetValue = if (selected) Color.White.copy(alpha = 0.94f) else Color.Transparent,
        animationSpec = tween(220),
        label = "subTabBg",
    )
    val contentTint by animateColorAsState(
        targetValue = if (selected) palette.accent else palette.muted,
        animationSpec = tween(220),
        label = "subTabTint",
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
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = contentTint,
            modifier = Modifier.size(13.dp),
        )
        Spacer(Modifier.width(4.dp))
        Text(
            text = label,
            fontSize = 11.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            color = contentTint,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun OfflineTrackRowsList(
    tracks: List<Track>,
    currentTrackId: String?,
    isPlaying: Boolean,
    listState: androidx.compose.foundation.lazy.LazyListState,
    onPlayTrack: (Track) -> Unit,
    emptyHint: String,
    hasRightScrollbar: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val tapEffects = LocalTapEffects.current
    if (tracks.isEmpty()) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = modifier
                .fillMaxWidth()
                .padding(24.dp),
        ) {
            Text(text = emptyHint, fontSize = 13.sp, color = palette.muted)
        }
        return
    }

    LazyColumn(
        state = listState,
        contentPadding = PaddingValues(bottom = 16.dp, end = if (hasRightScrollbar) 24.dp else 0.dp),
        modifier = modifier.fillMaxWidth(),
    ) {
        itemsIndexed(tracks, key = { idx, t -> "${t.id}_$idx" }) { idx, track ->
            val isActive = track.id == currentTrackId
            val bitKhz = track.bitAndKhzShort()
            var coverRect by remember(track.id) { mutableStateOf<Rect?>(null) }

            TnhacSongRowContainer(
                isActive = isActive,
                accentColor = palette.accent,
                activeBgColor = palette.activeRowBg,
                rowHeight = 64.dp,
                horizontalPadding = 10.dp,
                verticalPadding = 6.dp,
                onClick = {
                    coverRect?.let { rect ->
                        tapEffects?.launchCoverFlight(
                            srcRect = rect,
                            coverUri = track.coverUri,
                            accentColor = palette.accent,
                        )
                    }
                    onPlayTrack(track)
                },
            ) {
                Text(
                    text = String.format(Locale.US, "%02d", idx + 1),
                    fontSize = 11.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = if (isActive) FontWeight.Bold else FontWeight.Normal,
                    color = if (isActive) palette.accent else palette.muted,
                    modifier = Modifier.width(20.dp),
                )
                Spacer(Modifier.width(4.dp))
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(40.dp)
                        .onGloballyPositioned { coords ->
                            coverRect = coords.boundsInRoot()
                        }
                        .clip(RoundedCornerShape(8.dp))
                        .border(
                            width = if (isActive) 1.5.dp else 1.dp,
                            color = if (isActive) palette.accent.copy(alpha = 0.85f) else Color.White.copy(alpha = 0.8f),
                            shape = RoundedCornerShape(8.dp),
                        ),
                ) {
                    TrackCoverImage(
                        coverUri = track.coverUri,
                        contentDescription = track.title,
                        modifier = Modifier.fillMaxSize(),
                    )
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color(0xFF0F172A).copy(alpha = 0.40f)),
                    ) {
                        if (isActive) {
                            MiniPlayerWaveform(
                                active = isPlaying,
                                accentColor = Color.White,
                            )
                        } else {
                            Text(
                                text = track.format.uppercase(Locale.ROOT),
                                fontSize = 9.sp,
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.Bold,
                                color = Color.White,
                            )
                        }
                    }
                }
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = track.title,
                        fontSize = 13.5.sp,
                        fontWeight = if (isActive) FontWeight.Bold else FontWeight.Medium,
                        color = if (isActive) palette.accent else palette.heading,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = if (isActive) Modifier.basicMarquee(iterations = Int.MAX_VALUE) else Modifier,
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            text = formatCleanArtist(track.artist),
                            fontSize = 11.5.sp,
                            color = palette.muted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        if (bitKhz.isNotBlank()) {
                            Text(
                                text = bitKhz,
                                fontSize = 10.5.sp,
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.accent,
                            )
                        }
                    }
                }
                Spacer(Modifier.width(6.dp))
                Text(
                    text = formatDurationMs((track.durationSec * 1000).toLong()),
                    fontSize = 11.5.sp,
                    fontFamily = FontFamily.Monospace,
                    color = if (isActive) palette.accent else palette.muted,
                )
            }
            HorizontalDivider(color = Color.White.copy(alpha = 0.4f))
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun OfflineStatsTab(
    offlineTracks: List<Track>,
    activeFormat: FormatFilter,
    favoriteIds: Set<String>,
    glass3d: Boolean,
    onSelectFormat: (FormatFilter) -> Unit,
    onJumpToList: () -> Unit,
) {
    val palette = LocalTnhacPalette.current
    val stats = remember(offlineTracks) {
        var hiRes = 0
        var hiFi = 0
        var losslessOnly = 0
        var k320 = 0
        var other = 0
        for (t in offlineTracks) {
            if (t.isHiRes) hiRes++ else if (t.isHiFi) losslessOnly++ else if (t.estimatedBitrateKbps() >= 290) k320++ else other++
            if (t.isHiFi) hiFi++
        }
        val total = offlineTracks.size.coerceAtLeast(1)
        val losslessPct = (losslessOnly * 100) / total
        val hiResPct = (hiRes * 100) / total
        val k320Pct = (k320 * 100) / total
        val otherPct = (100 - losslessPct - hiResPct - k320Pct).coerceAtLeast(0)
        listOf(hiRes, hiFi, losslessPct, hiResPct, k320Pct, otherPct)
    }

    val hiResCount = stats[0]
    val hiFiCount = stats[1]
    val losslessPct = stats[2]
    val hiResPct = stats[3]
    val k320Pct = stats[4]
    val otherPct = stats[5]

    Column(
        verticalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(14.dp),
    ) {
        Column(
            verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier
                .fillMaxWidth()
                .tnhacGlassSub(RoundedCornerShape(14.dp), glass3d)
                .padding(12.dp),
        ) {
            // Stacked Distribution Bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(10.dp)
                    .clip(RoundedCornerShape(50))
                    .background(Color(0xFFE2E8F0)),
            ) {
                if (losslessPct > 0) Box(Modifier.weight(losslessPct.toFloat()).fillMaxHeight().background(Color(0xFF0EA5E9)))
                if (hiResPct > 0) Box(Modifier.weight(hiResPct.toFloat()).fillMaxHeight().background(Color(0xFF1D4ED8)))
                if (k320Pct > 0) Box(Modifier.weight(k320Pct.toFloat()).fillMaxHeight().background(Color(0xFF10B981)))
                if (otherPct > 0) Box(Modifier.weight(otherPct.toFloat()).fillMaxHeight().background(Color(0xFFCBD5E1)))
            }

            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                StatLegendItem(color = Color(0xFF0EA5E9), label = "Lossless $losslessPct%")
                StatLegendItem(color = Color(0xFF1D4ED8), label = "Hi-Res Audio $hiResPct%")
                StatLegendItem(color = Color(0xFF10B981), label = "320k $k320Pct%")
                StatLegendItem(color = Color(0xFFCBD5E1), label = "Còn lại $otherPct%")
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Row(
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color.White.copy(alpha = 0.72f))
                        .padding(vertical = 8.dp),
                ) {
                    Icon(Icons.Rounded.QueueMusic, contentDescription = null, tint = Color(0xFF475569), modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(5.dp))
                    Text("${offlineTracks.size}", fontSize = 12.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace)
                }

                Row(
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color.White.copy(alpha = 0.72f))
                        .padding(vertical = 8.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(4.dp))
                            .background(Color(0xFF0F172A))
                            .border(1.dp, Color(0xFFF59E0B), RoundedCornerShape(4.dp))
                            .padding(horizontal = 5.dp, vertical = 2.dp),
                    ) {
                        Text("Hi-Res", fontSize = 8.sp, fontWeight = FontWeight.ExtraBold, color = Color(0xFFFBBF24))
                    }
                    Spacer(Modifier.width(5.dp))
                    Text("$hiResCount", fontSize = 12.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace, color = Color(0xFF1E3A8A))
                }

                Row(
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color.White.copy(alpha = 0.72f))
                        .padding(vertical = 8.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(4.dp))
                            .background(Color(0xFF0284C7))
                            .padding(horizontal = 5.dp, vertical = 2.dp),
                    ) {
                        Text("Lossless", fontSize = 8.sp, fontWeight = FontWeight.ExtraBold, color = Color.White)
                    }
                    Spacer(Modifier.width(5.dp))
                    Text("$hiFiCount", fontSize = 12.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace, color = Color(0xFF075985))
                }
            }
        }

        // Format filter strip + Xem button
        Column(
            verticalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier
                .fillMaxWidth()
                .tnhacGlassSub(RoundedCornerShape(14.dp), glass3d)
                .padding(10.dp),
        ) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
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
                )
                options.forEach { opt ->
                    val count = if (opt == FormatFilter.ALL) offlineTracks.size else offlineTracks.count { it.matchesFilter(opt, favoriteIds) }
                    if (opt == FormatFilter.ALL || opt == activeFormat || count > 0) {
                        val isSel = activeFormat == opt
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .then(
                                    if (isSel) {
                                        Modifier
                                            .background(palette.chipActiveBg)
                                            .border(1.dp, palette.chipActiveBorder, RoundedCornerShape(8.dp))
                                    } else {
                                        Modifier.background(Color.White.copy(alpha = 0.72f))
                                    }
                                )
                                .clickable { onSelectFormat(opt) }
                                .padding(horizontal = 8.dp, vertical = 5.dp),
                        ) {
                            Text(
                                text = "${opt.label} ($count)",
                                fontSize = 11.sp,
                                fontWeight = if (isSel) FontWeight.Bold else FontWeight.Medium,
                                color = if (isSel) palette.accent else palette.subtitle,
                            )
                        }
                    }
                }
            }

            val selectedCount = if (activeFormat == FormatFilter.ALL) offlineTracks.size else offlineTracks.count { it.matchesFilter(activeFormat, favoriteIds) }
            Box(
                modifier = Modifier
                    .align(Alignment.End)
                    .clip(RoundedCornerShape(9.dp))
                    .background(palette.accent)
                    .clickable { onJumpToList() }
                    .padding(horizontal = 12.dp, vertical = 6.dp),
            ) {
                Text("Xem danh sách ($selectedCount)", fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = Color.White)
            }
        }
    }
}

@Composable
private fun StatLegendItem(color: Color, label: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Box(modifier = Modifier.size(8.dp).clip(RoundedCornerShape(2.dp)).background(color))
        Text(text = label, fontSize = 11.sp, fontWeight = FontWeight.Medium, color = Color(0xFF334155))
    }
}
