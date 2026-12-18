package com.tnhac.player.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CloudQueue
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.LibraryMusic
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tnhac.player.model.FormatFilter
import com.tnhac.player.model.Track
import com.tnhac.player.model.TrackSource
import com.tnhac.player.player.PlayerUiState
import com.tnhac.player.ui.components.TrackCoverImage

@Composable
fun LibraryScreen(
    state: PlayerUiState,
    onSelectSourceTab: (TrackSource) -> Unit,
    onSearchChange: (String) -> Unit,
    onSelectFormatFilter: (FormatFilter) -> Unit,
    onScanOffline: () -> Unit,
    onPickFolder: () -> Unit,
    onRefreshOnline: () -> Unit,
    onPlayTrack: (Track, List<Track>) -> Unit,
    onToggleFavorite: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val rawPool = if (state.activeSourceTab == TrackSource.ONLINE) {
        state.onlineTracks
    } else {
        state.offlineTracks
    }

    val filteredTracks = remember(
        rawPool,
        state.searchQuery,
        state.formatFilter,
        state.favoriteIds,
    ) {
        val q = state.searchQuery.trim().lowercase()
        rawPool.filter { track ->
            val matchesQuery = q.isEmpty() ||
                track.title.lowercase().contains(q) ||
                track.artist.lowercase().contains(q) ||
                track.album.lowercase().contains(q) ||
                track.fileName.lowercase().contains(q)
            val matchesFormat = when (state.formatFilter) {
                FormatFilter.ALL -> true
                FormatFilter.FLAC -> track.format.equals("FLAC", true)
                FormatFilter.WAV -> track.format.equals("WAV", true)
                FormatFilter.MP3 -> track.format.equals("MP3", true)
                FormatFilter.M4A -> track.format.equals("M4A", true) || track.format.equals("AAC", true) || track.format.equals("ALAC", true)
                FormatFilter.OGG -> track.format.equals("OGG", true) || track.format.equals("OPUS", true)
                FormatFilter.HIRES -> track.isHiRes
                FormatFilter.FAVORITES -> state.favoriteIds.contains(track.id)
            }
            matchesQuery && matchesFormat
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 14.dp, vertical = 6.dp),
    ) {
        // Source Switch + Actions
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            FilterChip(
                selected = state.activeSourceTab == TrackSource.OFFLINE,
                onClick = { onSelectSourceTab(TrackSource.OFFLINE) },
                label = { Text("Offline (${state.offlineTracks.size})", fontSize = 12.sp) },
                leadingIcon = {
                    Icon(Icons.Rounded.LibraryMusic, contentDescription = null, modifier = Modifier.size(16.dp))
                },
            )
            FilterChip(
                selected = state.activeSourceTab == TrackSource.ONLINE,
                onClick = { onSelectSourceTab(TrackSource.ONLINE) },
                label = { Text("Online (${state.onlineTracks.size})", fontSize = 12.sp) },
                leadingIcon = {
                    Icon(Icons.Rounded.CloudQueue, contentDescription = null, modifier = Modifier.size(16.dp))
                },
            )
            Spacer(Modifier.weight(1f))
            if (state.activeSourceTab == TrackSource.OFFLINE) {
                IconButton(onClick = onScanOffline, enabled = !state.isScanningOffline) {
                    if (state.isScanningOffline) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                    } else {
                        Icon(Icons.Rounded.Refresh, contentDescription = "Quét lại nhạc")
                    }
                }
                IconButton(onClick = onPickFolder) {
                    Icon(Icons.Rounded.FolderOpen, contentDescription = "Chọn thư mục")
                }
            } else {
                IconButton(onClick = onRefreshOnline, enabled = !state.isLoadingOnline) {
                    if (state.isLoadingOnline) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                    } else {
                        Icon(Icons.Rounded.Refresh, contentDescription = "Tải lại kho Online")
                    }
                }
            }
        }

        // Search Bar
        OutlinedTextField(
            value = state.searchQuery,
            onValueChange = onSearchChange,
            placeholder = { Text("Tìm tên bài hát, ca sĩ, album...", fontSize = 13.sp) },
            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
            trailingIcon = {
                if (state.searchQuery.isNotEmpty()) {
                    IconButton(onClick = { onSearchChange("") }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Xóa")
                    }
                }
            },
            singleLine = true,
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 4.dp),
        )

        // Compact Format Filter Chips
        LazyRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            contentPadding = PaddingValues(vertical = 4.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            items(FormatFilter.entries) { filter ->
                FilterChip(
                    selected = state.formatFilter == filter,
                    onClick = { onSelectFormatFilter(filter) },
                    label = { Text(filter.label, fontSize = 12.sp) },
                )
            }
        }

        if (state.statusMessage.isNotBlank()) {
            Text(
                text = state.statusMessage,
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.padding(vertical = 2.dp, horizontal = 4.dp),
            )
        }

        if (filteredTracks.isEmpty()) {
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = Color.White.copy(alpha = state.appearance.cardOpacity),
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .padding(vertical = 12.dp),
            ) {
                Column(
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(24.dp),
                ) {
                    Text(
                        text = if (state.activeSourceTab == TrackSource.OFFLINE) {
                            "Chưa có bài hát phù hợp"
                        } else if (state.serverUrl.isBlank()) {
                            "Chưa nhập địa chỉ máy chủ Online (cài đặt ở mục Giao diện)"
                        } else {
                            "Không tìm thấy bài hát Online"
                        },
                        style = MaterialTheme.typography.titleMedium,
                        color = Color(0xFF0F172A),
                    )
                    Spacer(Modifier.height(12.dp))
                    if (state.activeSourceTab == TrackSource.OFFLINE) {
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            OutlinedButton(onClick = onScanOffline) { Text("Quét nhạc máy") }
                            OutlinedButton(onClick = onPickFolder) { Text("Chọn thư mục") }
                        }
                    } else if (state.serverUrl.isNotBlank()) {
                        OutlinedButton(onClick = onRefreshOnline) { Text("Thử kết nối lại") }
                    }
                }
            }
        } else {
            LazyColumn(
                contentPadding = PaddingValues(top = 4.dp, bottom = 92.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
            ) {
                items(filteredTracks, key = { it.id }) { track ->
                    val isCurrent = state.currentTrack?.id == track.id
                    val isFav = state.favoriteIds.contains(track.id)
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = if (isCurrent) {
                            MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.92f)
                        } else {
                            Color.White.copy(alpha = state.appearance.cardOpacity)
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .clickable { onPlayTrack(track, filteredTracks) },
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                        ) {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .size(48.dp)
                                    .clip(RoundedCornerShape(12.dp)),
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
                                            .background(Color.Black.copy(alpha = 0.36f)),
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.GraphicEq,
                                            contentDescription = null,
                                            tint = Color.White,
                                            modifier = Modifier.size(22.dp),
                                        )
                                    }
                                }
                            }

                            Spacer(Modifier.width(12.dp))

                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = track.title,
                                    fontSize = 14.sp,
                                    fontWeight = if (isCurrent) FontWeight.Bold else FontWeight.SemiBold,
                                    color = if (isCurrent) MaterialTheme.colorScheme.primary else Color(0xFF0F172A),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = "${track.artist} · ${track.qualityBadge().ifBlank { track.format }}",
                                    fontSize = 12.sp,
                                    color = Color(0xFF64748B),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }

                            Text(
                                text = formatDurationMs((track.durationSec * 1000).toLong()),
                                fontSize = 11.sp,
                                color = Color(0xFF64748B),
                                modifier = Modifier.padding(horizontal = 6.dp),
                            )

                            IconButton(
                                onClick = { onToggleFavorite(track.id) },
                                modifier = Modifier.size(34.dp),
                            ) {
                                Icon(
                                    imageVector = if (isFav) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                                    contentDescription = "Yêu thích",
                                    tint = if (isFav) Color(0xFFF43F5E) else Color(0xFF94A3B8),
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
