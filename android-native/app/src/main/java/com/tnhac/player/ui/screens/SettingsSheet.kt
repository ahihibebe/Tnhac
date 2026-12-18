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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AdminPanelSettings
import androidx.compose.material.icons.rounded.Chat
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Equalizer
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.RestartAlt
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Vibration
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.PrimaryScrollableTabRow
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tnhac.player.model.AppearanceSettings
import com.tnhac.player.model.DEFAULT_MARQUEE_LINES
import com.tnhac.player.model.EqPreset
import com.tnhac.player.model.HapticStrength
import com.tnhac.player.model.PlayButtonStyle
import com.tnhac.player.model.SeekbarStyle
import com.tnhac.player.model.UiThemeColor
import com.tnhac.player.player.PlayerUiState
import com.tnhac.player.ui.components.TrackCoverImage
import com.tnhac.player.ui.theme.LocalTnhacPalette
import com.tnhac.player.ui.theme.VISUALIZER_COLOR_PRESETS
import com.tnhac.player.ui.theme.paletteForColor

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
    onPickDefaultCover: () -> Unit,
    onPickOfflineFolder: () -> Unit,
    onClearOffline: () -> Unit,
    onSaveServerUrl: (String) -> Unit,
) {
    val palette = LocalTnhacPalette.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var activeTab by remember { mutableIntStateOf(0) }
    val appearance = state.appearance

    var serverDraft by remember(state.serverUrl) { mutableStateOf(state.serverUrl) }
    var marqueeDraft by remember(appearance.marqueeLines) {
        mutableStateOf(appearance.marqueeLines.joinToString("\n"))
    }
    var copiedKey by remember { mutableStateOf<String?>(null) }

    val context = LocalContext.current
    val copyToClipboard = { text: String ->
        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        cm?.setPrimaryClip(ClipData.newPlainText("TNhac", text))
    }

    val tabTitles = listOf("Ảnh nền", "Hiệu ứng", "Hiển thị", "Quản trị", "Info")

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = Color(0xFFF8FAFC),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight(0.88f),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 4.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Rounded.Settings, contentDescription = null, tint = palette.accent, modifier = Modifier.size(18.dp))
                    Text("Cài đặt", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = Color(0xFF0F172A))
                }
                IconButton(onClick = onDismiss, modifier = Modifier.size(32.dp)) {
                    Icon(Icons.Rounded.Close, contentDescription = "Đóng", tint = Color(0xFF64748B))
                }
            }

            PrimaryScrollableTabRow(
                selectedTabIndex = activeTab,
                containerColor = Color(0xFFF8FAFC),
                edgePadding = 12.dp,
            ) {
                tabTitles.forEachIndexed { idx, label ->
                    Tab(
                        selected = activeTab == idx,
                        onClick = { activeTab = idx },
                        text = {
                            Text(
                                text = label,
                                fontSize = 12.5.sp,
                                fontWeight = if (activeTab == idx) FontWeight.Bold else FontWeight.Medium,
                                color = if (activeTab == idx) palette.accent else Color(0xFF64748B),
                            )
                        },
                    )
                }
            }

            Column(
                verticalArrangement = Arrangement.spacedBy(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
            ) {
                when (activeTab) {
                    // 1. Ảnh nền
                    0 -> {
                        Text("Ảnh nền ứng dụng", fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = onPickWallpaper) {
                                Icon(Icons.Rounded.Image, contentDescription = null, modifier = Modifier.size(17.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Chọn ảnh từ máy", fontSize = 12.sp)
                            }
                            if (appearance.wallpaperUri.isNotBlank()) {
                                OutlinedButton(onClick = { onUpdateAppearance({ it.copy(wallpaperUri = "") }, false) }) {
                                    Text("Xóa nền", fontSize = 12.sp)
                                }
                            }
                        }

                        SettingSliderRow(
                            label = "Độ phủ trắng nền",
                            value = appearance.whiteVeilOpacity,
                            range = 0.20f..0.95f,
                            displayText = "${(appearance.whiteVeilOpacity * 100).toInt()}%",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(whiteVeilOpacity = v) }, false) },
                        )
                        SettingSliderRow(
                            label = "Khung trình phát",
                            value = appearance.cardOpacity,
                            range = 0.35f..0.98f,
                            displayText = "${(appearance.cardOpacity * 100).toInt()}%",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(cardOpacity = v) }, false) },
                        )
                        SettingSliderRow(
                            label = "Tab & Mini bar",
                            value = appearance.barOpacity,
                            range = 0.25f..0.98f,
                            displayText = "${(appearance.barOpacity * 100).toInt()}%",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(barOpacity = v) }, false) },
                        )
                        SettingSliderRow(
                            label = "Độ mờ kính",
                            value = appearance.blurRadiusDp,
                            range = 0f..24f,
                            displayText = "${appearance.blurRadiusDp.toInt()}dp",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(blurRadiusDp = v) }, false) },
                        )

                        HorizontalDivider()

                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column {
                                Text("Ảnh cover mặc định", fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                                Text("Dùng khi bài hát chưa có ảnh cover nhúng", fontSize = 11.sp, color = Color(0xFF64748B))
                            }
                            OutlinedButton(onClick = {
                                onUpdateAppearance({ it.copy(defaultCoverUri = "", defaultCoverOpacity = 1f) }, false)
                            }) {
                                Icon(Icons.Rounded.RestartAlt, contentDescription = null, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Mặc định", fontSize = 11.sp)
                            }
                        }

                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            TrackCoverImage(
                                coverUri = appearance.defaultCoverUri.ifBlank { null },
                                contentDescription = "Cover mặc định",
                                modifier = Modifier
                                    .size(72.dp)
                                    .clip(RoundedCornerShape(14.dp)),
                            )
                            OutlinedButton(onClick = onPickDefaultCover) {
                                Icon(Icons.Rounded.Image, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Chọn cover mặc định", fontSize = 12.sp)
                            }
                        }

                        SettingSliderRow(
                            label = "Độ hiển thị cover",
                            value = appearance.defaultCoverOpacity,
                            range = 0.1f..1.0f,
                            displayText = "${(appearance.defaultCoverOpacity * 100).toInt()}%",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(defaultCoverOpacity = v) }, false) },
                        )
                    }

                    // 2. Hiệu ứng (Lắc chuyển bài + Rung + Equalizer)
                    1 -> {
                        Text("Cảm biến & Phản hồi", fontWeight = FontWeight.Bold, fontSize = 13.5.sp)

                        SettingToggleCard(
                            title = "Lắc chuyển bài",
                            subtitle = "Lắc thiết bị để chuyển bài ngẫu nhiên như TTPod",
                            checked = appearance.shakeToNextEnabled,
                            onCheckedChange = { c -> onUpdateAppearance({ it.copy(shakeToNextEnabled = c) }, false) },
                        )

                        SettingToggleCard(
                            title = "Chế độ rung",
                            subtitle = "Rung phản hồi khi lắc chuyển bài và bấm điều khiển",
                            checked = appearance.hapticsEnabled,
                            onCheckedChange = { c -> onUpdateAppearance({ it.copy(hapticsEnabled = c) }, c) },
                        )

                        SettingToggleCard(
                            title = "Rung khi bấm menu",
                            subtitle = "Tắt để chỉ rung khi điều khiển phát nhạc & lắc",
                            checked = appearance.menuHapticEnabled,
                            onCheckedChange = { c -> onUpdateAppearance({ it.copy(menuHapticEnabled = c) }, c) },
                        )

                        if (appearance.hapticsEnabled) {
                            Row(
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text("Kiểu rung", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                OutlinedButton(onClick = { onPreviewHaptic(appearance.hapticStrength) }) {
                                    Icon(Icons.Rounded.Vibration, contentDescription = null, modifier = Modifier.size(15.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Thử rung", fontSize = 11.5.sp)
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                HapticStrength.entries.forEach { strength ->
                                    val sel = appearance.hapticStrength == strength
                                    SelectPill(
                                        selected = sel,
                                        label = strength.label,
                                        onClick = {
                                            onUpdateAppearance({ it.copy(hapticStrength = strength) }, false)
                                            onPreviewHaptic(strength)
                                        },
                                    )
                                }
                            }
                        }

                        HorizontalDivider()

                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(Icons.Rounded.Equalizer, contentDescription = null, tint = palette.accent, modifier = Modifier.size(18.dp))
                            Text("Equalizer 5 băng tần", fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                        }

                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            EqPreset.entries.forEach { preset ->
                                SelectPill(
                                    selected = appearance.eqPreset == preset,
                                    label = preset.label,
                                    onClick = { onUpdateAppearance({ it.copy(eqPreset = preset) }, false) },
                                )
                            }
                        }

                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = Color.White,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            val labels = listOf("60Hz", "230Hz", "910Hz", "3.6kHz", "14kHz")
                            Row(
                                horizontalArrangement = Arrangement.SpaceEvenly,
                                verticalAlignment = Alignment.Bottom,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(14.dp)
                                    .height(126.dp),
                            ) {
                                appearance.eqPreset.gainsDb.forEachIndexed { idx, db ->
                                    val norm = ((db + 6f) / 12f).coerceIn(0.12f, 1f)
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
                                                .height((norm * 74f).dp)
                                                .clip(RoundedCornerShape(9.dp))
                                                .background(palette.accent)
                                        )
                                        Spacer(Modifier.height(5.dp))
                                        Text(labels[idx], fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                        }
                    }

                    // 3. Hiển thị (3D Glass + Sóng cột + Nhân vật thanh trượt + Kiểu nút phát + Màu giao diện + Chữ chạy)
                    2 -> {
                        SettingToggleCard(
                            title = "Kính trong 3D",
                            subtitle = "Viền kính nổi trong suốt cho giao diện",
                            checked = appearance.glass3dEnabled,
                            onCheckedChange = { c -> onUpdateAppearance({ it.copy(glass3dEnabled = c) }, false) },
                        )

                        SettingSliderRow(
                            label = "Độ đục kính mini bar",
                            value = appearance.miniBarGlassOpacity,
                            range = 0f..0.95f,
                            displayText = "${(appearance.miniBarGlassOpacity * 100).toInt()}%",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(miniBarGlassOpacity = v) }, false) },
                        )

                        HorizontalDivider()

                        Row(
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text("Sóng cột trên ảnh bìa", fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                            OutlinedButton(onClick = {
                                onUpdateAppearance({ it.copy(barColorHex = 0xFF0EA5E9L, visualizerBarOpacity = 0.72f) }, false)
                            }) {
                                Text("Mặc định", fontSize = 11.sp)
                            }
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            VISUALIZER_COLOR_PRESETS.forEach { preset ->
                                val selected = appearance.barColorHex == preset.hex
                                Box(
                                    contentAlignment = Alignment.Center,
                                    modifier = Modifier
                                        .size(30.dp)
                                        .clip(CircleShape)
                                        .background(Color(preset.hex))
                                        .border(
                                            width = if (selected) 2.5.dp else 1.dp,
                                            color = if (selected) Color(0xFF0F172A) else Color(0xFFCBD5E1),
                                            shape = CircleShape,
                                        )
                                        .clickable { onUpdateAppearance({ it.copy(barColorHex = preset.hex) }, false) },
                                ) {
                                    if (selected) {
                                        Icon(
                                            Icons.Rounded.Check,
                                            contentDescription = preset.label,
                                            tint = if (preset.hex == 0xFFFFFFFFL) Color(0xFF0F172A) else Color.White,
                                            modifier = Modifier.size(14.dp),
                                        )
                                    }
                                }
                            }
                        }

                        SettingSliderRow(
                            label = "Độ đục sóng cột",
                            value = appearance.visualizerBarOpacity,
                            range = 0.1f..1.0f,
                            displayText = "${(appearance.visualizerBarOpacity * 100).toInt()}%",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(visualizerBarOpacity = v) }, false) },
                        )

                        HorizontalDivider()

                        Text("Nhân vật thanh trượt & cuộn", fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(SeekbarStyle.entries) { styleOpt ->
                                SelectPill(
                                    selected = appearance.seekbarStyle == styleOpt,
                                    label = styleOpt.label,
                                    onClick = { onUpdateAppearance({ it.copy(seekbarStyle = styleOpt) }, false) },
                                )
                            }
                        }

                        HorizontalDivider()

                        Text("Kiểu nút phát", fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            PlayButtonStyle.entries.forEach { btnStyle ->
                                val sel = appearance.playButtonStyle == btnStyle
                                Box(
                                    contentAlignment = Alignment.Center,
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(if (sel) palette.chipActiveBg else Color.White)
                                        .border(1.2.dp, if (sel) palette.accent else Color(0xFFE2E8F0), RoundedCornerShape(10.dp))
                                        .clickable { onUpdateAppearance({ it.copy(playButtonStyle = btnStyle) }, false) }
                                        .padding(vertical = 10.dp),
                                ) {
                                    Text(
                                        text = btnStyle.label,
                                        fontSize = 12.5.sp,
                                        fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                                        color = if (sel) palette.accent else Color(0xFF475569),
                                    )
                                }
                            }
                        }

                        Text("Màu giao diện", fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            UiThemeColor.entries.forEach { themeOpt ->
                                val sel = appearance.uiThemeColor == themeOpt
                                val optPalette = paletteForColor(themeOpt, appearance.playButtonStyle)
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(if (sel) optPalette.chipActiveBg else Color.White)
                                        .border(1.2.dp, if (sel) optPalette.accent else Color(0xFFE2E8F0), RoundedCornerShape(10.dp))
                                        .clickable { onUpdateAppearance({ it.copy(uiThemeColor = themeOpt) }, false) }
                                        .padding(horizontal = 10.dp, vertical = 7.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(12.dp)
                                            .clip(CircleShape)
                                            .background(Color(themeOpt.swatchHex))
                                    )
                                    Text(
                                        text = themeOpt.label,
                                        fontSize = 12.sp,
                                        fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                                        color = if (sel) optPalette.accent else Color(0xFF475569),
                                    )
                                }
                            }
                        }

                        HorizontalDivider()

                        Row(
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text("Chữ chạy tiêu đề", fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                            OutlinedButton(onClick = {
                                marqueeDraft = DEFAULT_MARQUEE_LINES.joinToString("\n")
                                onUpdateAppearance({ it.copy(marqueeLines = DEFAULT_MARQUEE_LINES) }, false)
                            }) {
                                Text("Mặc định", fontSize = 11.sp)
                            }
                        }
                        OutlinedTextField(
                            value = marqueeDraft,
                            onValueChange = { marqueeDraft = it },
                            placeholder = { Text("Mỗi dòng 1 câu chữ chạy trên tiêu đề...") },
                            minLines = 2,
                            maxLines = 4,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Button(
                            onClick = {
                                val parsed = marqueeDraft.split('\n').map { it.trim() }.filter { it.isNotEmpty() }
                                onUpdateAppearance({ it.copy(marqueeLines = parsed.ifEmpty { DEFAULT_MARQUEE_LINES }) }, false)
                            },
                            modifier = Modifier.align(Alignment.End),
                        ) {
                            Text("Áp dụng chữ nhập", fontSize = 12.sp)
                        }
                    }

                    // 4. Quản trị (Server URL & Local Music Folders)
                    3 -> {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(Icons.Rounded.AdminPanelSettings, contentDescription = null, tint = palette.accent, modifier = Modifier.size(18.dp))
                            Text("Quản trị kho nhạc & Máy chủ", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        }
                        Text(
                            text = "Kết nối máy chủ TNhạc Online hoặc quản lý thư mục nhạc Offline trên thiết bị.",
                            fontSize = 12.sp,
                            color = Color(0xFF64748B),
                        )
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

                        HorizontalDivider()

                        Text("Thư viện Offline (${state.offlineTracks.size} bài)", fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = onPickOfflineFolder) {
                                Icon(Icons.Rounded.FolderOpen, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Chọn thư mục quét", fontSize = 12.sp)
                            }
                            if (state.offlineTracks.isNotEmpty()) {
                                OutlinedButton(onClick = onClearOffline) {
                                    Icon(Icons.Rounded.DeleteOutline, contentDescription = null, tint = Color(0xFFDC2626), modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text("Xóa danh sách", fontSize = 12.sp, color = Color(0xFFDC2626))
                                }
                            }
                        }
                    }

                    // 5. Info
                    4 -> {
                        Text("Thông tin", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text(
                            text = "• Trình Phát nhạc offline hỗ trợ hiển thị lời bài hát.",
                            fontSize = 12.sp,
                            color = Color(0xFF475569),
                        )

                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = Color.White,
                            modifier = Modifier
                                .fillMaxWidth()
                                .border(1.dp, Color(0xFFE2E8F0), RoundedCornerShape(14.dp)),
                        ) {
                            Column {
                                InfoLinkRow(
                                    icon = Icons.Rounded.Person,
                                    label = "Facebook · truongalone",
                                    copied = copiedKey == "fb",
                                    onOpen = {
                                        runCatching {
                                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(INFO_FACEBOOK_URL)))
                                        }
                                    },
                                    onCopy = {
                                        copyToClipboard(INFO_FACEBOOK_URL)
                                        copiedKey = "fb"
                                    },
                                )
                                HorizontalDivider(color = Color(0xFFE2E8F0))
                                InfoLinkRow(
                                    icon = Icons.Rounded.Chat,
                                    label = "Messenger · truongalone",
                                    copied = copiedKey == "msg",
                                    onOpen = {
                                        runCatching {
                                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(INFO_MESSENGER_URL)))
                                        }
                                    },
                                    onCopy = {
                                        copyToClipboard(INFO_MESSENGER_URL)
                                        copiedKey = "msg"
                                    },
                                )
                            }
                        }

                        HorizontalDivider()

                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(Icons.Rounded.Favorite, contentDescription = null, tint = Color(0xFFD97706), modifier = Modifier.size(16.dp))
                            Text("Cúng giường · Bim bim, kẹo, bánh", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF475569))
                        }

                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(palette.accentSoftBg)
                                .border(1.dp, palette.accentBorder, RoundedCornerShape(14.dp))
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                        ) {
                            Column {
                                Text(INFO_BANK_NAME, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = palette.accentStrong)
                                Text(INFO_BANK_ACCOUNT, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, fontFamily = FontFamily.Monospace)
                            }
                            Button(onClick = {
                                copyToClipboard(INFO_BANK_ACCOUNT)
                                copiedKey = "bank"
                            }) {
                                Text(if (copiedKey == "bank") "Đã sao chép" else "Sao chép STK", fontSize = 11.5.sp)
                            }
                        }

                        Text("Cảm ưn các khầy. Mình đớp😂", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = Color(0xFF334155))
                    }
                }
            }

            HorizontalDivider(color = Color(0xFFE2E8F0))
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color(0xFFF1F5F9))
                    .padding(vertical = 10.dp),
            ) {
                Text("Desided by Trường", fontSize = 11.5.sp, fontWeight = FontWeight.Medium, color = Color(0xFF94A3B8))
            }
        }
    }
}

@Composable
private fun SettingSliderRow(
    label: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    displayText: String,
    onValueChange: (Float) -> Unit,
) {
    val palette = LocalTnhacPalette.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text(label, fontSize = 12.sp, fontWeight = FontWeight.Medium, color = Color(0xFF334155), modifier = Modifier.width(106.dp))
        Slider(
            value = value.coerceIn(range.start, range.endInclusive),
            onValueChange = onValueChange,
            valueRange = range,
            colors = SliderDefaults.colors(
                thumbColor = palette.accent,
                activeTrackColor = palette.accent,
            ),
            modifier = Modifier.weight(1f),
        )
        Text(
            text = displayText,
            fontSize = 11.5.sp,
            fontFamily = FontFamily.Monospace,
            color = Color(0xFF64748B),
            modifier = Modifier.width(42.dp),
        )
    }
}

@Composable
private fun SettingToggleCard(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    val palette = LocalTnhacPalette.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(Color.White)
            .border(1.dp, Color(0xFFE2E8F0), RoundedCornerShape(14.dp))
            .padding(horizontal = 12.dp, vertical = 10.dp),
    ) {
        Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
            Text(title, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Color(0xFF0F172A))
            Text(subtitle, fontSize = 11.sp, color = Color(0xFF64748B))
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(checkedTrackColor = palette.accent),
        )
    }
}

@Composable
private fun SelectPill(
    selected: Boolean,
    label: String,
    onClick: () -> Unit,
) {
    val palette = LocalTnhacPalette.current
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(9.dp))
            .background(if (selected) palette.chipActiveBg else Color.White)
            .border(1.dp, if (selected) palette.accent else Color(0xFFE2E8F0), RoundedCornerShape(9.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 11.dp, vertical = 7.dp),
    ) {
        Text(
            text = label,
            fontSize = 12.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            color = if (selected) palette.accent else Color(0xFF475569),
        )
    }
}

@Composable
private fun InfoLinkRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    copied: Boolean,
    onOpen: () -> Unit,
    onCopy: () -> Unit,
) {
    val palette = LocalTnhacPalette.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpen)
            .padding(horizontal = 12.dp, vertical = 10.dp),
    ) {
        Icon(icon, contentDescription = null, tint = palette.accent, modifier = Modifier.size(16.dp))
        Spacer(Modifier.width(8.dp))
        Text(
            text = label,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.accent,
            modifier = Modifier.weight(1f),
        )
        IconButton(onClick = onOpen, modifier = Modifier.size(30.dp)) {
            Icon(Icons.Rounded.OpenInNew, contentDescription = "Mở liên kết", tint = palette.accent, modifier = Modifier.size(16.dp))
        }
        IconButton(onClick = onCopy, modifier = Modifier.size(30.dp)) {
            Icon(
                imageVector = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                contentDescription = "Chép",
                tint = if (copied) Color(0xFF10B981) else Color(0xFF64748B),
                modifier = Modifier.size(16.dp),
            )
        }
    }
}
