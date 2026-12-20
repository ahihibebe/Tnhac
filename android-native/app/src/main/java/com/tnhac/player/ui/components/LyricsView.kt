package com.tnhac.player.ui.components

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.Forward5
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Replay5
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Timer
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tnhac.player.model.LyricLine
import com.tnhac.player.model.Track
import com.tnhac.player.ui.theme.LocalTnhacPalette
import java.util.Locale

private val LRC_TAG_REGEX = Regex("\\[\\d{1,3}:\\d{2}(?:[.:]\\d{1,3})?]")

private data class StudioRow(
    val text: String,
    val timeSec: Double?,
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun InlineStageLyricsOverlay(
    track: Track?,
    lyrics: List<LyricLine>,
    rawLyrics: String,
    activeIndex: Int,
    positionMs: Long,
    durationMs: Long,
    isPlaying: Boolean,
    isSearchingOnline: Boolean,
    searchError: String,
    openEditorSeq: Int,
    onSeekToSec: (Double) -> Unit,
    onTogglePlayPause: () -> Unit,
    onSearchOnline: (String?, String?) -> Unit,
    onSaveLyrics: (String) -> Unit,
    onDeleteLyrics: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val context = LocalContext.current
    val listState = rememberLazyListState()

    var studioOpen by remember { mutableStateOf(false) }
    var studioTab by remember { mutableIntStateOf(0) } // 0 = Chấm nhịp, 1 = Soạn chữ
    var copiedFeedback by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }

    var showCustomQuery by remember { mutableStateOf(false) }
    var queryTitle by remember(track?.id) { mutableStateOf(track?.title.orEmpty()) }
    var queryArtist by remember(track?.id) { mutableStateOf(track?.artist.orEmpty()) }

    var rawDraft by remember(rawLyrics) { mutableStateOf(rawLyrics) }
    val studioRows = remember { mutableStateListOf<StudioRow>() }
    var selectedStudioIdx by remember { mutableIntStateOf(0) }

    fun loadStudioFromText(sourceText: String) {
        studioRows.clear()
        val parsed = sourceText.split('\n', '\r')
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .map { line ->
                val m = LRC_TAG_REGEX.find(line)
                val timeSec = m?.value?.let { tag ->
                    val inside = tag.removePrefix("[").removeSuffix("]")
                    val colonSplit = inside.split(':')
                    if (colonSplit.size == 2) {
                        val min = colonSplit[0].toDoubleOrNull() ?: 0.0
                        val sec = colonSplit[1].replace(':', '.').toDoubleOrNull() ?: 0.0
                        min * 60.0 + sec
                    } else null
                }
                val clean = line.replace(LRC_TAG_REGEX, "").trim()
                StudioRow(text = clean.ifBlank { line }, timeSec = timeSec)
            }
        studioRows.addAll(parsed)
        selectedStudioIdx = 0
    }

    fun exportStudioToLrc(): String = studioRows.joinToString("\n") { row ->
        if (row.timeSec != null) {
            "[${formatLrcTime(row.timeSec)}]${row.text}"
        } else {
            row.text
        }
    }

    LaunchedEffect(openEditorSeq) {
        if (openEditorSeq > 0) {
            rawDraft = rawLyrics
            loadStudioFromText(rawLyrics)
            studioTab = if (rawLyrics.isBlank()) 1 else 0
            studioOpen = true
        }
    }

    LaunchedEffect(track?.id) {
        studioOpen = false
        confirmDelete = false
        showCustomQuery = false
    }

    LaunchedEffect(activeIndex) {
        if (!studioOpen && activeIndex >= 0 && activeIndex < lyrics.size) {
            listState.animateScrollToItem(index = (activeIndex - 2).coerceAtLeast(0))
        }
    }

    val currentPosSec = positionMs / 1000.0
    val durationSec = (durationMs / 1000.0).coerceAtLeast(1.0)

    Box(modifier = modifier.fillMaxSize()) {
        if (studioOpen) {
            // Inline 2-Tab LRC Studio (Chấm nhịp | Soạn chữ)
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xE60F172A))
                    .padding(10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        StudioTabPill(
                            selected = studioTab == 0,
                            label = "Chấm nhịp",
                            accent = palette.accent,
                            onClick = {
                                if (studioTab == 1) loadStudioFromText(rawDraft)
                                studioTab = 0
                            },
                        )
                        StudioTabPill(
                            selected = studioTab == 1,
                            label = "Soạn chữ",
                            accent = palette.accent,
                            onClick = {
                                if (studioTab == 0 && studioRows.isNotEmpty()) rawDraft = exportStudioToLrc()
                                studioTab = 1
                            },
                        )
                    }
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        if (rawLyrics.isNotBlank()) {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .size(26.dp)
                                    .clip(RoundedCornerShape(7.dp))
                                    .background(Color.White.copy(alpha = 0.14f))
                                    .clickable {
                                        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                        cm?.setPrimaryClip(ClipData.newPlainText("Lyrics", rawLyrics))
                                        copiedFeedback = true
                                    },
                            ) {
                                Icon(
                                    imageVector = if (copiedFeedback) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                                    contentDescription = "Chép lời",
                                    tint = if (copiedFeedback) Color(0xFF86EFAC) else Color.White,
                                    modifier = Modifier.size(14.dp),
                                )
                            }
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .size(26.dp)
                                    .clip(RoundedCornerShape(7.dp))
                                    .background(if (confirmDelete) Color(0xFFDC2626) else Color.White.copy(alpha = 0.14f))
                                    .clickable {
                                        if (confirmDelete) {
                                            confirmDelete = false
                                            onDeleteLyrics()
                                            studioOpen = false
                                        } else {
                                            confirmDelete = true
                                        }
                                    },
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.DeleteOutline,
                                    contentDescription = if (confirmDelete) "Xác nhận xóa lời" else "Xóa lời",
                                    tint = if (confirmDelete) Color.White else Color(0xFFFCA5A5),
                                    modifier = Modifier.size(14.dp),
                                )
                            }
                        }
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(palette.accent)
                                .clickable {
                                    val output = if (studioTab == 0) exportStudioToLrc() else rawDraft
                                    onSaveLyrics(output)
                                    studioOpen = false
                                }
                                .padding(horizontal = 10.dp, vertical = 5.dp),
                        ) {
                            Text("Lưu lời", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Color.White)
                        }
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color.White.copy(alpha = 0.14f))
                                .clickable {
                                    confirmDelete = false
                                    studioOpen = false
                                }
                                .padding(horizontal = 8.dp, vertical = 5.dp),
                        ) {
                            Text("Đóng", fontSize = 11.sp, color = Color.White)
                        }
                    }
                }

                if (studioTab == 0) {
                    // Transport + Quick Tap-to-Stamp controls
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(Color.White.copy(alpha = 0.09f))
                            .padding(horizontal = 8.dp, vertical = 6.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            StudioMiniBtn(icon = Icons.Rounded.Replay5, label = "-2s") {
                                onSeekToSec((currentPosSec - 2.0).coerceAtLeast(0.0))
                            }
                            StudioMiniBtn(
                                icon = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                label = if (isPlaying) "Dừng" else "Phát",
                                highlight = true,
                                accent = palette.accent,
                            ) { onTogglePlayPause() }
                            StudioMiniBtn(icon = Icons.Rounded.Forward5, label = "+2s") {
                                onSeekToSec((currentPosSec + 2.0).coerceAtMost(durationSec))
                            }
                        }
                        Text(
                            text = formatLrcTime(currentPosSec),
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Bold,
                            color = palette.karaokeHighlight,
                        )
                    }

                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(8.dp))
                                .background(palette.accent)
                                .clickable(enabled = studioRows.isNotEmpty()) {
                                    if (selectedStudioIdx in studioRows.indices) {
                                        val row = studioRows[selectedStudioIdx]
                                        studioRows[selectedStudioIdx] = row.copy(timeSec = currentPosSec)
                                        if (selectedStudioIdx < studioRows.lastIndex) {
                                            selectedStudioIdx++
                                        }
                                    }
                                }
                                .padding(vertical = 6.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                Icon(Icons.Rounded.Timer, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                                Text("Chấm mốc", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Color.White)
                            }
                        }

                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color(0xFF059669))
                                .clickable(enabled = studioRows.isNotEmpty()) {
                                    val count = studioRows.size.coerceAtLeast(1)
                                    val usableDur = (durationSec * 0.90).coerceAtLeast(count * 1.5)
                                    val lead = (durationSec * 0.05).coerceIn(1.0, 10.0)
                                    val step = usableDur / count
                                    for (i in studioRows.indices) {
                                        studioRows[i] = studioRows[i].copy(timeSec = lead + i * step)
                                    }
                                }
                                .padding(horizontal = 9.dp, vertical = 6.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = Color.White, modifier = Modifier.size(13.dp))
                                Text("Tự bắt nhịp", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                            }
                        }
                    }

                    if (studioRows.isEmpty()) {
                        Box(contentAlignment = Alignment.Center, modifier = Modifier.weight(1f).fillMaxWidth()) {
                            Text(
                                text = "Chưa có dòng lời. Chuyển sang tab Soạn chữ để dán lời trước.",
                                fontSize = 12.sp,
                                color = Color.White.copy(alpha = 0.72f),
                                textAlign = TextAlign.Center,
                            )
                        }
                    } else {
                        LazyColumn(
                            verticalArrangement = Arrangement.spacedBy(5.dp),
                            modifier = Modifier.weight(1f).fillMaxWidth(),
                        ) {
                            itemsIndexed(studioRows) { idx, row ->
                                val isSel = idx == selectedStudioIdx
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(if (isSel) palette.accent.copy(alpha = 0.28f) else Color.White.copy(alpha = 0.06f))
                                        .border(
                                            1.dp,
                                            if (isSel) palette.karaokeHighlight else Color.Transparent,
                                            RoundedCornerShape(8.dp),
                                        )
                                        .clickable {
                                            selectedStudioIdx = idx
                                            row.timeSec?.let(onSeekToSec)
                                        }
                                        .padding(horizontal = 8.dp, vertical = 6.dp),
                                ) {
                                    Text(
                                        text = if (row.timeSec != null) "[${formatLrcTime(row.timeSec)}]" else "[--:--]",
                                        fontSize = 10.5.sp,
                                        fontFamily = FontFamily.Monospace,
                                        color = if (row.timeSec != null) palette.karaokeHighlight else Color.White.copy(alpha = 0.45f),
                                    )
                                    Text(
                                        text = row.text,
                                        fontSize = 12.sp,
                                        color = Color.White,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    if (row.timeSec != null) {
                                        Icon(
                                            imageVector = Icons.Rounded.Close,
                                            contentDescription = "Xóa mốc",
                                            tint = Color.White.copy(alpha = 0.65f),
                                            modifier = Modifier
                                                .size(15.dp)
                                                .clickable { studioRows[idx] = row.copy(timeSec = null) },
                                        )
                                    }
                                }
                            }
                        }
                    }
                } else {
                    OutlinedTextField(
                        value = rawDraft,
                        onValueChange = { rawDraft = it },
                        placeholder = { Text("[00:12.50] Dán lời bài hát hoặc chữ thuần...", color = Color.White.copy(alpha = 0.5f), fontSize = 12.sp) },
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White,
                            focusedBorderColor = palette.accent,
                            unfocusedBorderColor = Color.White.copy(alpha = 0.35f),
                            focusedContainerColor = Color.White.copy(alpha = 0.06f),
                            unfocusedContainerColor = Color.White.copy(alpha = 0.04f),
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                    )
                    Row(
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color.White.copy(alpha = 0.12f))
                                .clickable {
                                    rawDraft = rawDraft.replace(LRC_TAG_REGEX, "").trim()
                                }
                                .padding(horizontal = 10.dp, vertical = 5.dp),
                        ) {
                            Text("Xóa mốc [mm:ss]", fontSize = 11.sp, color = Color.White)
                        }
                        Text("${rawDraft.lines().count { it.isNotBlank() }} dòng", fontSize = 11.sp, color = Color.White.copy(alpha = 0.65f))
                    }
                }
            }
        } else if (lyrics.isEmpty()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 20.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    text = "Chưa có lời bài hát (.lrc)",
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color.White,
                    textAlign = TextAlign.Center,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = "Tìm lời karaoke online hoặc tự tạo lời LRC offline.",
                    fontSize = 11.5.sp,
                    color = Color.White.copy(alpha = 0.78f),
                    textAlign = TextAlign.Center,
                )
                if (searchError.isNotBlank()) {
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = searchError,
                        fontSize = 11.sp,
                        color = Color(0xFFFCA5A5),
                        textAlign = TextAlign.Center,
                    )
                }

                if (showCustomQuery) {
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedTextField(
                            value = queryTitle,
                            onValueChange = { queryTitle = it },
                            placeholder = { Text("Tên bài", fontSize = 11.sp, color = Color.White.copy(alpha = 0.5f)) },
                            singleLine = true,
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedTextColor = Color.White,
                                unfocusedTextColor = Color.White,
                                focusedBorderColor = palette.accent,
                                unfocusedBorderColor = Color.White.copy(alpha = 0.4f),
                            ),
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = queryArtist,
                            onValueChange = { queryArtist = it },
                            placeholder = { Text("Ca sĩ", fontSize = 11.sp, color = Color.White.copy(alpha = 0.5f)) },
                            singleLine = true,
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedTextColor = Color.White,
                                unfocusedTextColor = Color.White,
                                focusedBorderColor = palette.accent,
                                unfocusedBorderColor = Color.White.copy(alpha = 0.4f),
                            ),
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                Spacer(Modifier.height(10.dp))

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        enabled = track != null && !isSearchingOnline,
                        onClick = {
                            if (showCustomQuery) {
                                onSearchOnline(queryTitle, queryArtist)
                            } else {
                                onSearchOnline(null, null)
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = palette.accent),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                    ) {
                        if (isSearchingOnline) {
                            CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp, color = Color.White)
                        } else {
                            Icon(Icons.Rounded.Search, contentDescription = null, modifier = Modifier.size(15.dp))
                        }
                        Spacer(Modifier.width(5.dp))
                        Text(if (isSearchingOnline) "Đang tìm..." else "Tìm lời online", fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                    }

                    OutlinedButton(
                        onClick = {
                            rawDraft = rawLyrics
                            loadStudioFromText(rawLyrics)
                            studioTab = 1
                            studioOpen = true
                        },
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = Color.White.copy(alpha = 0.14f),
                            contentColor = Color.White,
                        ),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                    ) {
                        Icon(Icons.Rounded.EditNote, contentDescription = null, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Tự tạo lời", fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                }

                Spacer(Modifier.height(4.dp))
                Text(
                    text = if (showCustomQuery) "Ẩn sửa tên tìm" else "Sửa tên tìm",
                    fontSize = 11.sp,
                    color = Color.White.copy(alpha = 0.72f),
                    modifier = Modifier
                        .clickable { showCustomQuery = !showCustomQuery }
                        .padding(horizontal = 8.dp, vertical = 2.dp),
                )
            }
        } else {
            LazyColumn(
                state = listState,
                contentPadding = PaddingValues(horizontal = 18.dp, vertical = 34.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxSize(),
            ) {
                itemsIndexed(lyrics) { idx, line ->
                    val isActive = idx == activeIndex
                    val wipeFraction = if (isActive && line.timeSec != null) {
                        val nextTime = lyrics.getOrNull(idx + 1)?.timeSec ?: (line.timeSec + 4.0)
                        val span = (nextTime - line.timeSec).coerceIn(0.6, 12.0)
                        ((currentPosSec - line.timeSec) / span).toFloat().coerceIn(0f, 1f)
                    } else 0f

                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .then(
                                if (isActive) {
                                    Modifier
                                        .background(palette.accent.copy(alpha = 0.22f))
                                        .border(1.dp, palette.karaokeHighlight.copy(alpha = 0.75f), RoundedCornerShape(12.dp))
                                } else Modifier
                            )
                            .clickable(enabled = line.timeSec != null) {
                                line.timeSec?.let(onSeekToSec)
                            }
                            .padding(vertical = 7.dp, horizontal = 12.dp),
                    ) {
                        if (isActive) {
                            val words = remember(line.text) {
                                line.text.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
                            }
                            val weights = remember(words) {
                                words.map { it.length.coerceAtLeast(1).toFloat() + 0.35f }
                            }
                            val totalWeight = remember(weights) { weights.sum().coerceAtLeast(1f) }
                            var cumWeight = 0f

                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                for (wIdx in words.indices) {
                                    val word = words[wIdx]
                                    val wWeight = weights[wIdx]
                                    val startFrac = cumWeight / totalWeight
                                    val endFrac = (cumWeight + wWeight) / totalWeight
                                    cumWeight += wWeight
                                    val wordProgress = ((wipeFraction - startFrac) / (endFrac - startFrac).coerceAtLeast(0.001f))
                                        .coerceIn(0f, 1f)

                                    Box(contentAlignment = Alignment.CenterStart) {
                                        Text(
                                            text = word,
                                            fontSize = 16.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = Color.White.copy(alpha = 0.50f),
                                            maxLines = 1,
                                            softWrap = false,
                                        )
                                        if (wordProgress > 0.005f) {
                                            Text(
                                                text = word,
                                                fontSize = 16.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = palette.karaokeHighlight,
                                                maxLines = 1,
                                                softWrap = false,
                                                modifier = Modifier.drawWithContent {
                                                    clipRect(right = size.width * wordProgress) {
                                                        this@drawWithContent.drawContent()
                                                    }
                                                },
                                            )
                                        }
                                    }
                                }
                            }
                        } else {
                            Text(
                                text = line.text,
                                fontSize = 13.5.sp,
                                fontWeight = FontWeight.Medium,
                                color = Color.White.copy(alpha = 0.74f),
                                textAlign = TextAlign.Center,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                }
            }

            // Compact bottom-right Edit-only button
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(10.dp)
                    .size(34.dp)
                    .clip(CircleShape)
                    .background(Color.Black.copy(alpha = 0.48f))
                    .border(1.dp, Color.White.copy(alpha = 0.34f), CircleShape)
                    .clickable {
                        rawDraft = rawLyrics
                        loadStudioFromText(rawLyrics)
                        copiedFeedback = false
                        confirmDelete = false
                        studioTab = if (rawLyrics.isBlank()) 1 else 0
                        studioOpen = true
                    },
            ) {
                Icon(
                    imageVector = Icons.Rounded.Edit,
                    contentDescription = "Sửa lời bài hát",
                    tint = Color.White,
                    modifier = Modifier.size(16.dp),
                )
            }
        }
    }
}

@Composable
private fun LyricsActionChip(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    tint: Color = Color.White,
    onClick: () -> Unit,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(3.dp),
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 5.dp, vertical = 3.dp),
    ) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(13.dp))
        Text(label, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = tint)
    }
}

@Composable
private fun StudioTabPill(
    selected: Boolean,
    label: String,
    accent: Color,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .background(if (selected) accent else Color.White.copy(alpha = 0.12f))
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 5.dp),
    ) {
        Text(label, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Color.White)
    }
}

@Composable
private fun StudioMiniBtn(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    highlight: Boolean = false,
    accent: Color = Color.White,
    onClick: () -> Unit,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        modifier = Modifier
            .clip(RoundedCornerShape(7.dp))
            .background(if (highlight) accent else Color.White.copy(alpha = 0.14f))
            .clickable(onClick = onClick)
            .padding(horizontal = 7.dp, vertical = 4.dp),
    ) {
        Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(13.dp))
        Text(label, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
    }
}

private fun formatLrcTime(sec: Double): String {
    val safe = sec.coerceAtLeast(0.0)
    val min = (safe / 60.0).toInt()
    val rem = safe - min * 60.0
    return String.format(Locale.US, "%02d:%05.2f", min, rem)
}
