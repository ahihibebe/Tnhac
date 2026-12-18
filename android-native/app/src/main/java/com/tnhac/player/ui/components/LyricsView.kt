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
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tnhac.player.model.LyricLine
import com.tnhac.player.ui.theme.LocalTnhacPalette

@Composable
fun InlineStageLyricsOverlay(
    lyrics: List<LyricLine>,
    rawLyrics: String,
    activeIndex: Int,
    openEditorSeq: Int,
    onSeekToSec: (Double) -> Unit,
    onSaveLyrics: (String) -> Unit,
    onDeleteLyrics: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val context = LocalContext.current
    val listState = rememberLazyListState()
    var showEditor by remember { mutableStateOf(false) }
    var showActionsMenu by remember { mutableStateOf(false) }
    var copiedFeedback by remember { mutableStateOf(false) }
    var draftText by remember(rawLyrics) { mutableStateOf(rawLyrics) }

    LaunchedEffect(openEditorSeq) {
        if (openEditorSeq > 0) {
            draftText = rawLyrics
            showEditor = true
        }
    }

    LaunchedEffect(activeIndex) {
        if (activeIndex >= 0 && activeIndex < lyrics.size) {
            listState.animateScrollToItem(
                index = (activeIndex - 2).coerceAtLeast(0),
            )
        }
    }

    Box(modifier = modifier.fillMaxSize()) {
        if (lyrics.isEmpty()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 24.dp, vertical = 20.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    text = "Chưa có lời bài hát (.lrc)",
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color.White,
                    textAlign = TextAlign.Center,
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    text = "Ứng dụng tự quét tệp .lrc cùng tên trong thư mục nhạc, hoặc bạn có thể tự tạo / dán lời offline.",
                    fontSize = 12.sp,
                    color = Color.White.copy(alpha = 0.78f),
                    textAlign = TextAlign.Center,
                )
                Spacer(Modifier.height(14.dp))
                OutlinedButton(
                    onClick = {
                        draftText = rawLyrics
                        showEditor = true
                    },
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = Color.White.copy(alpha = 0.16f),
                        contentColor = Color.White,
                    ),
                ) {
                    Icon(Icons.Rounded.EditNote, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Tự tạo lời LRC", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        } else {
            LazyColumn(
                state = listState,
                contentPadding = PaddingValues(horizontal = 20.dp, vertical = 34.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxSize(),
            ) {
                itemsIndexed(lyrics) { idx, line ->
                    val isActive = idx == activeIndex
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .then(
                                if (isActive) {
                                    Modifier
                                        .background(palette.accent.copy(alpha = 0.24f))
                                        .border(1.dp, palette.karaokeHighlight.copy(alpha = 0.75f), RoundedCornerShape(12.dp))
                                } else Modifier
                            )
                            .clickable(enabled = line.timeSec != null) {
                                line.timeSec?.let(onSeekToSec)
                            }
                            .padding(vertical = 6.dp, horizontal = 10.dp),
                    ) {
                        Text(
                            text = line.text,
                            fontSize = if (isActive) 16.sp else 13.5.sp,
                            fontWeight = if (isActive) FontWeight.Bold else FontWeight.Medium,
                            color = if (isActive) palette.karaokeHighlight else Color.White.copy(alpha = 0.74f),
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        }

        // Bottom-right pencil action button (Edit / Copy / Delete) matching TTPodVisualizer
        Box(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(10.dp),
        ) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(34.dp)
                    .clip(CircleShape)
                    .background(Color.Black.copy(alpha = 0.48f))
                    .border(1.dp, Color.White.copy(alpha = 0.28f), CircleShape)
                    .clickable { showActionsMenu = true },
            ) {
                Icon(
                    imageVector = Icons.Rounded.Edit,
                    contentDescription = "Tùy chọn lời bài hát",
                    tint = Color.White,
                    modifier = Modifier.size(16.dp),
                )
            }

            DropdownMenu(
                expanded = showActionsMenu,
                onDismissRequest = { showActionsMenu = false },
            ) {
                DropdownMenuItem(
                    text = { Text("Sửa / Tự tạo lời LRC", fontSize = 13.sp) },
                    leadingIcon = { Icon(Icons.Rounded.EditNote, contentDescription = null, modifier = Modifier.size(18.dp)) },
                    onClick = {
                        showActionsMenu = false
                        draftText = rawLyrics
                        showEditor = true
                    },
                )
                if (rawLyrics.isNotBlank()) {
                    DropdownMenuItem(
                        text = { Text(if (copiedFeedback) "Đã chép lời" else "Chép lời bài hát", fontSize = 13.sp) },
                        leadingIcon = {
                            Icon(
                                imageVector = if (copiedFeedback) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                                contentDescription = null,
                                modifier = Modifier.size(18.dp),
                            )
                        },
                        onClick = {
                            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                            cm?.setPrimaryClip(ClipData.newPlainText("Lyrics", rawLyrics))
                            copiedFeedback = true
                            showActionsMenu = false
                        },
                    )
                    DropdownMenuItem(
                        text = { Text("Xóa lời bài hát", fontSize = 13.sp, color = Color(0xFFDC2626)) },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Rounded.DeleteOutline,
                                contentDescription = null,
                                tint = Color(0xFFDC2626),
                                modifier = Modifier.size(18.dp),
                            )
                        },
                        onClick = {
                            showActionsMenu = false
                            onDeleteLyrics()
                        },
                    )
                }
            }
        }
    }

    if (showEditor) {
        AlertDialog(
            onDismissRequest = { showEditor = false },
            title = { Text("Chỉnh sửa lời bài hát (.lrc)", fontWeight = FontWeight.Bold) },
            text = {
                OutlinedTextField(
                    value = draftText,
                    onValueChange = { draftText = it },
                    placeholder = { Text("[00:12.50] Dán lời LRC hoặc văn bản...") },
                    minLines = 7,
                    maxLines = 13,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                Button(onClick = {
                    onSaveLyrics(draftText)
                    showEditor = false
                }) {
                    Text("Lưu lời")
                }
            },
            dismissButton = {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    TextButton(onClick = { showEditor = false }) {
                        Text("Hủy")
                    }
                }
            },
        )
    }
}
