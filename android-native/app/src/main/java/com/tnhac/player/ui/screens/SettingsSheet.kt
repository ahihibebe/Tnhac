package com.tnhac.player.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.PrimaryTabRow
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tnhac.player.model.AppearanceSettings
import com.tnhac.player.model.EqPreset
import com.tnhac.player.model.HapticStrength
import com.tnhac.player.model.VisualizerMode
import com.tnhac.player.player.PlayerUiState
import com.tnhac.player.ui.theme.ACCENT_COLOR_PRESETS
import com.tnhac.player.ui.theme.VISUALIZER_COLOR_PRESETS

private const val INFO_FACEBOOK_URL = "https://www.facebook.com/truongalone"
private const val INFO_MESSENGER_URL = "https://m.me/truongalone"
private const val INFO_BANK_NAME = "MB Bank"
private const val INFO_BANK_ACCOUNT = "220011026789"

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun SettingsSheet(
    state: PlayerUiState,
    onDismiss: () -> Unit,
    onUpdateAppearance: ((AppearanceSettings) -> AppearanceSettings, Boolean) -> Unit,
    onPreviewHaptic: (HapticStrength) -> Unit,
    onPickWallpaper: () -> Unit,
    onSaveServerUrl: (String) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var activeTab by remember { mutableIntStateOf(0) }
    var serverDraft by remember(state.serverUrl) { mutableStateOf(state.serverUrl) }
    var copiedKey by remember { mutableStateOf<String?>(null) }

    val context = LocalContext.current
    val copyToClipboard = { text: String ->
        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        cm?.setPrimaryClip(ClipData.newPlainText("TNhac", text))
    }
    val appearance = state.appearance

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = Color(0xFFF8FAFC),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight(0.86f),
        ) {
            PrimaryTabRow(selectedTabIndex = activeTab) {
                Tab(selected = activeTab == 0, onClick = { activeTab = 0 }, text = { Text("Giao diện") })
                Tab(selected = activeTab == 1, onClick = { activeTab = 1 }, text = { Text("Equalizer") })
                Tab(selected = activeTab == 2, onClick = { activeTab = 2 }, text = { Text("Thông tin") })
            }

            Column(
                verticalArrangement = Arrangement.spacedBy(16.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
            ) {
                when (activeTab) {
                    0 -> {
                        Text("Kiểu hiển thị trình phát", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            VisualizerMode.entries.forEach { mode ->
                                FilterChip(
                                    selected = appearance.visualizerMode == mode,
                                    onClick = {
                                        onUpdateAppearance({ it.copy(visualizerMode = mode) }, false)
                                    },
                                    label = { Text(mode.label, fontSize = 12.sp) },
                                )
                            }
                        }

                        Text("Màu sóng / hiệu ứng", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            VISUALIZER_COLOR_PRESETS.forEach { preset ->
                                val selected = appearance.barColorHex == preset.hex
                                Box(
                                    contentAlignment = Alignment.Center,
                                    modifier = Modifier
                                        .size(34.dp)
                                        .clip(CircleShape)
                                        .background(Color(preset.hex))
                                        .border(
                                            width = if (selected) 3.dp else 1.dp,
                                            color = if (selected) Color(0xFF0F172A) else Color(0xFFCBD5E1),
                                            shape = CircleShape,
                                        )
                                        .clickable {
                                            onUpdateAppearance({ it.copy(barColorHex = preset.hex) }, false)
                                        },
                                ) {
                                    if (selected) {
                                        Icon(
                                            imageVector = Icons.Rounded.Check,
                                            contentDescription = preset.label,
                                            tint = if (preset.hex == 0xFFFFFFFFL) Color(0xFF0F172A) else Color.White,
                                            modifier = Modifier.size(16.dp),
                                        )
                                    }
                                }
                            }
                        }

                        Text("Màu chủ đạo giao diện", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            ACCENT_COLOR_PRESETS.forEach { preset ->
                                val selected = appearance.themeColorHex == preset.hex
                                Box(
                                    contentAlignment = Alignment.Center,
                                    modifier = Modifier
                                        .size(34.dp)
                                        .clip(CircleShape)
                                        .background(Color(preset.hex))
                                        .border(
                                            width = if (selected) 3.dp else 1.dp,
                                            color = if (selected) Color(0xFF0F172A) else Color(0xFFCBD5E1),
                                            shape = CircleShape,
                                        )
                                        .clickable {
                                            onUpdateAppearance({ it.copy(themeColorHex = preset.hex) }, false)
                                        },
                                ) {
                                    if (selected) {
                                        Icon(
                                            imageVector = Icons.Rounded.Check,
                                            contentDescription = preset.label,
                                            tint = Color.White,
                                            modifier = Modifier.size(16.dp),
                                        )
                                    }
                                }
                            }
                        }

                        HorizontalDivider()

                        Text("Ảnh nền & độ mờ", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            OutlinedButton(onClick = onPickWallpaper) {
                                Icon(Icons.Rounded.Image, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Chọn ảnh nền")
                            }
                            if (appearance.wallpaperUri.isNotBlank()) {
                                OutlinedButton(
                                    onClick = { onUpdateAppearance({ it.copy(wallpaperUri = "") }, false) }
                                ) {
                                    Text("Xóa nền")
                                }
                            }
                        }

                        Text("Độ phủ trắng nền (${(appearance.whiteVeilOpacity * 100).toInt()}%)", fontSize = 12.sp)
                        Slider(
                            value = appearance.whiteVeilOpacity,
                            onValueChange = { v -> onUpdateAppearance({ it.copy(whiteVeilOpacity = v) }, false) },
                            valueRange = 0.2f..0.95f,
                        )

                        Text("Độ mờ ảnh nền (${appearance.blurRadiusDp.toInt()} dp)", fontSize = 12.sp)
                        Slider(
                            value = appearance.blurRadiusDp,
                            onValueChange = { v -> onUpdateAppearance({ it.copy(blurRadiusDp = v) }, false) },
                            valueRange = 0f..24f,
                        )

                        HorizontalDivider()

                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column {
                                Text("Chế độ rung phản hồi", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                Text("Rung nhẹ khi bấm nút điều khiển", fontSize = 12.sp, color = Color(0xFF64748B))
                            }
                            Switch(
                                checked = appearance.hapticsEnabled,
                                onCheckedChange = { checked ->
                                    onUpdateAppearance({ it.copy(hapticsEnabled = checked) }, checked)
                                },
                            )
                        }

                        if (appearance.hapticsEnabled) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                HapticStrength.entries.forEach { strength ->
                                    FilterChip(
                                        selected = appearance.hapticStrength == strength,
                                        onClick = {
                                            onUpdateAppearance({ it.copy(hapticStrength = strength) }, false)
                                            onPreviewHaptic(strength)
                                        },
                                        label = { Text(strength.label, fontSize = 12.sp) },
                                    )
                                }
                            }
                        }

                        HorizontalDivider()

                        Text("Máy chủ nhạc Online (tuỳ chọn)", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        OutlinedTextField(
                            value = serverDraft,
                            onValueChange = { serverDraft = it },
                            placeholder = { Text("https://your-tnhac-server.run.app") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Button(
                            onClick = { onSaveServerUrl(serverDraft) },
                            modifier = Modifier.align(Alignment.End),
                        ) {
                            Text("Lưu & kết nối Online")
                        }
                    }

                    1 -> {
                        Text("Chế độ Equalizer 5 băng tần", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            EqPreset.entries.forEach { preset ->
                                FilterChip(
                                    selected = appearance.eqPreset == preset,
                                    onClick = {
                                        onUpdateAppearance({ it.copy(eqPreset = preset) }, false)
                                    },
                                    label = { Text(preset.label, fontSize = 12.sp) },
                                )
                            }
                        }

                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = Color.White,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            val labels = listOf("60Hz", "230Hz", "910Hz", "3.6kHz", "14kHz")
                            Row(
                                horizontalArrangement = Arrangement.SpaceEvenly,
                                verticalAlignment = Alignment.Bottom,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(16.dp)
                                    .height(140.dp),
                            ) {
                                appearance.eqPreset.gainsDb.forEachIndexed { idx, db ->
                                    val norm = ((db + 6f) / 12f).coerceIn(0.1f, 1f)
                                    Column(
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.Bottom,
                                        modifier = Modifier.fillMaxHeight(),
                                    ) {
                                        Text("${if (db >= 0) "+" else ""}${db.toInt()}dB", fontSize = 10.sp, color = Color(0xFF64748B))
                                        Spacer(Modifier.height(4.dp))
                                        Box(
                                            modifier = Modifier
                                                .width(18.dp)
                                                .height((norm * 82f).dp)
                                                .clip(RoundedCornerShape(9.dp))
                                                .background(MaterialTheme.colorScheme.primary)
                                        )
                                        Spacer(Modifier.height(6.dp))
                                        Text(labels[idx], fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                        }
                    }

                    2 -> {
                        Text("Trình Phát TNhạc (Native Android)", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                        Text(
                            text = "Phát nhạc offline & trực tuyến thuần Android Kotlin, Jetpack Compose và Media3 ExoPlayer — tối ưu pin, chuyển bài nền liên tục.",
                            fontSize = 13.sp,
                            color = Color(0xFF475569),
                        )

                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = Color.White,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column {
                                InfoLinkRow(
                                    label = "Facebook · truongalone",
                                    copied = copiedKey == "fb",
                                    onOpen = {
                                        runCatching {
                                            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(INFO_FACEBOOK_URL))
                                            context.startActivity(intent)
                                        }
                                    },
                                    onCopy = {
                                        copyToClipboard(INFO_FACEBOOK_URL)
                                        copiedKey = "fb"
                                    },
                                )
                                HorizontalDivider()
                                InfoLinkRow(
                                    label = "Messenger · truongalone",
                                    copied = copiedKey == "msg",
                                    onOpen = {
                                        runCatching {
                                            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(INFO_MESSENGER_URL))
                                            context.startActivity(intent)
                                        }
                                    },
                                    onCopy = {
                                        copyToClipboard(INFO_MESSENGER_URL)
                                        copiedKey = "msg"
                                    },
                                )
                                HorizontalDivider()
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 14.dp, vertical = 10.dp),
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(INFO_BANK_NAME, fontSize = 12.sp, color = Color(0xFF64748B))
                                        Text(INFO_BANK_ACCOUNT, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                                    }
                                    OutlinedButton(onClick = {
                                        copyToClipboard(INFO_BANK_ACCOUNT)
                                        copiedKey = "bank"
                                    }) {
                                        Text(if (copiedKey == "bank") "Đã chép" else "Chép STK", fontSize = 12.sp)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun InfoLinkRow(
    label: String,
    copied: Boolean,
    onOpen: () -> Unit,
    onCopy: () -> Unit,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpen)
            .padding(horizontal = 14.dp, vertical = 10.dp),
    ) {
        Text(
            text = label,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.weight(1f),
        )
        IconButton(onClick = onOpen, modifier = Modifier.size(32.dp)) {
            Icon(Icons.Rounded.OpenInNew, contentDescription = "Mở liên kết", modifier = Modifier.size(18.dp))
        }
        IconButton(onClick = onCopy, modifier = Modifier.size(32.dp)) {
            Icon(
                imageVector = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                contentDescription = "Chép liên kết",
                tint = if (copied) Color(0xFF10B981) else Color(0xFF64748B),
                modifier = Modifier.size(18.dp),
            )
        }
    }
}
